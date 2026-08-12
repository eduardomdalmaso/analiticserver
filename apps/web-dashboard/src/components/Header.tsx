import React, { useState, useEffect } from 'react';
import { 
  Grid2X2, 
  Grid3X3, 
  Square, 
  LayoutGrid, 
  Bell, 
  Search
} from 'lucide-react';
import type { GridLayout } from '../types/camera';
import type { TabType } from './Sidebar';

interface HeaderProps {
  currentLayout: GridLayout;
  onLayoutChange: (layout: GridLayout) => void;
  alertCount: number;
  onToggleAlerts: () => void;
  activeTab: TabType;
  searchTerm: string;
  onSearchChange: (val: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentLayout,
  onLayoutChange,
  alertCount,
  onToggleAlerts,
  activeTab,
  searchTerm,
  onSearchChange
}) => {
  const [time, setTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Map activeTab to a readable title
  const getHeaderTitle = () => {
    switch (activeTab) {
      case 'monitoring':
        return 'Monitoramento Ao Vivo';
      case 'analytics':
        return 'Parâmetros de Analítico';
      case 'cameras_setup':
        return 'Cadastro de Câmeras';
      case 'history':
        return 'Histórico de Alertas';
      default:
        return 'Painel de IA';
    }
  };

  return (
    <header className="h-16 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-md px-6 flex items-center justify-between sticky top-0 z-10 shrink-0">
      {/* Active Page Title Section */}
      <div className="flex items-center gap-3 shrink-0">
        <h1 className="font-bold text-slate-100 tracking-tight text-xs uppercase font-mono">
          {getHeaderTitle()}
        </h1>
      </div>

      {/* Live Monitoring Search (Visible to the left of layout buttons only in Monitoring tab) */}
      {activeTab === 'monitoring' && (
        <div className="relative w-48 sm:w-64 max-w-xs ml-auto mr-4 shrink-0">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
          <input
            type="text"
            placeholder="Pesquisar canal..."
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-slate-900/85 border border-slate-800 rounded-xl text-[10px] text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>
      )}

      {/* Center Controls: Layout Selector (Only visible on Monitoring view) */}
      <div className={`flex items-center gap-1.5 p-1 bg-slate-900/80 border border-slate-800 rounded-xl transition-all duration-300 ${
        activeTab === 'monitoring' ? 'opacity-100 mr-4' : 'opacity-0 pointer-events-none w-0 overflow-hidden'
      }`}>
        <button
          onClick={() => onLayoutChange('1x1')}
          title="Modo Tela Cheia (1x1)"
          className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1 transition-all cursor-pointer ${
            currentLayout === '1x1' 
              ? 'bg-blue-600 text-white shadow-md shadow-blue-650/10' 
              : 'text-slate-400 hover:text-white hover:bg-slate-800'
          }`}
        >
          <Square className="w-4 h-4" />
        </button>

        <button
          onClick={() => onLayoutChange('2x2')}
          title="Grid 2x2 (4 Câmeras)"
          className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1 transition-all cursor-pointer ${
            currentLayout === '2x2' 
              ? 'bg-blue-600 text-white shadow-md shadow-blue-650/10' 
              : 'text-slate-400 hover:text-white hover:bg-slate-800'
          }`}
        >
          <Grid2X2 className="w-4 h-4" />
        </button>

        <button
          onClick={() => onLayoutChange('3x3')}
          title="Grid 3x3 (9 Câmeras)"
          className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1 transition-all cursor-pointer ${
            currentLayout === '3x3' 
              ? 'bg-blue-600 text-white shadow-md shadow-blue-650/10' 
              : 'text-slate-400 hover:text-white hover:bg-slate-800'
          }`}
        >
          <Grid3X3 className="w-4 h-4" />
        </button>

        <button
          onClick={() => onLayoutChange('4x4')}
          title="Grid 4x4 (16 Câmeras - Modo Leve)"
          className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1 transition-all cursor-pointer ${
            currentLayout === '4x4' 
              ? 'bg-blue-600 text-white shadow-md shadow-blue-650/10' 
              : 'text-slate-400 hover:text-white hover:bg-slate-800'
          }`}
        >
          <LayoutGrid className="w-4 h-4" />
        </button>
      </div>

      {/* Right Controls: Clock (Date and Time), Alerts */}
      <div className="flex items-center gap-4 shrink-0">
        {/* Clock with Date and Time */}
        <div className="hidden sm:flex flex-col items-end text-slate-400 font-mono bg-slate-900/60 px-3 py-1 rounded-lg border border-slate-850 text-[10px]">
          <span className="text-slate-500 text-[8px] font-bold tracking-wider leading-none uppercase">
            {time.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}
          </span>
          <span className="text-white font-bold text-xs mt-0.5 leading-none">
            {time.toLocaleTimeString('pt-BR')}
          </span>
        </div>

        {/* Alerts Button */}
        <button
          onClick={onToggleAlerts}
          className="relative p-2 text-slate-400 hover:text-white hover:bg-slate-900 rounded-xl transition-all border border-slate-800 cursor-pointer"
          title="Central de Alertas"
        >
          <Bell className="w-4 h-4" />
          {alertCount > 0 && (
            <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center animate-bounce">
              {alertCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
};
export default Header;
