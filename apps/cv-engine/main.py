import os
import sys
import time
import json
import logging
import asyncio
import subprocess
import zipfile
from io import BytesIO
from typing import List, Dict, Any, Optional
import httpx
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

# Set up logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("cv-gateway")

# Configuration files and directories
CAMERAS_FILE = "cameras.json"
ALERTS_FILE = "alerts.json"
ALERTS_DIR = "alerts"

os.makedirs(ALERTS_DIR, exist_ok=True)
for file_path in [CAMERAS_FILE, ALERTS_FILE]:
    if not os.path.exists(file_path):
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump([], f)

# MediaMTX endpoints
MEDIAMTX_API = os.getenv("MEDIAMTX_API", "http://localhost:9995")
MEDIAMTX_RTSP_HOST = os.getenv("MEDIAMTX_RTSP_HOST", "localhost")

# Locate ffmpeg/ffprobe dynamically inside the active python interpreter environment
python_dir = os.path.dirname(sys.executable)
FFMPEG_BIN = os.path.join(python_dir, "Library", "bin", "ffmpeg.exe")
FFPROBE_BIN = os.path.join(python_dir, "Library", "bin", "ffprobe.exe")

if not os.path.exists(FFMPEG_BIN):
    FFMPEG_BIN = "ffmpeg"
if not os.path.exists(FFPROBE_BIN):
    FFPROBE_BIN = "ffprobe"


# Pydantic schemas for REST endpoints
class CameraReg(BaseModel):
    id: str
    name: str
    location: str
    rtspUrl: str
    sourceType: Optional[str] = "rtsp"
    confidence: Optional[float] = 0.25
    buffer: Optional[float] = 2.0
    classes: Optional[List[str]] = None
    rois: Optional[List[Dict[str, Any]]] = None
    analyticType: Optional[str] = "forbidden_zone"
    crowdLimit: Optional[int] = 5
    absenceTimeout: Optional[float] = 15.0

class WorkerReg(BaseModel):
    name: str
    endpoint: str
    types: List[str]

class AlertReg(BaseModel):
    cameraId: str
    type: str
    timestamp: str
    snapshot: str  # Base64 string
    detectedObject: str
    confidence: float
    roiName: str

# App initialization
app = FastAPI(title="CV Engine API Gateway")

# Enable CORS for the React dashboard
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve alerts statically
app.mount("/alerts_images", StaticFiles(directory=ALERTS_DIR), name="alerts_images")

# In-memory registers
workers_registry: Dict[str, Dict[str, Any]] = {}
active_transcodes: Dict[str, subprocess.Popen] = {}

def check_nvenc_available() -> bool:
    """Check if NVIDIA NVENC encoder is available in FFmpeg."""
    try:
        result = subprocess.run([FFMPEG_BIN, "-encoders"], capture_output=True, text=True, check=True)
        return "h264_nvenc" in result.stdout
    except Exception:
        return False

def is_webcam_source(source: str, source_type: Optional[str] = None) -> bool:
    """Check if the provided source represents a local webcam or USB device."""
    if source_type == "webcam":
        return True
    s = source.strip().lower()
    if s.startswith("/dev/video") or s.startswith("webcam:") or s.startswith("video=") or s.isdigit():
        return True
    return False

def get_webcam_ffmpeg_input(source: str) -> List[str]:
    """Build input arguments for FFmpeg capturing from a webcam."""
    import platform
    sys_name = platform.system()
    src = source.strip()
    if sys_name == "Linux":
        if src.startswith("webcam:"):
            src = src.replace("webcam:", "").strip()
        if src.isdigit():
            src = f"/dev/video{src}"
        elif not src.startswith("/dev/video"):
            src = "/dev/video0"
        return ["-f", "v4l2", "-thread_queue_size", "512", "-i", src]
    else:  # Windows / other
        if src.startswith("webcam:"):
            src = src.replace("webcam:", "").strip()
        if not src.startswith("video="):
            src = f"video={src}"
        return ["-f", "dshow", "-thread_queue_size", "512", "-i", src]

def get_stream_codec(rtsp_url: str) -> str:
    """Run ffprobe to check the video stream codec."""
    try:
        cmd = [
            FFPROBE_BIN, "-v", "error", 
            "-select_streams", "v:0", 
            "-show_entries", "stream=codec_name", 
            "-of", "default=noprint_wrappers=1:nokey=1", 
            rtsp_url
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=5.0)
        return result.stdout.strip()
    except Exception as e:
        logger.error(f"Error checking stream codec for {rtsp_url}: {e}")
        return "unknown"

