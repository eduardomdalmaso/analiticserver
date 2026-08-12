import React from 'react';
import { 
  Shield, 
  LayoutGrid, 
  SlidersHorizontal, 
  Video, 
  Clock, 
  LogOut,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

export type TabType = 'monitoring' | 'analytics' | 'cameras_setup' | 'history';

interface SidebarProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
  onLogout: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  onLogout,
  isCollapsed,
  onToggleCollapse
}) => {
  return (
    <aside className={`border-r border-slate-800/80 bg-slate-950 flex flex-col justify-between h-screen sticky top-0 shrink-0 z-20 transition-all duration-300 ${
      isCollapsed ? 'w-[72px]' : 'w-64'
    }`}>
      <div className="flex flex-col">
        {/* Brand Header & Collapse Toggle */}
        <div className={`h-16 border-b border-slate-850 flex items-center justify-between px-4 transition-all duration-300`}>
          {!isCollapsed && (
            <div className="flex items-center gap-2.5 overflow-hidden truncate">
              <div className="w-8 h-8 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                <Shield className="w-4.5 h-4.5" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-white tracking-tight text-xs truncate">AnalyticServer</span>
                <p className="text-[9px] text-slate-500">IA de Monitoramento</p>
              </div>
            </div>
          )}

          {isCollapsed && (
            <div className="w-8 h-8 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 mx-auto">
              <Shield className="w-4.5 h-4.5" />
            </div>
          )}

          {!isCollapsed && (
            <button
              onClick={onToggleCollapse}
              className="p-1.5 hover:bg-slate-900 hover:text-white text-slate-400 rounded-lg transition-colors cursor-pointer border border-slate-900"
              title="Recolher Menu"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Navigation List */}
        <div className="p-3 space-y-6">
          {/* Section 1: Live */}
          <div className="space-y-1">
            {!isCollapsed && (
              <span className="px-3.5 text-[9px] font-bold text-slate-500 uppercase tracking-widest block mb-1">
                Operação
              </span>
            )}
            <button
              onClick={() => onTabChange('monitoring')}
              className={`w-full py-2.5 rounded-xl text-xs font-semibold flex items-center transition-all cursor-pointer ${
                isCollapsed ? 'justify-center px-0' : 'px-3.5 gap-3'
              } ${
                activeTab === 'monitoring'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/10'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent'
              }`}
              title="Monitoramento Ao Vivo"
            >
              <LayoutGrid className="w-4.5 h-4.5 shrink-0" />
              {!isCollapsed && <span>Monitoramento Ao Vivo</span>}
            </button>
          </div>

          {/* Section 2: AI & Configuration */}
          <div className="space-y-1">
            {!isCollapsed && (
              <span className="px-3.5 text-[9px] font-bold text-slate-500 uppercase tracking-widest block mb-1">
                Configurações
              </span>
            )}
            <button
              onClick={() => onTabChange('analytics')}
              className={`w-full py-2.5 rounded-xl text-xs font-semibold flex items-center transition-all cursor-pointer ${
                isCollapsed ? 'justify-center px-0' : 'px-3.5 gap-3'
              } ${
                activeTab === 'analytics'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/10'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent'
              }`}
              title="Analíticos"
            >
              <SlidersHorizontal className="w-4.5 h-4.5 shrink-0" />
              {!isCollapsed && <span>Analíticos</span>}
            </button>

            <button
              onClick={() => onTabChange('cameras_setup')}
              className={`w-full py-2.5 rounded-xl text-xs font-semibold flex items-center transition-all cursor-pointer ${
                isCollapsed ? 'justify-center px-0' : 'px-3.5 gap-3'
              } ${
                activeTab === 'cameras_setup'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/10'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent'
              }`}
              title="Cadastro de Câmeras"
            >
              <Video className="w-4.5 h-4.5 shrink-0" />
              {!isCollapsed && <span>Cadastro de Câmeras</span>}
            </button>
          </div>

          {/* Section 3: Reports */}
          <div className="space-y-1">
            {!isCollapsed && (
              <span className="px-3.5 text-[9px] font-bold text-slate-500 uppercase tracking-widest block mb-1">
                Eventos
              </span>
            )}
            <button
              onClick={() => onTabChange('history')}
              className={`w-full py-2.5 rounded-xl text-xs font-semibold flex items-center transition-all cursor-pointer ${
                isCollapsed ? 'justify-center px-0' : 'px-3.5 gap-3'
              } ${
                activeTab === 'history'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/10'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent'
              }`}
              title="Histórico de Alertas"
            >
              <Clock className="w-4.5 h-4.5 shrink-0" />
              {!isCollapsed && <span>Histórico de Alertas</span>}
            </button>
          </div>
        </div>
      </div>

      {/* Expand Toggle (Only when collapsed, at bottom) or Logout */}
      <div className="p-3 border-t border-slate-900 flex flex-col gap-2">
        {isCollapsed && (
          <button
            onClick={onToggleCollapse}
            className="w-full py-2.5 rounded-xl hover:bg-slate-900 hover:text-white text-slate-400 transition-all flex items-center justify-center cursor-pointer border border-slate-900"
            title="Expandir Menu"
          >
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        )}
        
        <button
          onClick={onLogout}
          className={`w-full py-2.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all flex items-center cursor-pointer border border-transparent ${
            isCollapsed ? 'justify-center px-0' : 'px-3.5 gap-3'
          }`}
          title="Sair do Sistema"
        >
          <LogOut className="w-4.5 h-4.5 shrink-0" />
          {!isCollapsed && <span>Sair do Sistema</span>}
        </button>
      </div>
    </aside>
  );
};
export default Sidebar;
