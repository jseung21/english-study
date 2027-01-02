"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import Login from "./Login";

type NavItem = { href: string; label: string; short?: string; icon: string };

const EDITORIALS: NavItem = { href: "/editorials", label: "사설 토론", short: "토론", icon: "📰" };

const MEMBER_NAV: NavItem[] = [
  { href: "/", label: "홈", icon: "🏠" },
  { href: "/speak", label: "소리내어 말하기", short: "말하기", icon: "🗣️" },
  { href: "/books", label: "영어책 읽기", short: "책읽기", icon: "📚" },
  { href: "/diary", label: "영어 일기", short: "일기", icon: "✍️" },
  EDITORIALS,
  { href: "/settings", label: "설정", icon: "⚙️" },
];

const ADMIN_MENU: NavItem[] = [
  { href: "/admin", label: "진행 대시보드", short: "대시보드", icon: "📊" },
  { href: "/admin/users", label: "사용자별 보기", short: "사용자별", icon: "👥" },
];
// 관리 전용 계정은 학습 메뉴가 없으므로 사설 등록 화면을 관리 메뉴에서 연다
const ADMIN_NAV: NavItem[] = [...ADMIN_MENU, EDITORIALS, { href: "/settings", label: "설정", icon: "⚙️" }];

const MEMBER_ONLY = ["/speak", "/books", "/diary", "/read"];