# REST Endpoint: Detect connected webcams
@app.get("/api/devices/webcams")
async def list_webcams():
    """Detect and return local webcam devices."""
    import platform
    import glob
    sys_name = platform.system()
    devices = []
    if sys_name == "Linux":
        v4l_dir = "/sys/class/video4linux"
        if os.path.exists(v4l_dir):
            for v_name in sorted(os.listdir(v4l_dir)):
                dev_path = f"/dev/{v_name}"
                name_file = os.path.join(v4l_dir, v_name, "name")
                pretty_name = dev_path
                if os.path.exists(name_file):
                    try:
                        with open(name_file, "r") as f:
                            pretty_name = f"{f.read().strip()} ({dev_path})"
                    except:
                        pass
                devices.append({"id": dev_path, "name": pretty_name})
        else:
            for dev in sorted(glob.glob("/dev/video*")):
                devices.append({"id": dev, "name": f"Webcam ({dev})"})
    if not devices:
        devices.append({"id": "/dev/video0" if sys_name == "Linux" else "0", "name": "Webcam 0 (Padrão)"})
    return devices

# REST Endpoint: Register camera and validate stream with MediaMTX
@app.post("/api/cameras/register")
async def register_camera(camera: CameraReg):
    logger.info(f"Received camera registration request: {camera.id} - {camera.name}")
    
    is_webcam = is_webcam_source(camera.rtspUrl, camera.sourceType)
    nvenc_available = check_nvenc_available()
    
    if is_webcam:
        logger.info(f"Webcam source detected for camera {camera.id}: {camera.rtspUrl}")
        path_name = camera.id
        transcoded = True
    else:
        # 1. Verify codec
        codec = get_stream_codec(camera.rtspUrl)
        logger.info(f"Camera stream codec detected: {codec}")
        is_h265 = codec == "hevc"
        path_name = camera.id
        if is_h265 and nvenc_available:
            path_name = f"{camera.id}_h264"
            transcoded = True
            logger.info(f"H.265 detected on camera {camera.id}. Setting up GPU transcoding to H.264.")
        else:
            transcoded = False
    
    # 2. Add path to MediaMTX
    # For transcoded or webcam streams, the source is "publisher" (FFmpeg will publish).
    # For H.264 streams, the source is the raw RTSP feed directly (MediaMTX will pull).
    mediamtx_path_url = f"{MEDIAMTX_API}/v3/config/paths/add/{path_name}"
    mediamtx_payload = {
        "source": "publisher" if transcoded else camera.rtspUrl,
        "sourceOnDemand": False
    }
    
    try:
        async with httpx.AsyncClient() as client:
            # First, delete path if already exists in MediaMTX config
            await client.delete(f"{MEDIAMTX_API}/v3/config/paths/delete/{path_name}")
            
            # Add path config
            res = await client.post(mediamtx_path_url, json=mediamtx_payload, timeout=5.0)
            if res.status_code != 200:
                raise HTTPException(status_code=400, detail="Não foi possível criar o caminho no MediaMTX.")
    except Exception as e:
        logger.error(f"Failed to configure MediaMTX path: {e}")
        raise HTTPException(status_code=500, detail="Erro de conexão com o MediaMTX.")

    # 3. Spawns transcode/publish subprocess if required
    if transcoded:
        encoder = "h264_nvenc" if nvenc_available else "libx264"
        if is_webcam:
            input_args = get_webcam_ffmpeg_input(camera.rtspUrl)
            ffmpeg_cmd = [
                FFMPEG_BIN, "-y",
                *input_args,
                "-c:v", encoder,
                "-preset", "ultrafast",
                "-tune", "zerolatency",
                "-pix_fmt", "yuv420p",
                "-b:v", "2M",
                "-f", "rtsp", f"rtsp://{MEDIAMTX_RTSP_HOST}:8555/{path_name}"
            ]
        else:
            # Launch FFmpeg to read H.265 RTSP and publish H.264 RTSP
            ffmpeg_cmd = [
                FFMPEG_BIN, "-y",
                "-hwaccel", "cuda",
                "-i", camera.rtspUrl,
                "-c:v", "h264_nvenc",
                "-preset", "fast",
                "-tune", "zerolatency",
                "-b:v", "2M",
                "-f", "rtsp", f"rtsp://{MEDIAMTX_RTSP_HOST}:8555/{path_name}"
            ]
        try:
            # Terminate old transcode for this camera if any
            if camera.id in active_transcodes:
                try:
                    active_transcodes[camera.id].terminate()
                except:
                    pass
            
            proc = subprocess.Popen(ffmpeg_cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            active_transcodes[camera.id] = proc
            logger.info(f"FFmpeg publisher/transcode subprocess started for camera {camera.id} (PID: {proc.pid}).")
        except Exception as e:
            # Cleanup MediaMTX config on error
            async with httpx.AsyncClient() as client:
                await client.delete(f"{MEDIAMTX_API}/v3/config/paths/delete/{path_name}")
            logger.error(f"Failed to start FFmpeg subprocess: {e}")
            raise HTTPException(status_code=500, detail="Não foi possível iniciar a captura/transcodificação de vídeo.")

    # 4. Wait and verify stream is receiving frames in MediaMTX
    verified = False
    for attempt in range(12):
        try:
            async with httpx.AsyncClient() as client:
                get_res = await client.get(f"{MEDIAMTX_API}/v3/paths/get/{path_name}")
                if get_res.status_code == 200:
                    data = get_res.json()
                    if data.get("ready", False):
                        verified = True
                        break
        except Exception as e:
            logger.warning(f"Error polling MediaMTX path status (attempt {attempt+1}): {e}")
        await asyncio.sleep(0.4)
            
    if not verified:
        # Cleanup config and transcode on failure
        async with httpx.AsyncClient() as client:
            await client.delete(f"{MEDIAMTX_API}/v3/config/paths/delete/{path_name}")
        if camera.id in active_transcodes:
            active_transcodes[camera.id].terminate()
            del active_transcodes[camera.id]
        
        logger.error(f"Stream validation failed for camera {camera.id}. MediaMTX did not receive the stream.")
        err_msg = "Não foi possível conectar ao dispositivo de Webcam." if is_webcam else "Não foi possível conectar ao fluxo RTSP da câmera ou o stream está offline no MediaMTX."
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, 
            detail=err_msg
        )

    # 5. Save camera to cameras.json
    with open(CAMERAS_FILE, "r", encoding="utf-8") as f:
        cameras = json.load(f)
        
    # Remove existing camera with same ID
    cameras = [c for c in cameras if c["id"] != camera.id]
    
    # Store registration. If transcoded, point streamUrl to transcoded path name
    cameras.append({
        "id": camera.id,
        "name": camera.name,
        "location": camera.location,
        "rtspUrl": camera.rtspUrl,
        "sourceType": "webcam" if is_webcam else "rtsp",
        "status": "online",
        "streamUrl": f"http://localhost:8893/{path_name}/whep",  # MediaMTX WHEP WebRTC URL
        "confidence": camera.confidence if camera.confidence is not None else 0.25,
        "buffer": camera.buffer if camera.buffer is not None else 2.0,
        "rois": camera.rois or []
    })
    
    with open(CAMERAS_FILE, "w", encoding="utf-8") as f:
        json.dump(cameras, f, indent=2)
        
    logger.info(f"Camera {camera.id} registered and validated successfully.")
    return {"message": "Câmera cadastrada e fluxo validado com sucesso."}

