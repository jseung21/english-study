// 모든 날짜는 한국 시간(Asia/Seoul) 기준 YYYY-MM-DD 문자열로 다룹니다.

export function todaySeoul(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function addDays(date: string, n: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function diffDays(a: string, b: string): number {
  const da = new Date(a + "T00:00:00Z").getTime();
  const db = new Date(b + "T00:00:00Z").getTime();
  return Math.round((da - db) / 86400000);
}

export function formatKo(date: string): string {
  const d = new Date(date + "T00:00:00Z");
  const w = ["일", "월", "화", "수", "목", "금", "토"][d.getUTCDay()];
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${w})`;
}

/** 오늘 기준 연속 학습일 수. 오늘 기록이 없으면 어제부터 셉니다. */
export function streak(activeDates: Set<string>): number {
  let day = todaySeoul();
  if (!activeDates.has(day)) day = addDays(day, -1);
  let n = 0;
  while (activeDates.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

export function wordCount(text: string): number {
  const m = text.trim().match(/[A-Za-z][A-Za-z'’-]*/g);
  return m ? m.length : 0;
}
