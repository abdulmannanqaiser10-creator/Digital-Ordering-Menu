import { redirect } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { requireStaff } from "@backend/lib/session";
import { signOut } from "@backend/lib/auth";
import { ClipboardList, LayoutList, LogOut, UserRoundPlus } from "lucide-react";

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
      <aside className="flex w-full shrink-0 flex-col border-b border-white/10 bg-[var(--navy)] md:w-64 md:border-b-0 md:border-r md:border-white/10">
        <div className="border-b border-white/10 px-4 py-3 sm:px-5 md:py-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black ring-1 ring-[var(--gold)]/50">
              <Image
                src="/logo.png"
                alt="Café Foodizo"
                width={40}
                height={40}
                className="h-10 w-10 object-contain"
              />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--champagne)]">
                {restaurantName || "Café Foodizo"}
              </p>
              <p className="text-[10px] uppercase tracking-wider text-white/55">Admin Panel</p>
            </div>
          </div>
        </div>

        <nav className="flex flex-row gap-1 overflow-x-auto px-2 py-2 md:flex-1 md:flex-col md:px-3 md:py-4">
          <Link
            href="/admin"
            className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-white/70 transition hover:bg-white/10 hover:text-[var(--champagne)] sm:text-sm md:gap-3"
          >
            <ClipboardList className="h-4 w-4" />
            <span>Recent Orders</span>
          </Link>
          <Link
            href="/admin/walking-customer"
            className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-white/70 transition hover:bg-white/10 hover:text-[var(--champagne)] sm:text-sm md:mt-1 md:gap-3"
          >
            <UserRoundPlus className="h-4 w-4" />
            <span>Walk-in Customer</span>
          </Link>
          <Link
            href="/admin/menu"
            className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-white/70 transition hover:bg-white/10 hover:text-[var(--champagne)] sm:text-sm md:mt-1 md:gap-3"
          >
            <LayoutList className="h-4 w-4" />
            <span>Menu Management</span>
          </Link>
        </nav>

        <div className="border-t border-white/10 px-2 py-2 md:px-3 md:py-3">
          <form action={handleSignOut}>
            <button
              type="submit"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-white/55 transition hover:bg-white/10 hover:text-red-300 sm:text-sm md:gap-3"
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
