import React, { useState, useRef } from 'react';
import type { MouseEvent, WheelEvent } from 'react';
import { ZoomIn, Move } from 'lucide-react';

interface ZoomableImageProps {
  src: string;
  alt: string;
  className?: string;
}

export const ZoomableImage: React.FC<ZoomableImageProps> = ({ src, alt, className = '' }) => {
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  
  const containerRef = useRef<HTMLDivElement | null>(null);

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const zoomFactor = 0.15;
    let newScale = scale + (e.deltaY < 0 ? zoomFactor : -zoomFactor);
    newScale = Math.min(Math.max(1, newScale), 5); // Bound scale between 1x and 5x
    
    setScale(newScale);
    
    // Reset translation if scale is reset back to 1
    if (newScale === 1) {
      setPosition({ x: 0, y: 0 });
    }
  };

  const handleMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (scale <= 1) return; // Only allow panning if zoomed in
    e.preventDefault();
    setIsDragging(true);
    setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y });
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!isDragging || scale <= 1) return;
    e.preventDefault();
    
    const newX = e.clientX - dragStart.x;
    const newY = e.clientY - dragStart.y;
    
    // Bounds check to prevent panning too far offscreen
    const limitX = (scale - 1) * (containerRef.current?.clientWidth || 300) / 2;
    const limitY = (scale - 1) * (containerRef.current?.clientHeight || 200) / 2;
    
    setPosition({
      x: Math.min(Math.max(-limitX, newX), limitX),
      y: Math.min(Math.max(-limitY, newY), limitY)
    });
  };

  const handleMouseUpOrLeave = () => {
    setIsDragging(false);
  };

  const resetZoom = () => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
  };

  return (
    <div 
      ref={containerRef}
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUpOrLeave}
      onMouseLeave={handleMouseUpOrLeave}
      className={`relative overflow-hidden cursor-zoom-in bg-slate-950 rounded-xl select-none group border border-slate-800 ${className}`}
      style={{ cursor: scale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'zoom-in' }}
    >
      {/* Zoomed Image */}
      <img
        src={src}
        alt={alt}
        className="w-full h-full object-contain pointer-events-none transition-transform duration-75 ease-out"
        style={{
          transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
        }}
      />

      {/* Floating Zoom HUD Indicator */}
      <div className="absolute bottom-3 right-3 flex items-center gap-2 bg-slate-900/80 backdrop-blur border border-slate-700/60 rounded-lg px-2.5 py-1 text-[11px] font-mono text-slate-300 pointer-events-none transition-opacity group-hover:opacity-100">
        {scale > 1 ? <Move className="w-3.5 h-3.5 text-blue-400" /> : <ZoomIn className="w-3.5 h-3.5 text-slate-400" />}
        <span>Zoom: {scale.toFixed(1)}x</span>
      </div>

      {/* Reset Zoom Quick Control */}
      {scale > 1 && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            resetZoom();
          }}
          className="absolute top-3 right-3 bg-blue-600 hover:bg-blue-500 text-white rounded-lg px-2 py-1 text-[10px] font-semibold border border-blue-500 transition-colors shadow-md cursor-pointer"
        >
          Redefinir
        </button>
      )}

      {/* Small Overlay Help Instruction */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2 text-center text-[10px] text-slate-400 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
        Gire a roda do mouse para dar Zoom. Clique e arraste para navegar.
      </div>
    </div>
  );
};
export default ZoomableImage;
