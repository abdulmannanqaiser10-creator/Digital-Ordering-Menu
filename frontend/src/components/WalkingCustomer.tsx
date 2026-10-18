"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Minus, Plus, Search, Trash2, TriangleAlert } from "lucide-react";
import { formatMoney } from "@/lib/utils";
import { priceRequestedLine, quoteTotals, resolveItemOptions } from "@/lib/order-pricing";

type MenuItem = { id: string; name: string; price: number; options: string | null };
type Category = { id: string; name: string; items: MenuItem[] };
type Table = { id: string; tableNumber: number };
type CartLine = { key: string; menuItemId: string; name: string; unitPrice: number; quantity: number; variant: string };
type PaymentMethod = "PAY_AT_COUNTER" | "CASH" | "CARD" | "DIGITAL";

const paymentMethods: { value: PaymentMethod; label: string }[] = [
  { value: "PAY_AT_COUNTER", label: "Pay at counter" },
  { value: "CASH", label: "Cash" },
  { value: "CARD", label: "Card" },
  { value: "DIGITAL", label: "Digital payment" },
];

function startingPrice(item: MenuItem) {
  const variant = resolveItemOptions(item).variants[0]?.name;
  if (!variant) return item.price;
  try {
    return priceRequestedLine(item, { menuItemId: item.id, quantity: 1, variant }).unitPrice;
  } catch {
    return item.price;
  }
}

