"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMe } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { fetchAll } from "@/lib/fetchAll";
import { formatKo } from "@/lib/date";
import { computeSpeakNext, type SpeakActivity } from "@/lib/speakNext";
import { canRecognize, compareSpeech, listenOnce, speak, speakKo, stopSpeaking } from "@/lib/speech";
import type { SpeakDay, SpeakProgress, SpeakSentence } from "@/lib/types";
import SpeakTest, { type TestResult } from "@/components/SpeakTest";
import { LessonPages, lessonPageCount } from "@/components/LessonViewer";

type ProgMap = Record<number, SpeakProgress>;

export default function SpeakPage() {
  const me = useMe();
  const target = me.speak_repeat_target;
  const uid = me.userId;

  const [days, setDays] = useState<SpeakDay[]>([]);
  const [dayIds, setDayIds] = useState<Record<number, number[]>>({});
  const [prog, setProg] = useState<ProgMap>({});
  const [day, setDay] = useState<number>(1);
  const [sentences, setSentences] = useState<SpeakSentence[]>([]);
  const [showPicker, setShowPicker] = useState(false);
  const [showExplain, setShowExplain] = useState(false);
  const [hideEn, setHideEn] = useState(false);
  const [hideKo, setHideKo] = useState(false);
  const [starredOnly, setStarredOnly] = useState(false);
  const [rate, setRate] = useState(0.95);
  const [focus, setFocus] = useState<number | null>(null);
  const [testing, setTesting] = useState(false);
  const [showLesson, setShowLesson] = useState(false);
  // 다른 일차로 넘어가면 설명은 접어 둔다
  useEffect(() => {
    setShowLesson(false);
  }, [day]);
  const [tests, setTests] = useState<Record<number, TestResult[]>>({});
  const [doneDays, setDoneDays] = useState<Record<number, string>>({}); // 학습완료 회차 → 완료 시각
  const startedAt = useRef(false);
  const [loading, setLoading] = useState(true);

  // 저장된 화면 설정 복원
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem("speak-ui") ?? "{}");
      if (typeof s.rate === "number") setRate(s.rate);
      if (typeof s.hideEn === "boolean") setHideEn(s.hideEn);
      if (typeof s.hideKo === "boolean") setHideKo(s.hideKo);
    } catch {}
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("speak-ui", JSON.stringify({ rate, hideEn, hideKo }));
    } catch {}
  }, [rate, hideEn, hideKo]);

  // 전체 일차 목록 + 내 진행도
  useEffect(() => {
    const sb = supabase();
    (async () => {
      const [{ data: d }, ids, p] = await Promise.all([
        sb.from("speak_days").select("day,title,explanation,vocab").order("day"),
        fetchAll<{ id: number; day: number }>((a, b) => sb.from("speak_sentences").select("id,day").order("id").range(a, b)),
        fetchAll<SpeakProgress>((a, b) =>
          sb.from("speak_progress").select("sentence_id,read_count,starred,last_read_at").eq("user_id", uid).order("sentence_id").range(a, b),
        ),
      ]);
      setDays((d as SpeakDay[]) ?? []);
      const m: Record<number, number[]> = {};
      ids.forEach((r) => (m[r.day] ??= []).push(r.id));
      setDayIds(m);
      const pm: ProgMap = {};
      p.forEach((r) => (pm[r.sentence_id] = r));
      setProg(pm);
      const { data: t } = await sb
        .from("speak_tests")
        .select("id,day,total,passed,threshold,created_at")
        .eq("user_id", uid)
        .order("created_at", { ascending: false })
        .limit(500);
      const tm: Record<number, TestResult[]> = {};
      ((t as TestResult[]) ?? []).forEach((r) => (tm[r.day] ??= []).push(r));
      setTests(tm);
      const { data: dd } = await sb.from("speak_day_done").select("day,completed_at").eq("user_id", uid);
      const dm: Record<number, string> = {};
      (dd ?? []).forEach((r) => (dm[r.day] = r.completed_at));
      setDoneDays(dm);
      // 메뉴를 열면: 지난번에 학습한 회차의 다음 회차부터 (날짜 수가 아니라 실제 학습 기록 기준)
      if (!startedAt.current) {
        startedAt.current = true;
        const allDays = ((d as SpeakDay[]) ?? []).map((x) => x.day).filter((x) => (m[x]?.length ?? 0) > 0);
        setDay(computeSpeakNext(allDays, collectActs(m, pm, tm, dm)).day);
      }
      setLoading(false);
    })();
  }, [uid]);

  // 선택한 일차 문장
  useEffect(() => {
    setFocus(null);
    const sb = supabase();
    sb.from("speak_sentences")
      .select("*")
      .eq("day", day)
      .order("no")
      .then(({ data }) => setSentences((data as SpeakSentence[]) ?? []));
  }, [day]);

  const dayMeta = days.find((d) => d.day === day);
  // 다음에 할 회차: 지난번에 학습한 회차의 다음 (오늘 하던 회차는 이어서). 문장 있는 회차만
  const studyDays = useMemo(() => days.map((x) => x.day).filter((x) => (dayIds[x]?.length ?? 0) > 0), [days, dayIds]);
  const next = useMemo(() => computeSpeakNext(studyDays, collectActs(dayIds, prog, tests, doneDays)), [studyDays, dayIds, prog, tests, doneDays]);
  const nextDay = next.day;
  const nextAfter = (d: number) => studyDays.find((x) => x > d) ?? d;
  const maxDay = days.length ? days[days.length - 1].day : 90;

  const dayStat = useCallback(
    (d: number) => {
      const ids = dayIds[d] ?? [];
      const done = ids.filter((id) => (prog[id]?.read_count ?? 0) >= target).length;
      const reads = ids.reduce((s, id) => s + Math.min(prog[id]?.read_count ?? 0, target), 0);
      return { total: ids.length, done, ratio: ids.length ? reads / (ids.length * target) : 0 };
    },
    [dayIds, prog, target],
  );

  const totals = useMemo(() => {
    let reads = 0,
      done = 0;
    Object.values(prog).forEach((p) => {
      reads += p.read_count;
      if (p.read_count >= target) done++;
    });
    const all = Object.values(dayIds).reduce((s, a) => s + a.length, 0);
    return { reads, done, all };
  }, [prog, dayIds, target]);

  async function bump(id: number, delta: number) {
    const cur = prog[id]?.read_count ?? 0;
    if (delta < 0 && cur === 0) return;
    // 낙관적 업데이트 (말한 시각도 갱신해 '오늘 하던 회차' 판단에 반영)
    const stamp = delta > 0 ? { last_read_at: new Date().toISOString() } : {};
    setProg((p) => ({ ...p, [id]: { ...(p[id] ?? { sentence_id: id, starred: false, last_read_at: null }), ...stamp, read_count: Math.max(0, cur + delta) } }));
    const { data, error } = await supabase().rpc("speak_increment", { p_sentence: id, p_delta: delta });
    if (error) {
      setProg((p) => ({ ...p, [id]: { ...p[id], read_count: cur } }));
      alert("저장 실패: " + error.message);
    } else if (typeof data === "number") {
      setProg((p) => ({ ...p, [id]: { ...p[id], read_count: data } }));
    }
  }

  async function toggleStar(id: number) {
    const cur = prog[id];
    const next = !(cur?.starred ?? false);
    setProg((p) => ({ ...p, [id]: { ...(p[id] ?? { sentence_id: id, read_count: 0, last_read_at: null }), starred: next } }));
    await supabase()
      .from("speak_progress")
      .upsert({ user_id: me.userId, sentence_id: id, starred: next, read_count: cur?.read_count ?? 0 }, { onConflict: "user_id,sentence_id" });
  }

  const visible = starredOnly ? sentences.filter((s) => prog[s.id]?.starred) : sentences;
  const stat = dayStat(day);

  if (loading) return <p className="text-slate-400">불러오는 중…</p>;

  if (days.length === 0) {
    return (
      <div className="card p-8 text-center text-slate-500">
        아직 교재 문장 데이터가 없습니다. 관리자에게 데이터 적재를 요청하세요.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 상단 요약 */}
      <section className="card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn" onClick={() => setDay((d) => Math.max(1, d - 1))} disabled={day <= 1}>
            ◀
          </button>
          <button className="text-left" onClick={() => setShowPicker((v) => !v)}>
            <div className="text-xs text-emerald-700 font-semibold">
              {String(day).padStart(2, "0")} 일차{" "}
              {doneDays[day] ? (
                <span className="chip ml-1 bg-amber-100 text-amber-800">🏅 학습완료 · {formatKo(new Date(doneDays[day]).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }))}</span>
              ) : (
                day === nextDay && <span className="chip ml-1 bg-emerald-100 text-emerald-700">{next.mode === "start" ? "처음 시작" : next.mode === "next" ? "다음 회차" : "이어서 학습"}</span>
              )}
            </div>
            <div className="text-lg font-bold">{dayMeta?.title ?? "-"} ▾</div>
          </button>
          <button className="btn" onClick={() => setDay((d) => Math.min(maxDay, d + 1))} disabled={day >= maxDay}>
            ▶
          </button>
          <div className="ml-auto text-right text-sm">
            <div className="font-semibold">
              {stat.done}/{stat.total} 문장 완료
            </div>
            <div className="text-xs text-slate-500">
              전체 {totals.done}/{totals.all} · 누적 {totals.reads.toLocaleString()}회 말함
            </div>
          </div>
        </div>
        <div className="mt-3 h-2 rounded-full bg-slate-100 overflow-hidden">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${stat.ratio * 100}%` }} />
        </div>
        <TestSummary list={tests[day] ?? []} onStart={() => setTesting(true)} canStart={sentences.length > 0} />

        {showPicker && (
          <div className="mt-4 grid grid-cols-10 gap-1.5">
            {days.map((d) => {
              const s = dayStat(d.day);
              const bg = doneDays[d.day]
                ? "bg-amber-400 text-amber-950"
                : s.total && s.done === s.total
                  ? "bg-emerald-500 text-white"
                  : s.ratio > 0
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-500";
              return (
                <button
                  key={d.day}
                  title={d.title}
                  onClick={() => {
                    setDay(d.day);
                    setShowPicker(false);
                  }}
                  className={`aspect-square rounded-md text-xs font-medium ${bg} ${d.day === day ? "ring-2 ring-slate-700" : ""} ${d.day === nextDay ? "outline outline-2 outline-emerald-500" : ""}`}
                >
                  {d.day}
                  {doneDays[d.day] ? (
                    <span className="block text-[9px] leading-none">🏅</span>
                  ) : tests[d.day]?.[0] && (
                    <span className="block text-[9px] leading-none">{tests[d.day][0].passed / tests[d.day][0].total >= 0.8 ? "📝✓" : "📝"}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {lessonPageCount(day) > 0 && (
          <div
            className={`mt-4 rounded-xl border transition ${
              showLesson ? "border-sky-200 bg-white" : stat.ratio === 0 ? "border-sky-300 bg-sky-50" : "border-slate-200 bg-slate-50"
            }`}
          >
            <button
              onClick={() => setShowLesson((v) => !v)}
              aria-expanded={showLesson}
              className={`w-full flex items-center gap-3 px-4 py-3 text-left rounded-xl ${showLesson ? "hover:bg-sky-50/60" : "hover:bg-black/[0.03]"}`}
            >
              <span className="text-2xl">📘</span>
              <span className="flex-1">
                <span className="block font-semibold text-slate-800">이번 회차 내용 설명</span>
                <span className="block text-xs text-slate-500">
                  {showLesson
                    ? "다시 누르면 접혀요"
                    : `${stat.ratio === 0 ? "문장 연습 전에 먼저 읽어 보세요 · " : ""}교재 원본 ${lessonPageCount(day)}쪽 (핵심 설명 · 표 · 단어 예습)`}
                </span>
              </span>
              <span className={`text-slate-400 transition-transform ${showLesson ? "rotate-180" : ""}`}>▾</span>
            </button>
            {showLesson && (
              <div className="px-3 sm:px-4 pb-4 pt-1 border-t border-sky-100">
                <div className="pt-3">
                  <LessonPages day={day} />
                </div>
                <button className="mt-3 w-full rounded-lg py-2 text-sm text-sky-700 hover:bg-sky-50" onClick={() => setShowLesson(false)}>
                  ▲ 설명 접기
                </button>
              </div>
            )}
          </div>
        )}

        {(dayMeta?.explanation || dayMeta?.vocab) && (
          <div className="mt-4">
            <button className="text-sm text-emerald-700 font-medium" onClick={() => setShowExplain((v) => !v)}>
              {showExplain ? "▾ 안내 접기" : "▸ 이 일차 안내 보기"}
            </button>
            {showExplain && (
              <div className="mt-2 rounded-xl bg-slate-50 p-4 text-sm leading-relaxed whitespace-pre-line text-slate-700">
                {dayMeta?.explanation}
                {dayMeta?.vocab && (
                  <>
                    <div className="font-semibold text-emerald-700 mt-3 mb-1">단어 예습</div>
                    {dayMeta.vocab}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 학습 옵션 */}
      <section className="flex flex-wrap items-center gap-2 text-sm">
        <Toggle on={hideEn} onClick={() => setHideEn((v) => !v)}>
          영어 가리기
        </Toggle>
        <Toggle on={hideKo} onClick={() => setHideKo((v) => !v)}>
          한국어 가리기
        </Toggle>
        <Toggle on={starredOnly} onClick={() => setStarredOnly((v) => !v)}>
          ⭐ 별표만
        </Toggle>
        <label className="flex items-center gap-2 ml-auto text-slate-600">
          속도
          <input type="range" min={0.6} max={1.2} step={0.05} value={rate} onChange={(e) => setRate(Number(e.target.value))} />
          <span className="w-8 text-xs">{rate.toFixed(2)}</span>
        </label>
        <button className="btn-primary" onClick={() => setFocus(0)} disabled={visible.length === 0}>
          🎯 집중 연습
        </button>
        <button className="btn-primary bg-indigo-600 hover:bg-indigo-700" onClick={() => setTesting(true)} disabled={sentences.length === 0}>
          📝 테스트
        </button>
      </section>

      <p className="text-xs text-slate-500">
        한 문장을 <b>{target}번</b> 소리내어 말하면 완료! 🔊로 듣고 따라 말한 뒤 <b>+1</b>을 누르거나, 🎤로 말하면 일치율 80% 이상일 때 자동으로 1회가 올라갑니다.
      </p>

      {/* 문장 목록 */}
      <section className="space-y-3">
        {visible.map((s, i) => (
          <SentenceCard
            key={s.id}
            s={s}
            p={prog[s.id]}
            target={target}
            hideEn={hideEn}
            hideKo={hideKo}
            rate={rate}
            onBump={(d) => bump(s.id, d)}
            onStar={() => toggleStar(s.id)}
            onFocus={() => setFocus(i)}
            onEdited={(u) => setSentences((arr) => arr.map((x) => (x.id === u.id ? u : x)))}
          />
        ))}
        {visible.length === 0 && (
          <p className="text-center text-slate-400 py-10 whitespace-pre-line">
            {starredOnly ? "별표한 문장이 없습니다." : (dayMeta?.explanation ?? "표시할 문장이 없습니다.")}
          </p>
        )}
      </section>


      {testing && (
        <SpeakTest
          day={day}
          dayTitle={dayMeta?.title ?? ""}
          sentences={sentences}
          rate={rate}
          onClose={() => setTesting(false)}
          onSaved={(r) => setTests((t) => ({ ...t, [r.day]: [r, ...(t[r.day] ?? [])] }))}
          alreadyDone={!!doneDays[day]}
          onCompleted={(d, at) => setDoneDays((m) => ({ ...m, [d]: at }))}
          onNextDay={
            nextAfter(day) !== day
              ? () => {
                  setTesting(false);
                  setDay(nextAfter(day));
                  window.scrollTo({ top: 0 });
                }
              : undefined
          }
        />
      )}

      {focus !== null && visible[focus] && (
        <FocusMode
          list={visible}
          index={focus}
          setIndex={setFocus}
          prog={prog}
          target={target}
          rate={rate}
          onBump={bump}
          onClose={() => {
            stopSpeaking();
            setFocus(null);
          }}
        />
      )}
    </div>
  );
}

/** 학습 기록(문장 말하기·테스트·학습완료)을 회차별 활동 목록으로 */
function collectActs(
  dayIds: Record<number, number[]>,
  prog: ProgMap,
  tests: Record<number, TestResult[]>,
  done: Record<number, string>,
): SpeakActivity[] {
  const acts: SpeakActivity[] = [];
  Object.entries(dayIds).forEach(([d, ids]) =>
    ids.forEach((id) => {
      const p = prog[id];
      if (p && p.read_count > 0) acts.push({ day: Number(d), at: p.last_read_at });
    }),
  );
  Object.values(tests).forEach((list) => list.forEach((t) => acts.push({ day: t.day, at: t.created_at })));
  Object.entries(done).forEach(([d, at]) => acts.push({ day: Number(d), at }));
  return acts;
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`rounded-full border px-3 py-1 ${on ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-300"}`}>
      {children}
    </button>
  );
}

