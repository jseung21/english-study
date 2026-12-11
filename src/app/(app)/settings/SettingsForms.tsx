"use client";

import { useActionState } from "react";
import { changePassword, saveSettings, type SettingsState } from "./actions";

export function ProfileForm({ displayName, dailyGoal }: { displayName: string; dailyGoal: number }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettings, {});
  return (
    <form action={action} className="card space-y-4">
      <h2 className="font-semibold">내 정보</h2>
      <div>
        <label className="label" htmlFor="display_name">이름(별명)</label>
        <input id="display_name" name="display_name" defaultValue={displayName} className="input" maxLength={30} />
      </div>
      <div>
        <label className="label" htmlFor="daily_goal">하루 목표 문장 수 (문장당 5번)</label>
        <input id="daily_goal" name="daily_goal" type="number" min={1} max={200} defaultValue={dailyGoal} className="input" />
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-600">저장했습니다.</p>}
      <button className="btn-primary" disabled={pending}>저장</button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState<SettingsState, FormData>(changePassword, {});
  return (
    <form action={action} className="card space-y-4">
      <h2 className="font-semibold">비밀번호 변경</h2>
      <input name="password" type="password" placeholder="새 비밀번호 (8자 이상)" autoComplete="new-password" className="input" />
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-600">비밀번호를 바꿨습니다.</p>}
      <button className="btn-ghost" disabled={pending}>변경</button>
    </form>
  );
}
