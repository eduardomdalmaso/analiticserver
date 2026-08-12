import time
from typing import List, Dict, Any, Tuple
from .base import BaseAnalytic
from tracker import ViolationTracker

class ForbiddenZoneAnalytic(BaseAnalytic):
    def __init__(self, threshold_seconds: float = 15.0, buffer_seconds: float = 2.0):
        super().__init__()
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
        Process forbidden zone intrusion.
        Returns: (alert_active, formatted_detections, triggered_alerts)
        """
        threshold = settings.get("threshold", 15.0)
        buffer = settings.get("buffer", 2.0)
        target_classes = settings.get("classes", ["person"])
        roi_name = settings.get("roi_name", "Área Restrita")
        camera_id = settings.get("camera_id", "cam")
        
        # Hot-reload thresholds
        self.tracker.update_thresholds(threshold_seconds=threshold, buffer_seconds=buffer)

        violating_tracks = set()
        all_tracked_ids = set()
        person_statuses = {}

        # Scan tracks for ROI containment
        for track in tracks:
            track_id = track["track_id"]
            if track_id == -1:
                continue

            all_tracked_ids.add(track_id)
            
            # Check if this object belongs to our target classes
            is_target = track["class"] in target_classes
            
            # Check ROI containment
            inside = False
            if roi_processor:
                inside = roi_processor.is_inside(track["box"], method="bottom_center")

            person_statuses[track_id] = {
                "inside_roi": inside,
                "track": track
            }

            if is_target and inside:
                violating_tracks.add(track_id)

        # Update violation durations
        tracker_results = self.tracker.update(
            violating_tracks, 
            all_tracked_ids, 
            current_time=current_time
        )

        formatted_detections = []
        triggered_alerts = []
        alert_active = False

        for track_id, status in person_statuses.items():
            track = status["track"]
            duration = 0.0
            triggered = False

            if track_id in tracker_results:
                duration = tracker_results[track_id]["duration"]
                triggered = tracker_results[track_id]["alert_triggered"]
                
                if triggered:
                    alert_active = True
                
                # Check if it was just triggered to generate a snapshot event
                if tracker_results[track_id]["alert_just_triggered"]:
                    triggered_alerts.append({
                        "cameraId": camera_id,
                        "type": "forbidden_zone",
                        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(current_time)),
                        "detectedObject": f"{track['class'].capitalize()} em Área Restrita",
                        "confidence": track["confidence"],
                        "roiName": roi_name
                    })

            formatted_detections.append({
                "box": track["box"],
                "class": track["class"],
                "track_id": track_id,
                "confidence": track["confidence"],
                "using_phone": False,
                "inside_roi": status["inside_roi"],
                "duration": duration
            })

        return alert_active, formatted_detections, triggered_alerts
