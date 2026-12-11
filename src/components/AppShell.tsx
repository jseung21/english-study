"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import Login from "./Login";

type NavItem = { href: string; label: string; short?: string; icon: string };

const MEMBER_NAV: NavItem[] = [
  { href: "/", label: "홈", icon: "🏠" },
  { href: "/speak", label: "소리내어 말하기", short: "말하기", icon: "🗣️" },
  { href: "/books", label: "영어책 읽기", short: "책읽기", icon: "📚" },
  { href: "/diary", label: "영어 일기", short: "일기", icon: "✍️" },
  { href: "/settings", label: "설정", icon: "⚙️" },
];

const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "진행 대시보드", short: "대시보드", icon: "📊" },
  { href: "/admin/users", label: "사용자별 보기", short: "사용자별", icon: "👥" },
  { href: "/settings", label: "설정", icon: "⚙️" },
];

const MEMBER_ONLY = ["/speak", "/books", "/diary"];

export default function AppShell({ children }: { children: ReactNode }) {
  const { session, profile, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const isAdmin = profile?.role === "admin";

  // 관리자는 관리 화면으로, 학습자는 관리 화면 접근 불가
  const blocked =
    !!profile &&
    ((isAdmin && (pathname === "/" || MEMBER_ONLY.some((p) => pathname.startsWith(p)))) || (!isAdmin && pathname.startsWith("/admin")));
  useEffect(() => {
    if (blocked) router.replace(isAdmin ? "/admin" : "/");
  }, [blocked, isAdmin, router]);

  if (loading) {
    return <div className="min-h-dvh flex items-center justify-center text-slate-400">불러오는 중…</div>;
  }
  if (!session) return <Login />;
  if (!profile || blocked) {
    return <div className="min-h-dvh flex items-center justify-center text-slate-400">불러오는 중…</div>;
  }

  const nav = isAdmin ? ADMIN_NAV : MEMBER_NAV;
  const topNav = isAdmin ? ADMIN_NAV.slice(0, 2) : MEMBER_NAV.slice(1, 4);
  const home = isAdmin ? "/admin" : "/";
  const isActive = (href: string) =>
    href === "/" || href === "/admin" ? pathname === href : pathname.startsWith(href);

  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="mx-auto max-w-6xl px-4 h-14 flex items-center gap-4">
          <Link href={home} className="font-bold text-slate-800 flex items-center gap-2 shrink-0">
            <span className="text-xl">{isAdmin ? "🛡️" : "🗣️"}</span>
            <span className="hidden sm:inline">우리집 영어 공부{isAdmin && <span className="ml-1 chip bg-indigo-100 text-indigo-700">관리자</span>}</span>
          </Link>
          <nav className="hidden md:flex gap-1 text-sm">
            {topNav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={`px-3 py-1.5 rounded-lg ${isActive(n.href) ? "bg-emerald-50 text-emerald-700 font-semibold" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {n.icon} {n.label}
              </Link>
            ))}
          </nav>
          <Link href="/settings" className="ml-auto flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
            <span className="text-xl">{profile.avatar}</span>
            <span className="font-medium">{profile.display_name}</span>
          </Link>
        </div>
      </header>
      <main className={`mx-auto ${isAdmin ? "max-w-6xl" : "max-w-5xl"} px-4 py-6 pb-28 md:pb-10`}>{children}</main>
      <nav
        className={`md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid pb-[env(safe-area-inset-bottom)] ${isAdmin ? "grid-cols-3" : "grid-cols-5"}`}
      >
        {nav.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={`flex flex-col items-center py-2 text-[11px] ${isActive(n.href) ? "text-emerald-700 font-semibold" : "text-slate-500"}`}
          >
            <span className="text-lg leading-none mb-0.5">{n.icon}</span>
            {n.short ?? n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