export function WalkingCustomer() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [tables, setTables] = useState<Table[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [tableNumber, setTableNumber] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("PAY_AT_COUNTER");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const submitLock = useRef(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/admin/walking-customer", { cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Could not load menu and tables.");
        if (cancelled) return;
        const nextTables = Array.isArray(data.tables) ? data.tables as Table[] : [];
        setTables(nextTables);
        setTableNumber((current) => current || String(nextTables[0]?.tableNumber ?? ""));
        setCategories(Array.isArray(data.categories) ? data.categories as Category[] : []);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load menu and tables.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const items = useMemo(() => {
    const query = search.trim().toLowerCase();
    return categories.flatMap((category) =>
      category.items
        .filter((item) => !query || item.name.toLowerCase().includes(query))
        .map((item) => ({ ...item, categoryName: category.name }))
    );
  }, [categories, search]);

  const subtotal = cart.reduce((total, item) => total + item.unitPrice * item.quantity, 0);
  const quote = quoteTotals(subtotal);

  function addItem(item: MenuItem) {
    try {
      const variant = resolveItemOptions(item).variants[0]?.name;
      if (!variant) throw new Error(`${item.name} has no available size option.`);
      const priced = priceRequestedLine(item, { menuItemId: item.id, quantity: 1, variant });
      setError(null);
      setSuccess(null);
      setCart((current) => {
        const existing = current.find((line) => line.key === item.id);
        if (existing) {
          return current.map((line) =>
            line.key === item.id ? { ...line, quantity: Math.min(99, line.quantity + 1) } : line
          );
        }
        return [...current, {
          key: item.id,
          menuItemId: item.id,
          name: item.name,
          unitPrice: priced.unitPrice,
          quantity: 1,
          variant,
        }];
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not add this menu item.");
    }
  }

  function updateQuantity(key: string, quantity: number) {
    setCart((current) =>
      quantity <= 0
        ? current.filter((line) => line.key !== key)
        : current.map((line) => line.key === key ? { ...line, quantity: Math.min(quantity, 99) } : line)
    );
  }

  async function placeOrder(event: React.FormEvent) {
    event.preventDefault();
    if (!cart.length) {
      setError("Add at least one item to the current order.");
      return;
    }
    if (!tableNumber) {
      setError("Select an active table for this order.");
      return;
    }
    if (submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch("/api/admin/walking-customer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableNumber: Number(tableNumber),
          customerName: customerName.trim() || undefined,
          paymentMethod,
          items: cart.map((line) => ({
            menuItemId: line.menuItemId,
            quantity: line.quantity,
            variant: line.variant,
            addOns: [],
          })),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.order) throw new Error(data.error || "Could not place this order.");
      setSuccess(`Order ${data.order.orderNumber} was placed.`);
      setCart([]);
      setCustomerName("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not place this order.");
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <section className="mx-auto w-full max-w-7xl">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl">Walking Customer</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">Build a dine-in order for a walk-in guest.</p>
      </div>

      <div className="mt-5 grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,27rem)] xl:items-start">
        <section className="min-w-0">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-dim)]" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Find menu items"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] py-3 pl-10 pr-3 text-sm outline-none focus:border-[var(--gold)]"
            />
          </label>
          {loading ? (
            <div className="mt-5 flex items-center gap-2 text-sm text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading menu…
            </div>
          ) : items.length === 0 ? (
            <p className="mt-5 rounded-xl border border-[var(--border)] p-5 text-sm text-[var(--text-muted)]">No available menu items found.</p>
          ) : (
            <ul className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {items.map((item) => (
                <li key={item.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-sidebar)] p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs text-[var(--text-dim)]">{item.categoryName}</p>
                    <p className="mt-0.5 truncate text-sm font-semibold">{item.name}</p>
                    <p className="mt-1 text-sm text-[var(--text-muted)]">{formatMoney(startingPrice(item))}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addItem(item)}
                    className="min-h-10 shrink-0 rounded-lg bg-[var(--gold)] px-3 text-sm font-semibold text-white hover:opacity-90"
                  >
                    Add
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="min-w-0 xl:sticky xl:top-4">
          <form onSubmit={(event) => void placeOrder(event)} className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-sidebar)] shadow-[var(--shadow)]">
            <div className="border-b border-[var(--border)] px-4 py-4 sm:px-5">
              <h2 className="font-display text-2xl">Current Order</h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">{cart.reduce((count, line) => count + line.quantity, 0)} items</p>
            </div>

            <div className="max-h-[min(36vh,22rem)] min-h-28 overflow-y-auto px-4 py-3 sm:px-5">
              {cart.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--text-muted)]">Select items from the menu to start this order.</p>
              ) : (
                <ul className="grid gap-3">
                  {cart.map((line) => (
                    <li key={line.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{line.name}</p>
                        <p className="text-xs text-[var(--text-dim)]">{line.variant} · {formatMoney(line.unitPrice)} each</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" aria-label={`Decrease ${line.name}`} onClick={() => updateQuantity(line.key, line.quantity - 1)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)]">
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-7 text-center text-sm tabular-nums">{line.quantity}</span>
                        <button type="button" aria-label={`Increase ${line.name}`} onClick={() => updateQuantity(line.key, line.quantity + 1)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)]">
                          <Plus className="h-4 w-4" />
                        </button>
                        <button type="button" aria-label={`Remove ${line.name}`} onClick={() => updateQuantity(line.key, 0)} className="ml-1 inline-flex h-9 w-9 items-center justify-center rounded-lg text-red-400 hover:bg-red-500/10">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="col-span-2 -mt-2 text-right text-xs font-medium text-[var(--text-muted)]">
                        {formatMoney(line.unitPrice * line.quantity)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="grid gap-3 border-t border-[var(--border)] px-4 py-4 sm:px-5">
              <label className="grid gap-1.5 text-xs font-medium text-[var(--text-muted)]">
                Table
                <select value={tableNumber} onChange={(event) => setTableNumber(event.target.value)} required className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text)]">
                  <option value="">Select active table</option>
                  {tables.map((table) => (
                    <option key={table.id} value={table.tableNumber}>Table {String(table.tableNumber).padStart(2, "0")}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-[var(--text-muted)]">
                Customer name (optional)
                <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} maxLength={100} placeholder="Walking Customer" className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text)] outline-none focus:border-[var(--gold)]" />
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-[var(--text-muted)]">
                Payment method
                <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)} className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text)]">
                  {paymentMethods.map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}
                </select>
              </label>
              <dl className="grid gap-1.5 border-t border-[var(--border)] pt-3 text-sm">
                <div className="flex justify-between text-[var(--text-muted)]"><dt>Subtotal</dt><dd>{formatMoney(quote.subtotal)}</dd></div>
                <div className="flex justify-between text-[var(--text-muted)]"><dt>Tax (10%)</dt><dd>{formatMoney(quote.tax)}</dd></div>
                <div className="flex justify-between pt-1 font-semibold"><dt>Total</dt><dd>{formatMoney(quote.total)}</dd></div>
              </dl>
              {error && <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
              {success && <p role="status" className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300"><Check className="mt-0.5 h-4 w-4 shrink-0" />{success}</p>}
              <button type="submit" disabled={submitting || loading || !cart.length || !tables.length} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--gold)] px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? "Placing order…" : "Place Order"}
              </button>
            </div>
          </form>
        </aside>
      </div>
    </section>
  );
}
