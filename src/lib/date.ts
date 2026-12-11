/** 한국 시간 기준 YYYY-MM-DD */
export function kstToday(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function formatKoreanDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][date.getUTCDay()];
  return `${y}년 ${m}월 ${d}일 (${weekday})`;
}

/** 오늘(또는 어제)부터 거꾸로 이어지는 연속 학습일 수 */
export function streakFrom(dates: Iterable<string>): number {
  const set = new Set(dates);
  let start = 0;
  if (!set.has(kstToday(0))) {
    if (!set.has(kstToday(-1))) return 0;
    start = -1;
  }
  let n = 0;
  while (set.has(kstToday(start - n))) n++;
  return n;
}

export function countWords(text: string): number {
  const m = text.trim().match(/[A-Za-z0-9'’-]+/g);
  return m ? m.length : 0;
}
