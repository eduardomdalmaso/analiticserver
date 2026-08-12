import logging
import time
from typing import Dict, Set, Any

logger = logging.getLogger("cv-engine")

class ViolationTracker:
    def __init__(self, threshold_seconds: float = 15.0, buffer_seconds: float = 2.0, cleanup_seconds: float = 10.0):
        """
        Stateful duration tracker for cellphone usage violations.
        :param threshold_seconds: Duration threshold in seconds to trigger an alert.
        :param buffer_seconds: Flicker buffer: how many seconds a violation can be missing before resetting the timer.
        :param cleanup_seconds: Inactivity period after which a completely missing track ID is purged.
        """
        self.threshold_seconds = threshold_seconds
        self.buffer_seconds = buffer_seconds
        self.cleanup_seconds = cleanup_seconds
        
        # Track states: { track_id: { ... } }
        self.tracks = {}

    def update_thresholds(self, threshold_seconds: float = None, buffer_seconds: float = None):
        """
        Hot-reload parameters in real-time.
        """
        if threshold_seconds is not None:
            self.threshold_seconds = threshold_seconds
            logger.info(f"Tracker threshold updated to {threshold_seconds}s")
        if buffer_seconds is not None:
            self.buffer_seconds = buffer_seconds
            logger.info(f"Tracker flicker buffer updated to {buffer_seconds}s")

    def update(self, violating_tracks: Set[int], all_tracked_ids: Set[int], current_time: float = None) -> Dict[int, Dict[str, Any]]:
        """
        Update tracking state for each track ID.
        :param violating_tracks: Set of track IDs currently violating the rule (inside ROI AND using phone).
        :param all_tracked_ids: Set of all track IDs currently detected on screen (used for purging).
        :param current_time: The current timestamp. If None, time.time() is used.
        :return: Dict mapping track_id to its current tracking stats:
                 { track_id: { "duration": float, "alert_triggered": bool, "alert_just_triggered": bool } }
        """
        if current_time is None:
            current_time = time.time()
            
        results = {}
        
        # 1. Update violating tracks
        for track_id in violating_tracks:
            if track_id not in self.tracks:
                # First time seeing this ID violate the rule
                self.tracks[track_id] = {
                    "first_violation_time": current_time,
                    "last_violation_time": current_time,
                    "accumulated_duration": 0.0,
                    "alert_triggered": False,
                    "last_seen_time": current_time
                }
                logger.debug(f"Track {track_id} started violating. Timer initialized.")
            else:
                track = self.tracks[track_id]
                gap = current_time - track["last_violation_time"]
                
                if gap <= self.buffer_seconds:
                    # Accumulate actual elapsed time since last violation
                    track["accumulated_duration"] += (current_time - track["last_violation_time"])
                else:
                    # Gap exceeded the buffer, reset timer
                    track["first_violation_time"] = current_time
                    track["accumulated_duration"] = 0.0
                    track["alert_triggered"] = False
                    logger.debug(f"Track {track_id} exceeded flicker buffer ({gap:.2f}s > {self.buffer_seconds}s). Timer reset.")
                
                track["last_violation_time"] = current_time
                track["last_seen_time"] = current_time
                
            # Check for alert trigger
            track = self.tracks[track_id]
            alert_just_triggered = False
            if track["accumulated_duration"] >= self.threshold_seconds:
                if not track["alert_triggered"]:
                    track["alert_triggered"] = True
                    alert_just_triggered = True
                    logger.info(f"ALERT! Track {track_id} cellphone violation exceeded threshold: {track['accumulated_duration']:.2f}s >= {self.threshold_seconds}s")
            
            results[track_id] = {
                "duration": round(track["accumulated_duration"], 2),
                "alert_triggered": track["alert_triggered"],
                "alert_just_triggered": alert_just_triggered
            }

        # 2. Update non-violating tracks that we are still tracking
        for track_id, track in list(self.tracks.items()):
            if track_id not in violating_tracks:
                # Update last seen if the object is still on screen (but not violating)
                if track_id in all_tracked_ids:
                    track["last_seen_time"] = current_time
                    
                gap = current_time - track["last_violation_time"]
                if gap > self.buffer_seconds:
                    # Reset duration if they stopped violating beyond the buffer
                    if track["accumulated_duration"] > 0:
                        track["accumulated_duration"] = 0.0
                        track["alert_triggered"] = False
                        logger.debug(f"Track {track_id} stopped violating. Timer reset after buffer.")
                
                # Check if the track has completely left the screen and exceeded cleanup time
                missing_time = current_time - track["last_seen_time"]
                if missing_time > self.cleanup_seconds:
                    # Purge from memory
                    del self.tracks[track_id]
                    logger.debug(f"Track {track_id} purged from memory due to inactivity.")
                    continue
                    
                # Still output their status (duration = 0)
                results[track_id] = {
                    "duration": round(track["accumulated_duration"], 2),
                    "alert_triggered": track["alert_triggered"],
                    "alert_just_triggered": False
                }
                
        return results
