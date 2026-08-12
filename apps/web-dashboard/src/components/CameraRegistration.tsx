import React, { useState } from 'react';
import { 
  Plus, 
  Edit, 
  Trash2, 
  Camera as CameraIcon, 
  X, 
  ShieldAlert
} from 'lucide-react';
import type { Camera } from '../types/camera';

interface CameraRegistrationProps {
  cameras: Camera[];
  onRefreshCameras: () => void;
}

export const CameraRegistration: React.FC<CameraRegistrationProps> = ({
  cameras,
  onRefreshCameras
}) => {
  // Modal states for Basic Camera registration
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingCamera, setEditingCamera] = useState<Camera | null>(null);
  const [newCamName, setNewCamName] = useState('');
  const [newCamUrl, setNewCamUrl] = useState('');
  const [newCamLocation, setNewCamLocation] = useState('');
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // Trigger basic add/edit modal opening
  const handleEditClick = (camera: Camera) => {
    setEditingCamera(camera);
    setNewCamName(camera.name);
    setNewCamUrl(camera.rtspUrl);
    setNewCamLocation(camera.location);
    setRegError(null);
    setShowAddModal(true);
  };

  const handleAddClick = () => {
    setEditingCamera(null);
    setNewCamName('');
    setNewCamUrl('');
    setNewCamLocation('');
    setRegError(null);
    setShowAddModal(true);
  };

  // Delete camera handler
  const handleDeleteCamera = async (cameraId: string) => {
    try {
      const response = await fetch(`http://localhost:8765/api/cameras/${cameraId}`, {
        method: 'DELETE'
      });

      if (!response.ok) {
        throw new Error("Não foi possível remover a câmera no servidor.");
      }
      onRefreshCameras();
    } catch (err: any) {
      alert(err.message || "Erro de rede ao remover canal.");
    }
  };

  // Submit handler for basic camera add/edit
  const handleCameraSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCamName.trim() || !newCamUrl.trim()) return;

    setRegLoading(true);
    setRegError(null);

    const cameraId = editingCamera 
      ? editingCamera.id 
      : newCamName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

    // Preserves existing ROI configurations if editing
    const rois = editingCamera ? editingCamera.rois : [
      {
        id: "roi-1",
        name: "Área Restrita 1",
        enabled: true,
        points: [
          { x: 0.15, y: 0.15 },
          { x: 0.85, y: 0.15 },
          { x: 0.85, y: 0.85 },
          { x: 0.15, y: 0.85 }
        ],
        threshold: 15.0,
        color: "#3b82f6"
      }
    ];

    try {
      const response = await fetch('http://localhost:8765/api/cameras/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: cameraId,
          name: newCamName,
          location: newCamLocation || 'Zona Geral',
          rtspUrl: newCamUrl,
          confidence: editingCamera?.confidence || 0.25,
          buffer: editingCamera?.buffer || 2.0,
          classes: editingCamera?.classes || ["person", "cell phone", "computer mouse"],
          rois
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || "Falha na verificação de sinal do MediaMTX.");
      }

      onRefreshCameras();
      setEditingCamera(null);
      setShowAddModal(false);
    } catch (err: any) {
      console.error(err);
      setRegError(err.message || "Erro ao salvar cadastro.");
    } finally {
      setRegLoading(false);
    }
  };

  return (
    <div className="flex-1 p-6 space-y-6 flex flex-col h-[calc(100vh-72px)] overflow-y-auto custom-scrollbar">
      
      {/* Configuration Introduction Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 glass-panel p-5 rounded-2xl border border-slate-800 shrink-0 bg-slate-950/40">
        <div className="space-y-1">
          <h2 className="text-md font-bold text-white flex items-center gap-2">
            <CameraIcon className="w-5 h-5 text-blue-400" />
            Cadastro e Integração de Câmeras RTSP/RTMP
          </h2>
          <p className="text-xs text-slate-400">
            Adicione novas fontes de vídeo, edite conexões existentes e verifique a integridade do sinal com o MediaMTX.
          </p>
        </div>
        <button
          onClick={handleAddClick}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-blue-600/20 flex items-center gap-2 transition-all border border-blue-500 cursor-pointer"
        >
          <Plus className="w-4.5 h-4.5" />
          Cadastrar Câmera
        </button>
      </div>

      {/* Grid Listing */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-5 max-w-7xl">
        {cameras.map((camera) => (
          <div key={camera.id} className="glass-card border border-slate-800/80 rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-slate-700 transition-all bg-slate-950/20 shadow-md w-full max-w-[340px]">
            <div className="space-y-2">
              <div className="flex items-center gap-2 border-b border-slate-900 pb-2">
                <CameraIcon className="w-4 h-4 text-blue-400 font-bold" />
                <span className="font-bold text-xs text-slate-200 truncate">{camera.name}</span>
                <span className="text-[9px] bg-slate-900 text-slate-400 px-2 py-0.5 rounded font-mono ml-auto truncate">
                  {camera.location}
                </span>
              </div>

              <div className="space-y-1.5 text-[10px] font-mono text-slate-400">
                <div className="flex justify-between">
                  <span>ID Canal:</span>
                  <span className="text-slate-300 font-bold">{camera.id}</span>
                </div>
                <div className="flex flex-col gap-1 border-t border-slate-900/60 pt-2">
                  <span>URL de Conexão:</span>
                  <span className="text-slate-300 font-mono text-[9px] bg-slate-900/40 p-1.5 rounded-lg border border-slate-850 truncate select-all" title={camera.rtspUrl}>
                    {camera.rtspUrl}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-900/60 pt-2">
                  <span>Estado:</span>
                  <span className={`font-bold ${camera.status === 'online' ? 'text-emerald-400' : 'text-red-500'}`}>
                    {camera.status === 'online' ? 'Online' : 'Inativo'}
                  </span>
                </div>
              </div>
            </div>

            {/* Config Actions Bar */}
            <div className="flex items-center gap-2 pt-3 border-t border-slate-900">
              <button
                onClick={() => handleEditClick(camera)}
                className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 rounded-xl text-[10px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                title="Editar informações cadastrais"
              >
                <Edit className="w-3.5 h-3.5" />
                <span>Editar Cadastro</span>
              </button>

              <button
                onClick={() => {
                  if (window.confirm(`Tem certeza que deseja remover o canal "${camera.name}"?`)) {
                    handleDeleteCamera(camera.id);
                  }
                }}
                className="py-2 px-3.5 bg-red-950/20 hover:bg-red-900/20 text-red-400 border border-red-900/25 rounded-xl text-[10px] font-bold flex items-center justify-center cursor-pointer transition-colors"
                title="Excluir câmera do sistema"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}

        {cameras.length === 0 && (
          <div className="col-span-full py-16 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-3xl">
            Nenhuma câmera cadastrada no sistema. Cadastre uma no botão acima!
          </div>
        )}
      </div>

      {/* MODAL: ADD / EDIT CAMERA CADASTRO (Centered, max-w-md, compact) */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-950/95 border border-slate-800 p-6 rounded-3xl space-y-4 shadow-2xl relative">
            <div className="flex items-center justify-between border-b border-slate-900 pb-3">
              <div className="flex items-center gap-2">
                <CameraIcon className="w-4.5 h-4.5 text-blue-400" />
                <h3 className="text-sm font-bold text-white">
                  {editingCamera ? 'Editar Cadastro de Câmera' : 'Cadastrar Nova Câmera'}
                </h3>
              </div>
              <button
                onClick={() => { if (!regLoading) setShowAddModal(false); }}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                disabled={regLoading}
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {regError && (
              <div className="p-3 bg-red-950/40 border border-red-900/60 rounded-xl text-red-400 text-[10px] flex gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 text-red-500" />
                <span>{regError}</span>
              </div>
            )}

            <form onSubmit={handleCameraSubmit} className="space-y-4">
              <div>
                <label className="block text-[9px] text-slate-400 font-semibold mb-1 uppercase tracking-wider">Nome da Câmera</label>
                <input
                  type="text"
                  placeholder="Ex: Câmera Corredor A"
                  value={newCamName}
                  onChange={(e) => setNewCamName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                  required
                  disabled={regLoading}
                />
              </div>

              <div>
                <label className="block text-[9px] text-slate-400 font-semibold mb-1 uppercase tracking-wider">RTSP URL</label>
                <input
                  type="text"
                  placeholder="rtsp://usuario:senha@ip:554/canal"
                  value={newCamUrl}
                  onChange={(e) => setNewCamUrl(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white font-mono placeholder-slate-500 focus:outline-none focus:border-blue-500"
                  required
                  disabled={regLoading}
                />
              </div>

              <div>
                <label className="block text-[9px] text-slate-400 font-semibold mb-1 uppercase tracking-wider">Localização / Setor</label>
                <input
                  type="text"
                  placeholder="Ex: Refeitório, Portaria Principal"
                  value={newCamLocation}
                  onChange={(e) => setNewCamLocation(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                  disabled={regLoading}
                />
              </div>

              <div className="pt-3.5 flex items-center justify-end gap-3 border-t border-slate-900">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-slate-400 border border-slate-800 rounded-xl text-xs font-semibold cursor-pointer"
                  disabled={regLoading}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={regLoading}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-blue-600/20 flex items-center gap-2 border border-blue-500 cursor-pointer disabled:bg-slate-800"
                >
                  {regLoading ? (
                    <>
                      <div className="w-3.5 h-3.5 rounded-full border border-t-white border-slate-500 animate-spin" />
                      <span>Validando Sinal...</span>
                    </>
                  ) : (
                    <span>Salvar Câmera</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
export default CameraRegistration;
