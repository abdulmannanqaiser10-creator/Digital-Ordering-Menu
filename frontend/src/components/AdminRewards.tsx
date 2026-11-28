"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Pencil, Plus, Trash2, TriangleAlert, Gift } from "lucide-react";
import { formatMoney } from "@/lib/utils";
import { describeRewardValue, type RewardType } from "@/lib/rewards";

type AdminReward = {
  id: string;
  name: string;
  description: string | null;
  points: number;
  type: RewardType;
  value: number;
  category: string;
  imageUrl: string | null;
  eligibleItemIds: string[];
  minSubtotal: number | null;
  active: boolean;
  sortOrder: number;
};

type Settings = { enabled: boolean; welcomeBonusPoints: number; pointsPerOrder: number };
type MenuItemRow = { id: string; name: string; price: number };

const typeOptions: { value: RewardType; label: string }[] = [
  { value: "FLAT_DISCOUNT", label: "Flat discount (Rs. off)" },
  { value: "PERCENT_DISCOUNT", label: "Percentage off" },
  { value: "FREE_ITEM", label: "Free item" },
];

const emptyForm = {
  name: "",
  description: "",
  points: "50",
  type: "FLAT_DISCOUNT" as RewardType,
  value: "100",
  category: "Discount",
  imageUrl: "",
  minSubtotal: "",
  active: true,
  sortOrder: "0",
  eligibleItemIds: [] as string[],
};

