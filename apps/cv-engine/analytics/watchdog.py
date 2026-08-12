import time
from typing import List, Dict, Any, Tuple
from .base import BaseAnalytic

class WatchdogAnalytic(BaseAnalytic):
    def __init__(self, absence_timeout: float = 15.0):
        super().__init__()
        self.absence_timeout = absence_timeout
        self.last_seen_time = None
        self.watchdog_activated = False
        self.alert_triggered = False

    def process(
        self,
        tracks: List[Dict[str, Any]],
        roi_processor: Any,
        settings: Dict[str, Any],
        current_time: float
    ) -> Tuple[bool, List[Dict[str, Any]], List[Dict[str, Any]]]:
        """
        Process object absence watchdog checks.
        Returns: (alert_active, formatted_detections, triggered_alerts)
        """
        absence_timeout = settings.get("absence_timeout", 15.0)
        target_classes = settings.get("classes", ["person"])
        roi_name = settings.get("roi_name", "Área Restrita")
        camera_id = settings.get("camera_id", "cam")

        self.absence_timeout = absence_timeout

        formatted_detections = []
        triggered_alerts = []
        
        # Count target objects currently inside the ROI
        objects_inside = 0
        max_confidence = 0.0

        for track in tracks:
            track_id = track["track_id"]
            if track_id == -1:
                continue

            inside = False
            if roi_processor:
                inside = roi_processor.is_inside(track["box"], method="bottom_center")

            is_target = track["class"] in target_classes
            
            if is_target:
                formatted_detections.append({
                    "box": track["box"],
                    "class": track["class"],
                    "track_id": track_id,
                    "confidence": track["confidence"],
                    "using_phone": False,
                    "inside_roi": inside,
                    "duration": 0.0
                })
                if inside:
                    objects_inside += 1
                    max_confidence = max(max_confidence, track["confidence"])

        # Absence logic states:
        if objects_inside > 0:
            # Object is present inside the ROI.
            self.last_seen_time = current_time
            self.watchdog_activated = True
            self.alert_triggered = False
            absence_duration = 0.0
        else:
            # ROI is empty.
            if self.watchdog_activated:
                if self.last_seen_time is None:
                    self.last_seen_time = current_time
                
                absence_duration = current_time - self.last_seen_time
                
                if absence_duration >= self.absence_timeout:
                    if not self.alert_triggered:
                        self.alert_triggered = True
                        triggered_alerts.append({
                            "cameraId": camera_id,
                            "type": "watchdog",
                            "timestamp": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(current_time)),
                            "detectedObject": f"Ausência de Objeto ({', '.join(target_classes)})",
                            "confidence": max_confidence or 0.8,
                            "roiName": roi_name
                        })
            else:
                absence_duration = 0.0

        alert_active = self.alert_triggered

        # Attach absence duration helper metadata for overlay displays
        for det in formatted_detections:
            if det["class"] in target_classes:
                det["duration"] = round(absence_duration, 1)

        return alert_active, formatted_detections, triggered_alerts
