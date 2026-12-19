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
  onspeechstart: (() => void) | null;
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

/** 학습자가 이 영어 문장을 천천히 끝까지 말하는 데 필요한 시간(ms). 단어당 0.6초, 최소 3초 */
export function sentenceDurationMs(en: string): number {
  const words = normalize(en);
  return Math.max(3000, words.length * 600, words.join("").length * 120);
}

const FIRST_WORD_WAIT_MS = 9000; // 첫마디를 기다리는 시간
const SETTLE_MS = 1500; // 보장 시간이 지난 뒤, 말이 이만큼 끊기면 종료

/**
 * 문장 길이만큼 녹음 시간을 보장하는 음성 인식.
 * - 첫마디가 인식된 때부터 sentenceDurationMs 동안은 중간에 쉬어도 끝내지 않는다.
 * - 그 뒤에도 말하는 중이면 계속 듣고, 말이 끊기면 끝낸다.
 * - 브라우저가 먼저 인식을 끝내면 다시 시작해 앞에서 들은 말에 이어 붙인다.
 * signal로 취소하면 null, 들린 말이 없으면 빈 배열을 돌려준다.
 */
export function listenForSentence(target: string, signal?: AbortSignal): Promise<string[] | null> {
  return new Promise((resolve, reject) => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return reject(new Error("이 브라우저는 음성 인식을 지원하지 않습니다. (Chrome/Edge/Safari 권장)"));
    if (signal?.aborted) return resolve(null);

    const need = sentenceDurationMs(target);
    const startedAt = Date.now();
    let soundAt = 0; // 소리가 처음 감지된 때
    let firstAt = 0; // 첫마디가 인식된 때
    let lastAt = 0; // 인식 내용이 마지막으로 바뀐 때
    let lastText = "";
    let committed: string[][] = []; // 끝난 인식 세션들의 구절(구절마다 후보 여러 개)
    let current: string[][] = []; // 진행 중인 세션의 구절
    let rec: InstanceType<RecognitionCtor> | null = null;
    let stopping = false;
    let settled = false;
    let quickEnds = 0;

    const cleanup = () => {
      settled = true;
      clearInterval(ticker);
      signal?.removeEventListener("abort", onAbort);
    };
    const finish = () => {
      if (settled) return;
      cleanup();
      resolve(joinSegments([...committed, ...current]));
    };
    const fail = (message: string) => {
      if (settled) return;
      if (committed.length || current.length) return finish(); // 이미 들은 말이 있으면 그것으로 채점
      cleanup();
      reject(new Error(message));
    };
    const onAbort = () => {
      if (settled) return;
      cleanup();
      rec?.abort();
      resolve(null);
    };
    const stop = () => {
      if (stopping) return;
      stopping = true;
      try {
        rec?.stop(); // 마지막 구절의 최종 결과를 받은 뒤 onend에서 종료
      } catch {}
      setTimeout(finish, 1500); // onend가 오지 않는 브라우저 대비
    };

    const startSession = () => {
      const r = new Ctor();
      const sessionAt = Date.now();
      rec = r;
      r.lang = "en-US";
      r.interimResults = true;
      r.maxAlternatives = 3;
      r.continuous = true;
      r.onspeechstart = () => {
        if (!soundAt) soundAt = Date.now();
      };
      r.onresult = (e) => {
        if (settled) return;
        current = Array.from(e.results, (seg) => Array.from(seg, (a) => a.transcript.trim())).filter((seg) => seg[0]);
        const text = current.map((seg) => seg[0]).join(" ");
        if (text && text !== lastText) {
          lastText = text;
          lastAt = Date.now();
          if (!firstAt) firstAt = lastAt;
        }
      };
      r.onerror = (e) => {
        if (e.error === "no-speech" || e.error === "aborted") return; // onend에서 이어서 듣기
        if (e.error === "not-allowed" || e.error === "service-not-allowed") fail("마이크 권한이 필요합니다.");
        else fail("음성 인식 오류: " + e.error);
      };
      r.onend = () => {
        if (settled) return;
        if (stopping) return finish();
        committed = [...committed, ...current];
        current = [];
        lastText = "";
        quickEnds = Date.now() - sessionAt < 300 ? quickEnds + 1 : 0;
        if (quickEnds >= 5) return fail("음성 인식을 시작하지 못했어요. 다시 시도해 주세요.");
        try {
          startSession();
        } catch {
          fail("음성 인식을 시작하지 못했어요. 다시 시도해 주세요.");
        }
      };
      r.start();
    };

    const ticker = setInterval(() => {
      const now = Date.now();
      if (!firstAt) {
        // 기다리는 시간이 끝날 무렵 말을 시작했어도 문장 길이만큼은 더 듣는다
        if (now >= Math.max(startedAt + Math.max(FIRST_WORD_WAIT_MS, need), soundAt ? soundAt + need : 0)) stop();
      } else if (now >= firstAt + need && (now - lastAt >= SETTLE_MS || now >= firstAt + need * 2 + 5000)) stop();
    }, 100);

    signal?.addEventListener("abort", onAbort);
    try {
      startSession();
    } catch {
      fail("음성 인식을 시작하지 못했어요. 다시 시도해 주세요.");
    }
  });
}

/** 나뉘어 인식된 구절을 한 문장으로 이어 붙인 후보들. 안드로이드 크롬은 앞 구절을 포함해 다시 보내므로 겹치면 교체한다 */
function joinSegments(segments: string[][]): string[] {
  const merged: string[][] = [];
  for (const seg of segments) {
    const prev = merged[merged.length - 1];
    const a = prev ? normalize(prev[0]) : [];
    const b = normalize(seg[0]);
    if (prev && a.length <= b.length && a.every((w, i) => w === b[i])) merged[merged.length - 1] = seg;
    else merged.push(seg);
  }
  if (!merged.length) return [];
  const n = Math.max(...merged.map((seg) => seg.length));
  const out = Array.from({ length: n }, (_, k) => merged.map((seg) => seg[k] || seg[0]).join(" "));
  return [...new Set(out)];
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
