import React from 'react';
import type { Camera, GridLayout } from '../types/camera';
import { CameraCard } from './CameraCard';

interface MonitoringGridProps {
  cameras: Camera[];
  layout: GridLayout;
}

export const MonitoringGrid: React.FC<MonitoringGridProps> = ({
  cameras,
  layout
}) => {
  // Dynamic Grid Class based on layout preset
  const getGridClass = () => {
    switch (layout) {
      case '1x1':
        return 'grid-cols-1 max-w-5xl mx-auto';
      case '2x2':
        return 'grid-cols-1 md:grid-cols-2';
      case '3x3':
        return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';
      case '4x4':
        return 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4';
      default:
        return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';
    }
  };

  return (
    <div className="flex-1 p-6 flex flex-col h-[calc(100vh-72px)] overflow-y-auto custom-scrollbar">
      {/* Cameras Grid Container */}
      <div className={`grid gap-5 transition-all ${getGridClass()}`}>
        {cameras.map((camera) => (
          <CameraCard
            key={camera.id}
            camera={camera}
          />
        ))}

        {cameras.length === 0 && (
          <div className="col-span-full py-16 text-center text-slate-500 text-xs">
            Nenhuma câmera encontrada na listagem ativa.
          </div>
        )}
      </div>
    </div>
  );
};
export default MonitoringGrid;
