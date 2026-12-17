import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';

interface Props {
  label: string; controls: string; axis: 'x' | 'y'; value: number; min: number; max: number;
  direction?: 1 | -1; className?: string;
  onChange(value: number): void; onCommit(): void; onReset(): void;
}

export function ResizeHandle({ label, controls, axis, value, min, max, direction = 1, className = '', onChange, onCommit, onReset }: Props) {
  const drag = useRef<{ position: number; value: number; pointer: number } | null>(null);
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  useEffect(() => {
    const finish = () => {
      if (drag.current) { drag.current = null; delete document.documentElement.dataset.arenaResizing; onCommit(); }
    };
    window.addEventListener('blur', finish);
    return () => { window.removeEventListener('blur', finish); finish(); };
  }, [onCommit]);
  const stop = () => {
    if (!drag.current) return;
    drag.current = null;
    delete document.documentElement.dataset.arenaResizing;
    onCommit();
  };
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    drag.current = { position: axis === 'x' ? event.clientX : event.clientY, value, pointer: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
    document.documentElement.dataset.arenaResizing = axis;
  };
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && drag.current) { event.preventDefault(); stop(); return; }
    const forward = axis === 'x' ? 'ArrowRight' : 'ArrowDown';
    const backward = axis === 'x' ? 'ArrowLeft' : 'ArrowUp';
    let next;
    if (event.key === forward || event.key === backward) next = value + (event.key === forward ? 1 : -1) * direction * (event.shiftKey ? 40 : 10);
    else if (event.key === 'Home') next = min;
    else if (event.key === 'End') next = max;
    else return;
    event.preventDefault(); onChange(clamp(next)); onCommit();
  };
  return <div role="separator" tabIndex={0} aria-label={label} aria-controls={controls}
    aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'} aria-valuenow={Math.round(value)}
    aria-valuemin={min} aria-valuemax={Math.round(max)} aria-valuetext={`${Math.round(value)} pixels`}
    title={`${label}: drag or use arrow keys. Double-click to reset.`}
    className={`resize-handle ${axis === 'x' ? 'resize-handle-x' : 'resize-handle-y'} ${className}`} onPointerDown={start}
    onPointerMove={event => {
      const current = drag.current;
      if (current && current.pointer === event.pointerId) onChange(clamp(current.value + ((axis === 'x' ? event.clientX : event.clientY) - current.position) * direction));
    }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
    onKeyDown={key} onDoubleClick={onReset}><span aria-hidden="true" /></div>;
}
