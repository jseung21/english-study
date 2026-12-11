import { requireUser } from "@/lib/auth";
import { PasswordForm, ProfileForm } from "./SettingsForms";

export default async function SettingsPage() {
  const user = await requireUser();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">설정</h1>
      <p className="text-sm text-stone-500">{user.email}</p>
      <ProfileForm displayName={user.displayName} dailyGoal={user.dailyGoal} />
      <PasswordForm />
    </div>
  );
}