export default function AppShell({ children }: { children: ReactNode }) {
  const { session, profile, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  // isAdmin: 관리자 전용 계정(학습 안 함) / canAdmin: 관리 메뉴 사용 가능(학습자 겸 관리자 포함)
  const isAdmin = profile?.role === "admin";
  const canAdmin = isAdmin || !!profile?.is_admin;
  const onAdminPage = pathname.startsWith("/admin");
  const [drawer, setDrawer] = useState(false);

  const blocked =
    !!profile &&
    ((isAdmin && (pathname === "/" || MEMBER_ONLY.some((p) => pathname.startsWith(p)))) || (!canAdmin && onAdminPage));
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
  const home = isAdmin ? "/admin" : "/";
  const isActive = (href: string) =>
    href === "/" || href === "/admin" ? pathname === href : pathname.startsWith(href);

  const learnLinks = isAdmin ? [] : MEMBER_NAV.slice(0, -1); // 설정은 아래쪽에 따로
  const adminLinks = isAdmin ? [...ADMIN_MENU, EDITORIALS] : canAdmin ? ADMIN_MENU : [];

  /** 왼쪽 메뉴 (PC 사이드바·모바일 서랍 공용). compact = 아이콘 위주 좁은 모양 */
  const renderMenu = (compact: boolean, onNavigate?: () => void) => {
    const item = (n: NavItem, tone: "learn" | "admin") => {
      const active = isActive(n.href);
      const activeCls = tone === "admin" ? "bg-indigo-50 text-indigo-700 font-semibold" : "bg-emerald-50 text-emerald-700 font-semibold";
      return (
        <Link
          key={n.href}
          href={n.href}
          onClick={onNavigate}
          title={compact ? n.label : undefined}
          className={`group relative flex items-center rounded-xl transition ${
            compact ? "flex-col gap-0.5 px-1 py-2 text-[11px]" : "gap-3 px-3 py-2.5 text-[15px]"
          } ${active ? activeCls : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}
        >
          {active && !compact && <span className={`absolute left-0 top-2 bottom-2 w-1 rounded-r ${tone === "admin" ? "bg-indigo-500" : "bg-emerald-500"}`} />}
          <span className={compact ? "text-xl leading-none" : "text-lg w-6 text-center"}>{n.icon}</span>
          <span className={compact ? "leading-tight text-center" : ""}>{compact ? (n.short ?? n.label) : n.label}</span>
        </Link>
      );
    };
    return (
      <div className="flex h-full flex-col">
        <Link href={home} onClick={onNavigate} className={`flex items-center gap-2 font-bold text-slate-800 ${compact ? "justify-center py-4" : "px-4 py-5"}`}>
          <span className="text-2xl">{isAdmin ? "🛡️" : "🗣️"}</span>
          {!compact && (
            <span className="leading-tight">
              우리집 영어 공부
              {canAdmin && <span className="ml-1 chip bg-indigo-100 text-indigo-700 align-middle">관리자</span>}
            </span>
          )}
        </Link>

        <nav className={`flex-1 overflow-y-auto ${compact ? "px-1.5 space-y-1" : "px-3 space-y-1"}`}>
          {learnLinks.length > 0 && (
            <>
              {!compact && <div className="px-3 pt-1 pb-1 text-[11px] font-semibold text-slate-400">학습</div>}
              {learnLinks.map((n) => item(n, "learn"))}
            </>
          )}
          {adminLinks.length > 0 && (
            <>
              {compact ? (
                learnLinks.length > 0 && <div className="mx-2 my-2 border-t border-slate-200" />
              ) : (
                <div className="px-3 pt-4 pb-1 text-[11px] font-semibold text-indigo-400">🛡️ 관리자</div>
              )}
              {adminLinks.map((n) => item(n, "admin"))}
            </>
          )}
        </nav>

        <div className={`border-t border-slate-200 ${compact ? "px-1.5 py-2 space-y-1" : "px-3 py-3 space-y-1"}`}>
          {item({ href: "/settings", label: "설정", icon: "⚙️" }, "learn")}
          <Link
            href="/settings"
            onClick={onNavigate}
            title={compact ? profile.display_name : undefined}
            className={`flex items-center rounded-xl hover:bg-slate-100 ${compact ? "justify-center py-2" : "gap-3 px-3 py-2"}`}
          >
            <span className="text-2xl">{profile.avatar}</span>
            {!compact && (
              <span className="min-w-0">
                <span className="block font-semibold text-sm text-slate-800 truncate">{profile.display_name}</span>
                <span className="block text-[11px] text-slate-400">{isAdmin ? "관리자 계정" : canAdmin ? "학습자 · 관리자" : "학습자"}</span>
              </span>
            )}
          </Link>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-dvh bg-slate-50">
      {/* PC: 왼쪽 고정 사이드바 (md: 아이콘형, lg: 펼친형) */}
      <aside className="hidden md:block fixed inset-y-0 left-0 z-30 w-20 lg:w-60 bg-white border-r border-slate-200">
        <div className="h-full lg:hidden">
          {renderMenu(true)}
        </div>
        <div className="h-full hidden lg:block">
          {renderMenu(false)}
        </div>
      </aside>

      {/* 모바일: 위쪽 얇은 바 + 왼쪽 서랍 */}
      <header className="md:hidden sticky top-0 z-30 h-14 bg-white/90 backdrop-blur border-b border-slate-200 flex items-center gap-2 px-3">
        <button className="h-10 w-10 rounded-lg text-xl hover:bg-slate-100" onClick={() => setDrawer(true)} aria-label="메뉴 열기">
          ☰
        </button>
        <Link href={home} className="font-bold text-slate-800 flex items-center gap-1.5">
          <span className="text-xl">{isAdmin ? "🛡️" : "🗣️"}</span>
          우리집 영어 공부
        </Link>
        <Link href="/settings" className="ml-auto text-2xl px-1">
          {profile.avatar}
        </Link>
      </header>
      {drawer && (
        <div className="md:hidden fixed inset-0 z-50" onClick={() => setDrawer(false)}>
          <div className="absolute inset-0 bg-black/30" />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85%] bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <button className="absolute right-2 top-4 h-9 w-9 rounded-lg text-lg hover:bg-slate-100" onClick={() => setDrawer(false)} aria-label="메뉴 닫기">
              ✕
            </button>
            {renderMenu(false, () => setDrawer(false))}
          </aside>
        </div>
      )}

      <div className="md:pl-20 lg:pl-60">
        <main className={`mx-auto ${isAdmin || onAdminPage ? "max-w-6xl" : "max-w-5xl"} px-4 lg:px-8 py-6 pb-28 md:pb-10`}>{children}</main>
      </div>

      {/* 모바일 아래 탭 (자주 쓰는 메뉴 바로가기) */}
      <nav
        className={`md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid pb-[env(safe-area-inset-bottom)] ${isAdmin ? "grid-cols-4" : "grid-cols-6"}`}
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
