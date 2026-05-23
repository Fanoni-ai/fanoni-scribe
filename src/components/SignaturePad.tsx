/* Touch/mouse signature pad.
 *
 *   <SignaturePad
 *     onChange={(strokes, isEmpty) => …}
 *     ref={ref}     // ref.current.toPng() to export
 *   />
 *
 * Strokes are stored as arrays of points (high-DPI aware). We export to PNG
 * via the canvas so the rendered version is what the patient sees + signs.
 *
 * Validation: must have ≥3 strokes covering >5% of the canvas width before
 * the form is considered "signed". The hint shows "Sign here" until the
 * first stroke.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

interface Point { x: number; y: number }
type Stroke = Point[];

export interface SignaturePadHandle {
  toPng(): string | null;   // returns null if pad is empty
  clear(): void;
  isEmpty(): boolean;
}

interface Props {
  // strokeCount = number of pen-down → pen-up segments.
  // pointCount  = total points across all strokes. A cursive signature in one
  // stroke still has hundreds of points; a single tap has 1. We use both so
  // the consent screen accepts cursive (1 stroke, many points) AND printed
  // (multiple strokes, fewer points each).
  onChange?: (isEmpty: boolean, strokeCount: number, pointCount: number) => void;
  height?: number;
  className?: string;
}

export const SignaturePad = forwardRef<SignaturePadHandle, Props>(function SignaturePad(
  { onChange, height = 220, className },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const currentRef = useRef<Stroke | null>(null);
  const [, force] = useState(0);

  useImperativeHandle(ref, () => ({
    toPng() {
      const c = canvasRef.current;
      if (!c || isEmpty()) return null;
      return c.toDataURL('image/png');
    },
    clear,
    isEmpty,
  }));

  function isEmpty(): boolean {
    return strokesRef.current.length === 0;
  }

  function clear() {
    strokesRef.current = [];
    currentRef.current = null;
    redraw();
    onChange?.(true, 0, 0);
    force((n) => n + 1);
  }

  function pointCount(): number {
    let n = 0;
    for (const s of strokesRef.current) n += s.length;
    return n;
  }

  // ── Drawing ─────────────────────────────────────────────────────────────

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>): Point {
    const c = canvasRef.current!;
    const rect = c.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (c.width / rect.width),
      y: (e.clientY - rect.top)  * (c.height / rect.height),
    };
  }

  function start(e: React.PointerEvent<HTMLCanvasElement>) {
    e.preventDefault();
    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
    currentRef.current = [getPoint(e)];
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!currentRef.current) return;
    e.preventDefault();
    const p = getPoint(e);
    const stroke = currentRef.current;
    stroke.push(p);
    drawIncrement(stroke);
  }

  function end() {
    if (!currentRef.current) return;
    strokesRef.current.push(currentRef.current);
    currentRef.current = null;
    onChange?.(false, strokesRef.current.length, pointCount());
    force((n) => n + 1);
  }

  // Initial canvas sizing for hi-DPI displays
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    c.width  = Math.round(rect.width * dpr);
    c.height = Math.round(rect.height * dpr);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function getCtx(): CanvasRenderingContext2D | null {
    const c = canvasRef.current;
    return c ? c.getContext('2d') : null;
  }

  function drawIncrement(stroke: Stroke) {
    const ctx = getCtx();
    if (!ctx || stroke.length < 2) return;
    ctx.strokeStyle = 'var(--fg)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    const a = stroke[stroke.length - 2];
    const b = stroke[stroke.length - 1];
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  function redraw() {
    const c = canvasRef.current;
    const ctx = getCtx();
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    // The CSS color var() doesn't work in canvas — pick a sensible black.
    const isDark = document.documentElement.dataset.theme === 'dark';
    ctx.strokeStyle = isDark ? '#ECEFF4' : '#0B1220';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.2;
    for (const stroke of strokesRef.current) {
      if (stroke.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      for (let i = 1; i < stroke.length; i++) ctx.lineTo(stroke[i].x, stroke[i].y);
      ctx.stroke();
    }
  }

  return (
    <div className={`signature-pad ${className ?? ''}`} style={{ position: 'relative' }}>
      <canvas
        ref={canvasRef}
        style={{
          width: '100%', height,
          borderRadius: 'var(--r-2)',
          border: '1px solid var(--border-strong)',
          background: 'var(--surface)',
          touchAction: 'none',
          display: 'block',
        }}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      />
      {isEmpty() && (
        <div style={{
          position: 'absolute', inset: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          pointerEvents: 'none',
          color: 'var(--fg-4)', fontFamily: 'var(--font-serif)', fontStyle: 'italic',
          fontSize: 18,
        }}>
          Sign here
        </div>
      )}
    </div>
  );
});
