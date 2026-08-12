# YOLOE Phone Usage Detection & ROI Violation Analytic Profile

## Overview
This analytic module uses the state-of-the-art open-vocabulary model **YOLOE** to track people and detect cellphone usage inside a customized polygon Region of Interest (ROI). When a person is detected holding/using a cellphone inside the ROI for longer than a specified duration threshold (e.g., 15 seconds), a security violation alert is triggered.

---

## Required Libraries & Dependencies
The analytic worker runs in Python 3.9+ and requires the following dependencies:
- **`ultralytics`** (>= 8.1.0): Loading the YOLOE neural network and running object detection and tracking.
- **`shapely`** (>= 2.0.0): Polygon intersection and point-containment geometry math.
- **`fastapi` & `uvicorn`** (>= 0.110.0): Running the standalone WebSocket worker server.
- **`websockets`** (>= 12.0): Establishing server connections.
- **`opencv-python`** (>= 4.9.0): Decoding JPEG byte streams and processing image frames.
- **`numpy`** (>= 1.24.0): Matrix and array manipulation of image frames.
- **`httpx`** (>= 0.25.0): Posting alert notifications back to the central gateway API.

---

## Detection Mechanism
The analytic combines deep learning object detection, tracking, and geometric math:
1. **Object Tracking**: The YOLOE model is loaded with open-vocabulary classes set to `["person", "cell phone"]`. The frame is processed using the `ByteTrack` tracking algorithm, assigning unique `track_id` values to tracked people across frames.
2. **ROI Containment**: The ROI polygon defined by coordinates is built into a Shapely `Polygon`. The tracker checks if the feet (represented by the bottom-center point of the person's bounding box: `x = (x_min+x_max)/2`, `y = y_max`) lie within the polygon.
3. **Cellphone Overlap Check**: For each person inside the ROI, the detector checks for any detected `"cell phone"` bounding boxes. If a cell phone overlaps with the **upper 60%** of the person's bounding box (covering the arms, chest, shoulders, and head), it calculates the intersection area:
   $$\text{overlap\_ratio} = \frac{\text{Area}(\text{Intersection}(P_{\text{upper}}, C))}{\text{Area}(C)}$$
   If $\text{overlap\_ratio} \ge 0.3$ (30%), the person is flagged as using a phone.
4. **Violation Duration Tracking**: If a tracked person is inside the ROI and using a phone, a timer accumulates their violation duration. A **2-second flicker buffer** is active: if the detection dropouts or tracking IDs flicker for less than 2 seconds, the timer is NOT reset. If the violation exceeds the set limit (e.g. 15s), the alert is triggered and a snapshot JPEG is posted to the Gateway.

---

## Communication Endpoints

### 1. Input Endpoints (WebSocket Stream Feed)
The worker runs a WebSocket server at:
`ws://localhost:8001/ws/process`

#### Connection Initialization Payload (JSON text message)
Sent as the first message upon connection to configure parameters:
```json
{
  "camera_id": "cam-1",
  "roi_name": "Zona Guarita",
  "roi_points": [
    { "x": 0.1, "y": 0.2 },
    { "x": 0.6, "y": 0.2 },
    { "x": 0.6, "y": 0.8 },
    { "x": 0.1, "y": 0.8 }
  ],
  "threshold": 15.0,
  "buffer": 2.0,
  "confidence": 0.25,
  "overlap_threshold": 0.3
}
```

#### Hot-Reload Parameter Update (JSON text message)
Sent on the active socket connection to update parameters dynamically on the fly without stream interruption (same schema as above).

#### Streaming Video Frames (Binary bytes message)
Subsequent messages sent to the socket are raw binary JPEG frames (recommended resolution `640x360` at `10 FPS`).

---

### 2. Output Endpoints (WebSocket Results Feed)
For every processed frame, the worker responds on the same connection with a JSON text payload:

```json
{
  "detections": [
    {
      "box": [0.12, 0.25, 0.22, 0.75],
      "class": "person",
      "track_id": 4,
      "confidence": 0.88,
      "using_phone": true,
      "inside_roi": true,
      "duration": 5.42
    },
    {
      "box": [0.18, 0.44, 0.21, 0.51],
      "class": "cell phone",
      "track_id": 9,
      "confidence": 0.72,
      "using_phone": false,
      "inside_roi": False,
      "duration": 0.0
    }
  ],
  "alert_triggered": false,
  "latency_ms": 12.5,
  "fps": 10.0
}
```
*Note: Coordinates in the `box` list are normalized (0.0 to 1.0) as `[x_min, y_min, x_max, y_max]`.*
