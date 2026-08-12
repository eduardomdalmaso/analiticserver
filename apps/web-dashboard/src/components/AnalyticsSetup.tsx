import React, { useState, useRef, useEffect } from 'react';
import { 
  Sliders, 
  Plus, 
  Trash2, 
  Edit2, 
  Undo2, 
  HelpCircle, 
  Video as VideoIcon, 
  X, 
  ShieldAlert,
  Users,
  UserMinus,
  MapPin,
  Camera as CameraIcon,
  Phone,
  Calendar,
  Clock
} from 'lucide-react';
import type { Camera, Point, ROIZone } from '../types/camera';
import { useWebRTCPlayer } from '../hooks/useWebRTCPlayer';

interface AnalyticsSetupProps {
  cameras: Camera[];
  onRefreshCameras: () => void;
}

const AVAILABLE_CLASSES = [
  { id: 'person', label: 'Pessoa' },
  { id: 'car', label: 'Carro' },
  { id: 'motorcycle', label: 'Moto' },
  { id: 'truck', label: 'Caminhão' },
  { id: 'bus', label: 'Ônibus' },
  { id: 'dog', label: 'Cachorro' },
  { id: 'cat', label: 'Gato' },
  { id: 'bird', label: 'Pássaro' }
];

const WEEKDAYS = [
  { id: 'seg', label: 'Seg' },
  { id: 'ter', label: 'Ter' },
  { id: 'qua', label: 'Qua' },
  { id: 'qui', label: 'Qui' },
  { id: 'sex', label: 'Sex' },
  { id: 'sab', label: 'Sáb' },
  { id: 'dom', label: 'Dom' }
];

type CategoryType = 'all' | 'forbidden_zone' | 'crowd' | 'watchdog' | 'phone_usage';

