import Link from "next/link";

export default function NotFound() {
  return (
    <div className="menu-theme flex min-h-screen items-center justify-center px-4">
      <div className="menu-card max-w-md p-6 text-center">
        <h1 className="font-display text-4xl">Page not found</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          This table or order link is not available. Check the number and try again.
        </p>
        <Link href="/" className="menu-btn mt-5">
          Back to Café Foodizo
        </Link>
      </div>
    </div>
  );
}
