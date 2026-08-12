import logging
from typing import List, Dict, Tuple
from shapely.geometry import Polygon, Point, box

logger = logging.getLogger("cv-engine")

class ROIProcessor:
    def __init__(self, points: List[Dict[str, float]]):
        """
        Initialize ROI polygon processor.
        :param points: List of dicts with 'x' and 'y' normalized coordinates (0.0 to 1.0).
                       Example: [{"x": 0.1, "y": 0.2}, {"x": 0.5, "y": 0.2}, ...]
        """
        self.points = [(pt['x'], pt['y']) for pt in points]
        self.polygon = None
        
        if len(self.points) >= 3:
            try:
                self.polygon = Polygon(self.points)
            except Exception as e:
                logger.error(f"Failed to create Shapely Polygon from points {self.points}: {e}")
        else:
            logger.warning(f"Insufficient points to build a polygon: {self.points}. Minimum is 3.")

    def is_inside(self, bbox: Tuple[float, float, float, float], method: str = "bottom_center") -> bool:
        """
        Check if the bounding box is inside/intersecting the ROI polygon.
        :param bbox: Normalized coordinates (x_min, y_min, x_max, y_max).
        :param method: 'bottom_center' (checks if feet are inside), 'center' (checks center point), 
                       or 'intersects' (checks if box intersects polygon).
        :return: True if inside the ROI, False otherwise.
        """
        if not self.polygon:
            return False
            
        x_min, y_min, x_max, y_max = bbox
        
        if method == "bottom_center":
            # Bottom-center represents the feet of the person on the floor
            px = (x_min + x_max) / 2.0
            py = y_max
            point = Point(px, py)
            return self.polygon.contains(point)
            
        elif method == "center":
            px = (x_min + x_max) / 2.0
            py = (y_min + y_max) / 2.0
            point = Point(px, py)
            return self.polygon.contains(point)
            
        elif method == "intersects":
            bbox_poly = box(x_min, y_min, x_max, y_max)
            return self.polygon.intersects(bbox_poly)
            
        else:
            logger.warning(f"Unknown ROI check method: {method}. Defaulting to bottom_center.")
            # Default fallback
            return self.polygon.contains(Point((x_min + x_max) / 2.0, y_max))
