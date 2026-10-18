"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";

export function padTable(tableNumber: number) {
  return String(tableNumber).padStart(2, "0");
}

type View = "home" | "menu" | "item" | "cart" | "checkout" | "rewards";

export function CustomerFrame({
  slug,
  tableNumber,
  view,
  cartCount,
  homeHref,
  menuHref,
  cartHref,
  hideNavigation = false,
  service,
  children,
}: {
  slug: string;
  tableNumber: number;
  view: View;
  cartCount: number;
  homeHref: string;
  menuHref: string;
  cartHref: string;
  hideNavigation?: boolean;
  service?: {
    busy: "WAITER" | "BILL" | null;
    onWaiter: () => void;
    onBill: () => void;
  };
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const tableLabel = `TABLE ${padTable(tableNumber)}`;
  const menuActive = view === "menu" || view === "item";
  const cartActive = view === "cart" || view === "checkout";
  const rewardsHref = `/r/${encodeURIComponent(slug)}/t/${tableNumber}/rewards`;

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const links = [
    { href: homeHref, label: "Home", active: view === "home" },
    { href: menuHref, label: "Menu", active: menuActive },
    { href: cartHref, label: cartCount > 0 ? `Cart (${cartCount})` : "Cart", active: cartActive },
    { href: rewardsHref, label: "Rewards", active: view === "rewards" },
  ];

  return (
    <div className="menu-theme min-h-screen overflow-x-clip">
      <header className={`${hideNavigation ? "hidden " : ""}sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur`}>
        <div className="page-shell mx-auto flex max-w-6xl items-center justify-between gap-3 px-3 py-3 sm:px-6 lg:px-8">
          <Link href={homeHref} className="flex min-w-0 items-center gap-2.5 rounded-full">
            <Image
              src="/logo.png"
              alt="4AM"
              width={44}
              height={44}
              className="h-10 w-10 shrink-0 rounded-full object-cover sm:h-11 sm:w-11"
              priority
            />
            <span className="min-w-0">
              <span className="font-display block text-lg leading-none text-[var(--text)] sm:text-xl">4AM</span>
              <span className="mt-1 block text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">{tableLabel}</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Menu sections">
            {links.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                aria-current={link.active ? "page" : undefined}
                className={`rounded-full px-3.5 py-2 text-sm font-medium xl:px-4 ${
                  link.active ? "bg-[var(--gold)] text-[#fffaf3]" : "text-[var(--text-muted)] hover:bg-white"
                }`}
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <button
            type="button"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border)] bg-white text-[var(--gold-bright)] lg:hidden"
            aria-expanded={open}
            aria-controls="customer-nav"
            aria-label={open ? "Close navigation" : "Open navigation"}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        {open && (
          <div id="customer-nav" className="border-t border-[var(--border)] bg-[var(--bg-card)] px-3 py-3 sm:px-6 lg:hidden">
            <nav className="mx-auto grid max-w-6xl gap-2" aria-label="Menu sections">
              {links.map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="rounded-xl px-3 py-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--bg-soft)]"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
            {service && (
              <div className="mx-auto mt-3 grid max-w-6xl grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={service.busy !== null}
                  onClick={service.onWaiter}
                  className="rounded-xl border border-[var(--border)] bg-white px-3 py-3 text-sm font-medium disabled:opacity-60"
                >
                  {service.busy === "WAITER" ? "Sending…" : "Call waiter"}
                </button>
                <button
                  type="button"
                  disabled={service.busy !== null}
                  onClick={service.onBill}
                  className="rounded-xl border border-[var(--border)] bg-white px-3 py-3 text-sm font-medium disabled:opacity-60"
                >
                  {service.busy === "BILL" ? "Sending…" : "Request bill"}
                </button>
              </div>
            )}
          </div>
        )}
      </header>
      <div className="page-shell mx-auto w-full max-w-6xl px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8">{children}</div>
    </div>
  );
}
