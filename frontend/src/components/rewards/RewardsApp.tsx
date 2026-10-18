"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import {
  ArrowLeft,
  ArrowRight,
  Coins,
  CupSoda,
  Gift,
  History,
  Home,
  Percent,
  UtensilsCrossed,
} from "lucide-react";
import { CoffeeImage } from "@/components/customer/CoffeeImage";
import { CustomerFrame } from "@/components/customer/CustomerFrame";
import { orderFlowPaths } from "@/lib/order-pricing";
import {
  COUNTRY_CODES,
  REWARD_CATALOG,
  countryCodeFromPhone,
  formatRewardPhone,
  sortTransactions,
  type RewardCategory,
  type RewardTx,
} from "@/lib/rewards";
import {
  clearRewardSession,
  loadRewardAccount,
  readPendingOrders,
  readRewardSession,
  redeemRewardAccount,
  saveRewardAccount,
  type RewardSnapshot,
} from "@/lib/rewards-client";

type RewardsView = "join" | "dashboard" | "history";

function readCartCount(slug: string, tableNumber: number) {
  try {
    const raw = sessionStorage.getItem(`4am-cart:${slug}:${tableNumber}`);
    const parsed = JSON.parse(raw || "[]") as { quantity?: number }[];
    if (!Array.isArray(parsed)) return 0;
    return parsed.reduce((sum, line) => sum + (Number(line?.quantity) || 0), 0);
  } catch {
    return 0;
  }
}

function txTitle(tx: RewardTx) {
  if (tx.tableNumber && tx.type === "EARN") return `${tx.label} (Table ${String(tx.tableNumber).padStart(2, "0")})`;
  return tx.label;
}

