import os
import sys
import time
import json
import logging
import asyncio
from contextlib import asynccontextmanager
import cv2
import numpy as np
import httpx
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional

# Set up logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("yoloe-worker")

# Core imports
from roi_processor import ROIProcessor
from tracker import ViolationTracker
from yoloe_detector import YOLOEDetector

# Analytics Plugins
from analytics.forbidden_zone import ForbiddenZoneAnalytic
from analytics.crowd import CrowdAnalytic
from analytics.watchdog import WatchdogAnalytic

# Pydantic models for configuration
class ROIPoint(BaseModel):
    x: float = Field(..., ge=0.0, le=1.0)
    y: float = Field(..., ge=0.0, le=1.0)

class ROIZoneConfig(BaseModel):
    id: str
    name: str
    type: str
    points: List[ROIPoint]
    enabled: bool
    color: str = "#3b82f6"
    threshold: Optional[float] = 15.0
    classes: Optional[List[str]] = ["person"]
    crowdLimit: Optional[int] = 5
    absenceTimeout: Optional[float] = 15.0
    scheduleDays: Optional[List[str]] = None
    scheduleStart: Optional[str] = "00:00"
    scheduleEnd: Optional[str] = "23:59"

class WorkerConfig(BaseModel):
    camera_id: str
    roi_zones: List[ROIZoneConfig] = []
    confidence: float = Field(0.25, ge=0.0, le=1.0)
    buffer: float = Field(2.0, ge=0.0)
    overlap_threshold: float = Field(0.3, ge=0.0, le=1.0)
    
    # Optional fields for backward compatibility
    roi_points: Optional[List[ROIPoint]] = []
    classes: Optional[List[str]] = None
    analytic_type: Optional[str] = None
    crowd_limit: Optional[int] = None
    absence_timeout: Optional[float] = None

# Globals
GATEWAY_URL = os.getenv("GATEWAY_URL", "http://localhost:8765")
detector = None

async def register_with_gateway():
    """
    Attempt to register this worker with the Gateway in a loop.
    """
    await asyncio.sleep(2.0)  # Wait for local server startup
    register_url = f"{GATEWAY_URL}/api/analytics/register"
    payload = {
        "name": "yoloe_phone_analytic",
        "endpoint": "ws://localhost:8001/ws/process",
        "types": ["phone_usage", "forbidden_zone", "crowd", "watchdog"]
    }
    
    while True:
        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(register_url, json=payload, timeout=5.0)
                if response.status_code == 200:
                    logger.info("Successfully registered with Gateway.")
                    break
                else:
                    logger.warning(f"Gateway registration returned status {response.status_code}. Retrying...")
        except Exception as e:
            logger.debug(f"Failed to connect to Gateway at {register_url}: {e}. Retrying in 5 seconds...")
        await asyncio.sleep(5.0)

@asynccontextmanager
async def lifespan(app: FastAPI):
    global detector
    # Load model weights on startup
    weights_path = os.path.join(os.path.dirname(__file__), "models", "yoloe-26s-seg.pt")
    detector = YOLOEDetector(model_path=weights_path, conf_threshold=0.25)
    
    # Startup registration task
    asyncio.create_task(register_with_gateway())
    yield
    # Shutdown

app = FastAPI(lifespan=lifespan, title="YOLOE Phone Analytic Worker")

@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "model_loaded": detector.is_loaded() if detector else False,
        "device": detector.device if detector else "unloaded"
    }

