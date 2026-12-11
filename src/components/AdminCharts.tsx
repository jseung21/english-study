"use client";

import { useState } from "react";

export type Series = { name: string; color: string; values: number[] };

/** 그룹 막대 차트 (사용자별 색상) */
export function GroupedBars({ labels, series, unit, height = 180 }: { labels: string[]; series: Series[]; unit: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const W = 720;
  const padL = 34;
  const padB = 22;
  const H = height;
  const plotW = W - padL - 6;
  const plotH = H - padB - 8;
  const groupW = plotW / labels.length;
  const barW = Math.max(1.5, (groupW * 0.8) / Math.max(1, series.length));
  const ticks = [0, 0.5, 1].map((t) => Math.round(max * t));

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img">
        {ticks.map((t) => {
          const y = 8 + plotH - (t / max) * plotH;
          return (
            <g key={t}>
              <line x1={padL} x2={W - 6} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray={t === 0 ? undefined : "3 3"} />
              <text x={padL - 4} y={y + 3} textAnchor="end" fontSize="10" fill="#94a3b8">
                {t}
              </text>
            </g>
          );
        })}
        {labels.map((l, i) => {
          const gx = padL + i * groupW + groupW * 0.1;
          return (
            <g key={l} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={padL + i * groupW} y={8} width={groupW} height={plotH} fill={hover === i ? "#f1f5f9" : "transparent"} />
              {series.map((s, k) => {
                const v = s.values[i] ?? 0;
                const h = (v / max) * plotH;
                return <rect key={s.name} x={gx + k * barW} y={8 + plotH - h} width={barW - 0.5} height={h} rx={1.5} fill={s.color} />;
              })}
              {(i % Math.ceil(labels.length / 10) === 0 || i === labels.length - 1) && (
                <text x={padL + i * groupW + groupW / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="#94a3b8">
                  {l}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="absolute top-0 right-0 rounded-lg bg-white/95 border border-slate-200 shadow px-3 py-2 text-xs">
          <div className="font-semibold mb-1">{labels[hover]}</div>
          {series.map((s) => (
            <div key={s.name} className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
              {s.name}: <b>{s.values[hover] ?? 0}</b>
              {unit}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Legend({ series }: { series: { name: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-3 text-xs text-slate-600">
      {series.map((s) => (
        <span key={s.name} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
          {s.name}
        </span>
      ))}
    </div>
  );
}

export function Bar({ value, color, label }: { value: number; color: string; label?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
      </div>
      {label && <div className="text-[11px] text-slate-500 mt-1">{label}</div>}
    </div>
  );
}

/** 90일 진행 격자 */
export function DayGrid({ ratio, recommended, titles, color }: { ratio: Record<number, number>; recommended: number; titles: Record<number, string>; color: string }) {
  return (
    <div className="grid gap-1 max-w-2xl" style={{ gridTemplateColumns: "repeat(15, minmax(0, 1fr))" }}>
      {Array.from({ length: 90 }, (_, i) => i + 1).map((d) => {
        const r = ratio[d] ?? 0;
        const hasSent = d in ratio;
        return (
          <div
            key={d}
            title={`${d}일차 ${titles[d] ?? ""} · ${hasSent ? Math.round(r * 100) + "%" : "문장 없음"}`}
            className={`aspect-square rounded-[4px] text-[9px] flex items-center justify-center ${d === recommended ? "ring-2 ring-amber-400" : ""}`}
            style={{
              background: !hasSent ? "#f8fafc" : r >= 1 ? color : r > 0 ? color + Math.round(30 + r * 150).toString(16).padStart(2, "0") : "#f1f5f9",
              color: r >= 1 ? "white" : "#64748b",
            }}
          >
            {d}
          </div>
        );
      })}
    </div>
  );
}
