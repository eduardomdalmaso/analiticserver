import time
from typing import List, Dict, Any, Tuple
from .base import BaseAnalytic
from tracker import ViolationTracker

class CrowdAnalytic(BaseAnalytic):
    def __init__(self, threshold_seconds: float = 10.0, buffer_seconds: float = 2.0):
        super().__init__()
        # Use a single virtual track ID (0) to track the crowd duration trigger state
        self.tracker = ViolationTracker(
            threshold_seconds=threshold_seconds,
            buffer_seconds=buffer_seconds
        )

    def process(
        self,
        tracks: List[Dict[str, Any]],
        roi_processor: Any,
        settings: Dict[str, Any],
        current_time: float
    ) -> Tuple[bool, List[Dict[str, Any]], List[Dict[str, Any]]]:
        """
        Process crowd density checks inside the ROI.
        Returns: (alert_active, formatted_detections, triggered_alerts)
        """
        threshold = settings.get("threshold", 10.0)
        buffer = settings.get("buffer", 2.0)
        target_classes = settings.get("classes", ["person"])
        roi_name = settings.get("roi_name", "Área Restrita")
        camera_id = settings.get("camera_id", "cam")
        crowd_limit = settings.get("crowd_limit", 5)

        # Hot-reload thresholds
        self.tracker.update_thresholds(threshold_seconds=threshold, buffer_seconds=buffer)

        formatted_detections = []
        triggered_alerts = []
        
        # Count target objects inside the ROI
        crowd_count = 0
        max_confidence = 0.0

        for track in tracks:
            track_id = track["track_id"]
            if track_id == -1:
                continue

            inside = False
            if roi_processor:
                inside = roi_processor.is_inside(track["box"], method="bottom_center")

            is_target = track["class"] in target_classes
            
            if is_target and inside:
                crowd_count += 1
                max_confidence = max(max_confidence, track["confidence"])

            formatted_detections.append({
                "box": track["box"],
                "class": track["class"],
                "track_id": track_id,
                "confidence": track["confidence"],
                "using_phone": False,
                "inside_roi": inside,
                "duration": 0.0  # Crowd durations are tracked globally
            })

        # Run crowd threshold duration check
        is_violating = crowd_count >= crowd_limit
        violating_set = {0} if is_violating else set()
        all_set = {0}

        tracker_results = self.tracker.update(
            violating_set,
            all_set,
            current_time=current_time
        )

        alert_active = False
        if 0 in tracker_results:
            alert_active = tracker_results[0]["alert_triggered"]
            
            if tracker_results[0]["alert_just_triggered"]:
                triggered_alerts.append({
                    "cameraId": camera_id,
                    "type": "crowd",
                    "timestamp": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(current_time)),
                    "detectedObject": f"Multidão Detectada ({crowd_count} Objetos)",
                    "confidence": max_confidence or 0.8,
                    "roiName": roi_name
                })

        return alert_active, formatted_detections, triggered_alerts
