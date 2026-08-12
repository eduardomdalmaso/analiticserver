import React, { useState, useEffect, useRef } from 'react';
import { 
  Maximize2, 
  Minimize2,
  ShieldAlert, 
  AlertTriangle,
  Brain
} from 'lucide-react';
import type { Camera } from '../types/camera';
import { useWebRTCPlayer } from '../hooks/useWebRTCPlayer';
import { useCameraWebSocket } from '../hooks/useCameraWebSocket';

interface CameraCardProps {
  camera: Camera;
}

export const CameraCard: React.FC<CameraCardProps> = ({ camera }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Local Fullscreen & Overlay Visibility States
  const [isMaximized, setIsMaximized] = useState(false);
  const [showBboxes, setShowBboxes] = useState(true); // Default to true so they see bounding boxes initially

  // Retrieve parameters from database configuration
  const confidenceThreshold = camera.confidence || 0.25;
  const flickerBuffer = camera.buffer || 2.0;

  const [resolution] = useState(camera.resolution || 'Sub-stream (360p)');

  // 1. Connect to MediaMTX WebRTC Stream (WHEP) - Always active for seamless loading
  const { stream, codecError, loading: webrtcLoading } = useWebRTCPlayer(
    camera.streamUrl, 
    true
  );

  // Bind WebRTC stream to hidden video element
  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.srcObject = stream;
      if (stream) {
        video.play().catch(err => {
          console.warn("Auto-play was blocked or failed:", err);
        });
      }
    }
  }, [stream]);

  // 2. Connect to API Gateway WebSocket - Runs YOLOE validation in the background continuously
  const { 
    detections, 
    alertTriggered, 
    alertZones,
    latencyMs, 
    fps, 
    connectionState 
  } = useCameraWebSocket({
    cameraId: camera.id,
    enabled: true, // Always running to detect violations and raise alert cards
    roiZones: camera.rois || [],
    confidenceThreshold,
    flickerBuffer,
    videoRef
  });

  // 3. Render Canvas video and bounding boxes loop (Local Render)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;

    const render = () => {
      const video = videoRef.current;
      const width = canvas.width = resolution.includes('Sub-stream') ? 640 : 1280;
      const height = canvas.height = resolution.includes('Sub-stream') ? 360 : 720;

      // Draw active video track or static loading/offline screen
      if (video && video.readyState >= 2 && stream) {
        ctx.drawImage(video, 0, 0, width, height);
      } else {
        const grad = ctx.createLinearGradient(0, 0, width, height);
        grad.addColorStop(0, '#0d111d');
        grad.addColorStop(1, '#070a13');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
        
        ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        
        if (webrtcLoading) {
          ctx.fillText("Conectando fluxo de vídeo WebRTC...", width / 2, height / 2);
        } else {
          ctx.fillText("Carregando feed de vídeo...", width / 2, height / 2);
        }
      }

      // Draw all ROI Zones (Subtle color when calm, blinking red during active alert for that specific zone)
      if (camera.rois && camera.rois.length > 0) {
        camera.rois.forEach(roi => {
          if (!roi.enabled || roi.points.length < 3) return;
          
          ctx.beginPath();
          roi.points.forEach((pt, idx) => {
            const px = pt.x * width;
            const py = pt.y * height;
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.closePath();
  
          const isZoneViolating = alertZones?.includes(roi.id);
          ctx.fillStyle = isZoneViolating ? 'rgba(239, 68, 68, 0.15)' : 'rgba(59, 130, 246, 0.06)';
          ctx.fill();
          ctx.strokeStyle = isZoneViolating ? '#ef4444' : roi.color || '#3b82f6';
          ctx.lineWidth = isZoneViolating ? 2.5 : 1.5;
          ctx.stroke();
  
          const firstPt = roi.points[0];
          ctx.fillStyle = isZoneViolating ? '#ef4444' : roi.color || '#3b82f6';
          
          const typeLabel = roi.type === 'crowd' ? 'Multidão' : (roi.type === 'watchdog' ? 'Cão de Guarda' : 'Invasão');
          const label = `${roi.name} (${typeLabel})`;
          ctx.font = 'bold 9px sans-serif';
          const textW = ctx.measureText(label).width;
          
          ctx.fillRect(firstPt.x * width, firstPt.y * height - 16, textW + 8, 16);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(label, firstPt.x * width + 4, firstPt.y * height - 4);
        });
      }

      // Draw real-time YOLOE bounding boxes (Only if toggled active by operator)
      if (showBboxes && connectionState === 'connected') {
        detections.forEach(det => {
          const [x1_n, y1_n, x2_n, y2_n] = det.box;
          const x1 = x1_n * width;
          const y1 = y1_n * height;
          const x2 = x2_n * width;
          const y2 = y2_n * height;
          const boxW = x2 - x1;
          const boxH = y2 - y1;
  
          const isViolating = det.is_violating;
          const color = isViolating ? '#ef4444' : (det.inside_roi ? '#f59e0b' : '#10b981');
          
          ctx.strokeStyle = color;
          ctx.lineWidth = isViolating ? 2.5 : 1.5;
          ctx.strokeRect(x1, y1, boxW, boxH);
  
          ctx.fillStyle = color;
          const classLabel = det.class === 'person' ? 'Pessoa' : 
                             det.class === 'car' ? 'Carro' : 
                             det.class === 'motorcycle' ? 'Moto' : 
                             det.class === 'truck' ? 'Caminhão' : 
                             det.class === 'bus' ? 'Ônibus' : 
                             det.class === 'dog' ? 'Cachorro' : 
                             det.class === 'cat' ? 'Gato' : 
                             det.class === 'bird' ? 'Pássaro' : det.class;
          const durationLabel = det.duration > 0 ? ` (${det.duration.toFixed(1)}s)` : '';
          const labelText = `${classLabel} #${det.track_id}${durationLabel}`;
          
          ctx.font = 'bold 9px sans-serif';
          const textWidth = ctx.measureText(labelText).width;
          ctx.fillRect(x1, y1 - 15, textWidth + 8, 15);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(labelText, x1 + 4, y1 - 4);
        });
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [resolution, detections, alertTriggered, showBboxes, connectionState, stream, webrtcLoading, camera.rois]);

  // Adjust card classes depending on local fullscreen toggle
  const wrapperClass = isMaximized
    ? "fixed inset-4 md:inset-8 z-50 bg-[#090a0f] border border-slate-800 rounded-3xl flex flex-col shadow-2xl overflow-hidden"
    : "group relative rounded-2xl overflow-hidden glass-card border border-slate-800/80 hover:border-blue-500/30 transition-all flex flex-col h-full shadow-lg";

  return (
    <>
      {/* Background blur backdrop under maximized card */}
      {isMaximized && (
        <div 
          onClick={() => setIsMaximized(false)} 
          className="fixed inset-0 bg-black/85 backdrop-blur-md z-45 cursor-zoom-out"
        />
      )}

      <div className={wrapperClass}>
        {/* Hidden Video element loading the WebRTC stream */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="absolute w-px h-px opacity-0 pointer-events-none"
        />

        {/* Top Header Overlay Bar */}
        <div className="p-3 bg-slate-950/80 backdrop-blur-md flex items-center justify-between border-b border-slate-800/60 z-10">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${stream ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
              <span className="font-semibold text-xs text-slate-100 truncate">{camera.name}</span>
            </div>
            
            <div className="flex items-center gap-1.5 mt-0.5 text-[9px] font-mono text-slate-400">
              <span>Sinal: </span>
              <span className={stream ? "text-emerald-400" : "text-red-500"}>
                {stream ? "WebRTC Ativo" : "Sem Sinal"}
              </span>
              <span className="text-slate-600">|</span>
              <span>Analítico: </span>
              <span className={connectionState === 'connected' ? "text-blue-400" : "text-slate-500"}>
                {connectionState === 'connected' ? `YOLOE (${latencyMs}ms / ${fps} FPS)` : "YOLOE Inativo"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Brain button toggles bounding box visibility */}
            <button
              onClick={() => setShowBboxes(!showBboxes)}
              className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                showBboxes
                  ? 'bg-blue-600/20 border-blue-500/30 text-blue-400 hover:bg-blue-600/30 hover:text-blue-300'
                  : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-400 hover:bg-slate-800'
              }`}
              title={showBboxes ? "Ocultar Detecção" : "Exibir Detecção"}
            >
              <Brain className="w-3.5 h-3.5" />
            </button>

            {/* Local Expand Toggle (Maximize/Minimize) */}
            <button
              onClick={() => setIsMaximized(!isMaximized)}
              className="p-1.5 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg border border-slate-800 transition-colors cursor-pointer"
              title={isMaximized ? "Sair da Tela Cheia" : "Expandir Tela Cheia"}
            >
              {isMaximized ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Main Canvas Video Area */}
        <div className="relative flex-1 bg-black min-h-[180px] sm:min-h-[220px] flex items-center justify-center overflow-hidden">
          <canvas
            ref={canvasRef}
            className="w-full h-full object-cover"
          />

          {/* H.265/HEVC Codec Unsupported Browser Warning Overlay */}
          {codecError && (
            <div className="absolute inset-0 bg-red-950/95 backdrop-blur-md p-4 flex flex-col items-center justify-center text-center z-20 border border-red-800/40">
              <AlertTriangle className="w-10 h-10 text-red-500 mb-2 animate-bounce" />
              <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-1">Vídeo H.265 Incompatível</h4>
              <p className="text-[10px] text-slate-300 max-w-[240px] leading-relaxed">
                Este navegador não suporta decodificação HEVC/H.265 por hardware. 
                Configure a câmera para encoding **H.264** no MediaMTX ou ative a aceleração NVIDIA NVENC.
              </p>
              <button
                onClick={() => setShowBboxes(false)}
                className="mt-3 px-3 py-1 bg-red-800 hover:bg-red-700 text-white text-[10px] font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Ocultar Canal
              </button>
            </div>
          )}

          {/* Global Triggered Alert Overlay - Show immediately when violation is active in background */}
          {alertTriggered && (
            <div className="absolute top-2 left-2 right-2 bg-red-600/95 border border-red-500 text-white p-2 rounded-xl text-[10px] font-bold flex items-center gap-2 animate-pulse z-15 shadow-md shadow-red-600/10">
              <ShieldAlert className="w-4 h-4 text-white" />
              <span>
                ALERTA: VIOLAÇÃO NAS ZONAS (
                {camera.rois
                  ?.filter(roi => alertZones?.includes(roi.id))
                  .map(roi => roi.name)
                  .join(', ') || 'ÁREA RESTRITA'}
                )
              </span>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
export default CameraCard;
