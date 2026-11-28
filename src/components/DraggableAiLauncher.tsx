'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ScalePodsTooltip } from '@/components/ui/Tooltip';
import { ScalePodsNeuralPulse } from '@/components/ui/animations';

const POS_STORAGE_KEY = 'scalepods_ai_launcher_pos_v1';
const LAUNCHER_SIZE = 54;
const VIEWPORT_MARGIN = 16;
const DRAG_THRESHOLD_PX = 5;

function clampPosition(x: number, y: number): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 0, y: 0 };
  const maxX = Math.max(VIEWPORT_MARGIN, window.innerWidth - LAUNCHER_SIZE - VIEWPORT_MARGIN);
  const maxY = Math.max(VIEWPORT_MARGIN, window.innerHeight - LAUNCHER_SIZE - VIEWPORT_MARGIN);
  return {
    x: Math.round(Math.min(maxX, Math.max(VIEWPORT_MARGIN, x))),
    y: Math.round(Math.min(maxY, Math.max(VIEWPORT_MARGIN, y))),
  };
}

export interface DraggableAiLauncherProps {
  isOpen: boolean;
  isStreaming?: boolean;
  onToggle: () => void;
}

export function DraggableAiLauncher({
  isOpen,
  isStreaming = false,
  onToggle,
}: DraggableAiLauncherProps) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const posRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    hasDragged: boolean;
  } | null>(null);

  useEffect(() => {
    const defaultPos = () =>
      clampPosition(window.innerWidth - LAUNCHER_SIZE - 22, window.innerHeight - LAUNCHER_SIZE - 22);

    try {
      const raw = localStorage.getItem(POS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          const clamped = clampPosition(parsed.x, parsed.y);
          posRef.current = clamped;
          setPos(clamped);
        } else {
          const d = defaultPos();
          posRef.current = d;
          setPos(d);
        }
      } else {
        const d = defaultPos();
        posRef.current = d;
        setPos(d);
      }
    } catch {
      const d = defaultPos();
      posRef.current = d;
      setPos(d);
    }

    const handleResize = () => {
      const clamped = clampPosition(posRef.current.x, posRef.current.y);
      posRef.current = clamped;
      setPos(clamped);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (!pos) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: posRef.current.x,
      originY: posRef.current.y,
      hasDragged: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startClientX;
    const dy = e.clientY - st.startClientY;
    if (!st.hasDragged && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      st.hasDragged = true;
      setIsDragging(true);
    }
    if (st.hasDragged) {
      const next = clampPosition(st.originX + dx, st.originY + dy);
      posRef.current = next;
      setPos(next);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setIsDragging(false);

    if (st.hasDragged) {
      try {
        localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(posRef.current));
      } catch {}
    } else {
      onToggle();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggle();
    }
  };

  return (
    <ScalePodsTooltip content="ScalePods AI Copilot (Drag to move)" side="left">
      <button
        type="button"
        data-testid="draggable-ai-launcher"
        aria-label="Toggle ScalePods AI Copilot (Drag to move)"
        aria-pressed={isOpen}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        style={{
          width: `${LAUNCHER_SIZE}px`,
          height: `${LAUNCHER_SIZE}px`,
          transform: `translate3d(${pos.x}px, ${pos.y}px, 0) scale(${isOpen ? 0.85 : isDragging ? 1.06 : 1})`,
          touchAction: 'none',
        }}
        className={`fixed top-0 left-0 z-40 rounded-2xl border flex items-center justify-center shadow-2xl select-none transition-opacity duration-150 ${
          isOpen
            ? 'opacity-0 pointer-events-none'
            : 'opacity-100 pointer-events-auto'
        } ${
          isStreaming
            ? 'bg-[#101013] border-blue-500/60 shadow-[0_0_24px_rgba(59,130,246,0.28)]'
            : 'bg-[#101013] border-white/[0.14] hover:border-blue-500/50 hover:bg-[#16161A]'
        } ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      >
        {/* Subtle Pod orbital halo */}
        {isStreaming ? (
          <ScalePodsNeuralPulse size={38} className="text-blue-400" />
        ) : (
          <span className="relative flex items-center justify-center w-10 h-10">
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-full border border-blue-500/30 sp-status-breathe"
            />
            <img
              src="/brand/scalepods-icon.png"
              alt="ScalePods AI"
              draggable={false}
              className="w-7 h-7 object-contain pointer-events-none rounded-md"
            />
          </span>
        )}
      </button>
    </ScalePodsTooltip>
  );
}
