"use client";

// 브라우저 내장 음성 합성(TTS)과 음성 인식(STT) 도우미

let cachedVoice: SpeechSynthesisVoice | null | undefined;

function pickVoice(): SpeechSynthesisVoice | null {
  if (cachedVoice !== undefined) return cachedVoice;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null; // 아직 로딩 전
  const prefer = [
    (v: SpeechSynthesisVoice) => v.lang === "en-US" && /Google|Samantha|Aria|Jenny|Natural/i.test(v.name),
    (v: SpeechSynthesisVoice) => v.lang === "en-US",
    (v: SpeechSynthesisVoice) => v.lang.startsWith("en"),
  ];
  for (const p of prefer) {
    const v = voices.find(p);
    if (v) return (cachedVoice = v);
  }
  return (cachedVoice = null);
}

let cachedKoVoice: SpeechSynthesisVoice | null | undefined;
function pickKoVoice(): SpeechSynthesisVoice | null {
  if (cachedKoVoice !== undefined) return cachedKoVoice;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;
  return (cachedKoVoice = voices.find((v) => v.lang === "ko-KR" && /Google|Yuna|Sun-?Hi|Natural/i.test(v.name)) ?? voices.find((v) => v.lang.startsWith("ko")) ?? null);
}

/** 한국어 문장 읽기 (뜻 먼저 듣기용) */
export function speakKo(text: string, rate = 1): Promise<void> {
  return new Promise((resolve) => {
    if (!canSpeak()) return resolve();
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ko-KR";
    u.rate = rate;
    const v = pickKoVoice();
    if (v) u.voice = v;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}

export function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function speak(text: string, rate = 0.95): Promise<void> {
  return new Promise((resolve) => {
    if (!canSpeak()) return resolve();
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = rate;
    const v = pickVoice();
    if (v) u.voice = v;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}

/* ---------- 음성 인식 ---------- */

type RecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function canRecognize(): boolean {
  return getRecognitionCtor() !== null;
}

export function listenOnce(timeoutMs = 9000): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return reject(new Error("이 브라우저는 음성 인식을 지원하지 않습니다. (Chrome/Edge/Safari 권장)"));
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    rec.continuous = false;
    let done = false;
    const timer = setTimeout(() => {
      if (!done) rec.stop();
    }, timeoutMs);
    rec.onresult = (e) => {
      done = true;
      clearTimeout(timer);
      const alts: string[] = [];
      const r = e.results[0];
      for (let i = 0; i < r.length; i++) alts.push(r[i].transcript);
      resolve(alts);
    };
    rec.onerror = (e) => {
      done = true;
      clearTimeout(timer);
      if (e.error === "no-speech") resolve([]);
      else if (e.error === "not-allowed") reject(new Error("마이크 권한이 필요합니다."));
      else reject(new Error("음성 인식 오류: " + e.error));
    };
    rec.onend = () => {
      clearTimeout(timer);
      if (!done) resolve([]);
    };
    rec.start();
  });
}

function normalize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9' ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** 단어 단위 LCS 기반 일치율(0~100)과 단어별 일치 여부 */
export function compareSpeech(target: string, spoken: string): { score: number; marks: { word: string; ok: boolean }[] } {
  const raw = target.split(/\s+/).filter(Boolean);
  const t = raw.map((w) => normalize(w).join(""));
  const s = normalize(spoken);
  const n = t.length,
    m = s.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = t[i] && t[i] === s[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ok = new Array(n).fill(false);
  let i = 0,
    j = 0;
  while (i < n && j < m) {
    if (t[i] && t[i] === s[j]) {
      ok[i] = true;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const valid = t.filter(Boolean).length || 1;
  const score = Math.round((dp[0][0] / valid) * 100);
  return { score, marks: raw.map((w, k) => ({ word: w, ok: ok[k] || !t[k] })) };
}