export const AnalyticsSetup: React.FC<AnalyticsSetupProps> = ({
  cameras,
  onRefreshCameras
}) => {
  // Main screen category tab
  const [activeCategory, setActiveCategory] = useState<CategoryType>('all');

  // Modal editor states
  const [showEditorModal, setShowEditorModal] = useState(false);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  
  // Zone form states
  const [roiName, setRoiName] = useState('Zona de Segurança');
  const [analyticType, setAnalyticType] = useState('forbidden_zone');
  const [selectedClasses, setSelectedClasses] = useState<string[]>(['person']);
  const [crowdLimit, setCrowdLimit] = useState(5);
  
  // Time units dynamic states for "Tolerância" input
  const [toleranceValue, setToleranceValue] = useState(15);
  const [toleranceUnit, setToleranceUnit] = useState<'s' | 'm' | 'h'>('s');

  // Schedule states (defaulting to 24 hours / all days)
  const [scheduleDays, setScheduleDays] = useState<string[]>(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom']);
  const [scheduleStart, setScheduleStart] = useState('00:00');
  const [scheduleEnd, setScheduleEnd] = useState('23:59');

  // Interactive drawing states
  const [points, setPoints] = useState<Point[]>([]);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [hoverPos, setHoverPos] = useState<Point | null>(null);
  const [hoveredCircleIdx, setHoveredCircleIdx] = useState<number | null>(null);
  const [regLoading, setRegLoading] = useState(false);

  const modalVideoRef = useRef<HTMLVideoElement | null>(null);

  // Compile a flat list of all zones across all cameras
  const allZones = cameras.flatMap(camera => 
    (camera.rois || []).map(roi => ({ camera, roi }))
  );

  // Filter zones based on active category tab
  const filteredZones = allZones.filter(item => {
    if (activeCategory === 'all') return true;
    return item.roi.type === activeCategory;
  });

  // Get active stream URL for the currently selected camera inside the drawing modal
  const configuringCamera = cameras.find(c => c.id === selectedCameraId) || null;
  const { stream } = useWebRTCPlayer(
    configuringCamera?.streamUrl || '',
    showEditorModal
  );

  // Bind WebRTC stream to modal video
  useEffect(() => {
    const video = modalVideoRef.current;
    if (video && stream) {
      video.srcObject = stream;
      video.play().catch(err => {
        console.warn("Auto-play blocked or failed inside modal:", err);
      });
    }
  }, [stream, showEditorModal]);

  // Convert raw seconds value into human readable unit (s, m, h)
  const loadToleranceInUnit = (seconds: number) => {
    let val = seconds || 15;
    let unit: 's' | 'm' | 'h' = 's';
    
    if (val >= 3600 && val % 3600 === 0) {
      val = val / 3600;
      unit = 'h';
    } else if (val >= 60 && val % 60 === 0) {
      val = val / 60;
      unit = 'm';
    }
    
    setToleranceValue(val);
    setToleranceUnit(unit);
  };

  // Convert user entered values into absolute seconds before backend persist
  const getAbsoluteSeconds = () => {
    let total = toleranceValue;
    if (toleranceUnit === 'm') total *= 60;
    if (toleranceUnit === 'h') total *= 3600;
    return total;
  };

  // Open editor for a brand new zone
  const handleCreateAnalyticClick = () => {
    if (cameras.length === 0) {
      alert("Por favor, cadastre pelo menos uma câmera antes de criar um analítico.");
      return;
    }
    setSelectedCameraId(cameras[0].id);
    setEditingZoneId(null);
    setRoiName('Nova Zona');
    
    // Set default analyticType based on the active category tab
    const initialType = activeCategory === 'all' ? 'forbidden_zone' : activeCategory;
    setAnalyticType(initialType);
    
    setSelectedClasses(['person']);
    setCrowdLimit(5);
    setToleranceValue(15);
    setToleranceUnit('s');
    setScheduleDays(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom']);
    setScheduleStart('00:00');
    setScheduleEnd('23:59');
    setPoints([]);
    setShowEditorModal(true);
  };

  // Open editor to modify an existing zone
  const handleEditZoneClick = (camera: Camera, roi: ROIZone) => {
    setSelectedCameraId(camera.id);
    setEditingZoneId(roi.id);
    setRoiName(roi.name);
    setAnalyticType(roi.type);
    setSelectedClasses(roi.classes || ['person']);
    setCrowdLimit(roi.crowdLimit || 5);
    
    // Select correct seconds property based on analytic type
    const seconds = roi.type === 'watchdog' ? (roi.absenceTimeout || 15) : (roi.threshold || 15);
    loadToleranceInUnit(seconds);

    setScheduleDays(roi.scheduleDays || ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom']);
    setScheduleStart(roi.scheduleStart || '00:00');
    setScheduleEnd(roi.scheduleEnd || '23:59');
    setPoints(roi.points);
    setShowEditorModal(true);
  };

  // Delete a zone directly
  const handleDeleteZoneClick = async (camera: Camera, roiId: string) => {
    if (!window.confirm("Deseja realmente excluir esta zona analítica?")) return;
    
    // Filter out target zone
    const updatedRois = (camera.rois || []).filter(r => r.id !== roiId);
    
    try {
      const response = await fetch('http://localhost:8765/api/cameras/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...camera,
          rois: updatedRois
        })
      });

      if (!response.ok) {
        throw new Error("Erro ao salvar alterações no servidor.");
      }

      onRefreshCameras();
    } catch (err: any) {
      alert(err.message || "Não foi possível excluir o analítico.");
    }
  };

  // Save/Submit zone changes
  const handleSaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configuringCamera) return;
    if (points.length < 3) {
      alert("Por favor, adicione pelo menos 3 pontos ao polígono da zona no vídeo.");
      return;
    }
    
    // Celular analytic type forces class 'person'
    const classes = analyticType === 'phone_usage' ? ['person'] : selectedClasses;
    if (analyticType !== 'phone_usage' && classes.length === 0) {
      alert("Por favor, selecione pelo menos uma classe para detecção.");
      return;
    }
    if (scheduleDays.length === 0) {
      alert("Por favor, selecione pelo menos um dia da semana para o agendamento.");
      return;
    }

    setRegLoading(true);

    const zoneId = editingZoneId || 'zone_' + Math.random().toString(36).substr(2, 9);
    const colorPalette = ["#3b82f6", "#ef4444", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899"];
    
    // Reuse existing color or fetch a new one
    const existingZone = (configuringCamera.rois || []).find(r => r.id === zoneId);
    const color = existingZone?.color || colorPalette[(configuringCamera.rois?.length || 0) % colorPalette.length];
    
    // Get converted tolerance in absolute seconds
    const toleranceSeconds = getAbsoluteSeconds();

    const targetZone: ROIZone = {
      id: zoneId,
      name: roiName,
      type: analyticType,
      points: points,
      enabled: true,
      color: color,
      classes: classes,
      crowdLimit: crowdLimit,
      // Save seconds to thresholds depending on zone type
      threshold: analyticType === 'watchdog' ? undefined : toleranceSeconds,
      absenceTimeout: analyticType === 'watchdog' ? toleranceSeconds : undefined,
      scheduleDays: scheduleDays,
      scheduleStart: scheduleStart,
      scheduleEnd: scheduleEnd
    };

    // Replace or append
    let updatedRois = [...(configuringCamera.rois || [])];
    if (updatedRois.some(r => r.id === zoneId)) {
      updatedRois = updatedRois.map(r => r.id === zoneId ? targetZone : r);
    } else {
      updatedRois.push(targetZone);
    }

    try {
      const response = await fetch('http://localhost:8765/api/cameras/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...configuringCamera,
          rois: updatedRois
        })
      });

      if (!response.ok) {
        throw new Error("Erro ao salvar analíticos no servidor.");
      }

      onRefreshCameras();
      setShowEditorModal(false);
    } catch (err: any) {
      alert(err.message || "Erro de rede ao salvar analíticos.");
    } finally {
      setRegLoading(false);
    }
  };

  // Drawing canvas mouse helpers
  const handleDrawingClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return; // Only left click
    if (draggedIdx !== null) return;
    
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    
    const newPt: Point = {
      x: Math.round(x * 1000) / 1000,
      y: Math.round(y * 1000) / 1000
    };

    if (points.length >= 3) {
      let minDistance = Infinity;
      let insertIndex = -1;

      for (let i = 0; i < points.length; i++) {
        const p1 = points[i];
        const p2 = points[(i + 1) % points.length];
        
        const A = x - p1.x;
        const B = y - p1.y;
        const C = p2.x - p1.x;
        const D = p2.y - p1.y;

        const dot = A * C + B * D;
        const lenSq = C * C + D * D;
        let param = -1;
        if (lenSq !== 0) param = dot / lenSq;

        let xx, yy;
        if (param < 0) {
          xx = p1.x;
          yy = p1.y;
        } else if (param > 1) {
          xx = p2.x;
          yy = p2.y;
        } else {
          xx = p1.x + param * C;
          yy = p1.y + param * D;
        }

        const dx = x - xx;
        const dy = y - yy;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < minDistance) {
          minDistance = dist;
          insertIndex = i + 1;
        }
      }

      if (minDistance < 0.035 && insertIndex !== -1) {
        setPoints(prev => {
          const updated = [...prev];
          updated.splice(insertIndex, 0, newPt);
          return updated;
        });
        return;
      }
    }

    setPoints(prev => [...prev, newPt]);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;

    const normPt = {
      x: Math.round(x * 1000) / 1000,
      y: Math.round(y * 1000) / 1000
    };

    setHoverPos(normPt);

    if (draggedIdx !== null) {
      setPoints(prev => prev.map((pt, idx) => idx === draggedIdx ? normPt : pt));
    }
  };

  const handleMouseUp = () => {
    setDraggedIdx(null);
  };

  const handleUndoPoint = () => {
    setPoints(prev => prev.slice(0, -1));
  };

  const handleClearPoints = () => {
    setPoints([]);
  };

  // Translate absolute seconds into display text on list
  const getToleranceText = (seconds: number) => {
    if (seconds >= 3600 && seconds % 3600 === 0) {
      return `${seconds / 3600}h`;
    }
    if (seconds >= 60 && seconds % 60 === 0) {
      return `${seconds / 60}m`;
    }
    return `${seconds}s`;
  };

  return (
    <div className="flex-1 p-6 space-y-6 flex flex-col h-[calc(100vh-72px)] overflow-y-auto custom-scrollbar">
      
      {/* Intro Header & Action Control */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 glass-panel p-5 rounded-2xl border border-slate-800 shrink-0 bg-slate-950/40">
        <div className="space-y-1">
          <h2 className="text-md font-bold text-white flex items-center gap-2">
            <Sliders className="w-5 h-5 text-blue-400" />
            Analíticos (Zonas de IA)
          </h2>
          <p className="text-xs text-slate-400">
            Gerencie, configure e delete zonas de monitoramento ativas por câmera de forma centralizada.
          </p>
        </div>

        <button
          onClick={handleCreateAnalyticClick}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg shadow-blue-600/10 cursor-pointer self-start sm:self-auto shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Analítico</span>
        </button>
      </div>

      {/* Screen Split Navigation tabs by Analytic Type */}
      <div className="flex gap-2 border-b border-slate-900 pb-px shrink-0">
        <button
          onClick={() => setActiveCategory('all')}
          className={`px-4 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer ${
            activeCategory === 'all'
              ? 'border-blue-500 text-white'
              : 'border-transparent text-slate-450 hover:text-slate-200'
          }`}
        >
          Todas as Zonas ({allZones.length})
        </button>
        <button
          onClick={() => setActiveCategory('forbidden_zone')}
          className={`px-4 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeCategory === 'forbidden_zone'
              ? 'border-blue-500 text-white'
              : 'border-transparent text-slate-450 hover:text-slate-200'
          }`}
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>Invasão de Área ({allZones.filter(z => z.roi.type === 'forbidden_zone').length})</span>
        </button>
        <button
          onClick={() => setActiveCategory('phone_usage')}
          className={`px-4 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeCategory === 'phone_usage'
              ? 'border-blue-500 text-white'
              : 'border-transparent text-slate-450 hover:text-slate-200'
          }`}
        >
          <Phone className="w-3.5 h-3.5" />
          <span>Uso de Celular ({allZones.filter(z => z.roi.type === 'phone_usage').length})</span>
        </button>
        <button
          onClick={() => setActiveCategory('crowd')}
          className={`px-4 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeCategory === 'crowd'
              ? 'border-blue-500 text-white'
              : 'border-transparent text-slate-450 hover:text-slate-200'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Multidão ({allZones.filter(z => z.roi.type === 'crowd').length})</span>
        </button>
        <button
          onClick={() => setActiveCategory('watchdog')}
          className={`px-4 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeCategory === 'watchdog'
              ? 'border-blue-500 text-white'
              : 'border-transparent text-slate-450 hover:text-slate-200'
          }`}
        >
          <UserMinus className="w-3.5 h-3.5" />
          <span>Cão de Guarda ({allZones.filter(z => z.roi.type === 'watchdog').length})</span>
        </button>
      </div>

      {/* Grid listing categorized zones */}
      {filteredZones.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-5 max-w-7xl">
          {filteredZones.map(({ camera, roi }) => (
            <div 
              key={roi.id} 
              className="glass-card border border-slate-800/80 rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-slate-700 transition-all bg-slate-950/20 shadow-md w-full max-w-[340px]"
            >
              <div className="space-y-3">
                
                {/* Header Zone Name & Color tag */}
                <div className="flex items-center gap-2 border-b border-slate-900 pb-2">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: roi.color }} />
                  <span className="font-bold text-xs text-slate-200 truncate">{roi.name}</span>
                  <span className="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded ml-auto uppercase bg-slate-900 border border-slate-800 text-slate-450">
                    {roi.type === 'crowd' && 'Multidão'}
                    {roi.type === 'watchdog' && 'Cão de Guarda'}
                    {roi.type === 'forbidden_zone' && 'Invasão'}
                    {roi.type === 'phone_usage' && 'Uso de Celular'}
                  </span>
                </div>

                {/* Details layout */}
                <div className="space-y-2 text-[10px] font-mono text-slate-400">
                  <div className="flex items-center gap-1 truncate">
                    <CameraIcon className="w-3 h-3 text-slate-500" />
                    <span className="truncate">Câmera: <strong className="text-slate-300 font-sans font-semibold">{camera.name}</strong></span>
                  </div>
                  <div className="flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 text-slate-500" />
                    <span className="truncate">Local: <strong className="text-slate-350 font-sans font-semibold">{camera.location}</strong></span>
                  </div>

                  <div className="border-t border-slate-900/60 pt-2 space-y-1">
                    {roi.type === 'crowd' ? (
                      <>
                        <div className="flex justify-between">
                          <span>Limite Ocupação:</span>
                          <span className="text-blue-400 font-bold">{roi.crowdLimit || 5} objetos</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Tolerância:</span>
                          <span className="text-blue-400 font-bold">{getToleranceText(roi.threshold || 15)}</span>
                        </div>
                      </>
                    ) : roi.type === 'watchdog' ? (
                      <div className="flex justify-between">
                        <span>Tolerância (Ausência):</span>
                        <span className="text-blue-400 font-bold">{getToleranceText(roi.absenceTimeout || 15)}</span>
                      </div>
                    ) : (
                      <div className="flex justify-between">
                        <span>Tolerância:</span>
                        <span className="text-blue-400 font-bold">{getToleranceText(roi.threshold || 15)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>Vértices ROI:</span>
                      <span className="text-slate-300 font-bold">{roi.points?.length || 0} pontos</span>
                    </div>
                  </div>

                  {/* Operational Schedule display */}
                  <div className="border-t border-slate-900/60 pt-2 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-slate-450">
                      <Calendar className="w-3 h-3 text-slate-500" />
                      <span className="truncate">Dias: <strong className="text-slate-300 font-sans font-medium">
                        {roi.scheduleDays && roi.scheduleDays.length === 7 ? 'Todos' : roi.scheduleDays?.join(', ') || 'Todos'}
                      </strong></span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-450">
                      <Clock className="w-3 h-3 text-slate-500" />
                      <span className="truncate">Horário: <strong className="text-slate-300 font-sans font-medium">
                        {roi.scheduleStart === '00:00' && roi.scheduleEnd === '23:59' ? '24 Horas' : `${roi.scheduleStart} - ${roi.scheduleEnd}`}
                      </strong></span>
                    </div>
                  </div>

                  {/* target classes tag */}
                  {roi.type !== 'phone_usage' && (
                    <div className="flex flex-col gap-1 border-t border-slate-900/60 pt-2">
                      <span className="text-[9px] text-slate-500 uppercase font-bold">Classes Alvo:</span>
                      <span className="text-slate-300 font-sans text-[10px] bg-slate-900/40 p-1.5 rounded-lg border border-slate-850 truncate" title={roi.classes?.join(', ')}>
                        {roi.classes?.join(', ') || 'person'}
                      </span>
                    </div>
                  )}
                </div>

              </div>

              {/* Action Buttons footer (Edit and Delete) */}
              <div className="flex gap-2 border-t border-slate-900/60 pt-3">
                <button
                  onClick={() => handleEditZoneClick(camera, roi)}
                  className="flex-1 py-1.5 bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 border border-blue-500/20 rounded-xl text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>Editar</span>
                </button>
                <button
                  onClick={() => handleDeleteZoneClick(camera, roi.id)}
                  className="px-3 py-1.5 bg-red-950/10 hover:bg-red-900/15 text-red-400 border border-red-900/15 rounded-xl text-[10px] font-bold flex items-center justify-center cursor-pointer transition-colors"
                  title="Excluir analítico"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center p-12 text-center bg-slate-950/20 border border-dashed border-slate-800 rounded-3xl space-y-3 max-w-lg shrink-0">
          <HelpCircle className="w-10 h-10 text-slate-650 animate-pulse" />
          <div>
            <h4 className="text-sm font-bold text-white">Nenhum Analítico Encontrado</h4>
            <p className="text-xs text-slate-400 max-w-sm mt-0.5 leading-relaxed">
              Não existem zonas de segurança criadas para a categoria selecionada. Clique no botão de cadastro para configurar sua regra de monitoramento.
            </p>
          </div>
          <button
            onClick={handleCreateAnalyticClick}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-lg shadow-blue-600/10 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Criar Primeiro Analítico</span>
          </button>
        </div>
      )}

      {/* PARAMETERS CONFIG MODAL */}
      {showEditorModal && configuringCamera && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form 
            onSubmit={handleSaveSubmit}
            className="w-full max-w-4xl bg-slate-950 border border-slate-800 p-6 rounded-3xl space-y-4 shadow-2xl relative overflow-y-auto max-h-[92vh] custom-scrollbar"
          >
            
            {/* Modal Title bar */}
            <div className="flex items-center justify-between border-b border-slate-900 pb-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-4.5 h-4.5 text-blue-400" />
                <h3 className="text-sm font-bold text-white truncate">
                  {editingZoneId ? `Editar Analítico: ${roiName}` : 'Cadastrar Novo Analítico'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => { if (!regLoading) setShowEditorModal(false); }}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                disabled={regLoading}
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* TWO COLUMN DRAWING & PARAMETER WORKSPACE */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              
              {/* Left Column: Interactive video drawing canvas (7 cols) */}
              <div className="lg:col-span-7 space-y-3">
                <label className="block text-[9px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1">
                  <VideoIcon className="w-3.5 h-3.5 text-blue-400 animate-pulse" />
                  Traçar Polígono de Área Restrita (ROI)
                </label>

                {/* SVG Canvas overlay container */}
                <div 
                  onMouseDown={handleDrawingClick}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  onMouseLeave={handleMouseUp}
                  className="relative aspect-video w-full bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden cursor-crosshair select-none"
                >
                  <video
                    ref={modalVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  />

                  <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
                    <defs>
                      <pattern id="roi-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255, 255, 255, 0.025)" strokeWidth="1"/>
                      </pattern>
                    </defs>
                    <rect width="1000" height="1000" fill="url(#roi-grid)" />

                    {/* Hover Crosshairs */}
                    {hoverPos && draggedIdx === null && (
                      <>
                        <line x1={hoverPos.x * 1000} y1="0" x2={hoverPos.x * 1000} y2="1000" stroke="rgba(59, 130, 246, 0.12)" strokeWidth="2" strokeDasharray="6" />
                        <line x1="0" y1={hoverPos.y * 1000} x2="1000" y2={hoverPos.y * 1000} stroke="rgba(59, 130, 246, 0.12)" strokeWidth="2" strokeDasharray="6" />
                      </>
                    )}

                    {/* Render other existing zones from the camera in low opacity */}
                    {(configuringCamera.rois || []).filter(z => z.id !== editingZoneId).map(z => (
                      <polygon
                        key={z.id}
                        points={z.points.map(pt => `${pt.x * 1000},${pt.y * 1000}`).join(' ')}
                        fill="rgba(255, 255, 255, 0.01)"
                        stroke={z.color || '#3b82f6'}
                        strokeWidth="2.5"
                        strokeOpacity="0.3"
                      />
                    ))}

                    {/* Active Polygon */}
                    {points.length >= 2 && (
                      <polygon
                        points={points.map(pt => `${pt.x * 1000},${pt.y * 1000}`).join(' ')}
                        fill="rgba(59, 130, 246, 0.06)"
                        stroke="#3b82f6"
                        strokeWidth="5"
                      />
                    )}

                    {/* Connector line */}
                    {points.length >= 3 && (
                      <line
                        x1={points[points.length - 1].x * 1000}
                        y1={points[points.length - 1].y * 1000}
                        x2={points[0].x * 1000}
                        y2={points[0].y * 1000}
                        stroke="#10b981"
                        strokeWidth="3.5"
                        strokeDasharray="8,6"
                      />
                    )}

                    {/* Solid polygon edges */}
                    {points.map((pt, idx) => {
                      if (idx === 0) return null;
                      const prevPt = points[idx - 1];
                      return (
                        <line
                          key={`line-${idx}`}
                          x1={prevPt.x * 1000}
                          y1={prevPt.y * 1000}
                          x2={pt.x * 1000}
                          y2={pt.y * 1000}
                          stroke="#3b82f6"
                          strokeWidth="3"
                        />
                      );
                    })}

                    {/* Concentric rings anchors */}
                    {points.map((pt, idx) => {
                      const isHovered = hoveredCircleIdx === idx || draggedIdx === idx;
                      return (
                        <g key={`vertex-${idx}`} className="pointer-events-auto">
                          <circle
                            cx={pt.x * 1000}
                            cy={pt.y * 1000}
                            r={isHovered ? "28" : "20"}
                            fill="rgba(59, 130, 246, 0.25)"
                            className="transition-all duration-150"
                            style={{ cursor: draggedIdx === idx ? 'grabbing' : 'grab' }}
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              setDraggedIdx(idx);
                            }}
                            onMouseEnter={() => setHoveredCircleIdx(idx)}
                            onMouseLeave={() => setHoveredCircleIdx(null)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setPoints(prev => prev.filter((_, i) => i !== idx));
                            }}
                          />
                          <circle
                            cx={pt.x * 1000}
                            cy={pt.y * 1000}
                            r="12"
                            fill={idx === 0 ? "#10b981" : "#3b82f6"}
                            stroke="#ffffff"
                            strokeWidth="3"
                            style={{ cursor: draggedIdx === idx ? 'grabbing' : 'grab' }}
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              setDraggedIdx(idx);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setPoints(prev => prev.filter((_, i) => i !== idx));
                            }}
                          />
                        </g>
                      );
                    })}
                  </svg>

                  {points.length === 0 && (
                    <div className="absolute inset-0 bg-slate-950/45 backdrop-blur-[1px] flex flex-col items-center justify-center text-center p-4 pointer-events-none">
                      <HelpCircle className="w-8 h-8 text-blue-400 mb-1.5 opacity-80" />
                      <span className="text-[11px] font-semibold text-white">Traçado do Polígono</span>
                      <p className="text-[9px] text-slate-350 max-w-[280px] mt-0.5 leading-relaxed font-sans">
                        Clique sobre a imagem para definir vértices. <br/>
                        Arraste âncoras para ajustar, ou **clique direito** para excluir um ponto.
                      </p>
                    </div>
                  )}
                </div>

                {/* Toolbar */}
                <div className="flex items-center justify-between text-[10px] bg-slate-900/50 p-2.5 rounded-xl border border-slate-900 font-mono">
                  <span className="text-slate-400">
                    Vértices: <strong className={points.length >= 3 ? "text-emerald-400" : "text-blue-400"}>{points.length} pontos</strong> (mín. 3)
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleUndoPoint}
                      className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-slate-300 flex items-center gap-1 cursor-pointer transition-colors"
                      disabled={points.length === 0}
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      <span>Desfazer</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearPoints}
                      className="px-2.5 py-1 bg-red-950/20 hover:bg-red-900/20 border border-red-900/20 rounded-lg text-red-400 flex items-center gap-1 cursor-pointer transition-colors"
                      disabled={points.length === 0}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Limpar</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Column: Parameters configuration forms (5 cols) */}
              <div className="lg:col-span-5 space-y-4 text-xs">
                
                {/* Form fields */}
                <div className="bg-slate-950 border border-slate-900 p-4 rounded-2xl space-y-4">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block border-b border-slate-900 pb-2">
                    Parâmetros da Regra
                  </span>

                  {/* Camera selector (Locked to edit if exists) */}
                  <div>
                    <label className="block text-[9px] text-slate-400 font-bold uppercase tracking-wider mb-1.5">Canal de Câmera</label>
                    {editingZoneId ? (
                      <div className="w-full px-3 py-2 bg-slate-900 border border-slate-900 rounded-xl text-xs text-slate-400 font-sans font-semibold">
                        {configuringCamera?.name}
                      </div>
                    ) : (
                      <select
                        value={selectedCameraId}
                        onChange={(e) => {
                          setSelectedCameraId(e.target.value);
                          setPoints([]);
                        }}
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-850 rounded-xl text-xs text-white focus:outline-none focus:border-blue-500 font-sans"
                        disabled={regLoading}
                      >
                        {cameras.map(c => (
                          <option key={c.id} value={c.id}>{c.name} ({c.location})</option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="block text-[9px] text-slate-400 font-bold uppercase tracking-wider mb-1.5">Identificação da Zona</label>
                    <input
                      type="text"
                      value={roiName}
                      onChange={(e) => setRoiName(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-850 rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
                      required
                      disabled={regLoading}
                    />
                  </div>

                  <div>
                    <label className="block text-[9px] text-slate-400 font-bold uppercase tracking-wider mb-1.5">Comportamento Analítico</label>
                    <select
                      value={analyticType}
                      onChange={(e) => {
                        setAnalyticType(e.target.value);
                      }}
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-850 rounded-xl text-xs text-white focus:outline-none focus:border-blue-500 font-sans"
                      disabled={regLoading}
                    >
                      <option value="forbidden_zone">Entrada em Área Restrita (Invasão)</option>
                      <option value="phone_usage">Uso de Celular (Invasão + Celular)</option>
                      <option value="crowd">Contagem de Multidão (Densidade)</option>
                      <option value="watchdog">Cão de Guarda (Ausência de Objeto)</option>
                    </select>
                  </div>

                  {/* Target classes multiselect (HIDDEN on phone_usage) */}
                  {analyticType !== 'phone_usage' && (
                    <div>
                      <label className="block text-[9px] text-slate-400 font-bold uppercase tracking-wider mb-2">Categorias Monitoradas</label>
                      <div className="flex flex-wrap gap-1.5">
                        {AVAILABLE_CLASSES.map(cls => {
                          const isSelected = selectedClasses.includes(cls.id);
                          return (
                            <button
                              key={cls.id}
                              type="button"
                              onClick={() => {
                                setSelectedClasses(prev => 
                                  prev.includes(cls.id) 
                                    ? prev.filter(c => c !== cls.id) 
                                    : [...prev, cls.id]
                                );
                              }}
                              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-semibold border transition-all cursor-pointer flex items-center gap-1.5 ${
                                isSelected
                                  ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                                  : 'bg-slate-900 border-slate-850 text-slate-450 hover:bg-slate-850 hover:text-slate-200'
                              }`}
                              disabled={regLoading}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-blue-400' : 'bg-slate-600'}`} />
                              <span>{cls.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Dynamic Tolerance value and unit dropdown */}
                  <div>
                    <label className="block text-[9px] text-slate-400 font-bold uppercase tracking-wider mb-1.5">Tolerância</label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min="1"
                        value={toleranceValue}
                        onChange={(e) => setToleranceValue(Math.max(1, parseFloat(e.target.value) || 1))}
                        className="flex-1 px-3 py-2 bg-slate-900 border border-slate-850 rounded-xl text-xs text-white focus:outline-none focus:border-blue-500 font-sans"
                        required
                        disabled={regLoading}
                      />
                      <select
                        value={toleranceUnit}
                        onChange={(e) => setToleranceUnit(e.target.value as any)}
                        className="px-3 py-2 bg-slate-900 border border-slate-850 rounded-xl text-xs text-white focus:outline-none focus:border-blue-500 font-sans cursor-pointer w-28"
                        disabled={regLoading}
                      >
                        <option value="s">Segundos</option>
                        <option value="m">Minutos</option>
                        <option value="h">Horas</option>
                      </select>
                    </div>
                  </div>

                  {/* Crowd Ocupation limits parameter */}
                  {analyticType === 'crowd' && (
                    <div>
                      <label className="block text-[9px] text-slate-400 font-bold uppercase tracking-wider mb-1">Limite Ocupação (Objetos)</label>
                      <input
                        type="number" min="1" max="100"
                        value={crowdLimit} onChange={(e) => setCrowdLimit(Math.max(1, parseInt(e.target.value) || 1))}
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-850 rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
                        required
                        disabled={regLoading}
                      />
                    </div>
                  )}

                  {/* Operational Schedule setup */}
                  <div className="border-t border-slate-900 pt-3.5 space-y-3">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                      Agendamento de Funcionamento
                    </span>
                    
                    {/* Days of week checkbox buttons */}
                    <div className="space-y-1">
                      <label className="block text-[8px] text-slate-500 font-bold uppercase">Dias Permitidos</label>
                      <div className="flex flex-wrap gap-1">
                        {WEEKDAYS.map(day => {
                          const isSelected = scheduleDays.includes(day.id);
                          return (
                            <button
                              key={day.id}
                              type="button"
                              onClick={() => {
                                setScheduleDays(prev => 
                                  prev.includes(day.id)
                                    ? prev.filter(d => d !== day.id)
                                    : [...prev, day.id]
                                );
                              }}
                              className={`w-8 h-8 rounded-xl text-[10px] font-bold border transition-all cursor-pointer flex items-center justify-center ${
                                isSelected
                                  ? 'bg-blue-600 border-blue-500 text-white'
                                  : 'bg-slate-900 border-slate-850 text-slate-450 hover:bg-slate-850'
                              }`}
                              disabled={regLoading}
                            >
                              {day.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Time range picker */}
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-[8px] text-slate-500 font-bold uppercase mb-1">Início</label>
                        <input
                          type="time"
                          value={scheduleStart}
                          onChange={(e) => setScheduleStart(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-850 rounded-xl text-[11px] text-white focus:outline-none focus:border-blue-500 font-mono"
                          required
                          disabled={regLoading}
                        />
                      </div>
                      <div>
                        <label className="block text-[8px] text-slate-500 font-bold uppercase mb-1">Fim</label>
                        <input
                          type="time"
                          value={scheduleEnd}
                          onChange={(e) => setScheduleEnd(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-850 rounded-xl text-[11px] text-white focus:outline-none focus:border-blue-500 font-mono"
                          required
                          disabled={regLoading}
                        />
                      </div>
                    </div>

                    {/* Quick Preset 24h button */}
                    <button
                      type="button"
                      onClick={() => {
                        setScheduleDays(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom']);
                        setScheduleStart('00:00');
                        setScheduleEnd('23:59');
                      }}
                      className="w-full py-1.5 bg-slate-900 hover:bg-slate-850 text-[9px] text-slate-400 font-bold uppercase tracking-wider rounded-xl border border-slate-850 text-center transition-colors cursor-pointer"
                      disabled={regLoading}
                    >
                      Configurar 24 Horas
                    </button>
                  </div>

                </div>

              </div>

            </div>

            {/* Modal footer save actions */}
            <div className="pt-3.5 flex items-center justify-end gap-3 border-t border-slate-900">
              <button
                type="button"
                onClick={() => setShowEditorModal(false)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-850 text-slate-400 border border-slate-850 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                disabled={regLoading}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={regLoading || points.length < 3}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-blue-600/15 border border-blue-500 cursor-pointer disabled:bg-slate-800 flex items-center gap-1.5 transition-colors"
              >
                {regLoading && <div className="w-3.5 h-3.5 rounded-full border border-t-white border-slate-500 animate-spin" />}
                <span>Salvar Analítico</span>
              </button>
            </div>

          </form>
        </div>
      )}

    </div>
  );
};
export default AnalyticsSetup;