export function AdminRewards() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [rewards, setRewards] = useState<AdminReward[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [savingReward, setSavingReward] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [itemSearch, setItemSearch] = useState("");
  const submitLock = useRef(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/admin/rewards", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not load rewards.");
        if (cancelled) return;
        setSettings(data.settings ?? null);
        setRewards(Array.isArray(data.rewards) ? data.rewards : []);
        setMenuItems(Array.isArray(data.menuItems) ? data.menuItems : []);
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
  }, []);

  const filteredItems = useMemo(() => {
    const query = itemSearch.trim().toLowerCase();
    if (!query) return menuItems;
    return menuItems.filter((item) => item.name.toLowerCase().includes(query));
  }, [menuItems, itemSearch]);

  async function load() {
    try {
      const res = await fetch("/api/admin/rewards", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not load rewards.");
      setSettings(data.settings ?? null);
      setRewards(Array.isArray(data.rewards) ? data.rewards : []);
      setMenuItems(Array.isArray(data.menuItems) ? data.menuItems : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load rewards.");
    }
  }

  async function saveSettings(patch: Partial<Settings>) {
    if (!settings) return;
    setSavingSettings(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/rewards", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save settings.");
      setSettings(data.settings);
      setNotice("Settings saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save settings.");
    } finally {
      setSavingSettings(false);
    }
  }

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setItemSearch("");
    setFormOpen(true);
  }

  function openEdit(reward: AdminReward) {
    setEditingId(reward.id);
    setForm({
      name: reward.name,
      description: reward.description ?? "",
      points: String(reward.points),
      type: reward.type,
      value: String(reward.value),
      category: reward.category,
      imageUrl: reward.imageUrl ?? "",
      minSubtotal: reward.minSubtotal == null ? "" : String(reward.minSubtotal),
      active: reward.active,
      sortOrder: String(reward.sortOrder),
      eligibleItemIds: [...reward.eligibleItemIds],
    });
    setItemSearch("");
    setFormOpen(true);
  }

  function toggleEligibleItem(id: string) {
    setForm((current) => ({
      ...current,
      eligibleItemIds: current.eligibleItemIds.includes(id)
        ? current.eligibleItemIds.filter((item) => item !== id)
        : [...current.eligibleItemIds, id],
    }));
  }

  async function saveReward() {
    if (submitLock.current) return;
    submitLock.current = true;
    setSavingReward(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        points: Number(form.points),
        type: form.type,
        value: Number(form.value),
        category: form.category.trim() || "Discount",
        imageUrl: form.imageUrl.trim() || null,
        eligibleItemIds: form.eligibleItemIds,
        minSubtotal: form.minSubtotal.trim() ? Number(form.minSubtotal) : null,
        active: form.active,
        sortOrder: Number(form.sortOrder) || 0,
      };
      const res = await fetch(editingId ? `/api/admin/rewards/${editingId}` : "/api/admin/rewards", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save reward.");
      setFormOpen(false);
      setNotice(editingId ? "Reward updated." : "Reward created.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save reward.");
    } finally {
      setSavingReward(false);
      submitLock.current = false;
    }
  }

  async function toggleActive(reward: AdminReward) {
    setDeletingId(reward.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/rewards/${reward.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !reward.active }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update reward.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update reward.");
    } finally {
      setDeletingId(null);
    }
  }

  async function deleteReward(reward: AdminReward) {
    if (!window.confirm(`Delete "${reward.name}"? Past redemptions keep their history.`)) return;
    setDeletingId(reward.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/rewards/${reward.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not delete reward.");
      setNotice("Reward deleted.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete reward.");
    } finally {
      setDeletingId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading rewards…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text)] sm:text-xl">Rewards</h1>
          <p className="text-xs text-[var(--text-muted)]">Points rules and redeemable rewards shown to guests.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="flex items-center gap-2 rounded-lg bg-[var(--gold-bright)] px-3 py-2 text-xs font-semibold text-black transition hover:opacity-90"
        >
          <Plus className="h-4 w-4" /> New reward
        </button>
      </div>

      {error && (
        <p className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          <TriangleAlert className="h-4 w-4 shrink-0" /> {error}
        </p>
      )}
      {notice && <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">{notice}</p>}

      <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">Program rules</h2>
        {settings && (
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
              <input
                type="checkbox"
                checked={settings.enabled}
                disabled={savingSettings}
                onChange={(event) => void saveSettings({ enabled: event.target.checked })}
                className="h-4 w-4 accent-[var(--gold-bright)]"
              />
              Program enabled
            </label>
            <label className="block text-xs text-[var(--text-muted)]">
              Welcome bonus points
              <input
                type="number"
                min={0}
                value={settings.welcomeBonusPoints}
                disabled={savingSettings}
                onChange={(event) =>
                  setSettings({ ...settings, welcomeBonusPoints: Math.max(0, Number(event.target.value) || 0) })
                }
                onBlur={() => void saveSettings({ welcomeBonusPoints: settings.welcomeBonusPoints })}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
            <label className="block text-xs text-[var(--text-muted)]">
              Points per accepted order
              <input
                type="number"
                min={0}
                value={settings.pointsPerOrder}
                disabled={savingSettings}
                onChange={(event) =>
                  setSettings({ ...settings, pointsPerOrder: Math.max(0, Number(event.target.value) || 0) })
                }
                onBlur={() => void saveSettings({ pointsPerOrder: settings.pointsPerOrder })}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
          </div>
        )}
      </section>

      {formOpen && (
        <section className="rounded-xl border border-[var(--gold-bright)]/40 bg-[var(--bg-card)] p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">{editingId ? "Edit reward" : "New reward"}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs text-[var(--text-muted)]">
              Name
              <input
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
                placeholder="Free Drink"
              />
            </label>
            <label className="block text-xs text-[var(--text-muted)]">
              Category
              <input
                value={form.category}
                onChange={(event) => setForm({ ...form, category: event.target.value })}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
                placeholder="Discount / Food / Drinks"
              />
            </label>
            <label className="block text-xs text-[var(--text-muted)]">
              Points required
              <input
                type="number"
                min={1}
                value={form.points}
                onChange={(event) => setForm({ ...form, points: event.target.value })}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
            <label className="block text-xs text-[var(--text-muted)]">
              Type
              <select
                value={form.type}
                onChange={(event) => setForm({ ...form, type: event.target.value as RewardType })}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              >
                {typeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-[var(--text-muted)]">
              {form.type === "PERCENT_DISCOUNT" ? "Percent off (1-100)" : "Value"}
              <input
                type="number"
                min={0}
                value={form.value}
                onChange={(event) => setForm({ ...form, value: event.target.value })}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
            <label className="block text-xs text-[var(--text-muted)]">
              Minimum subtotal (optional)
              <input
                type="number"
                min={0}
                value={form.minSubtotal}
                onChange={(event) => setForm({ ...form, minSubtotal: event.target.value })}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
                placeholder="Any cart"
              />
            </label>
            <label className="block text-xs text-[var(--text-muted)] sm:col-span-2">
              Description (optional)
              <input
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
            <label className="block text-xs text-[var(--text-muted)] sm:col-span-2">
              Image URL (optional)
              <input
                value={form.imageUrl}
                onChange={(event) => setForm({ ...form, imageUrl: event.target.value })}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(event) => setForm({ ...form, active: event.target.checked })}
                className="h-4 w-4 accent-[var(--gold-bright)]"
              />
              Active (visible to guests)
            </label>
            <div className="text-xs text-[var(--text-dim)]">
              Guest sees: <span className="text-[var(--gold-bright)]">{describeRewardValue({ type: form.type, value: Number(form.value) || 0 })}</span>
            </div>

            {form.type === "FREE_ITEM" && (
              <div className="sm:col-span-2">
                <p className="mb-1 text-xs text-[var(--text-muted)]">
                  Eligible items (leave all unchecked to allow any item)
                </p>
                <input
                  value={itemSearch}
                  onChange={(event) => setItemSearch(event.target.value)}
                  placeholder="Search menu items…"
                  className="mb-2 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
                />
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-[var(--border)] p-2">
                  {filteredItems.length === 0 && <p className="text-xs text-[var(--text-dim)]">No menu items found.</p>}
                  {filteredItems.map((item) => (
                    <label key={item.id} className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                      <input
                        type="checkbox"
                        checked={form.eligibleItemIds.includes(item.id)}
                        onChange={() => toggleEligibleItem(item.id)}
                        className="h-3.5 w-3.5 accent-[var(--gold-bright)]"
                      />
                      {item.name} · {formatMoney(item.price)}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => void saveReward()}
              disabled={savingReward || !form.name.trim() || !(Number(form.points) > 0)}
              className="flex items-center gap-2 rounded-lg bg-[var(--gold-bright)] px-4 py-2 text-xs font-semibold text-black transition hover:opacity-90 disabled:opacity-50"
            >
              {savingReward && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save reward
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs text-[var(--text-muted)] transition hover:bg-[var(--bg-card)]"
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)]">
        {rewards.length === 0 ? (
          <p className="flex items-center gap-2 p-4 text-sm text-[var(--text-muted)]">
            <Gift className="h-4 w-4" /> No rewards yet. Create the first one so guests can redeem their points.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {rewards.map((reward) => (
              <li key={reward.id} className="flex flex-wrap items-center gap-3 p-4">
                {reward.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={reward.imageUrl} alt="" className="h-12 w-12 rounded-lg object-cover" />
                ) : (
                  <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-[var(--bg)] text-[var(--gold-bright)]">
                    <Gift className="h-5 w-5" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[var(--text)]">
                    {reward.name}
                    {!reward.active && <span className="ml-2 text-[10px] uppercase text-[var(--text-dim)]">Inactive</span>}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {reward.points} pts · {describeRewardValue(reward)} · {reward.category}
                    {reward.minSubtotal != null && ` · min ${formatMoney(reward.minSubtotal)}`}
                    {reward.eligibleItemIds.length > 0 && ` · ${reward.eligibleItemIds.length} item(s)`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleActive(reward)}
                    disabled={deletingId === reward.id}
                    className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-[11px] text-[var(--text-muted)] transition hover:bg-[var(--bg)] disabled:opacity-50"
                  >
                    {reward.active ? "Disable" : "Enable"}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(reward)}
                    className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg)]"
                    aria-label={`Edit ${reward.name}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteReward(reward)}
                    disabled={deletingId === reward.id}
                    className="rounded-lg border border-[var(--border)] p-1.5 text-red-400 transition hover:bg-red-500/10 disabled:opacity-50"
                    aria-label={`Delete ${reward.name}`}
                  >
                    {deletingId === reward.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
