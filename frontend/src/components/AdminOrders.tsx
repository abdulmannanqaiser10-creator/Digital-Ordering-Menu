"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { formatMoney } from "@/lib/utils";
import {
  ADMIN_ORDER_STATUSES,
  ADMIN_ORDER_STATUS_LABELS,
  ADMIN_ORDER_STATUS_STYLES,
  adminOrderStatus,
  type AdminOrderStatus,
} from "@/lib/admin-order-status";

type AdminOrder = {
  id: string;
  orderNumber: string;
  customerName: string;
  orderType: string;
  status: string;
  reportedAt: string | null;
  total: number;
  createdAt: string;
  table: { tableNumber: number };
  items: { id: string; itemName: string; quantity: number; subtotal: number }[];
};

const PAGE_SIZE = 10;
const statusFilters: ("ALL" | AdminOrderStatus)[] = ["ALL", ...ADMIN_ORDER_STATUSES];

export function AdminOrders() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"ALL" | AdminOrderStatus>("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/orders", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load recent orders.");
      setOrders(Array.isArray(data.orders) ? data.orders : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load recent orders.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadInitialOrders() {
      try {
        const response = await fetch("/api/admin/orders", { cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Could not load recent orders.");
        if (!cancelled) setOrders(Array.isArray(data.orders) ? data.orders : []);
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Could not load recent orders.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadInitialOrders();
    return () => {
      cancelled = true;
    };
  }, []);

  const counts = useMemo(() => {
    const result: Record<"ALL" | AdminOrderStatus, number> = {
      ALL: orders.length,
      NEW: 0,
      COMPLETE: 0,
      REPORTED: 0,
    };
    for (const order of orders) result[adminOrderStatus(order.status, order.reportedAt)] += 1;
    return result;
  }, [orders]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.filter((order) => {
      const status = adminOrderStatus(order.status, order.reportedAt);
      const matchesStatus = filter === "ALL" || status === filter;
      const matchesText =
        !query ||
        order.orderNumber.toLowerCase().includes(query) ||
        order.customerName.toLowerCase().includes(query) ||
        String(order.table.tableNumber).includes(query) ||
        order.items.some((item) => item.itemName.toLowerCase().includes(query));
      return matchesStatus && matchesText;
    });
  }, [filter, orders, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleOrders = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  async function setReported(order: AdminOrder) {
    const reported = order.reportedAt === null;
    setBusyId(order.id);
    setError(null);
    try {
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(order.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reported }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not update this order.");
      setOrders((current) =>
        current.map((entry) =>
          entry.id === order.id ? { ...entry, reportedAt: data.order?.reportedAt ?? null } : entry
        )
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update this order.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="mx-auto w-full max-w-7xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl">Recent Orders</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Review orders and mark reports without changing kitchen status.</p>
        </div>
        <button
          type="button"
          onClick={() => void loadOrders()}
          disabled={loading}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Refresh
        </button>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {statusFilters.map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={filter === status}
            onClick={() => {
              setFilter(status);
              setPage(1);
            }}
            className={`rounded-xl border p-3 text-left transition ${
              filter === status
                ? "border-[var(--gold)] bg-[var(--bg-card)]"
                : "border-[var(--border)] bg-[var(--bg-sidebar)]"
            }`}
          >
            <span className="block text-xs text-[var(--text-muted)]">
              {status === "ALL" ? "All Orders" : ADMIN_ORDER_STATUS_LABELS[status]}
            </span>
            <span className="font-display mt-1 block text-2xl">{counts[status]}</span>
          </button>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <label className="min-w-[14rem] flex-1">
          <span className="sr-only">Search orders</span>
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search order, customer, table, or item"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm outline-none focus:border-[var(--gold)]"
          />
        </label>
      </div>

      {error && (
        <p role="alert" className="mt-4 flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-700">
          <TriangleAlert className="h-4 w-4 shrink-0" /> {error}
        </p>
      )}

      <div className="mt-4 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-sidebar)]">
        {loading ? (
          <p className="p-6 text-sm text-[var(--text-muted)]">Loading recent orders…</p>
        ) : visibleOrders.length === 0 ? (
          <p className="p-6 text-sm text-[var(--text-muted)]">No orders match this view.</p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {visibleOrders.map((order) => {
              const status = adminOrderStatus(order.status, order.reportedAt);
              const timestamp = new Date(order.createdAt);
              return (
                <article key={order.id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">{order.orderNumber}</h2>
                      <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${ADMIN_ORDER_STATUS_STYLES[status]}`}>
                        {ADMIN_ORDER_STATUS_LABELS[status]}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-[var(--text-muted)]">
                      {order.customerName} · Table {String(order.table.tableNumber).padStart(2, "0")} · {order.orderType === "TAKE_AWAY" ? "Takeaway" : "Dine-in"}
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-dim)]">
                      {Number.isNaN(timestamp.getTime()) ? "Time unavailable" : timestamp.toLocaleString()}
                    </p>
                    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
                      {order.items.map((item) => (
                        <li key={item.id}>{item.quantity}× {item.itemName}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <span className="font-semibold tabular-nums">{formatMoney(order.total)}</span>
                    {(status === "NEW" || status === "REPORTED") && (
                      <button
                        type="button"
                        onClick={() => void setReported(order)}
                        disabled={busyId === order.id}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--text-muted)] hover:border-amber-500/50 hover:text-amber-600 disabled:opacity-60"
                      >
                        {busyId === order.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : order.reportedAt ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <TriangleAlert className="h-3.5 w-3.5" />
                        )}
                        {order.reportedAt ? "Unreport" : "Mark Reported"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 text-sm text-[var(--text-muted)]">
        <span>{filtered.length ? `${(currentPage - 1) * PAGE_SIZE + 1}–${Math.min(currentPage * PAGE_SIZE, filtered.length)} of ${filtered.length}` : "0 orders"}</span>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Previous page"
            disabled={currentPage <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border)] disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Next page"
            disabled={currentPage >= pageCount}
            onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border)] disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
