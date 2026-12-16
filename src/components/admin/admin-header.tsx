"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AdminEventStream } from "@/components/admin/admin-event-stream";
import { LogoutButton } from "@/components/admin/logout-button";
import { getAdminNavLinks, isAdminNavActive } from "@/components/admin/admin-nav";
import { trapTabKey } from "@/lib/focus-trap";
import { ROLE_LABELS } from "@/modules/auth/permissions";
import type { PublicUser } from "@/modules/auth/service";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export function AdminHeader({ user }: { user: PublicUser }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const links = getAdminNavLinks(user.role);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        return;
      }
      trapTabKey(panelRef.current, event);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return (
    <header className="admin-brand-bar sticky top-0 z-40 bg-brand text-ink shadow-sm print:hidden">
      <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-1.5 px-3 sm:gap-2 sm:px-6 lg:min-h-18">
        <Link
          href="/admin"
          aria-label="ThreeCart staff home"
          className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg ${focusRing}`}
        >
          <Image
            src="/brand/threecart-logo.png"
            alt="ThreeCart"
            width={393}
            height={113}
            className="h-9 w-auto sm:h-10"
          />
          <span className="hidden rounded-full bg-ink/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink sm:inline">
            Staff
          </span>
        </Link>

        <nav
          aria-label="Admin"
          className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 lg:flex"
        >
          {links.map((link) => {
            const active = isAdminNavActive(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-lg px-2.5 text-[13px] font-medium transition-colors ${focusRing} ${
                  active
                    ? "bg-ink text-brand"
                    : "text-ink hover:bg-ink/10"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <AdminEventStream />
          <span className="hidden text-xs font-medium text-ink xl:inline">
            {user.name} · {ROLE_LABELS[user.role]}
          </span>
          <LogoutButton />
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open admin menu"
            aria-expanded={menuOpen}
            aria-controls="admin-mobile-menu"
            className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-ink/30 bg-surface/70 px-2.5 text-sm font-medium text-ink lg:hidden ${focusRing}`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            <span className="hidden sm:inline">Menu</span>
          </button>
        </div>
      </div>

      {menuOpen ? (
        <div id="admin-mobile-menu" className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-ink/40 backdrop-blur-sm"
          />
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation"
            className="absolute inset-y-0 right-0 flex w-[min(21rem,calc(100vw-2rem))] flex-col bg-surface text-ink shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line bg-brand px-4 py-3 text-ink">
              <span className="font-display text-2xl">Menu</span>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setMenuOpen(false)}
                className={`inline-flex min-h-11 items-center justify-center rounded-lg border border-ink/30 bg-surface/70 px-4 text-sm font-medium text-ink ${focusRing}`}
              >
                Close
              </button>
            </div>
            <nav aria-label="Admin mobile" className="flex-1 space-y-1 overflow-y-auto p-3">
              {links.map((link) => {
                const active = isAdminNavActive(pathname, link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`flex min-h-12 items-center rounded-lg px-4 text-base font-medium transition-colors ${focusRing} ${
                      active
                        ? "bg-ink text-brand"
                        : "text-ink hover:bg-sand/60"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-line p-4 text-xs text-ink/70">
              {user.name} · {ROLE_LABELS[user.role]}
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
