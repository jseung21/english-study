"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "홈", icon: "🏠" },
  { href: "/speaking", label: "말하기", icon: "🗣️" },
  { href: "/reading", label: "책 읽기", icon: "📚" },
  { href: "/diary", label: "일기", icon: "✍️" },
];

export function NavLinks({ variant }: { variant: "top" | "bottom" }) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  if (variant === "top") {
    return (
      <nav className="hidden gap-1 sm:flex">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              isActive(l.href) ? "bg-indigo-50 text-indigo-700" : "text-stone-600 hover:bg-stone-100"
            }`}
          >
            {l.label}
          </Link>
        ))}
      </nav>
    );
  }

  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={`flex flex-col items-center py-2 text-xs ${
            isActive(l.href) ? "font-semibold text-indigo-700" : "text-stone-500"
          }`}
        >
          <span className="text-lg leading-none">{l.icon}</span>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
