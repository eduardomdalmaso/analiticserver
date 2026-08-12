import React, { useState, useEffect } from 'react';
import { 
  Download, 
  Clock, 
  MapPin, 
  Calendar, 
  Search, 
  AlertTriangle,
  Archive,
  DownloadCloud,
  Check,
  Eye
} from 'lucide-react';
import { ZoomableImage } from './ZoomableImage';
import type { SecurityAlert } from '../types/camera';

export const AlertsHistoryGrid: React.FC = () => {
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAlert, setSelectedAlert] = useState<SecurityAlert | null>(null);

  // Filter States
  const [filterCamera, setFilterCamera] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterMinDuration, setFilterMinDuration] = useState(0);
  const [searchROI, setSearchROI] = useState('');
  const [filterDate, setFilterDate] = useState('');

  // Fetch alerts from the Gateway API
  const fetchAlerts = async () => {
    try {
      setLoading(true);
      const res = await fetch('http://localhost:8765/api/alerts');
      if (res.ok) {
        const data = await res.json();
        setAlerts(data);
        
        // Default select the newest alert if none is selected
        if (data.length > 0) {
          setSelectedAlert(data[0]);
        } else {
          setSelectedAlert(null);
        }
      }
    } catch (e) {
      console.error("Failed to fetch alerts from Gateway API:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
  }, []);

  // Filter logic
  const filteredAlerts = alerts.filter(alert => {
    // 1. Camera Filter
    if (filterCamera !== 'all' && alert.cameraId !== filterCamera) return false;
    
    // 2. Status Filter (acknowledged/resolved vs pending)
    if (filterStatus === 'pending' && alert.acknowledged) return false;
    if (filterStatus === 'resolved' && !alert.acknowledged) return false;
    
    // 3. ROI Name Search
    if (searchROI.trim() && !alert.roiName.toLowerCase().includes(searchROI.toLowerCase())) return false;
    
    // 4. Date Filter
    if (filterDate && !alert.timestamp.includes(filterDate)) return false;

    // 5. Min Duration Filter (Custom YOLOE duration metric)
    // Extracts numeric duration from detectedObject or metadata.
    // If not explicitly set, we check if duration can be parsed.
    // We assume default duration from the analytic output (since YOLOE outputs duration in alerts).
    // If the alert does not specify a duration, we check if confidence exists or assume 15s.
    // Let's assume duration is passed from YOLOE and falls back to 15s if missing.
    // (Note: inside the alert object, YOLOE pushes duration or confidence details)
    const duration = alert.detectedObject.includes('(') 
      ? parseFloat(alert.detectedObject.replace(/[^0-9.]/g, '')) || 15 
      : 15;
    if (filterMinDuration > 0 && duration < filterMinDuration) return false;

    return true;
  });

  // Unique camera list for filter dropdown
  const uniqueCameras = Array.from(new Set(alerts.map(a => JSON.stringify({ id: a.cameraId, name: a.cameraName }))))
    .map(str => JSON.parse(str) as { id: string, name: string });

  // Acknowledge (Resolve) Alert API call
  const handleAcknowledge = async (alertId: string) => {
    try {
      const res = await fetch(`http://localhost:8765/api/alerts/${alertId}/acknowledge`, {
        method: 'POST'
      });
      if (res.ok) {
        // Refresh alert list
        const updatedAlerts = alerts.map(a => a.id === alertId ? { ...a, acknowledged: true } : a);
        setAlerts(updatedAlerts);
        if (selectedAlert?.id === alertId) {
          setSelectedAlert(prev => prev ? { ...prev, acknowledged: true } : null);
        }
      }
    } catch (e) {
      console.error("Failed to acknowledge alert:", e);
    }
  };

  // Export packaged analytic ZIP archive
  const handleExportAnalytic = () => {
    window.location.href = 'http://localhost:8765/api/analytics/export';
  };

  // Helper to trigger browser file download for snapshot JPEGs
  const handleDownloadSnapshot = async (url: string, id: string) => {
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `snapshot_${id}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(blobUrl);
    } catch (e) {
      console.error("Failed to download image blob:", e);
      // Fallback
      window.open(url, '_blank');
    }
  };

  return (
    <div className="flex-1 p-6 space-y-6 flex flex-col h-[calc(100vh-72px)] overflow-hidden">
      {/* Top Filter and Actions Toolbar */}
      <div className="glass-panel p-4 rounded-2xl border border-slate-800 flex flex-col xl:flex-row items-center justify-between gap-4 shrink-0">
        {/* Filters Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 w-full xl:w-auto">
          {/* Camera Filter */}
          <div>
            <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase tracking-wider">Câmera</label>
            <select 
              value={filterCamera}
              onChange={(e) => setFilterCamera(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
            >
              <option value="all">Todas as Câmeras</option>
              {uniqueCameras.map(cam => (
                <option key={cam.id} value={cam.id}>{cam.name}</option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div>
            <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase tracking-wider">Status</label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
            >
              <option value="all">Todos os Estados</option>
              <option value="pending">Pendentes</option>
              <option value="resolved">Resolvidos</option>
            </select>
          </div>

          {/* ROI Search Input */}
          <div>
            <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase tracking-wider">Zona de ROI</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
              <input
                type="text"
                placeholder="Ex: Zona Guarita"
                value={searchROI}
                onChange={(e) => setSearchROI(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Date Picker Input */}
          <div>
            <label className="block text-[10px] text-slate-500 font-semibold mb-1 uppercase tracking-wider">Data do Evento</label>
            <input
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Min Duration Slider */}
          <div>
            <div className="flex justify-between mb-1">
              <label className="block text-[10px] text-slate-500 font-semibold uppercase tracking-wider">Duração Mínima</label>
              <span className="text-[10px] font-mono text-blue-400">{filterMinDuration}s</span>
            </div>
            <input
              type="range"
              min="0"
              max="60"
              step="5"
              value={filterMinDuration}
              onChange={(e) => setFilterMinDuration(parseInt(e.target.value))}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500"
            />
          </div>
        </div>

        {/* Dynamic Spec Export Button (Dynamic ZIP generator) */}
        <button
          onClick={handleExportAnalytic}
          className="w-full xl:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer border border-blue-500 shrink-0"
          title="Exportar analítico empacotado como ZIP para outro servidor"
        >
          <DownloadCloud className="w-4 h-4" />
          Exportar Analítico YOLOE (.zip)
        </button>
      </div>

      {/* Main Container Split View */}
      {loading ? (
        <div className="flex-1 flex items-center justify-center text-slate-400">
          <div className="w-8 h-8 rounded-full border-2 border-t-blue-500 border-slate-800 animate-spin mr-3" />
          <span>Carregando histórico de eventos...</span>
        </div>
      ) : filteredAlerts.length === 0 ? (
        <div className="flex-1 glass-panel rounded-3xl border border-slate-800 flex flex-col items-center justify-center text-slate-500 space-y-3">
          <Archive className="w-12 h-12 text-slate-600" />
          <span className="text-sm">Nenhum evento registrado corresponde aos filtros aplicados.</span>
        </div>
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row gap-6 min-h-0 overflow-hidden">
          
          {/* LEFT PANEL - Large Featured Focus Frame */}
          {selectedAlert && (
            <div className="flex-1 glass-panel p-5 rounded-3xl border border-slate-800/80 flex flex-col h-full overflow-hidden">
              {/* Header Details */}
              <div className="flex items-center justify-between border-b border-slate-800/60 pb-3.5 mb-4 shrink-0">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-xl ${selectedAlert.acknowledged ? 'bg-emerald-950 text-emerald-400' : 'bg-red-950/80 text-red-400 border border-red-900/50'}`}>
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      {selectedAlert.cameraName}
                      <span className="text-[10px] bg-slate-900 text-slate-400 font-mono px-2 py-0.5 rounded border border-slate-800">{selectedAlert.location}</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      {selectedAlert.timestamp}
                    </p>
                  </div>
                </div>

                {/* Quick Status Badge */}
                <span className={`text-[10px] font-semibold px-2.5 py-1 rounded-full ${
                  selectedAlert.acknowledged ? 'bg-emerald-900/40 text-emerald-400 border border-emerald-500/20' : 'bg-red-900/40 text-red-400 border border-red-500/20'
                }`}>
                  {selectedAlert.acknowledged ? 'Resolvido' : 'Pendente'}
                </span>
              </div>

              {/* Large Zoomable Canvas Image */}
              <div className="flex-1 min-h-[220px] rounded-2xl overflow-hidden mb-4 relative flex items-center justify-center bg-black border border-slate-900">
                <ZoomableImage 
                  src={selectedAlert.snapshotUrl} 
                  alt={`Snapshot violação ${selectedAlert.id}`}
                  className="w-full h-full"
                />
              </div>

              {/* Specs & Control Buttons Footer */}
              <div className="bg-slate-950/60 border border-slate-900 rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-4 shrink-0">
                {/* Event Specs Grid */}
                <div className="grid grid-cols-3 gap-6 text-xs w-full md:w-auto">
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider block">Zona ROI</span>
                    <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-blue-400" />
                      {selectedAlert.roiName}
                    </span>
                  </div>
                  
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider block">Tempo Acumulado</span>
                    <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-400" />
                      {selectedAlert.detectedObject.includes('(') 
                        ? selectedAlert.detectedObject.replace(/[^0-9.]/g, '') + ' s'
                        : '15 s'}
                    </span>
                  </div>

                  <div className="space-y-0.5">
                    <span className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider block">Confiança IA</span>
                    <span className="font-semibold text-slate-200 font-mono">
                      {(selectedAlert.confidence * 100).toFixed(0)}%
                    </span>
                  </div>
                </div>

                {/* Actions Group */}
                <div className="flex items-center gap-3 w-full md:w-auto justify-end">
                  <button
                    onClick={() => handleDownloadSnapshot(selectedAlert.snapshotUrl, selectedAlert.id)}
                    className="flex-1 md:flex-initial px-4.5 py-2 bg-slate-900 hover:bg-slate-800 text-slate-200 hover:text-white rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-2 border border-slate-800 cursor-pointer"
                    title="Baixar imagem do snapshot"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download</span>
                  </button>

                  {!selectedAlert.acknowledged && (
                    <button
                      onClick={() => handleAcknowledge(selectedAlert.id)}
                      className="flex-1 md:flex-initial px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/10 cursor-pointer"
                      title="Marcar como resolvido"
                    >
                      <Check className="w-4 h-4" />
                      <span>Resolver</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* RIGHT PANEL - Sidebar Feed of Adjacent Thumbnails */}
          <div className="w-full lg:w-96 flex flex-col h-full min-h-0">
            <h4 className="text-xs font-bold text-slate-400 mb-3 shrink-0 uppercase tracking-wider flex items-center gap-2">
              <Eye className="w-4 h-4 text-blue-400" />
              Eventos Recentes ({filteredAlerts.length})
            </h4>
            
            <div className="flex-1 overflow-y-auto pr-1 space-y-3 min-h-0 custom-scrollbar">
              {filteredAlerts.map((alert) => {
                const isSelected = selectedAlert?.id === alert.id;
                
                // Parse duration
                const duration = alert.detectedObject.includes('(') 
                  ? alert.detectedObject.replace(/[^0-9.]/g, '') + 's' 
                  : '15s';

                return (
                  <div
                    key={alert.id}
                    onClick={() => setSelectedAlert(alert)}
                    className={`p-3 rounded-2xl border transition-all cursor-pointer flex gap-3 group relative ${
                      isSelected
                        ? 'bg-slate-900 border-blue-500/80 shadow-md shadow-blue-500/5'
                        : 'bg-slate-950/40 border-slate-900 hover:border-slate-800 hover:bg-slate-900/40'
                    }`}
                  >
                    {/* Small Image Thumbnail */}
                    <div className="w-20 h-16 rounded-lg overflow-hidden bg-black border border-slate-800 shrink-0 relative">
                      <img 
                        src={alert.snapshotUrl} 
                        alt="Thumb" 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform" 
                      />
                      {/* Violation Badge */}
                      <span className="absolute bottom-1 right-1 text-[8px] bg-red-600 text-white font-mono px-1 rounded font-bold">
                        {duration}
                      </span>
                    </div>

                    {/* Meta Info */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                      <div>
                        <h5 className="text-[11px] font-bold text-white truncate">{alert.cameraName}</h5>
                        <p className="text-[9px] text-slate-500 mt-0.5 font-mono truncate">{alert.roiName} • {alert.location}</p>
                      </div>
                      
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-[9px] text-slate-400 font-mono">{alert.timestamp.split(' ')[1]}</span>
                        
                        {/* Connection Status indicator */}
                        <span className="flex items-center gap-1">
                          <span className={`w-1.5 h-1.5 rounded-full ${alert.acknowledged ? 'bg-emerald-500' : 'bg-red-500 animate-pulse'}`} />
                          <span className="text-[9px] text-slate-500 font-medium">
                            {alert.acknowledged ? 'Lido' : 'Pendente'}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>
      )}
    </div>
  );
};
export default AlertsHistoryGrid;
