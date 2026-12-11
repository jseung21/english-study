/** AI 응답 텍스트에서 JSON 객체를 최대한 관대하게 꺼낸다 (코드펜스·앞뒤 설명·래퍼 객체 허용) */
export function extractJson(text: string): Record<string, unknown> | null {
  if (!text) return null;
  let t = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(t.slice(start, end + 1));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** {definition: {...}} 처럼 한 겹 감싼 경우 key 가 있는 안쪽 객체를 찾는다 */
export function findObjectWith(o: Record<string, unknown> | null, key: string): Record<string, unknown> | null {
  if (!o) return null;
  if (key in o) return o;
  for (const v of Object.values(o)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const hit = findObjectWith(v as Record<string, unknown>, key);
      if (hit) return hit;
    }
  }
  return null;
}
