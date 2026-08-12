import os
import sys
import logging

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s]: %(message)s")
logger = logging.getLogger("bootstrap")

def download_weights(target_dir: str = "models") -> bool:
    """
    Download YOLOE weights using Ultralytics' native downloading system.
    """
    os.makedirs(target_dir, exist_ok=True)
    target_path = os.path.join(target_dir, "yoloe-26s-seg.pt")
    
    if os.path.exists(target_path):
        logger.info(f"YOLOE weights file already exists at {target_path}")
        return True
        
    logger.info("Initializing Ultralytics YOLOE download helper...")
    try:
        # Import YOLO locally
        try:
            from ultralytics import YOLOE as YOLOModel
        except ImportError:
            from ultralytics import YOLO as YOLOModel
            
        logger.info(f"Triggering auto-download of 'yoloe-26s-seg.pt' to '{target_path}'...")
        # Passing target_path to YOLOModel triggers Ultralytics native CDN download to that exact location
        model = YOLOModel(target_path)
        
        if os.path.exists(target_path) and os.path.getsize(target_path) > 0:
            logger.info("YOLOE model weights bootstrapped successfully!")
            return True
        else:
            logger.error("Download completed but weights file size is empty.")
            return False
            
    except Exception as e:
        logger.error(f"Failed to bootstrap YOLOE weights via Ultralytics CDN: {e}")
        return False

if __name__ == "__main__":
    success = download_weights()
    if success:
        logger.info("Bootstrap complete. Environment ready.")
        sys.exit(0)
    else:
        logger.error("Bootstrap failed.")
        sys.exit(1)