@app.websocket("/ws/process")
async def process_frames(websocket: WebSocket):
    await websocket.accept()
    logger.info("Gateway connected to YOLOE Worker.")
    
    config = None
    zone_analytics_state = {} # Keep state per zone: { zone_id: { "forbidden_zone": ForbiddenZoneAnalytic, ... } }
    
    # FPS measurement variables
    fps_start_time = time.time()
    fps_counter = 0
    calculated_fps = 0.0

    try:
        while True:
            # Receive text (JSON config updates) or binary (JPEG bytes)
            message = await websocket.receive()
            
            # Check for disconnect
            if message.get("type") == "websocket.disconnect":
                break
            
            if "text" in message:
                try:
                    # Config updates
                    config_data = json.loads(message["text"])
                    
                    # Backward compatibility mapping
                    if "rois" in config_data and "roi_zones" not in config_data:
                        config_data["roi_zones"] = config_data["rois"]
                        
                    config = WorkerConfig(**config_data)
                    
                    # Hot-reload classes union from all zones
                    all_classes = set()
                    for zone in config.roi_zones:
                        if zone.classes:
                            all_classes.update(zone.classes)
                    # If legacy single fields were sent, also add those
                    if config.classes:
                        all_classes.update(config.classes)
                        
                    if all_classes:
                        classes_list = list(all_classes)
                        current_classes = getattr(detector, "_loaded_classes", [])
                        if set(classes_list) != set(current_classes):
                            detector.set_classes(classes_list)
                            detector._loaded_classes = classes_list

                    logger.info(f"Updated configuration for camera {config.camera_id}: Zones={len(config.roi_zones)}")
                except Exception as e:
                    logger.error(f"Error parsing config message: {e}")
                    
            elif "bytes" in message:
                if config is None:
                    # Ignore frames before configuration is loaded
                    continue
                
                # Capture frame processing metrics
                start_inference = time.time()
                
                # Decode JPEG bytes using OpenCV
                frame_bytes = message["bytes"]
                nparr = np.frombuffer(frame_bytes, np.uint8)
                frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                
                if frame is None:
                    logger.error("Failed to decode JPEG frame.")
                    continue
                
                # Run YOLOE inference inside a thread pool to avoid blocking FastAPI
                detections = await asyncio.to_thread(
                    detector.detect_and_track, 
                    frame, 
                    config.confidence
                )
                
                latency_ms = (time.time() - start_inference) * 1000.0
                current_time = time.time()
                
                # Unify execution list by virtualizing legacy configs if no zones are specified
                zones_to_run = config.roi_zones
                if not zones_to_run and config.roi_points:
                    zones_to_run = [
                        ROIZoneConfig(
                            id="default_zone",
                            name="Área Restrita",
                            type=config.analytic_type or "forbidden_zone",
                            points=config.roi_points,
                            enabled=True,
                            classes=config.classes or ["person"],
                            threshold=15.0,
                            crowdLimit=5,
                            absenceTimeout=15.0
                        )
                    ]

                alert_active = False
                triggered_alerts = []
                alert_zones = []
                consolidated_detections = {}

                # Initialize consolidated detections with background objects
                for det in detections:
                    track_id = det["track_id"]
                    if track_id != -1:
                        consolidated_detections[track_id] = {
                            "box": det["box"],
                            "class": det["class"],
                            "track_id": track_id,
                            "confidence": det["confidence"],
                            "inside_roi": False,
                            "is_violating": False,
                            "duration": 0.0
                        }

                # Process detections on each active zone
                for zone in zones_to_run:
                    if not zone.enabled:
                        continue
                    
                    # Validate schedule if configured
                    if zone.scheduleDays and zone.scheduleStart and zone.scheduleEnd:
                        import datetime
                        now = datetime.datetime.now()
                        # Map Portuguese short weekday names to English format
                        day_map = {
                            'seg': 'mon', 'ter': 'tue', 'qua': 'wed', 'qui': 'thu',
                            'sex': 'fri', 'sab': 'sat', 'dom': 'sun'
                        }
                        eng_days = [day_map.get(d.lower(), d.lower()) for d in zone.scheduleDays]
                        current_day = now.strftime('%a').lower() # 'mon', 'tue', etc.
                        
                        if current_day not in eng_days:
                            continue
                            
                        # Validate daily time range (including overnight schedules)
                        time_str = now.strftime('%H:%M')
                        start_t = zone.scheduleStart
                        end_t = zone.scheduleEnd
                        
                        if start_t <= end_t:
                            if not (start_t <= time_str <= end_t):
                                continue
                        else: # Overnight schedule (e.g. 22:00 to 06:00)
                            if not (time_str >= start_t or time_str <= end_t):
                                continue
                    
                    zone_id = zone.id
                    
                    # Instantiate zone processors and states on demand
                    if zone_id not in zone_analytics_state:
                        zone_analytics_state[zone_id] = {
                            "roi_processor": ROIProcessor([p.model_dump() for p in zone.points]),
                            "forbidden_zone": ForbiddenZoneAnalytic(threshold_seconds=zone.threshold or 15.0, buffer_seconds=config.buffer),
                            "crowd": CrowdAnalytic(threshold_seconds=zone.threshold or 10.0, buffer_seconds=config.buffer),
                            "watchdog": WatchdogAnalytic(absence_timeout=zone.absenceTimeout or 15.0)
                        }
                    else:
                        # Dynamic points hot-sync
                        zone_analytics_state[zone_id]["roi_processor"] = ROIProcessor([p.model_dump() for p in zone.points])

                    z_settings = {
                        "threshold": zone.threshold or 15.0,
                        "buffer": config.buffer,
                        "classes": zone.classes or ["person"],
                        "roi_name": zone.name,
                        "camera_id": config.camera_id,
                        "crowd_limit": zone.crowdLimit or 5,
                        "absence_timeout": zone.absenceTimeout or 15.0
                    }
                    
                    z_processor = zone_analytics_state[zone_id]["roi_processor"]
                    z_type = zone.type
                    
                    if z_type == "crowd":
                        z_alert_active, z_formatted, z_triggered = zone_analytics_state[zone_id]["crowd"].process(
                            detections, z_processor, z_settings, current_time
                        )
                    elif z_type == "watchdog":
                        z_alert_active, z_formatted, z_triggered = zone_analytics_state[zone_id]["watchdog"].process(
                            detections, z_processor, z_settings, current_time
                        )
                    else: # Default: forbidden_zone
                        z_alert_active, z_formatted, z_triggered = zone_analytics_state[zone_id]["forbidden_zone"].process(
                            detections, z_processor, z_settings, current_time
                        )

                    if z_alert_active:
                        alert_active = True
                        alert_zones.append(zone_id)
                        
                    triggered_alerts.extend(z_triggered)

                    # Merge results of this zone
                    for z_det in z_formatted:
                        t_id = z_det["track_id"]
                        if t_id == -1:
                            continue
                            
                        if t_id not in consolidated_detections:
                            consolidated_detections[t_id] = {
                                "box": z_det["box"],
                                "class": z_det["class"],
                                "track_id": t_id,
                                "confidence": z_det["confidence"],
                                "inside_roi": False,
                                "is_violating": False,
                                "duration": 0.0
                            }

                        consolidated_detections[t_id]["inside_roi"] = consolidated_detections[t_id]["inside_roi"] or z_det["inside_roi"]
                        
                        # Decide if this detection violates this zone specifically
                        is_det_violating = False
                        if z_type == "watchdog":
                            is_det_violating = z_alert_active
                        else:
                            is_det_violating = z_det["inside_roi"] and z_det.get("duration", 0.0) >= (zone.threshold or 15.0)

                        consolidated_detections[t_id]["is_violating"] = consolidated_detections[t_id]["is_violating"] or is_det_violating
                        consolidated_detections[t_id]["duration"] = max(consolidated_detections[t_id]["duration"], z_det.get("duration", 0.0))

                # Fire snapshot events
                for alert_meta in triggered_alerts:
                    asyncio.create_task(
                        send_alert_to_gateway(
                            alert_meta["cameraId"],
                            alert_meta["roiName"],
                            frame,
                            alert_meta["confidence"],
                            alert_meta["type"],
                            alert_meta["detectedObject"]
                        )
                    )

                # Calculate processing FPS
                fps_counter += 1
                now = time.time()
                elapsed = now - fps_start_time
                if elapsed >= 1.0:
                    calculated_fps = fps_counter / elapsed
                    fps_counter = 0
                    fps_start_time = now

                # Return detection payloads to Gateway
                response = {
                    "detections": list(consolidated_detections.values()),
                    "alert_triggered": alert_active,
                    "alert_zones": alert_zones,
                    "latency_ms": round(latency_ms, 1),
                    "fps": round(calculated_fps, 1)
                }
                
                await websocket.send_text(json.dumps(response))

    except WebSocketDisconnect:
        logger.info("Gateway disconnected from YOLOE Worker.")
    except Exception as e:
        logger.error(f"Error in WebSocket processing loop: {e}")
    finally:
        try:
            await websocket.close()
        except:
            pass

