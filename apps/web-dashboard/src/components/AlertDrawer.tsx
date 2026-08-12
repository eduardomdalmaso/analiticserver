import React from 'react';
import { X, ShieldAlert, AlertTriangle, EyeOff, Users, Clock, CheckCircle2 } from 'lucide-react';
import type { SecurityAlert } from '../types/camera';

interface AlertDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  alerts: SecurityAlert[];
  onAcknowledgeAlert: (alertId: string) => void;
}

export const AlertDrawer: React.FC<AlertDrawerProps> = ({
  isOpen,
  onClose,
  alerts,
  onAcknowledgeAlert
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-y-0 right-0 w-full sm:w-[420px] bg-slate-950/95 border-l border-slate-800 shadow-2xl backdrop-blur-xl z-50 flex flex-col">
      {/* Drawer Header */}
      <div className="p-4 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400">
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">Central de Alertas em Tempo Real</h2>
            <p className="text-xs text-slate-400">{alerts.length} eventos registrados</p>
          </div>
        </div>

        <button
          onClick={onClose}
          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Alerts List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {alerts.length === 0 ? (
          <div className="text-center py-16 text-slate-500">
            <CheckCircle2 className="w-12 h-12 mx-auto mb-3 text-slate-700" />
            <p className="text-sm font-medium">Nenhum alerta pendente</p>
            <p className="text-xs mt-1">O sistema está monitorando todas as zonas em tempo real.</p>
          </div>
        ) : (
          alerts.map(alert => (
            <div
              key={alert.id}
              className={`p-3.5 rounded-2xl border transition-all ${
                alert.acknowledged
                  ? 'bg-slate-900/40 border-slate-800/60 opacity-60'
                  : 'glass-card border-red-500/30 shadow-lg glow-red'
              }`}
            >
              {/* Alert Header */}
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  {alert.type === 'forbidden_zone' && (
                    <span className="p-1.5 rounded-lg bg-red-500/20 text-red-400 border border-red-500/30">
                      <AlertTriangle className="w-4 h-4" />
                    </span>
                  )}
                  {alert.type === 'absence' && (
                    <span className="p-1.5 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30">
                      <EyeOff className="w-4 h-4" />
                    </span>
                  )}
                  {alert.type === 'crowd' && (
                    <span className="p-1.5 rounded-lg bg-blue-500/20 text-blue-400 border border-blue-500/30">
                      <Users className="w-4 h-4" />
                    </span>
                  )}

                  <div>
                    <h3 className="text-xs font-bold text-white">{alert.cameraName}</h3>
                    <p className="text-[11px] text-slate-400">{alert.roiName} • {alert.location}</p>
                  </div>
                </div>

                <span className="text-[10px] font-mono text-slate-500 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {alert.timestamp}
                </span>
              </div>

              {/* Snapshot Mock Representation */}
              <div className="relative my-2 rounded-xl overflow-hidden bg-slate-900 border border-slate-800 aspect-video flex items-center justify-center">
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent z-10" />
                <img 
                  src={alert.snapshotUrl} 
                  alt="Snapshot de alerta" 
                  className="w-full h-full object-cover"
                />
                
                {/* Object Badge on Snapshot */}
                <div className="absolute bottom-2 left-2 z-20 flex items-center gap-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-600 text-white shadow">
                    {alert.detectedObject} ({(alert.confidence * 100).toFixed(0)}%)
                  </span>
                </div>
              </div>

              {/* Action Button */}
              <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-800/60">
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">
                  Gravidade: <strong className="text-red-400">{alert.severity}</strong>
                </span>

                {!alert.acknowledged ? (
                  <button
                    onClick={() => onAcknowledgeAlert(alert.id)}
                    className="px-3 py-1 bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-300 rounded-lg text-xs font-medium transition-colors"
                  >
                    Reconhecer Alerta
                  </button>
                ) : (
                  <span className="text-xs text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Reconhecido
                  </span>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
