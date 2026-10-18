import Image from "next/image";
import Link from "next/link";
import { COFFEE } from "@/lib/coffee";
import { OpenTableForm } from "@/components/OpenTableForm";

export default function HomePage() {
  return (
    <div className="menu-theme min-h-screen overflow-x-clip">
      <header className="page-shell mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-5 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Image src="/logo.png" alt="4AM" width={44} height={44} className="h-11 w-11 shrink-0 rounded-full object-cover" priority />
          <div className="min-w-0">
            <p className="font-display text-2xl leading-none">4AM</p>
            <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-[var(--text-muted)]">Digital ordering menu</p>
          </div>
        </div>
        <Link href="/admin/login" className="shrink-0 rounded-full border border-[var(--gold)] px-3 py-2 text-sm font-medium text-[var(--gold-bright)] sm:px-4">
          Staff login
        </Link>
      </header>

      <main className="page-shell mx-auto grid max-w-6xl gap-6 px-4 pb-16 sm:px-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,22rem)] lg:items-stretch lg:gap-8 lg:px-8">
        <section className="relative min-h-[22rem] overflow-hidden rounded-[1.75rem] shadow-[var(--shadow)] sm:min-h-[26rem] lg:min-h-[32rem]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={COFFEE.hero} alt="Signature dishes at 4AM" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/20" />
          <div className="relative flex min-h-[22rem] flex-col justify-end p-6 text-white sm:min-h-[26rem] sm:p-10 lg:min-h-[32rem]">
            <p className="text-xs font-semibold uppercase tracking-[0.28em]">Welcome to</p>
            <h1 className="font-display mt-2 text-5xl sm:text-7xl lg:text-8xl">4AM</h1>
            <p className="mt-3 max-w-md text-sm text-white/90 sm:text-base">Authentic Desi Flavors, Freshly Cooked.</p>
          </div>
        </section>
        <div className="flex min-w-0 flex-col justify-center gap-4">
          <div>
            <h2 className="font-display text-3xl">Open your table menu</h2>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Use the table number at your seat. The menu, cart, and order tracking stay on that table.
            </p>
          </div>
          <OpenTableForm />
        </div>
      </main>
    </div>
  );
}
