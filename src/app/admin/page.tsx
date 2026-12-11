"use client";

import Link from "next/link";
import { useAdminData, type MemberStats } from "@/lib/adminData";
import { addDays, formatKo, todaySeoul } from "@/lib/date";
import { Bar, GroupedBars, Legend } from "@/components/AdminCharts";

export default function AdminDashboard() {
  const { data, error } = useAdminData();
  const today = todaySeoul();

  if (error) return <p className="text-rose-600">데이터를 불러오지 못했습니다: {error}</p>;
  if (!data) return <p className="text-slate-400">불러오는 중…</p>;

  const { members, totalSentences } = data;
  if (members.length === 0) {
    return (
      <div className="card p-8 text-center text-slate-500">
        아직 가입한 학습자가 없습니다. 가족이 로그인 화면의 ‘처음 가입’으로 가입하면 여기에 진행 상황이 표시됩니다.
      </div>
    );
  }

  const days30 = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29));
  const labels30 = days30.map((d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`);
  const speakSeries = members.map((m) => ({ name: m.profile.display_name, color: m.color, values: days30.map((d) => m.activity[d]?.speak ?? 0) }));
  const readSeries = members.map((m) => ({ name: m.profile.display_name, color: m.color, values: days30.map((d) => m.activity[d]?.reading ?? 0) }));
  const days14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));

  const totals = {
    reads: members.reduce((s, m) => s + m.totalReads, 0),
    todayActive: members.filter((m) => m.todayReads > 0 || m.todayReading > 0 || m.todayDiary).length,
    diary: members.reduce((s, m) => s + m.diaryCount, 0),
    minutes: members.reduce((s, m) => s + m.readingMinutesTotal, 0),
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end gap-3">
        <div>
          <p className="text-sm text-slate-500">{formatKo(today)}</p>
          <h1 className="text-2xl font-bold">📊 진행 대시보드</h1>
        </div>
        <Legend series={members.map((m) => ({ name: `${m.profile.avatar} ${m.profile.display_name}`, color: m.color }))} />
      </section>

      <section className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Kpi label="오늘 학습한 사람" value={`${totals.todayActive} / ${members.length}명`} />
        <Kpi label="가족 누적 말하기" value={`${totals.reads.toLocaleString()}회`} sub={`목표 ${(members.length * 5000).toLocaleString()}회`} />
        <Kpi label="가족 누적 독서" value={`${totals.minutes.toLocaleString()}분`} />
        <Kpi label="가족 영어 일기" value={`${totals.diary}편`} />
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        {members.map((m) => (
          <MemberCard key={m.profile.id} m={m} totalSentences={totalSentences} />
        ))}
      </section>

      <section className="card p-5">
        <div className="flex items-center justify-between mb-2">
          <h2 className="section-title">최근 30일 · 소리내어 말한 횟수</h2>
          <Legend series={speakSeries} />
        </div>
        <GroupedBars labels={labels30} series={speakSeries} unit="회" />
      </section>

      <section className="card p-5">
        <div className="flex items-center justify-between mb-2">
          <h2 className="section-title">최근 30일 · 독서 시간</h2>
          <Legend series={readSeries} />
        </div>
        <GroupedBars labels={labels30} series={readSeries} unit="분" height={150} />
      </section>

      <section className="card p-5 overflow-x-auto">
        <h2 className="section-title mb-3">최근 2주 학습 체크</h2>
        <table className="text-sm w-full min-w-[640px]">
          <thead>
            <tr className="text-xs text-slate-500">
              <th className="text-left font-medium py-1 pr-2">이름</th>
              {days14.map((d) => (
                <th key={d} className={`font-medium px-0.5 ${d === today ? "text-emerald-700" : ""}`}>
                  {Number(d.slice(8))}
                  <div className="text-[10px] font-normal">{["일", "월", "화", "수", "목", "금", "토"][new Date(d + "T00:00:00Z").getUTCDay()]}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.profile.id} className="border-t border-slate-100">
                <td className="py-2 pr-2 whitespace-nowrap font-medium">
                  {m.profile.avatar} {m.profile.display_name}
                </td>
                {days14.map((d) => {
                  const a = m.activity[d];
                  return (
                    <td key={d} className="text-center px-0.5" title={a ? `말하기 ${a.speak}회 · 독서 ${a.reading}분 · 일기 ${a.diary ? "O" : "X"}` : "기록 없음"}>
                      <div className="flex justify-center gap-0.5">
                        <Dot on={(a?.speak ?? 0) > 0} c="bg-emerald-500" />
                        <Dot on={(a?.reading ?? 0) > 0} c="bg-sky-500" />
                        <Dot on={!!a?.diary} c="bg-amber-400" />
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex gap-4 text-xs text-slate-500 mt-3">
          <span className="flex items-center gap-1">
            <Dot on c="bg-emerald-500" /> 말하기
          </span>
          <span className="flex items-center gap-1">
            <Dot on c="bg-sky-500" /> 책읽기
          </span>
          <span className="flex items-center gap-1">
            <Dot on c="bg-amber-400" /> 일기
          </span>
        </div>
      </section>

      <section className="card p-5 overflow-x-auto">
        <h2 className="section-title mb-3">항목별 비교</h2>
        <table className="text-sm w-full min-w-[560px]">
          <thead>
            <tr className="text-xs text-slate-500 border-b border-slate-200">
              <th className="text-left font-medium py-2">항목</th>
              {members.map((m) => (
                <th key={m.profile.id} className="text-right font-medium py-2">
                  {m.profile.avatar} {m.profile.display_name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <Row label="시작일 / 오늘 추천 일차" ms={members} f={(m) => `${m.profile.speak_start_date.slice(5)} / Day ${m.recommendedDay}`} />
            <Row label="실제 진도 (기록 있는 최고 일차)" ms={members} f={(m) => (m.reachedDay ? `Day ${m.reachedDay}` : "-")} />
            <Row label="완료 일차 (전 문장 목표 달성)" ms={members} f={(m) => `${m.daysCompleted}일`} />
            <Row label="완료 문장" ms={members} f={(m) => `${m.sentencesDone} / ${totalSentences}`} />
            <Row label="누적 말하기" ms={members} f={(m) => `${m.totalReads.toLocaleString()}회`} />
            <Row label="테스트 응시 일차 / 평균 통과율" ms={members} f={(m) => (m.testedDays ? `${m.testedDays}일 / ${m.testAvgPct}%` : "-")} />
            <Row label="연속 학습 / 최근 7일 학습일" ms={members} f={(m) => `${m.streak}일 / ${m.activeDays7}일`} />
            <Row label="마지막 학습일" ms={members} f={(m) => (m.lastActive ? m.lastActive.slice(5) : "-")} />
            <Row label="독서 누적 / 최근 7일" ms={members} f={(m) => `${m.readingMinutesTotal}분 / ${m.readingMinutes7}분`} />
            <Row label="읽는 중 / 다 읽은 책" ms={members} f={(m) => `${m.booksReading} / ${m.booksDone}권`} />
            <Row label="일기 수 / 평균 단어" ms={members} f={(m) => `${m.diaryCount}편 / ${m.diaryAvgWords}단어`} />
            <Row label="AI 첨삭 평균 점수" ms={members} f={(m) => (m.diaryAvgScore !== null ? `${m.diaryAvgScore}점` : "-")} />
            <Row label="단어장 (외움 / 전체)" ms={members} f={(m) => `${m.vocabMastered} / ${m.vocabTotal}`} />
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="text-xl font-bold mt-1">{value}</div>
      {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

function Dot({ on, c }: { on: boolean; c: string }) {
  return <span className={`inline-block h-2 w-2 rounded-full ${on ? c : "bg-slate-200"}`} />;
}

function Row({ label, ms, f }: { label: string; ms: MemberStats[]; f: (m: MemberStats) => string }) {
  return (
    <tr>
      <td className="py-2 text-slate-600">{label}</td>
      {ms.map((m) => (
        <td key={m.profile.id} className="py-2 text-right font-medium tabular-nums">
          {f(m)}
        </td>
      ))}
    </tr>
  );
}

function MemberCard({ m, totalSentences }: { m: MemberStats; totalSentences: number }) {
  const behind = m.recommendedDay - Math.max(m.reachedDay, 0);
  const status =
    m.todayReads > 0 || m.todayReading > 0 || m.todayDiary
      ? { t: "오늘 학습함", c: "bg-emerald-100 text-emerald-700" }
      : { t: "오늘 아직", c: "bg-slate-100 text-slate-500" };
  return (
    <div className="card p-5 space-y-4" style={{ borderTop: `4px solid ${m.color}` }}>
      <div className="flex items-center gap-2">
        <span className="text-3xl">{m.profile.avatar}</span>
        <div>
          <div className="font-bold">{m.profile.display_name}</div>
          <div className="text-xs text-slate-500">
            🔥 {m.streak}일 연속 · 최근 7일 중 {m.activeDays7}일
          </div>
        </div>
        <span className={`chip ml-auto ${status.c}`}>{status.t}</span>
      </div>

      <div className="space-y-3 text-sm">
        <div>
          <div className="flex justify-between mb-1">
            <span>🗣️ 90일 과정</span>
            <span className="text-slate-500">
              Day {m.reachedDay || 0} 진행 · 추천 Day {m.recommendedDay}
              {behind > 1 && <b className="text-rose-500 ml-1">({behind}일 밀림)</b>}
            </span>
          </div>
          <Bar value={m.daysCompleted / 90} color={m.color} label={`완료 ${m.daysCompleted}일 · 문장 ${m.sentencesDone}/${totalSentences}`} />
        </div>
        <div>
          <div className="flex justify-between mb-1">
            <span>🔁 5000번 누적</span>
            <span className="text-slate-500">{m.totalReads.toLocaleString()}회</span>
          </div>
          <Bar value={m.totalReads / 5000} color={m.color} />
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <Mini label="오늘 말하기" v={`${m.todayReads}회`} />
          <Mini label="오늘 독서" v={`${m.todayReading}/${m.profile.daily_reading_minutes}분`} />
          <Mini label="오늘 일기" v={m.todayDiary ? "✔" : "—"} />
        </div>
        <div className="text-xs text-slate-500">
          📝 테스트 {m.testedDays ? `${m.testedDays}개 일차 응시 · 평균 통과율 ${m.testAvgPct}%` : "아직 응시 기록 없음"}
        </div>
      </div>

      <Link href={`/admin/users#${m.profile.id}`} className="btn w-full">
        자세히 보기 →
      </Link>
    </div>
  );
}

function Mini({ label, v }: { label: string; v: string }) {
  return (
    <div className="rounded-lg bg-slate-50 py-2">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="font-semibold">{v}</div>
    </div>
  );
}