async def send_alert_to_gateway(camera_id: str, roi_name: str, frame, confidence: float, alert_type: str = "phone_usage", detected_object: str = "Pessoa ao Telefone"):
    """
    Send an HTTP POST alert event with a base64 encoded snapshot to the Gateway.
    """
    logger.info(f"Sending {alert_type} violation alert to Gateway for camera {camera_id}")
    
    # Encode frame to JPEG
    success, encoded_img = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
    if not success:
        logger.error("Failed to encode frame for alert snapshot.")
        return
        
    import base64
    base64_snapshot = base64.b64encode(encoded_img).decode("utf-8")
    
    alert_url = f"{GATEWAY_URL}/api/alerts"
    payload = {
        "cameraId": camera_id,
        "type": alert_type,
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
        "snapshot": base64_snapshot,
        "detectedObject": detected_object,
        "confidence": confidence,
        "roiName": roi_name
    }
    
    try:
        async with httpx.AsyncClient() as client:
            response = await client.post(alert_url, json=payload, timeout=10.0)
            if response.status_code == 200:
                logger.info("Alert posted successfully to Gateway.")
            else:
                logger.error(f"Gateway alert endpoint returned status {response.status_code}.")
    except Exception as e:
        logger.error(f"Failed to post alert event to Gateway: {e}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("yoloe_worker:app", host="0.0.0.0", port=8001, reload=False)
