"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import EditorialEdit from "@/components/EditorialEdit";
import { useMe } from "@/lib/auth";
import { callApi, loadMembers, shortDate, type Member } from "@/lib/editorials";
import { supabase } from "@/lib/supabase";
import { useDraft } from "@/lib/useDraft";
import type { Editorial, EditorialDraft, EditorialOpinion, EditorialSubmission, EditorialTopic } from "@/lib/types";

const MIN_OPINION = 10;
const MAX_OPINION = 4000;

const draftTime = (iso: string) =>
  new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

export default function EditorialDetail({ id }: { id: string }) {
  const me = useMe();
  const router = useRouter();
  const canAdmin = me.is_admin || me.role === "admin";
  const [ed, setEd] = useState<Editorial | null>(null);
  const [topics, setTopics] = useState<EditorialTopic[]>([]);
  const [opinions, setOpinions] = useState<EditorialOpinion[]>([]);
  const [drafts, setDrafts] = useState<EditorialDraft[]>([]);
  const [subs, setSubs] = useState<EditorialSubmission[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  /** 의견은 DB 규칙에 따라 내가 볼 수 있는 것만 내려온다 */
  const loadOpinions = useCallback(
    async (topicIds: string[]) => {
      const sb = supabase();
      const [ops, sub] = await Promise.all([
        topicIds.length ? sb.from("editorial_opinions").select("id,topic_id,user_id,content,questions,updated_at").in("topic_id", topicIds) : Promise.resolve({ data: [] }),
        sb.rpc("editorial_submissions", { p_editorial: id }),
      ]);
      setOpinions((ops.data as EditorialOpinion[]) ?? []);
      setSubs((sub.data as EditorialSubmission[]) ?? []);
    },
    [id],
  );

  const load = useCallback(async () => {
    const sb = supabase();
    const [e, t, m] = await Promise.all([
      sb.from("editorials").select("*").eq("id", id).maybeSingle(),
      sb.from("editorial_topics").select("*").eq("editorial_id", id).order("no"),
      loadMembers(),
    ]);
    const list = (t.data as EditorialTopic[]) ?? [];
    setEd((e.data as Editorial) ?? null);
    setTopics(list);
    setMembers(m);
    const ids = list.map((x) => x.id);
    const [d] = await Promise.all([
      ids.length ? sb.from("editorial_drafts").select("topic_id,content,updated_at").in("topic_id", ids) : Promise.resolve({ data: [] }),
      loadOpinions(ids),
    ]);
    setDrafts((d.data as EditorialDraft[]) ?? []);
    setLoaded(true);
  }, [id, loadOpinions]);
  useEffect(() => {
    load();
  }, [load]);

  async function pickTopics() {
    setPicking(true);
    setErr(null);
    const r = await callApi("/api/editorials/topics", { editorialId: id });
    if (!r.ok) setErr(r.data.error ?? "논제를 뽑지 못했어요.");
    await load();
    setPicking(false);
  }

  async function remove() {
    const { data: writing } = await supabase().rpc("editorial_has_writing", { p_editorial: id });
    const warn = writing === false ? "이 사설을 삭제할까요?" : "가족이 올린 의견과 임시 저장한 글도 함께 삭제됩니다. 이 사설을 삭제할까요?";
    if (!confirm(warn)) return;
    const { error } = await supabase().from("editorials").delete().eq("id", id);
    if (error) return setErr("삭제 실패: " + error.message);
    router.replace("/editorials");
  }

  if (!loaded) return <p className="text-slate-400">불러오는 중…</p>;
  if (!ed)
    return (
      <div className="space-y-3">
        <p className="text-slate-600">사설을 찾을 수 없어요. 삭제되었을 수 있어요.</p>
        <Link href="/editorials" className="btn">
          목록으로
        </Link>
      </div>
    );

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/editorials" className="btn btn-sm">
          ← 목록
        </Link>
        {canAdmin && (
          <div className="ml-auto flex gap-2">
            <button className="btn btn-sm" onClick={() => setEditing(true)}>
              수정
            </button>
            {topics.length > 0 && subs.length === 0 && (
              <button className="btn btn-sm" onClick={pickTopics} disabled={picking}>
                {picking ? "논제 뽑는 중…" : "논제 다시 뽑기"}
              </button>
            )}
            <button className="btn btn-sm text-rose-600" onClick={remove}>
              삭제
            </button>
          </div>
        )}
      </div>
      {err && (
        <p className="text-sm text-rose-600" role="alert">
          {err}
        </p>
      )}

      <article className="card p-5 sm:p-8">
        <div className="text-sm text-slate-500">{[ed.source, ed.published_on && shortDate(ed.published_on)].filter(Boolean).join(" · ")}</div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1 leading-snug">{ed.title}</h1>
        <div className="mt-5 space-y-4 text-[16px] sm:text-[17px] leading-[1.8] text-slate-800 break-keep [overflow-wrap:anywhere]">
          {ed.body.split(/\n{2,}/).map((p, i) => (
            <p key={i} className="whitespace-pre-line">
              {p}
            </p>
          ))}
        </div>
        {ed.url && (
          <a href={ed.url} target="_blank" rel="noopener noreferrer" className="inline-block mt-6 text-sm text-emerald-700 underline">
            원문 보기 ↗
          </a>
        )}
      </article>

      <section className="space-y-4">
        <div>
          <h2 className="section-title">함께 생각해 볼 논제</h2>
          {topics.length > 0 && me.role === "member" && <p className="text-sm text-slate-600 mt-1">논제마다 내 의견을 올리면 다른 가족의 의견이 열려요.</p>}
        </div>
        {topics.length === 0 ? (
          <div className="card p-5 text-slate-600 flex flex-wrap items-center gap-3">
            아직 논제가 없어요.
            {canAdmin && (
              <button className="btn-primary" onClick={pickTopics} disabled={picking}>
                {picking ? "논제 뽑는 중…" : "논제 3가지 뽑기"}
              </button>
            )}
          </div>
        ) : (
          topics.map((t) => (
            <TopicCard
              key={t.id}
              topic={t}
              members={members}
              submitted={new Set(subs.filter((s) => s.topic_id === t.id).map((s) => s.user_id))}
              opinions={opinions.filter((o) => o.topic_id === t.id)}
              draft={drafts.find((d) => d.topic_id === t.id) ?? null}
              myId={me.userId}
              canWrite={me.role === "member"}
              onChanged={() => loadOpinions(topics.map((x) => x.id))}
            />
          ))
        )}
      </section>

      {editing && (
        <EditorialEdit
          editorial={ed}
          topics={topics}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            load();
          }}
        />
      )}
    </div>
  );
}

