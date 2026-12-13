"use client";

import { useCallback, useEffect, useRef } from "react";

/** 한 획: t=pen|hl(형광펜), c=색, w=굵기(px), p=[x0,y0,x1,y1,...] (기록 좌표계) */
export type Stroke = { t: "pen" | "hl"; c: string; w: number; p: number[] };
export type InkTool = { kind: "pen" | "hl" | "eraser"; color: string; width: number };

const HL_ALPHA = 0.35;

function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, sx: number) {
  const p = s.p;
  if (p.length < 2) return;
  ctx.save();
  ctx.strokeStyle = s.c;
  ctx.fillStyle = s.c;
  ctx.lineWidth = s.w;
  ctx.lineCap = s.t === "hl" ? "butt" : "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = s.t === "hl" ? HL_ALPHA : 1;
  if (p.length === 2) {
    // 점 하나
    ctx.beginPath();
    ctx.arc(p[0] * sx, p[1], s.w / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(p[0] * sx, p[1]);
    for (let i = 2; i < p.length - 2; i += 2) {
      const mx = ((p[i] + p[i + 2]) / 2) * sx;
      const my = (p[i + 1] + p[i + 3]) / 2;
      ctx.quadraticCurveTo(p[i] * sx, p[i + 1], mx, my);
    }
    ctx.lineTo(p[p.length - 2] * sx, p[p.length - 1]);
    ctx.stroke();
  }
  ctx.restore();
}

function hits(s: Stroke, x: number, y: number, r: number): boolean {
  const rr = (r + s.w / 2) ** 2;
  const p = s.p;
  for (let i = 0; i < p.length; i += 2) {
    const dx = p[i] - x;
    const dy = p[i + 1] - y;
    if (dx * dx + dy * dy <= rr) return true;
    if (i + 3 < p.length) {
      // 선분까지 거리
      const ax = p[i],
        ay = p[i + 1],
        bx = p[i + 2],
        by = p[i + 3];
      const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
      if (l2 > 0) {
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2));
        const qx = ax + t * (bx - ax) - x;
        const qy = ay + t * (by - ay) - y;
        if (qx * qx + qy * qy <= rr) return true;
      }
    }
  }
  return false;
}

/**
 * 본문 위에 겹치는 투명 그림판.
 * - active=false 이면 그림만 보이고 터치는 아래 글자로 통과
 * - scaleX: 기록할 때와 지금의 본문 폭이 다를 때 가로 비율
 * - fingerDraw=false 이면 펜·마우스로만 그리고 손가락은 스크롤
 */
export default function InkLayer({
  strokes,
  onChange,
  active,
  tool,
  scaleX,
  fingerDraw,
  onPenDetected,
  hidden,
}: {
  strokes: Stroke[];
  onChange: (next: Stroke[]) => void;
  active: boolean;
  tool: InkTool;
  scaleX: number;
  fingerDraw: boolean;
  onPenDetected?: () => void;
  hidden?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef(strokes);
  const drawing = useRef<{ id: number; s: Stroke } | null>(null);
  const erasing = useRef<{ id: number; removed: Set<number> } | null>(null);
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });

  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  const render = useCallback(
    (extra?: Stroke | null, skip?: Set<number>) => {
      const cv = canvasRef.current;
      if (!cv) return;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      const { w, h, dpr } = sizeRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      strokesRef.current.forEach((s, i) => {
        if (!skip?.has(i)) drawStroke(ctx, s, scaleX);
      });
      if (extra) drawStroke(ctx, extra, scaleX);
    },
    [scaleX],
  );

  // 부모(본문) 크기에 맞춰 캔버스 크기 조정
  useEffect(() => {
    const cv = canvasRef.current;
    const parent = cv?.parentElement;
    if (!cv || !parent) return;
    const fit = () => {
      const w = parent.clientWidth;
      const h = parent.scrollHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      sizeRef.current = { w, h, dpr };
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
      render();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [render]);

  useEffect(() => {
    render();
  }, [strokes, render]);

  const pos = (e: PointerEvent | React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scaleX, y: e.clientY - r.top };
  };

  const allowed = (e: React.PointerEvent) => {
    if (e.pointerType === "pen") onPenDetected?.();
    if (e.pointerType === "touch" && !fingerDraw) return false;
    return e.button === 0 || e.pointerType !== "mouse";
  };

  const eraseAt = (x: number, y: number) => {
    const er = erasing.current;
    if (!er) return;
    let changed = false;
    strokesRef.current.forEach((s, i) => {
      if (!er.removed.has(i) && hits(s, x, y, 10 / scaleX)) {
        er.removed.add(i);
        changed = true;
      }
    });
    if (changed) render(null, er.removed);
  };

  function onDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!active || !allowed(e)) return;
    e.preventDefault();
    canvasRef.current!.setPointerCapture(e.pointerId);
    const { x, y } = pos(e);
    if (tool.kind === "eraser") {
      erasing.current = { id: e.pointerId, removed: new Set() };
      eraseAt(x, y);
      return;
    }
    const s: Stroke = { t: tool.kind, c: tool.color, w: tool.width, p: [Math.round(x * 10) / 10, Math.round(y * 10) / 10] };
    drawing.current = { id: e.pointerId, s };
    render(s);
  }

  function onMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (erasing.current?.id === e.pointerId) {
      const { x, y } = pos(e);
      eraseAt(x, y);
      return;
    }
    const d = drawing.current;
    if (!d || d.id !== e.pointerId) return;
    const events = typeof e.nativeEvent.getCoalescedEvents === "function" ? e.nativeEvent.getCoalescedEvents() : [e.nativeEvent];
    const p = d.s.p;
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const { x, y } = pos(ev);
      const lx = p[p.length - 2],
        ly = p[p.length - 1];
      if ((x - lx) ** 2 + (y - ly) ** 2 < 2) continue; // 너무 촘촘한 점은 생략
      p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    }
    render(d.s);
  }

  function onUp(e: React.PointerEvent<HTMLCanvasElement>) {
    if (erasing.current?.id === e.pointerId) {
      const removed = erasing.current.removed;
      erasing.current = null;
      if (removed.size) onChange(strokesRef.current.filter((_, i) => !removed.has(i)));
      return;
    }
    const d = drawing.current;
    if (!d || d.id !== e.pointerId) return;
    drawing.current = null;
    onChange([...strokesRef.current, d.s]);
  }

  return (
    <canvas
      ref={canvasRef}
      className="absolute left-0 top-0"
      style={{
        pointerEvents: active ? "auto" : "none",
        touchAction: active && fingerDraw ? "none" : "pan-y",
        mixBlendMode: "multiply",
        visibility: hidden ? "hidden" : "visible",
        cursor: active ? (tool.kind === "eraser" ? "cell" : "crosshair") : "default",
        zIndex: 5,
      }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    />
  );
}
