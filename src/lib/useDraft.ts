"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import type { EditorialDraft } from "./types";

/** none: 임시 글 없음 / dirty: 아직 저장 안 됨 / saving / saved / error */
export type DraftStatus = "none" | "dirty" | "saving" | "saved" | "error";

const AUTOSAVE_MS = 1500;

/**
 * 의견 임시 저장. 타자를 멈추면 자동으로, 화면을 떠날 때와 버튼을 누를 때는 바로 저장한다.
 * 저장 요청은 한 줄로 세워 순서가 뒤바뀌지 않게 한다.
 */
export function useDraft(topicId: string, userId: string, initial: EditorialDraft | null) {
  const [status, setStatus] = useState<DraftStatus>(initial ? "saved" : "none");
  const [savedAt, setSavedAt] = useState<string | null>(initial?.updated_at ?? null);
  const pending = useRef<string | null>(null); // 아직 저장하지 않은 글 (빈 글이면 임시 글 삭제)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      const text = pending.current;
      if (text === null) return;
      pending.current = null;
      setStatus("saving");
      const at = new Date().toISOString();
      const table = supabase().from("editorial_drafts");
      const { error } = text.trim()
        ? await table.upsert({ topic_id: topicId, content: text, updated_at: at }, { onConflict: "topic_id,user_id" })
        : await table.delete().eq("topic_id", topicId).eq("user_id", userId);
      if (error) {
        pending.current ??= text; // 다음 기회에 다시 저장한다
        setStatus("error");
      } else if (pending.current !== null) {
        setStatus("dirty"); // 저장하는 사이에 더 썼다
      } else {
        setSavedAt(at);
        setStatus(text.trim() ? "saved" : "none");
      }
    });
    return queue.current;
  }, [topicId, userId]);

  /** 글이 바뀔 때마다 부른다 */
  const change = useCallback(
    (text: string) => {
      pending.current = text;
      setStatus("dirty");
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, AUTOSAVE_MS);
    },
    [flush],
  );

  /** 의견을 올리기 직전: 대기 중인 저장을 취소하고, 이미 보낸 저장은 끝나기를 기다린다 */
  const stop = useCallback(async () => {
    clearTimeout(timer.current);
    pending.current = null;
    await queue.current;
    pending.current = null;
  }, []);

  /** 올린 뒤: 임시 글은 DB 가 함께 지웠으므로 화면 상태만 맞춘다 */
  const reset = useCallback(() => {
    setSavedAt(null);
    setStatus("none");
  }, []);

  // 다른 앱으로 넘어가거나 화면을 떠날 때 남은 글을 바로 저장한다
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [flush]);

  return { status, savedAt, change, flush, stop, reset };
}
