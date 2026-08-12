import os
import logging
import time
from typing import List, Dict, Tuple, Any

try:
    from ultralytics import YOLOE as YOLOModel
except ImportError:
    try:
        from ultralytics import YOLO as YOLOModel
    except ImportError as e:
        YOLOModel = None

logger = logging.getLogger("cv-engine")

class YOLOEDetector:
    def __init__(self, model_path: str = "models/yoloe-26s-seg.pt", conf_threshold: float = 0.25):
        """
        Wrapper for the YOLOE model using Ultralytics.
        :param model_path: Path to the YOLOE .pt weights file.
        :param conf_threshold: Default confidence threshold for detections.
        """
        self.model_path = model_path
        self.conf_threshold = conf_threshold
        self.model = None
        
        if YOLOModel is None:
            logger.error("Ultralytics is not installed. YOLOEDetector cannot be initialized.")
            return

        # 1. Determine device (CUDA with automatic CPU fallback)
        import torch
        if torch.cuda.is_available():
            self.device = "cuda"
            logger.info("NVIDIA GPU detected. Running YOLOE on CUDA.")
        else:
            self.device = "cpu"
            logger.warning("CUDA is not available. Falling back to CPU. Performance may be degraded.")

        # 2. Check and load the model weights
        if not os.path.exists(model_path):
            logger.warning(f"Weights file not found at {model_path}. Weights must be downloaded first.")
            # We don't download here to keep it non-blocking, the worker or bootstrap script will handle downloading.
            return
            
        try:
            self.model = YOLOModel(model_path)
            # Set open-vocabulary classes once to cache embeddings
            self.model.set_classes(["person", "cell phone", "computer mouse"])
            logger.info(f"YOLOE model loaded successfully from {model_path} on {self.device}.")
        except Exception as e:
            logger.error(f"Error loading YOLOE model: {e}")

    def is_loaded(self) -> bool:
        return self.model is not None

    def set_classes(self, classes: List[str]):
        """Dynamically update open-vocabulary classes list."""
        if self.model is not None:
            try:
                self.model.set_classes(classes)
                logger.info(f"YOLOE open-vocabulary classes updated dynamically to: {classes}")
            except Exception as e:
                logger.error(f"Failed to update YOLOE classes: {e}")

    def detect_and_track(self, frame, conf_threshold: float = None) -> List[Dict[str, Any]]:
        """
        Run object detection and tracking on a single frame.
        :param frame: OpenCV image frame (numpy array).
        :param conf_threshold: Custom confidence threshold to apply.
        :return: List of detections containing:
                 [ { "box": [x1, y1, x2, y2], "class": str, "track_id": int, "confidence": float } ]
        """
        if not self.is_loaded():
            logger.error("Detector is not loaded. Cannot perform inference.")
            return []

        conf = conf_threshold if conf_threshold is not None else self.conf_threshold
        
        # Run tracking using ByteTrack. We track both "person" and "cell phone".
        # We use persist=True to maintain tracking IDs across frames.
        try:
            results = self.model.track(
                source=frame,
                device=self.device,
                conf=conf,
                persist=True,
                tracker="bytetrack.yaml",
                verbose=False
            )
        except Exception as e:
            logger.error(f"Inference error: {e}")
            return []

        if not results or len(results) == 0:
            return []

        result = results[0]
        boxes = result.boxes
        
        detections = []
        if boxes is not None:
            # We need coordinates, track_ids, class_ids, and confidences
            xyxys = boxes.xyxyn.cpu().numpy()  # Normalized coordinates (0-1)
            confidences = boxes.conf.cpu().numpy()
            
            # Extract tracking IDs. Bytetrack may not assign track_id to all frames (e.g. initial frames or low conf).
            track_ids = boxes.id.cpu().numpy().astype(int) if boxes.id is not None else None
            
            # Map class indices back to set_classes strings ("person", "cell phone")
            # YOLO-World / YOLOE sets classes so indices 0: person, 1: cell phone
            class_indices = boxes.cls.cpu().numpy().astype(int)
            class_names = result.names
            
            for i in range(len(xyxys)):
                box_coords = xyxys[i].tolist() # [x_min, y_min, x_max, y_max]
                c_idx = class_indices[i]
                c_name = class_names[c_idx] if c_idx in class_names else "unknown"
                track_id = int(track_ids[i]) if track_ids is not None and i < len(track_ids) else -1
                
                detections.append({
                    "box": box_coords,
                    "class": c_name,
                    "track_id": track_id,
                    "confidence": float(confidences[i])
                })
                
        return detections

    @staticmethod
    def check_phone_overlap(person_box: List[float], phone_box: List[float], overlap_threshold: float = 0.3) -> bool:
        """
        Check if a cell phone overlaps with the upper 60% of the person's bounding box.
        :param person_box: [x_min, y_min, x_max, y_max] normalized coordinates.
        :param phone_box: [x_min, y_min, x_max, y_max] normalized coordinates.
        :param overlap_threshold: Ratio of phone box inside person's upper body to classify as usage.
        :return: True if phone overlaps upper body of person, False otherwise.
        """
        px1, py1, px2, py2 = person_box
        cx1, cy1, cx2, cy2 = phone_box
        
        # Calculate person upper body box (top 90% height of bounding box, including lap/hands)
        p_height = py2 - py1
        upper_py2 = py1 + p_height * 0.9
        
        # Compute intersection between cell phone and person's upper body
        ix1 = max(px1, cx1)
        iy1 = max(py1, cy1)
        ix2 = min(px2, cx2)
        iy2 = min(upper_py2, cy2)
        
        if ix2 > ix1 and iy2 > iy1:
            intersection_area = (ix2 - ix1) * (iy2 - iy1)
            phone_area = (cx2 - cx1) * (cy2 - cy1)
            
            if phone_area > 0:
                overlap_ratio = intersection_area / phone_area
                return overlap_ratio >= overlap_threshold
                
        return False
