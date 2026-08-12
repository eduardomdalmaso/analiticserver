import sys
import time
import json
import logging
import asyncio
import argparse
import cv2
import numpy as np
import websockets

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s]: %(message)s")
logger = logging.getLogger("test-client")

# Define default configuration
DEFAULT_ROI = [
    {"x": 0.15, "y": 0.15},
    {"x": 0.85, "y": 0.15},
    {"x": 0.85, "y": 0.85},
    {"x": 0.15, "y": 0.85}
]

async def run_client(rtsp_url: str, gateway_ws_url: str, camera_id: str, threshold: float, confidence: float):
    logger.info(f"Opening video stream: {rtsp_url}")
    cap = cv2.VideoCapture(rtsp_url)
    
    if not cap.isOpened():
        logger.error(f"Failed to open video source: {rtsp_url}")
        return
        
    logger.info(f"Connecting to Gateway WebSocket: {gateway_ws_url}")
    try:
        async with websockets.connect(gateway_ws_url) as ws:
            logger.info("Connected to Gateway WebSocket. Sending initial configuration...")
            
            # Send initial configuration
            config = {
                "camera_id": camera_id,
                "roi_name": "Test ROI",
                "roi_points": DEFAULT_ROI,
                "threshold": threshold,
                "buffer": 2.0,
                "confidence": confidence,
                "overlap_threshold": 0.3,
                "analytics_type": "phone_usage"
            }
            await ws.send(json.dumps(config))
            
            logger.info("Configuration sent. Starting real-time stream loop. Press 'q' to quit.")
            
            frame_count = 0
            while cap.isOpened():
                ret, frame = cap.read()
                if not ret:
                    # Loop the video if it's a file
                    cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                    continue
                
                frame_count += 1
                # Throttle frame sending to about 10 FPS to optimize bandwidth
                if frame_count % 3 != 0:
                    cv2.imshow("YOLOE Phone Violation Monitor", frame)
                    if cv2.waitKey(1) & 0xFF == ord('q'):
                        break
                    continue
                
                height, width = frame.shape[:2]
                
                # Resize frame to 640x360 (optimized resolution)
                resized_frame = cv2.resize(frame, (640, 360))
                
                # Encode frame to JPEG
                success, encoded_img = cv2.imencode(".jpg", resized_frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
                if not success:
                    logger.warning("Failed to encode frame to JPEG.")
                    continue
                    
                # Send binary JPEG bytes
                try:
                    await ws.send(encoded_img.tobytes())
                    
                    # Receive JSON detection results
                    response_text = await ws.recv()
                    response = json.loads(response_text)
                except Exception as ws_err:
                    logger.error(f"WebSocket send/receive error: {ws_err}")
                    break

                # Draw ROI polygon on the original frame
                roi_pts = np.array([[int(pt["x"] * width), int(pt["y"] * height)] for pt in DEFAULT_ROI], np.int32)
                roi_pts = roi_pts.reshape((-1, 1, 2))
                cv2.polylines(frame, [roi_pts], isClosed=True, color=(0, 0, 255), thickness=2)
                cv2.putText(frame, "ROI Area Restrita", (roi_pts[0][0][0], roi_pts[0][0][1] - 10), 
                            cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 255), 2)

                # Parse and draw detections
                detections = response.get("detections", [])
                alert_active = response.get("alert_triggered", False)
                latency_ms = response.get("latency_ms", 0.0)
                fps = response.get("fps", 0.0)

                for det in detections:
                    box = det["box"] # Normalized [x_min, y_min, x_max, y_max]
                    x1 = int(box[0] * width)
                    y1 = int(box[1] * height)
                    x2 = int(box[2] * width)
                    y2 = int(box[3] * height)
                    
                    c_name = det["class"]
                    track_id = det["track_id"]
                    confidence_score = det["confidence"]
                    
                    if c_name == "person":
                        using_phone = det.get("using_phone", False)
                        inside_roi = det.get("inside_roi", False)
                        duration = det.get("duration", 0.0)
                        
                        # Determine drawing color
                        if inside_roi and using_phone:
                            # Red if violating
                            color = (0, 0, 255)
                            label = f"Person #{track_id} - Violating: {duration:.1f}s"
                        elif inside_roi:
                            # Orange if inside but normal
                            color = (0, 165, 255)
                            label = f"Person #{track_id} - Inside ROI"
                        else:
                            # Green if outside and normal
                            color = (0, 255, 0)
                            label = f"Person #{track_id}"
                            
                        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
                        cv2.putText(frame, label, (x1, y1 - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 2)
                        
                    elif c_name == "cell phone":
                        # Draw blue box for cell phone
                        cv2.rectangle(frame, (x1, y1), (x2, y2), (255, 0, 0), 1)
                        cv2.putText(frame, "Cell Phone", (x1, y1 - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 0, 0), 1)

                # Draw Global Alert Bar if active
                if alert_active:
                    cv2.rectangle(frame, (0, 0), (width, 40), (0, 0, 255), -1)
                    cv2.putText(frame, "VIOLACAO DE USO DE CELULAR DETECTADA!", (20, 28), 
                                cv2.FONT_HERSHEY_TRIPLEX, 0.7, (255, 255, 255), 2)

                # Draw latency / FPS metrics
                cv2.putText(frame, f"FPS: {fps:.1f} | Latency: {latency_ms:.1f}ms", (20, height - 20),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 255), 2)

                # Display frame
                cv2.imshow("YOLOE Phone Violation Monitor", frame)
                if cv2.waitKey(1) & 0xFF == ord('q'):
                    break
                    
    except Exception as e:
        logger.error(f"Connection failed or interrupted: {e}")
    finally:
        cap.release()
        cv2.destroyAllWindows()
        logger.info("Stream closed.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Test client for YOLOE Phone Violation WebSocket API.")
    parser.add_argument("--rtsp", type=str, default="rtsp://localhost:8555/cam-test", help="RTSP Camera URL source.")
    parser.add_argument("--gateway", type=str, default="ws://localhost:8765/ws/cam-test", help="API Gateway WebSocket endpoint.")
    parser.add_argument("--threshold", type=float, default=15.0, help="Violation duration threshold in seconds.")
    parser.add_argument("--confidence", type=float, default=0.25, help="Confidence threshold.")
    args = parser.parse_args()

    asyncio.run(run_client(args.rtsp, args.gateway, "cam-test", args.threshold, args.confidence))