# REST Endpoint: Get camera list
@app.get("/api/cameras")
async def list_cameras():
    with open(CAMERAS_FILE, "r", encoding="utf-8") as f:
        return json.load(f)

# REST Endpoint: Delete camera
@app.delete("/api/cameras/{camera_id}")
async def delete_camera(camera_id: str):
    logger.info(f"Deleting camera registration: {camera_id}")
    
    with open(CAMERAS_FILE, "r", encoding="utf-8") as f:
        cameras = json.load(f)
        
    camera_exists = any(c["id"] == camera_id for c in cameras)
    if not camera_exists:
        raise HTTPException(status_code=404, detail="Câmera não encontrada.")
        
    # Clean up transcode subprocess
    if camera_id in active_transcodes:
        try:
            active_transcodes[camera_id].terminate()
            logger.info(f"Terminated transcode process for camera {camera_id}.")
        except Exception as e:
            logger.error(f"Error terminating transcode process: {e}")
        del active_transcodes[camera_id]

    # Clean up MediaMTX configs (both normal and transcoded paths)
    async with httpx.AsyncClient() as client:
        await client.delete(f"{MEDIAMTX_API}/v3/config/paths/delete/{camera_id}")
        await client.delete(f"{MEDIAMTX_API}/v3/config/paths/delete/{camera_id}_h264")

    # Update cameras.json
    cameras = [c for c in cameras if c["id"] != camera_id]
    with open(CAMERAS_FILE, "w", encoding="utf-8") as f:
        json.dump(cameras, f, indent=2)
        
    return {"message": "Câmera removida com sucesso."}