export function RewardsApp({
  slug,
  tableNumber,
  view,
}: {
  slug: string;
  tableNumber: number;
  view: RewardsView;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paths = useMemo(() => orderFlowPaths(slug, tableNumber), [slug, tableNumber]);
  const orderId = searchParams.get("orderId");
  const notice = searchParams.get("notice");
  const [ready, setReady] = useState(false);
  const [sessionPhone, setSessionPhone] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<RewardSnapshot | null>(null);
  const [loading, setLoading] = useState(view !== "join");
  const [error, setError] = useState<string | null>(null);
  const [countryCode, setCountryCode] = useState("+92");
  const [contact, setContact] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [formStatus, setFormStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [filter, setFilter] = useState<RewardCategory>("All");
  const [redeeming, setRedeeming] = useState<string | null>(null);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeemedName, setRedeemedName] = useState<string | null>(null);
  const [cartCount, setCartCount] = useState(0);
  const submitLock = useRef(false);
  const redeemLock = useRef(false);

  useEffect(() => {
    setSessionPhone(readRewardSession(slug));
    setCartCount(readCartCount(slug, tableNumber));
    setReady(true);
  }, [slug, tableNumber]);

  useEffect(() => {
    if (!ready) return;
    if (view === "join" && sessionPhone) {
      router.replace(paths.rewards(orderId ?? undefined));
      return;
    }
    if (view !== "join" && !sessionPhone) {
      router.replace(paths.rewardsJoin(orderId ?? undefined));
    }
  }, [orderId, paths, ready, router, sessionPhone, view]);

  useEffect(() => {
    if (!ready || !sessionPhone || view === "join") return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const pending = [...new Set([...(orderId ? [orderId] : []), ...readPendingOrders(slug)])];
        const next = pending.length
          ? await saveRewardAccount({
              restaurantSlug: slug,
              phone: sessionPhone as string,
              countryCode: countryCodeFromPhone(sessionPhone as string),
              orderIds: pending,
              tableNumber,
            })
          : await loadRewardAccount(slug, sessionPhone as string);
        if (cancelled) return;
        if (!next) {
          clearRewardSession(slug);
          setSessionPhone(null);
          return;
        }
        setSnapshot(next);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load rewards.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [orderId, ready, sessionPhone, slug, tableNumber, view]);

  const rewards = useMemo(() => {
    if (filter === "All") return [...REWARD_CATALOG];
    return REWARD_CATALOG.filter((reward) => reward.category === filter);
  }, [filter]);

  async function createAccount(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    setFormStatus(null);
    if (submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    try {
      const orderIds = [...new Set([...(orderId ? [orderId] : []), ...readPendingOrders(slug)])];
      const saved = await saveRewardAccount({
        restaurantSlug: slug,
        phone: contact,
        countryCode,
        orderIds,
        tableNumber,
      });
      setSessionPhone(saved.phone);
      setFormStatus(saved.created ? "Rewards account ready." : "Welcome back. Your points are here.");
      const params = new URLSearchParams();
      params.set("notice", saved.created ? "created" : "existing");
      if (orderId) params.set("orderId", orderId);
      router.push(`${paths.rewards()}?${params.toString()}`);
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : "Could not create the rewards account.");
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  async function redeem(rewardKey: string, rewardName: string) {
    if (!snapshot || redeemLock.current) return;
    redeemLock.current = true;
    setRedeeming(rewardKey);
    setRedeemError(null);
    setRedeemedName(null);
    try {
      const next = await redeemRewardAccount({
        restaurantSlug: slug,
        phone: snapshot.phone,
        rewardKey,
        idempotencyKey: crypto.randomUUID(),
        tableNumber,
      });
      setSnapshot(next);
      setRedeemedName(rewardName);
    } catch (caught) {
      setRedeemError(caught instanceof Error ? caught.message : "Could not redeem that reward.");
    } finally {
      redeemLock.current = false;
      setRedeeming(null);
    }
  }

  const history = sortTransactions(snapshot?.transactions ?? []);
  const balance = snapshot?.balance ?? 0;

  return (
    <CustomerFrame
      slug={slug}
      tableNumber={tableNumber}
      view="rewards"
      cartCount={cartCount}
      homeHref={paths.home}
      menuHref={paths.menu}
      cartHref={paths.cart}
      hideNavigation={view === "history"}
    >
      {view === "join" && (!ready || !sessionPhone) && (
        <section className="mx-auto w-full max-w-md px-1">
          <button
            type="button"
            onClick={() => router.push(paths.home)}
            className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[var(--gold-bright)]"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <div className="text-center sm:text-left">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--gold)]">4AM Rewards</p>
            <h1 className="font-display mt-2 text-4xl leading-tight sm:text-5xl">Join 4AM Rewards</h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
              Collect points on your orders and unlock drinks, desserts, and discounts. Your contact number is your rewards account — enter it anytime to restore your points.
            </p>
          </div>
          <form className="menu-card mt-6 overflow-hidden p-5 sm:p-6" onSubmit={(event) => void createAccount(event)}>
            <label htmlFor="reward-phone" className="block text-sm font-semibold text-[var(--text)]">
              Contact Number
            </label>
            <div className="mt-3 grid grid-cols-[6.75rem_minmax(0,1fr)] gap-2.5 sm:grid-cols-[7.5rem_minmax(0,1fr)]">
              <select
                aria-label="Country code"
                value={countryCode}
                onChange={(event) => setCountryCode(event.target.value)}
                className="menu-input min-h-12 px-2 text-sm font-medium"
              >
                {COUNTRY_CODES.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.id} · {entry.label}
                  </option>
                ))}
              </select>
              <input
                id="reward-phone"
                value={contact}
                onChange={(event) => {
                  setContact(event.target.value);
                  setFormError(null);
                }}
                inputMode="tel"
                autoComplete="tel"
                placeholder="300 1234567"
                className="menu-input min-h-12 min-w-0"
              />
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-muted)]">
              Pakistan (+92) is available. Returning guests: enter the same number to load your existing points.
            </p>
            {formError && (
              <p role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-[var(--danger)]">
                {formError}
              </p>
            )}
            {formStatus && (
              <p role="status" className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-[var(--success)]">
                {formStatus}
              </p>
            )}
            <button type="submit" className="menu-btn mt-5" disabled={submitting}>
              {submitting ? "Saving account…" : "Create Account"}
            </button>
          </form>
        </section>
      )}

      {view === "dashboard" && (
        <section className="mx-auto w-full max-w-3xl">
          <h1 className="font-display text-4xl">My Rewards</h1>
          {snapshot?.phone && <p className="mt-1 text-sm text-[var(--text-muted)]">{formatRewardPhone(snapshot.phone)}</p>}
          {notice === "created" && (
            <p role="status" className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-[var(--success)]">
              Your 4AM Rewards account is ready.
            </p>
          )}
          {notice === "existing" && (
            <p role="status" className="mt-3 rounded-2xl border border-[var(--border)] bg-white px-4 py-3 text-sm text-[var(--text-muted)]">
              Welcome back. These are the points already saved for this number.
            </p>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
              {error}
            </p>
          )}
          <div className="menu-card mt-4 flex items-center gap-4 p-4 sm:p-5">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#f3eadf] text-[var(--gold)]">
              <Coins className="h-7 w-7" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs uppercase tracking-[0.16em] text-[var(--text-muted)]">Total Points</p>
              <p className="font-display mt-1 text-3xl sm:text-4xl">{loading ? "…" : `${balance} Points`}</p>
            </div>
            <Link
              href={paths.rewardsHistory(orderId ?? undefined)}
              className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-[var(--gold-bright)]"
            >
              Points History <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <h2 className="font-display mt-7 text-2xl">Available Rewards</h2>
          <div className="category-row mt-3" aria-label="Reward categories">
            {(["All", "Food", "Drinks", "Discount"] as const).map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={filter === category}
                onClick={() => setFilter(category)}
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium ${
                  filter === category ? "bg-[var(--gold)] text-[#fffaf3]" : "border border-[var(--border)] bg-white text-[var(--text-muted)]"
                }`}
              >
                {category}
              </button>
            ))}
          </div>
          {redeemError && (
            <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
              {redeemError}
            </p>
          )}
          {redeemedName && (
            <p role="status" className="mt-3 text-sm text-[var(--success)]">
              {redeemedName} redeemed.
            </p>
          )}
          {loading ? (
            <p className="mt-4 text-sm text-[var(--text-muted)]">Loading your rewards…</p>
          ) : (
            <ul className="mt-4 grid gap-3">
              {rewards.map((reward) => (
                <li key={reward.id} className="menu-card flex items-center gap-3 p-3 sm:p-3.5">
                  <CoffeeImage src={reward.image} alt="" className="h-16 w-16 shrink-0 rounded-2xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-snug">{reward.name}</p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">{reward.description}</p>
                    <p className="mt-1 text-sm font-semibold text-[var(--gold-bright)]">{reward.points} Points</p>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 rounded-full border border-[var(--gold)] px-4 py-2 text-sm font-semibold text-[var(--gold-bright)] disabled:opacity-60"
                    disabled={redeeming !== null}
                    onClick={() => void redeem(reward.id, reward.name)}
                  >
                    {redeeming === reward.id ? "…" : "Redeem"}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="mt-6 text-sm font-medium text-[var(--text-muted)] underline-offset-2 hover:underline"
            onClick={() => {
              clearRewardSession(slug);
              setSessionPhone(null);
              setContact("");
              setCountryCode("+92");
              submitLock.current = false;
              router.push(paths.rewardsJoin(orderId ?? undefined));
            }}
          >
            Use a different number
          </button>
        </section>
      )}

      {view === "history" && (
        <section className="mx-auto w-full max-w-lg">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={paths.rewards(orderId ?? undefined)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border)] bg-white px-3.5 text-sm font-medium text-[var(--gold-bright)]"
            >
              <ArrowLeft className="h-4 w-4" /> Back to My Rewards
            </Link>
            <Link
              href={paths.home}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--gold)] bg-[var(--gold)] px-3.5 text-sm font-semibold text-[#fffaf3]"
            >
              <Home className="h-4 w-4" /> Back to Home
            </Link>
          </div>
          <h1 className="font-display mt-5 text-4xl">Points History</h1>
          {snapshot?.phone && (
            <p className="mt-1 text-sm text-[var(--text-muted)]">{formatRewardPhone(snapshot.phone)} · {loading ? "…" : `${balance} pts`}</p>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
              {error}
            </p>
          )}
          {loading ? (
            <p className="mt-4 text-sm text-[var(--text-muted)]">Loading your reward history…</p>
          ) : history.length === 0 ? (
            <div className="menu-card mt-5 p-7 text-center">
              <History className="mx-auto h-8 w-8 text-[var(--gold)]" />
              <p className="font-display mt-3 text-2xl">No reward activity yet</p>
              <p className="mt-2 text-sm text-[var(--text-muted)]">Points from your orders and redemptions will show up here.</p>
            </div>
          ) : (
            <ul className="mt-5 grid gap-3">
              {history.map((tx) => (
                <li key={tx.id} className="menu-card flex items-start gap-3 p-3.5 sm:items-center sm:p-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#f3eadf] text-[var(--gold)]">
                    {tx.type === "EARN" ? (
                      <Gift className="h-5 w-5" />
                    ) : tx.rewardKey === "ten-off" ? (
                      <Percent className="h-5 w-5" />
                    ) : tx.rewardKey === "free-dessert" ? (
                      <UtensilsCrossed className="h-5 w-5" />
                    ) : (
                      <CupSoda className="h-5 w-5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-snug sm:truncate">{txTitle(tx)}</span>
                    <span className="mt-1 block text-xs text-[var(--text-muted)]">
                      {format(new Date(tx.createdAt), "d MMM yyyy")} · {format(new Date(tx.createdAt), "h:mm a")} ·{" "}
                      {tx.type === "EARN" ? "Earned" : "Redeemed"}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 pt-0.5 text-sm font-semibold tabular-nums ${
                      tx.type === "EARN" ? "text-emerald-700" : "text-red-700"
                    }`}
                  >
                    {tx.type === "EARN" ? "+" : "-"}
                    {tx.points} Points
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </CustomerFrame>
  );
}
