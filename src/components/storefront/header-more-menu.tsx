"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AboutIcon,
  HelpIcon,
  MoreIcon,
  PhoneIcon,
  StaffIcon,
  WhatsappIcon,
} from "./header-icons";

export function HeaderMoreMenu() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label="More"
        aria-expanded={open}
        aria-controls="header-more-menu"
        className="flex h-10 w-8 flex-col items-center justify-center gap-1 text-ink/75 transition-colors hover:text-ink sm:h-auto sm:w-auto"
      >
        <MoreIcon className="h-[22px] w-[22px]" />
        <span className="hidden text-[10px] font-medium leading-none sm:block">
          More
        </span>
      </button>

      {open ? (
        <div
          id="header-more-menu"
          className="absolute right-0 top-full z-50 mt-3 w-64 overflow-hidden rounded-xl border border-line bg-surface p-2 shadow-xl"
        >
          <MenuLink href="/faq" onSelect={() => setOpen(false)}>
            <HelpIcon className="h-[18px] w-[18px]" />
            FAQs
          </MenuLink>
          <MenuLink href="/#about" onSelect={() => setOpen(false)}>
            <AboutIcon className="h-[18px] w-[18px]" />
            About Us
          </MenuLink>
          <MenuPlaceholder>
            <PhoneIcon className="h-[18px] w-[18px]" />
            Call Us
          </MenuPlaceholder>
          <MenuPlaceholder>
            <WhatsappIcon className="h-[18px] w-[18px]" />
            WhatsApp
          </MenuPlaceholder>
          <div className="my-2 h-px bg-line" />
          <MenuLink href="/admin/login" onSelect={() => setOpen(false)}>
            <StaffIcon className="h-[18px] w-[18px]" />
            Staff sign in
          </MenuLink>
        </div>
      ) : null}
    </div>
  );
}

function MenuLink({
  href,
  onSelect,
  children,
}: {
  href: string;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onSelect}
      className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-ink/80 transition-colors hover:bg-sand/60 hover:text-ink"
    >
      <span className="text-accent">{children}</span>
    </Link>
  );
}

function MenuPlaceholder({ children }: { children: ReactNode }) {
  return (
    <div
      aria-disabled="true"
      className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-ink/35"
    >
      <span className="text-ink/30">{children}</span>
      <span className="ml-auto text-[8px] font-semibold uppercase tracking-[0.14em]">
        Soon
      </span>
    </div>
  );
}