# REST Endpoint: Register AI Worker
@app.post("/api/analytics/register")
async def register_worker(worker: WorkerReg):
    logger.info(f"Received worker registration: {worker.name} on {worker.endpoint}")
    for t in worker.types:
        workers_registry[t] = {
            "name": worker.name,
            "endpoint": worker.endpoint
        }
    return {"message": f"Worker '{worker.name}' registrado com sucesso."}

# REST Endpoint: Fetch active worker registry
@app.get("/api/analytics/registry")
async def get_registry():
    return workers_registry

# REST Endpoint: Receive alert from Worker
@app.post("/api/alerts")
async def register_alert(alert: AlertReg):
    logger.info(f"New alert received from worker for camera {alert.cameraId}")
    
    # Save snapshot image
    import base64
    filename = f"{alert.cameraId}_{int(time.time())}.jpg"
    filepath = os.path.join(ALERTS_DIR, filename)
    try:
        img_data = base64.b64decode(alert.snapshot)
        with open(filepath, "wb") as f:
            f.write(img_data)
    except Exception as e:
        logger.error(f"Failed to decode and save snapshot: {e}")
        raise HTTPException(status_code=400, detail="Erro ao processar imagem do snapshot.")

    # Save alert metadata
    with open(ALERTS_FILE, "r", encoding="utf-8") as f:
        alerts = json.load(f)
        
    # Find camera details
    with open(CAMERAS_FILE, "r", encoding="utf-8") as f:
        cameras = json.load(f)
    cam = next((c for c in cameras if c["id"] == alert.cameraId), None)
    camera_name = cam["name"] if cam else "Câmera Desconhecida"
    location = cam["location"] if cam else "Local Desconhecido"

    new_alert = {
        "id": f"alert-{int(time.time() * 1000)}",
        "cameraId": alert.cameraId,
        "cameraName": camera_name,
        "location": location,
        "type": alert.type,
        "severity": "high",
        "timestamp": alert.timestamp,
        "snapshotUrl": f"http://localhost:8765/alerts_images/{filename}",
        "detectedObject": alert.detectedObject,
        "confidence": alert.confidence,
        "roiName": alert.roiName,
        "acknowledged": False
    }
    
    alerts.insert(0, new_alert) # Newest first
    with open(ALERTS_FILE, "w", encoding="utf-8") as f:
        json.dump(alerts, f, indent=2)
        
    return {"message": "Alerta registrado com sucesso.", "alert": new_alert}

# REST Endpoint: Get alerts list
@app.get("/api/alerts")
async def list_alerts():
    with open(ALERTS_FILE, "r", encoding="utf-8") as f:
        return json.load(f)

# REST Endpoint: Acknowledge alert
@app.post("/api/alerts/{alert_id}/acknowledge")
async def acknowledge_alert(alert_id: str):
    with open(ALERTS_FILE, "r", encoding="utf-8") as f:
        alerts = json.load(f)
        
    updated = False
    for a in alerts:
        if a["id"] == alert_id:
            a["acknowledged"] = True
            updated = True
            break
            
    if not updated:
        raise HTTPException(status_code=404, detail="Alerta não encontrado.")
        
    with open(ALERTS_FILE, "w", encoding="utf-8") as f:
        json.dump(alerts, f, indent=2)
        
    return {"message": "Alerta resolvido com sucesso."}