function TopicCard({
  topic,
  members,
  submitted,
  opinions,
  draft,
  myId,
  canWrite,
  onChanged,
}: {
  topic: EditorialTopic;
  members: Member[];
  submitted: Set<string>;
  opinions: EditorialOpinion[];
  draft: EditorialDraft | null;
  myId: string;
  canWrite: boolean;
  onChanged: () => Promise<void>;
}) {
  const mine = opinions.find((o) => o.user_id === myId) ?? null;
  // 임시 저장한 글이 있으면 그 글부터 이어서 쓴다
  const [text, setText] = useState(draft?.content ?? mine?.content ?? "");
  const [editing, setEditing] = useState(!mine || !!draft);
  const autosave = useDraft(topic.id, myId, draft);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const len = text.trim().length;
  const others = members.filter((m) => m.id !== myId);

  async function publish() {
    if (len < MIN_OPINION) return setErr(`${MIN_OPINION}자 이상 써 주세요.`);
    setSaving(true);
    setErr(null);
    await autosave.stop();
    const { error } = await supabase()
      .from("editorial_opinions")
      .upsert({ topic_id: topic.id, content: text.trim(), updated_at: new Date().toISOString() }, { onConflict: "topic_id,user_id" });
    if (error) {
      setSaving(false);
      autosave.change(text); // 올리지 못한 글은 임시 저장으로 남긴다
      return setErr("의견을 올리지 못했어요: " + error.message);
    }
    autosave.reset();
    await onChanged();
    setSaving(false);
    setEditing(false);
  }

  /** 고쳐 쓰던 내용을 버리고 올린 의견으로 돌아간다 */
  function cancelEdit() {
    if (!mine) return;
    if (text.trim() !== mine.content && !confirm("고치던 내용을 버릴까요?")) return;
    setText(mine.content);
    setEditing(false);
    setErr(null);
    if (autosave.status !== "none") {
      autosave.change("");
      autosave.flush();
    }
  }

  const draftNote = {
    none: "",
    dirty: "",
    saving: "임시 저장 중…",
    saved: autosave.savedAt ? `임시 저장됨 · ${draftTime(autosave.savedAt)}` : "임시 저장됨",
    error: "임시 저장하지 못했어요. 인터넷 연결을 확인해 주세요.",
  }[autosave.status];

  async function askQuestions() {
    if (!mine) return;
    setAsking(true);
    setErr(null);
    const r = await callApi("/api/opinion-questions", { opinionId: mine.id });
    if (!r.ok) setErr(r.data.error ?? "질문을 받지 못했어요.");
    else await onChanged();
    setAsking(false);
  }

  return (
    <div className="card p-5 space-y-4">
      <div>
        <div className="text-sm font-semibold text-emerald-700">논제 {topic.no}</div>
        <h3 className="font-bold text-slate-900 text-[17px] leading-snug mt-1 break-keep">{topic.question}</h3>
        {topic.hint && <p className="text-sm text-slate-600 mt-2 leading-relaxed break-keep">{topic.hint}</p>}
      </div>

      {canWrite && (
        <div className="space-y-2">
          <div className="text-sm font-semibold text-slate-700">내 의견</div>
          {editing ? (
            <>
              <textarea
                className="input min-h-32 text-base leading-relaxed"
                aria-label={`논제 ${topic.no} 내 의견`}
                placeholder="내 생각과 그렇게 생각하는 이유를 써 보세요."
                maxLength={MAX_OPINION}
                value={text}
                disabled={saving}
                onChange={(e) => {
                  setText(e.target.value);
                  autosave.change(e.target.value);
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-sm ${autosave.status === "error" ? "text-rose-600" : "text-slate-500"}`} role="status">
                  {len.toLocaleString()}자{draftNote && ` · ${draftNote}`}
                </span>
                <div className="ml-auto flex gap-2">
                  {mine && (
                    <button className="btn" onClick={cancelEdit} disabled={saving}>
                      취소
                    </button>
                  )}
                  <button className="btn" onClick={autosave.flush} disabled={saving || len === 0 || (autosave.status !== "dirty" && autosave.status !== "error")}>
                    임시 저장
                  </button>
                  <button className="btn-primary" onClick={publish} disabled={saving || len === 0}>
                    {saving ? "올리는 중…" : "의견 올리기"}
                  </button>
                </div>
              </div>
            </>
          ) : (
            mine && (
              <>
                <p className="rounded-lg bg-emerald-50 p-3 whitespace-pre-line leading-relaxed text-slate-800 [overflow-wrap:anywhere]">{mine.content}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      setText(mine.content);
                      setEditing(true);
                    }}
                  >
                    고쳐 쓰기
                  </button>
                  <button className="btn btn-sm" onClick={askQuestions} disabled={asking}>
                    {asking ? "질문을 만드는 중…" : mine.questions?.length ? "💭 질문 다시 받기" : "💭 생각을 넓히는 질문 받기"}
                  </button>
                </div>
              </>
            )
          )}
          {err && (
            <p className="text-sm text-rose-600" role="alert">
              {err}
            </p>
          )}
          {!!mine?.questions?.length && (
            <div className="rounded-lg bg-amber-50 p-3 text-sm text-slate-800">
              <div className="font-semibold text-amber-800 mb-1">💭 생각을 넓히는 질문</div>
              <ul className="space-y-1.5 leading-relaxed break-keep">
                {mine.questions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {others.length > 0 && (
        <div className="border-t border-slate-200 pt-4 space-y-3">
          <div className="text-sm font-semibold text-slate-700">가족의 의견</div>
          {others.map((m) => {
            const o = opinions.find((x) => x.user_id === m.id);
            return (
              <div key={m.id} className="flex gap-3">
                <span className="text-2xl leading-none" aria-hidden>
                  {m.avatar}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-800">{m.display_name}</div>
                  {o ? (
                    <p className="whitespace-pre-line leading-relaxed text-slate-800 [overflow-wrap:anywhere]">{o.content}</p>
                  ) : submitted.has(m.id) ? (
                    <p className="text-sm text-slate-500">🔒 의견을 올렸어요. 내 의견을 올리면 볼 수 있어요.</p>
                  ) : (
                    <p className="text-sm text-slate-400">아직 올리지 않았어요.</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
