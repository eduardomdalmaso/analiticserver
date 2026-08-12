import { useEffect, useRef, useState } from 'react';
import type { ROIZone } from '../types/camera';

export interface Detection {
  box: [number, number, number, number]; // [x_min, y_min, x_max, y_max] normalized
  class: string;
  track_id: number;
  confidence: number;
  using_phone: boolean;
  inside_roi: boolean;
  duration: number;
  is_violating: boolean;
}

export type WSConnectionState = 'connecting' | 'connected' | 'offline' | 'error';

export interface UseCameraWebSocketProps {
  cameraId: string;
  enabled: boolean;
  roiZones: ROIZone[];
  confidenceThreshold: number; // 0.0 - 1.0
  flickerBuffer: number; // 0 - 10s
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

export interface UseCameraWebSocketResult {
  detections: Detection[];
  alertTriggered: boolean;
  alertZones: string[];
  latencyMs: number;
  fps: number;
  connectionState: WSConnectionState;
}

export function useCameraWebSocket({
  cameraId,
  enabled,
  roiZones,
  confidenceThreshold,
  flickerBuffer,
  videoRef
}: UseCameraWebSocketProps): UseCameraWebSocketResult {
  const [detections, setDetections] = useState<Detection[]>([]);
  const [alertTriggered, setAlertTriggered] = useState(false);
  const [alertZones, setAlertZones] = useState<string[]>([]);
  const [latencyMs, setLatencyMs] = useState(0.0);
  const [fps, setFps] = useState(0.0);
  const [connectionState, setConnectionState] = useState<WSConnectionState>('offline');

  const socketRef = useRef<WebSocket | null>(null);
  const captureIntervalRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Initialize offscreen canvas once
  if (!canvasRef.current) {
    canvasRef.current = document.createElement('canvas');
    canvasRef.current.width = 640;
    canvasRef.current.height = 360;
  }

  // Effect to manage WebSocket connection life
  useEffect(() => {
    if (!enabled || !cameraId) {
      setConnectionState('offline');
      setDetections([]);
      setAlertTriggered(false);
      setLatencyMs(0.0);
      setFps(0.0);
      return;
    }

    setConnectionState('connecting');
    const wsUrl = `ws://localhost:8765/ws/${cameraId}`;
    const ws = new WebSocket(wsUrl);
    socketRef.current = ws;

    ws.onopen = () => {
      setConnectionState('connected');
      console.log(`Connected to Gateway WebSocket for camera ${cameraId}`);
      
      // Send initial config payload immediately
      const initialConfig = {
        camera_id: cameraId,
        confidence: confidenceThreshold,
        buffer: flickerBuffer,
        overlap_threshold: 0.3,
        roi_zones: roiZones || []
      };
      ws.send(JSON.stringify(initialConfig));
    };

    ws.onmessage = (event) => {
      try {
        const response = JSON.parse(event.data);
        setDetections(response.detections || []);
        setAlertTriggered(response.alert_triggered || false);
        setAlertZones(response.alert_zones || []);
        setLatencyMs(response.latency_ms || 0.0);
        setFps(response.fps || 0.0);
      } catch (err) {
        console.error("Error parsing WebSocket message:", err);
      }
    };

    ws.onerror = () => {
      setConnectionState('error');
    };

    ws.onclose = () => {
      setConnectionState('offline');
      console.log(`WebSocket connection closed for camera ${cameraId}`);
    };

    return () => {
      ws.close();
      socketRef.current = null;
    };
  }, [cameraId, enabled]);

  // Effect to handle dynamic config updates (Hot Reload)
  useEffect(() => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const updatedConfig = {
        camera_id: cameraId,
        confidence: confidenceThreshold,
        buffer: flickerBuffer,
        overlap_threshold: 0.3,
        roi_zones: roiZones || []
      };
      ws.send(JSON.stringify(updatedConfig));
      console.log("Analytics config parameters hot-reloaded dynamically.");
    }
  }, [roiZones, confidenceThreshold, flickerBuffer, cameraId]);

  // Effect to capture and transmit frames at 10 FPS
  useEffect(() => {
    if (connectionState !== 'connected' || !enabled) {
      if (captureIntervalRef.current) {
        window.clearInterval(captureIntervalRef.current);
        captureIntervalRef.current = null;
      }
      return;
    }

    const captureAndSend = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const ws = socketRef.current;

      if (!video || !canvas || !ws || ws.readyState !== WebSocket.OPEN) {
        return;
      }

      // Check if video is loaded and actually playing
      if (video.paused || video.ended || video.readyState < 2) {
        return;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Draw the video frame to the offscreen canvas (downscale to 640x360 for performance optimization)
      ctx.drawImage(video, 0, 0, 640, 360);

      // Convert canvas to JPEG blob and stream
      canvas.toBlob(
        async (blob) => {
          if (!blob) return;
          try {
            const arrayBuffer = await blob.arrayBuffer();
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(arrayBuffer);
            }
          } catch (e) {
            console.error("Failed to read frame blob buffer:", e);
          }
        },
        'image/jpeg',
        0.8 // 80% compression quality
      );
    };

    // 10 FPS = 100ms interval
    captureIntervalRef.current = window.setInterval(captureAndSend, 100);

    return () => {
      if (captureIntervalRef.current) {
        window.clearInterval(captureIntervalRef.current);
        captureIntervalRef.current = null;
      }
    };
  }, [connectionState, enabled, videoRef]);

  return {
    detections,
    alertTriggered,
    alertZones,
    latencyMs,
    fps,
    connectionState
  };
}