# REST Endpoint: Export packaged zip
@app.get("/api/analytics/export")
async def export_analytics():
    """
    Zip packages the Python engine files and spec documentation, and returns it.
    """
    logger.info("Packaging YOLOE analytic for export...")
    
    # Files to include in the ZIP file
    base_dir = os.path.dirname(__file__)
    files_to_zip = [
        ("roi_processor.py", os.path.join(base_dir, "roi_processor.py")),
        ("tracker.py", os.path.join(base_dir, "tracker.py")),
        ("yoloe_detector.py", os.path.join(base_dir, "yoloe_detector.py")),
        ("yoloe_worker.py", os.path.join(base_dir, "yoloe_worker.py")),
        ("bootstrap.py", os.path.join(base_dir, "bootstrap.py")),
        ("yoloe_phone_analytic.md", os.path.join(base_dir, "yoloe_phone_analytic.md")),
    ]
    
    zip_buffer = BytesIO()
    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:
        for arcname, filepath in files_to_zip:
            if os.path.exists(filepath):
                zip_file.write(filepath, arcname=arcname)
            else:
                logger.warning(f"File {filepath} not found. Skipping in export zip.")
                
    zip_buffer.seek(0)
    
    headers = {
        "Content-Disposition": "attachment; filename=yoloe_phone_analytic.zip"
    }
    return StreamingResponse(
        zip_buffer,
        media_type="application/x-zip-compressed",
        headers=headers
    )

# WebSocket Proxy Route
@app.websocket("/ws/{camera_id}")
async def ws_proxy(websocket: WebSocket, camera_id: str):
    await websocket.accept()
    logger.info(f"React dashboard connected to Gateway for camera {camera_id}.")
    
    worker_socket = None
    worker_receive_task = None
    
    try:
        # 1. Expect the first message as a JSON configuration message
        config_text = await websocket.receive_text()
        config = json.loads(config_text)
        
        # Determine appropriate worker
        # Currently we only have yoloe_phone_analytic for 'phone_usage'
        analytic_type = "phone_usage" # Default target analytic type
        if "analytics_type" in config:
            analytic_type = config["analytics_type"]
            
        if analytic_type not in workers_registry:
            logger.error(f"No AI worker registered for type '{analytic_type}'.")
            await websocket.close(code=status.WS_1011_INTERNAL_ERROR, reason="Nenhum analítico registrado para esta categoria.")
            return

        worker_info = workers_registry[analytic_type]
        worker_endpoint = worker_info["endpoint"]
        
        # 2. Connect to the Worker WebSocket
        try:
            import websockets
            worker_socket = await websockets.connect(worker_endpoint)
            logger.info(f"Gateway connected to AI Worker WebSocket: {worker_endpoint}")
            
            # Send initial config payload to Worker
            await worker_socket.send(config_text)
        except Exception as e:
            logger.error(f"Failed to connect to worker endpoint {worker_endpoint}: {e}")
            await websocket.close(code=status.WS_1011_INTERNAL_ERROR, reason="Não foi possível conectar ao motor de IA.")
            return

        # 3. Create a background task to receive messages from the worker and forward them to the client
        async def forward_worker_to_client():
            try:
                async for message in worker_socket:
                    await websocket.send_text(message)
            except Exception as e:
                logger.debug(f"Worker-to-client proxy task closed: {e}")

        worker_receive_task = asyncio.create_task(forward_worker_to_client())

        # 4. Proxy client frames/configs to the worker
        while True:
            client_msg = await websocket.receive()
            
            # Check for client disconnect
            if client_msg.get("type") == "websocket.disconnect":
                break
                
            if "text" in client_msg:
                # Configuration updates (hot reload)
                await worker_socket.send(client_msg["text"])
            elif "bytes" in client_msg:
                # Binary JPEG frames
                await worker_socket.send(client_msg["bytes"])

    except WebSocketDisconnect:
        logger.info(f"React dashboard disconnected from Gateway (camera {camera_id}).")
    except Exception as e:
        logger.error(f"Error in Gateway proxy loop: {e}")
    finally:
        # Cleanups
        if worker_receive_task:
            worker_receive_task.cancel()
        if worker_socket:
            await worker_socket.close()
        try:
            await websocket.close()
        except:
            pass

if __name__ == "__main__":
    import uvicorn
    # Clean up subprocesses on exit
    try:
        uvicorn.run("main:app", host="0.0.0.0", port=8765, reload=False)
    finally:
        logger.info("Cleaning up active transcode subprocesses...")
        for cam_id, proc in list(active_transcodes.items()):
            try:
                proc.terminate()
            except:
                pass
