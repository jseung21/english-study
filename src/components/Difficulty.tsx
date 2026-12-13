"use client";

export const DIFFICULTY_LABEL = ["", "아주 쉬움", "쉬움", "보통", "어려움", "아주 어려움"];

/** 난이도 별 표시 (★ 1~5) */
export function DifficultyStars({ value, size = "sm", showLabel = true }: { value: number | null | undefined; size?: "xs" | "sm" | "md"; showLabel?: boolean }) {
  if (!value) return null;
  const cls = size === "xs" ? "text-xs" : size === "md" ? "text-lg" : "text-sm";
  return (
    <span className={`inline-flex items-center gap-1.5 ${cls}`} title={`난이도 ${value}/5 · ${DIFFICULTY_LABEL[value]}`}>
      <span className="text-[0.85em] text-slate-500">난이도</span>
      <span className="tracking-tight leading-none" aria-label={`난이도 별 ${value}개`}>
        <span className="text-amber-400">{"★".repeat(value)}</span>
        <span className="text-slate-300">{"★".repeat(5 - value)}</span>
      </span>
      {showLabel && <span className="text-[0.85em] text-slate-500">{DIFFICULTY_LABEL[value]}</span>}
    </span>
  );
}

/** 관리자용 난이도 선택 (같은 별을 다시 누르면 지움) */
export function DifficultyPicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex" role="radiogroup" aria-label="난이도">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(value === n ? null : n)}
            className={`text-3xl leading-none px-0.5 transition hover:scale-110 ${value && n <= value ? "text-amber-400" : "text-slate-300 hover:text-amber-200"}`}
            title={`${n} · ${DIFFICULTY_LABEL[n]}`}
          >
            ★
          </button>
        ))}
      </div>
      <span className="text-sm text-slate-500">{value ? `${value}/5 · ${DIFFICULTY_LABEL[value]}` : "미정 (별을 눌러 선택)"}</span>
    </div>
  );
}
