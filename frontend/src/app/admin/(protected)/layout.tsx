import { redirect } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { requireStaff } from "@backend/lib/session";
import { signOut } from "@backend/lib/auth";
import { ClipboardList, Gift, LayoutList, LogOut, UserRoundPlus } from "lucide-react";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireStaff();

  if (!session) {
    redirect("/admin/login");
  }

  const restaurantName = session.user.restaurantName;

  async function handleSignOut() {
    "use server";
    await signOut({ redirectTo: "/admin/login" });
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] md:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-[var(--border)] bg-[var(--bg-sidebar)] md:w-64 md:border-b-0 md:border-r">
        <div className="border-b border-[var(--border)] px-4 py-3 sm:px-5 md:py-5">
          <div className="flex items-center gap-3">
            <Image
              src="/logo.png"
              alt="4AM"
              width={40}
              height={40}
              className="h-10 w-10 rounded-full object-cover"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--gold-bright)]">{restaurantName}</p>
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Admin Panel</p>
            </div>
          </div>
        </div>

        <nav className="flex flex-row gap-1 overflow-x-auto px-2 py-2 md:flex-1 md:flex-col md:px-3 md:py-4">
          <Link
            href="/admin"
            className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-[var(--text-muted)] transition hover:bg-[var(--bg-card)] hover:text-[var(--gold-bright)] sm:text-sm md:gap-3"
          >
            <ClipboardList className="h-4 w-4" />
            <span>Recent Orders</span>
          </Link>
          <Link
            href="/admin/walking-customer"
            className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-[var(--text-muted)] transition hover:bg-[var(--bg-card)] hover:text-[var(--gold-bright)] sm:text-sm md:mt-1 md:gap-3"
          >
            <UserRoundPlus className="h-4 w-4" />
            <span>Walk-in Customer</span>
          </Link>
          <Link
            href="/admin/menu"
            className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-[var(--text-muted)] transition hover:bg-[var(--bg-card)] hover:text-[var(--gold-bright)] sm:text-sm md:mt-1 md:gap-3"
          >
            <LayoutList className="h-4 w-4" />
            <span>Menu Management</span>
          </Link>
          <Link
            href="/admin/rewards"
            className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-[var(--text-muted)] transition hover:bg-[var(--bg-card)] hover:text-[var(--gold-bright)] sm:text-sm md:mt-1 md:gap-3"
          >
            <Gift className="h-4 w-4" />
            <span>Rewards</span>
          </Link>
        </nav>

        <div className="border-t border-[var(--border)] px-2 py-2 md:px-3 md:py-3">
          <form action={handleSignOut}>
            <button
              type="submit"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-[var(--text-dim)] transition hover:bg-[var(--bg-card)] hover:text-red-400 sm:text-sm md:gap-3"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </form>
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-x-hidden md:h-screen md:overflow-y-auto">{children}</main>
    </div>
  );
}