function Dots({ count, target }: { count: number; target: number }) {
  return (
    <div className="flex gap-1">
      {Array.from({ length: target }).map((_, i) => (
        <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < count ? "bg-emerald-500" : "bg-slate-200"}`} />
      ))}
      {count > target && <span className="text-[10px] text-emerald-700 ml-1">+{count - target}</span>}
    </div>
  );
}

function useSpeechCheck(text: string, onPass: () => void) {
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState<{ score: number; marks: { word: string; ok: boolean }[]; heard: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function check() {
    setErr(null);
    setResult(null);
    stopSpeaking();
    setListening(true);
    try {
      const alts = await listenOnce();
      if (alts.length === 0) {
        setErr("소리가 들리지 않았어요. 다시 시도해 주세요.");
      } else {
        let best = { score: -1, marks: [] as { word: string; ok: boolean }[], heard: "" };
        for (const a of alts) {
          const r = compareSpeech(text, a);
          if (r.score > best.score) best = { ...r, heard: a };
        }
        setResult(best);
        if (best.score >= 80) onPass();
      }
    } catch (e) {
      setErr((e as Error).message);
    }
    setListening(false);
  }
  const reset = useCallback(() => {
    setResult(null);
    setErr(null);
  }, []);
  return { listening, result, err, check, reset };
}

function SpeechResult({ result, err }: { result: ReturnType<typeof useSpeechCheck>["result"]; err: string | null }) {
  if (err) return <p className="text-xs text-rose-600 mt-2">{err}</p>;
  if (!result) return null;
  return (
    <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
      <span className={`font-bold mr-2 ${result.score >= 80 ? "text-emerald-600" : result.score >= 50 ? "text-amber-600" : "text-rose-600"}`}>
        {result.score}% {result.score >= 80 ? "👍 +1" : ""}
      </span>
      {result.marks.map((m, i) => (
        <span key={i} className={m.ok ? "text-slate-700" : "text-rose-500 underline decoration-wavy"}>
          {m.word}{" "}
        </span>
      ))}
      <div className="text-xs text-slate-400 mt-1">인식: “{result.heard}”</div>
    </div>
  );
}

function SentenceCard({
  s,
  p,
  target,
  hideEn,
  hideKo,
  rate,
  onBump,
  onStar,
  onFocus,
  onEdited,
}: {
  s: SpeakSentence;
  p?: SpeakProgress;
  target: number;
  hideEn: boolean;
  hideKo: boolean;
  rate: number;
  onBump: (d: number) => void;
  onStar: () => void;
  onFocus: () => void;
  onEdited: (s: SpeakSentence) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [revealEn, setRevealEn] = useState(false);
  const [revealKo, setRevealKo] = useState(false);
  const count = p?.read_count ?? 0;
  const done = count >= target;
  const sc = useSpeechCheck(s.en, () => onBump(1));

  useEffect(() => {
    setRevealEn(false);
    setRevealKo(false);
  }, [hideEn, hideKo]);

  return (
    <div className={`card p-4 ${done ? "border-emerald-300 bg-emerald-50/40" : ""}`}>
      <div className="flex items-start gap-3">
        <button onClick={onFocus} className="text-emerald-700 font-semibold text-lg w-10 shrink-0 text-left" title="집중 연습">
          {s.no}
        </button>
        <div className="flex-1 min-w-0">
          {hideEn && !revealEn ? (
            <button onClick={() => setRevealEn(true)} className="text-left text-lg text-slate-300 tracking-widest">
              ●●● ●●●● ●● (눌러서 보기)
            </button>
          ) : (
            <p className="text-lg font-medium text-slate-900 whitespace-pre-line">{s.en}</p>
          )}
          {s.ko &&
            (hideKo && !revealKo ? (
              <button onClick={() => setRevealKo(true)} className="text-sm text-slate-300 mt-1">
                한국어 뜻 보기
              </button>
            ) : (
              <p className="text-sm text-slate-500 mt-1 whitespace-pre-line">{s.ko}</p>
            ))}
          {s.note && <p className="text-xs text-emerald-700 mt-1 whitespace-pre-line">• {s.note}</p>}
          <SpeechResult result={sc.result} err={sc.err} />
        </div>
        <div className="flex flex-col items-center gap-2">
          <button onClick={onStar} className="text-xl leading-none" title="별표">
            {p?.starred ? "⭐" : "☆"}
          </button>
          <button onClick={() => setEditing((v) => !v)} className="text-xs text-slate-300 hover:text-slate-600" title="오탈자 수정">
            ✏️
          </button>
        </div>
      </div>
      {editing && (
        <EditSentence
          s={s}
          onDone={(u) => {
            setEditing(false);
            if (u) onEdited(u);
          }}
        />
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className="btn btn-sm" onClick={() => speak(s.en, rate)}>
          🔊 듣기
        </button>
        {canRecognize() && (
          <button className={`btn btn-sm ${sc.listening ? "border-rose-400 text-rose-600 animate-pulse" : ""}`} onClick={sc.check} disabled={sc.listening}>
            🎤 {sc.listening ? "듣는 중…" : "말하기 체크"}
          </button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Dots count={count} target={target} />
          <button className="btn btn-sm" onClick={() => onBump(-1)} disabled={count === 0} title="1회 취소">
            −
          </button>
          <button className="btn-primary btn-sm px-3" onClick={() => onBump(1)}>
            +1
          </button>
        </div>
      </div>
    </div>
  );
}

function FocusMode({
  list,
  index,
  setIndex,
  prog,
  target,
  rate,
  onBump,
  onClose,
}: {
  list: SpeakSentence[];
  index: number;
  setIndex: (i: number) => void;
  prog: ProgMap;
  target: number;
  rate: number;
  onBump: (id: number, d: number) => void;
  onClose: () => void;
}) {
  const s = list[index];
  const count = prog[s.id]?.read_count ?? 0;
  // 영어 가리기: 켜 두면 모든 문장에서 영어를 가림 (설정은 기기에 저장). 가린 상태에서 눌러 잠깐 보기 가능
  const [hideEn, setHideEn] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem("focus-hide-en") === "1";
    } catch {
      return false;
    }
  });
  const [peekId, setPeekId] = useState<number | null>(null);
  const [showJump, setShowJump] = useState(false);
  const showEn = !hideEn || peekId === s.id;
  const toggleHideEn = useCallback(() => {
    setHideEn((v) => {
      try {
        localStorage.setItem("focus-hide-en", v ? "0" : "1");
      } catch {}
      return !v;
    });
    setPeekId(null);
  }, []);
  const sc = useSpeechCheck(s.en, () => onBump(s.id, 1));
  const { reset } = sc;

  // ── 전체 듣고 따라하기 (자동 진행) ──
  const [auto, setAuto] = useState<null | { phase: "ko" | "listen" | "follow" | "done"; rep: number; until: number; dur: number }>(null);
  const [showAutoOpt, setShowAutoOpt] = useState(false);
  const [opt, setOpt] = useState(() => {
    const def = { repeat: 2, gap: 1.5, koFirst: false, autoCount: false };
    if (typeof window === "undefined") return def;
    try {
      return { ...def, ...JSON.parse(localStorage.getItem("shadow-opt") || "{}") };
    } catch {
      return def;
    }
  });
  const autoToken = useRef(0);
  const autoRunning = useRef(false);
  const [now, setNow] = useState(0);

  useEffect(() => {
    try {
      localStorage.setItem("shadow-opt", JSON.stringify(opt));
    } catch {}
  }, [opt]);

  // 따라 말하기 남은 시간 표시용
  useEffect(() => {
    if (auto?.phase !== "follow") return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [auto?.phase]);

  const stopAuto = useCallback(() => {
    autoToken.current++;
    autoRunning.current = false;
    stopSpeaking();
    setAuto(null);
  }, []);

  async function startAuto(from: number) {
    stopSpeaking();
    const token = ++autoToken.current;
    autoRunning.current = true;
    setShowAutoOpt(false);
    const alive = () => autoToken.current === token;
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    for (let i = from; i < list.length; i++) {
      if (!alive()) return;
      const cur = list[i];
      setIndex(i);
      if (opt.koFirst && cur.ko) {
        setAuto({ phase: "ko", rep: 0, until: 0, dur: 0 });
        await speakKo(cur.ko.replace(/\n/g, " "), 1.05);
        if (!alive()) return;
        await wait(300);
      }
      for (let r = 1; r <= opt.repeat; r++) {
        if (!alive()) return;
        setAuto({ phase: "listen", rep: r, until: 0, dur: 0 });
        const t0 = Date.now();
        await speak(cur.en, rate);
        if (!alive()) return;
        // 따라 말할 시간 = 들은 시간 × 배수 (최소 1.5초)
        const spoken = Math.max(800, Date.now() - t0);
        const dur = Math.min(15000, Math.max(1500, spoken * opt.gap));
        setNow(Date.now());
        setAuto({ phase: "follow", rep: r, until: Date.now() + dur, dur });
        await wait(dur);
        if (!alive()) return;
        if (opt.autoCount) onBump(cur.id, 1);
      }
    }
    if (alive()) {
      autoRunning.current = false;
      setAuto({ phase: "done", rep: 0, until: 0, dur: 0 });
    }
  }

  // 화면을 닫으면 자동 진행도 멈춤
  useEffect(() => () => {
    autoToken.current++;
    stopSpeaking();
  }, []);

  useEffect(() => {
    reset();
    if (!autoRunning.current) speak(s.en, rate);
  }, [s.id, s.en, rate, reset]);

  /** 수동으로 이동하면 자동 진행은 멈춘다 */
  const go = (i: number) => {
    if (autoRunning.current) stopAuto();
    setIndex(i);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (autoRunning.current) {
        if (e.key === "Escape" || e.code === "Space") {
          e.preventDefault();
          stopAuto();
        }
        return;
      }
      if (e.key === "ArrowRight") setIndex(Math.min(list.length - 1, index + 1));
      else if (e.key === "ArrowLeft") setIndex(Math.max(0, index - 1));
      else if (e.key === "Escape") onClose();
      else if (e.key.toLowerCase() === "r") speak(s.en, rate);
      else if (e.key.toLowerCase() === "e") toggleHideEn();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s, index, list.length, onBump, onClose, setIndex, rate, stopAuto, toggleHideEn]);

  const running = !!auto && auto.phase !== "done";
  const followLeft = auto?.phase === "follow" ? Math.max(0, auto.until - now) : 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900 text-white flex flex-col">
      <div className="flex items-center gap-2 p-4 text-sm text-slate-300">
        <div className="relative">
          <button
            onClick={() => setShowJump((v) => !v)}
            className="rounded-full bg-slate-800 hover:bg-slate-700 px-3 py-1.5 font-semibold tabular-nums text-white"
            title="문장 골라서 바로 가기"
            aria-expanded={showJump}
          >
            {index + 1} / {list.length} <span className="text-slate-400 text-xs">▾</span>
          </button>
          {showJump && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowJump(false)} />
              <div className="absolute left-0 top-11 z-20 w-[min(22rem,calc(100vw-2rem))] max-h-[70vh] overflow-y-auto rounded-2xl bg-white p-2 text-slate-800 shadow-xl">
                <div className="px-2 py-1.5 text-xs text-slate-500">문장을 골라 바로 이동해요</div>
                {list.map((it, i) => {
                  const done = (prog[it.id]?.read_count ?? 0) >= target;
                  return (
                    <button
                      key={it.id}
                      onClick={() => {
                        setShowJump(false);
                        go(i);
                      }}
                      className={`w-full flex items-start gap-2 rounded-lg px-2 py-2 text-left text-sm ${i === index ? "bg-emerald-50 ring-1 ring-emerald-300" : "hover:bg-slate-50"}`}
                    >
                      <span className={`shrink-0 w-7 text-right tabular-nums font-semibold ${i === index ? "text-emerald-700" : "text-slate-400"}`}>{i + 1}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block truncate">{hideEn && i !== index ? (it.ko ?? `No. ${it.no}`) : it.en}</span>
                        <span className="block text-[11px] text-slate-400">No. {it.no}</span>
                      </span>
                      <span className="shrink-0 text-xs">{done ? "✅" : `${prog[it.id]?.read_count ?? 0}/${target}`}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
        <button
          onClick={toggleHideEn}
          aria-pressed={hideEn}
          title="영어 보이기/숨기기 (E)"
          className={`ml-auto rounded-full px-4 py-2 font-semibold ${hideEn ? "bg-amber-500 text-slate-900" : "bg-slate-700 text-white hover:bg-slate-600"}`}
        >
          {hideEn ? "🙈 영어 숨김" : "👀 영어 보임"}
        </button>
        <div className="relative">
          {running ? (
            <button onClick={stopAuto} className="rounded-full bg-rose-600 px-4 py-2 font-semibold text-white">
              ■ 따라하기 멈추기
            </button>
          ) : (
            <button onClick={() => setShowAutoOpt((v) => !v)} className="rounded-full bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-500">
              🎧 전체 듣고 따라하기
            </button>
          )}
          {showAutoOpt && !running && (
            <div className="absolute right-0 top-12 z-10 w-72 rounded-2xl bg-white p-4 text-left text-slate-800 shadow-xl space-y-3">
              <div className="font-semibold">🎧 전체 듣고 따라하기</div>
              <p className="text-xs text-slate-500">문장을 차례로 들려주고, 듣고 나면 따라 말할 시간을 줘요. 끝까지 자동으로 넘어가요.</p>
              <div>
                <div className="label">한 문장 반복</div>
                <div className="flex gap-1">
                  {[1, 2, 3].map((n) => (
                    <button key={n} onClick={() => setOpt({ ...opt, repeat: n })} className={`flex-1 rounded-lg py-1.5 text-sm ${opt.repeat === n ? "bg-sky-600 text-white" : "bg-slate-100"}`}>
                      {n}번
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="label">따라 말할 시간</div>
                <div className="flex gap-1">
                  {[
                    { v: 1, l: "짧게" },
                    { v: 1.5, l: "보통" },
                    { v: 2.2, l: "길게" },
                  ].map((g) => (
                    <button key={g.v} onClick={() => setOpt({ ...opt, gap: g.v })} className={`flex-1 rounded-lg py-1.5 text-sm ${opt.gap === g.v ? "bg-sky-600 text-white" : "bg-slate-100"}`}>
                      {g.l}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={opt.koFirst} onChange={(e) => setOpt({ ...opt, koFirst: e.target.checked })} />
                한국어 뜻 먼저 듣기
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={opt.autoCount} onChange={(e) => setOpt({ ...opt, autoCount: e.target.checked })} />
                따라 말할 때마다 +1 자동 기록
              </label>
              <div className="flex gap-2 pt-1">
                <button className="flex-1 rounded-xl bg-sky-600 py-2.5 font-semibold text-white" onClick={() => startAuto(index)}>
                  ▶ 여기부터
                </button>
                <button className="flex-1 rounded-xl bg-slate-800 py-2.5 font-semibold text-white" onClick={() => startAuto(0)}>
                  ⏮ 처음부터
                </button>
              </div>
            </div>
          )}
        </div>
        <button onClick={onClose} className="text-2xl leading-none px-2">
          ✕
        </button>
      </div>
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <div className="text-emerald-400 font-semibold mb-4">No. {s.no}</div>
        {hideEn ? (
          <button
            onClick={() => setPeekId((id) => (id === s.id ? null : s.id))}
            className={`text-2xl sm:text-4xl font-semibold leading-snug max-w-3xl rounded-2xl px-4 py-2 ${showEn ? "" : "border-2 border-dashed border-slate-600"}`}
            title={showEn ? "다시 가리기" : "눌러서 잠깐 보기"}
          >
            {showEn ? (
              s.en
            ) : (
              <span className="flex flex-col items-center gap-2 text-slate-500">
                <span className="flex flex-wrap justify-center gap-x-2.5 gap-y-3 py-2">
                  {s.en.split(/\s+/).map((w, i) => (
                    <span key={i} className="inline-block h-[0.55em] rounded-full bg-slate-600" style={{ width: `${Math.max(1.2, w.replace(/[^A-Za-z']/g, "").length * 0.55)}em` }} />
                  ))}
                </span>
                <span className="text-sm font-normal">🙈 영어를 가렸어요 · 눌러서 잠깐 보기</span>
              </span>
            )}
          </button>
        ) : (
          <div className="text-2xl sm:text-4xl font-semibold leading-snug max-w-3xl">{s.en}</div>
        )}
        {s.ko && <p className="mt-4 text-slate-300 text-lg">{s.ko}</p>}
        <div className="mt-6 scale-150">
          <Dots count={count} target={target} />
        </div>
        {auto && (
          <div className="mt-8 w-full max-w-md">
            {auto.phase === "done" ? (
              <div className="rounded-2xl bg-emerald-600/20 px-4 py-3 text-emerald-200">
                🎉 전체 {list.length}문장 따라하기 끝!{" "}
                <button className="underline ml-1" onClick={() => startAuto(0)}>
                  한 번 더
                </button>
              </div>
            ) : (
              <div className={`rounded-2xl px-4 py-3 ${auto.phase === "follow" ? "bg-amber-500/20 text-amber-100" : "bg-sky-500/20 text-sky-100"}`}>
                <div className="font-semibold text-lg">
                  {auto.phase === "ko" ? "🇰🇷 뜻 듣는 중…" : auto.phase === "listen" ? "🔊 잘 들어 보세요" : "🗣️ 따라 말해 보세요!"}
                  {auto.phase !== "ko" && opt.repeat > 1 && <span className="ml-2 text-sm font-normal opacity-80">({auto.rep}/{opt.repeat})</span>}
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className={`h-full ${auto.phase === "follow" ? "bg-amber-400" : "bg-sky-400 animate-pulse"}`}
                    style={{ width: auto.phase === "follow" ? `${(followLeft / auto.dur) * 100}%` : "100%" }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
        <div className="w-full max-w-xl text-left text-slate-800">
          <SpeechResult result={sc.result} err={sc.err} />
        </div>
      </div>
      <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] grid grid-cols-4 gap-2 max-w-xl w-full mx-auto">
        <button className="rounded-xl bg-slate-700 py-4" onClick={() => go(Math.max(0, index - 1))} disabled={index === 0}>
          ◀ 이전
        </button>
        <button
          className="rounded-xl bg-slate-700 py-4"
          onClick={() => {
            if (autoRunning.current) stopAuto();
            speak(s.en, rate);
          }}
        >
          🔊 듣기
        </button>
        {canRecognize() ? (
          <button
            className={`rounded-xl py-4 ${sc.listening ? "bg-rose-600 animate-pulse" : "bg-slate-700"}`}
            onClick={() => {
              if (autoRunning.current) stopAuto();
              sc.check();
            }}
            disabled={sc.listening}
          >
            🎤 말하기
          </button>
        ) : (
          <button className="rounded-xl bg-slate-700 py-4" onClick={toggleHideEn}>
            {hideEn ? "👀 영어 보이기" : "🙈 영어 가리기"}
          </button>
        )}
        <button className="rounded-xl bg-slate-700 py-4" onClick={() => go(Math.min(list.length - 1, index + 1))} disabled={index === list.length - 1}>
          다음 ▶
        </button>
      </div>
    </div>
  );
}

function EditSentence({ s, onDone }: { s: SpeakSentence; onDone: (u: SpeakSentence | null) => void }) {
  const [f, setF] = useState({ en: s.en, ko: s.ko ?? "", note: s.note ?? "" });
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const { data, error } = await supabase()
      .from("speak_sentences")
      .update({ en: f.en.trim(), ko: f.ko.trim() || null, note: f.note.trim() || null })
      .eq("id", s.id)
      .select("*")
      .single();
    setBusy(false);
    if (error) return alert("수정 실패: " + error.message);
    onDone(data as SpeakSentence);
  }
  return (
    <div className="mt-3 space-y-2 rounded-xl bg-amber-50 p-3">
      <p className="text-xs text-amber-800">교재 스캔(OCR) 과정의 오탈자를 고칠 수 있어요. 수정 내용은 가족 모두에게 반영됩니다. 여러 줄은 줄바꿈으로 구분하세요.</p>
      <label className="block">
        <span className="label">영어</span>
        <textarea className="input" rows={2} value={f.en} onChange={(e) => setF({ ...f, en: e.target.value })} />
      </label>
      <label className="block">
        <span className="label">한국어</span>
        <textarea className="input" rows={2} value={f.ko} onChange={(e) => setF({ ...f, ko: e.target.value })} />
      </label>
      <label className="block">
        <span className="label">설명</span>
        <textarea className="input" rows={1} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </label>
      <div className="flex justify-end gap-2">
        <button className="btn btn-sm" onClick={() => onDone(null)}>
          취소
        </button>
        <button className="btn-primary btn-sm" onClick={save} disabled={busy || !f.en.trim()}>
          저장
        </button>
      </div>
    </div>
  );
}

function TestSummary({ list, onStart, canStart }: { list: TestResult[]; onStart: () => void; canStart: boolean }) {
  if (!list.length) {
    return (
      <div className="mt-3 text-xs text-slate-500">
        📝 아직 이 일차 테스트 기록이 없어요.{" "}
        {canStart && (
          <button className="text-indigo-600 font-medium" onClick={onStart}>
            테스트 보기 →
          </button>
        )}
      </div>
    );
  }
  const last = list[0];
  const best = list.reduce((b, r) => (r.passed / r.total > b.passed / b.total ? r : b), list[0]);
  const pct = (r: TestResult) => Math.round((r.passed / r.total) * 100);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
      <span>
        📝 최근 테스트 <b className={pct(last) >= 80 ? "text-emerald-600" : "text-amber-600"}>{last.passed}/{last.total} ({pct(last)}%)</b> ·{" "}
        {formatKo(new Date(last.created_at).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }))}
      </span>
      <span>
        최고 {pct(best)}% · 응시 {list.length}회
      </span>
    </div>
  );
}
