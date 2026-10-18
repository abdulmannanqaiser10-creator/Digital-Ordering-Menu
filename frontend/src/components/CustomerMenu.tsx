"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  ChevronLeft,
  Coffee,
  Croissant,
  CupSoda,
  GlassWater,
  Heart,
  IceCream,
  MapPin,
  Minus,
  Plus,
  Search,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { formatMoney } from "@/lib/utils";
import { useTableGeofence } from "@/hooks/useTableGeofence";
import { COFFEE } from "@/lib/coffee";
import {
  PAYMENT_METHODS,
  PricingError,
  changeLineQty,
  isCartLine,
  lineKey,
  mergeCartLine,
  orderFlowPaths,
  resolveItemOptions,
  priceRequestedLine,
  quoteTotals,
  type PaymentMethodId,
} from "@/lib/order-pricing";
import { CategoryScroller } from "@/components/customer/CategoryScroller";
import { CoffeeImage } from "@/components/customer/CoffeeImage";
import { CustomerFrame, padTable } from "@/components/customer/CustomerFrame";
import { rememberPlacedOrder, saveRewardAccount, readRewardSession } from "@/lib/rewards-client";

type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  available: boolean;
  categoryId: string;
  featured: boolean;
  popular: boolean;
  todaySpecial: boolean;
  options: string | null;
};

type Category = {
  id: string;
  name: string;
  items: MenuItem[];
};

type CartLine = {
  key: string;
  menuItemId: string;
  name: string;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  variant?: string;
  addOns: { name: string; price: number }[];
  specialInstructions?: string;
};

type ActiveOrder = {
  id: string;
  orderNumber: string;
  status: string;
};

type RestaurantInfo = {
  name: string;
  slug: string;
  logo: string | null;
  coverImage: string | null;
  description: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  googleMapsUrl: string | null;
  openingHours: Record<string, string>;
  socialLinks: Record<string, string>;
};

type View = "home" | "menu" | "item" | "cart" | "checkout";

function CategoryIcon({ name }: { name: string }) {
  const label = name.toLowerCase();
  const Icon =
    label.includes("ice") || label.includes("cold")
      ? CupSoda
      : label.includes("mojito") || label.includes("juice") || label.includes("tea")
        ? GlassWater
        : label.includes("dessert") || label.includes("cake")
          ? IceCream
          : label.includes("bread") || label.includes("bakery")
            ? Croissant
            : label.includes("pizza") || label.includes("burger") || label.includes("main") || label.includes("pasta")
              ? UtensilsCrossed
              : Coffee;
  return <Icon className="h-5 w-5" aria-hidden />;
}

function repriceLines(lines: CartLine[], categories: Category[]) {
  const items = new Map(categories.flatMap((category) => category.items).map((item) => [item.id, item]));
  let dropped = 0;
  const next = lines.flatMap((line) => {
    const item = items.get(line.menuItemId);
    if (!item?.available) {
      dropped += 1;
      return [];
    }
    try {
      const priced = priceRequestedLine(item, {
        menuItemId: item.id,
        quantity: 1,
        variant: line.variant ?? null,
        addOns: line.addOns.map((addOn) => addOn.name),
        specialInstructions: line.specialInstructions ?? null,
      });
      if (priced.unitPrice === line.unitPrice && priced.itemName === line.name && line.imageUrl === item.imageUrl) {
        return [line];
      }
      return [{ ...line, name: priced.itemName, unitPrice: priced.unitPrice, imageUrl: item.imageUrl }];
    } catch {
      dropped += 1;
      return [];
    }
  });
  return { lines: next, dropped };
}

function sameLines(left: CartLine[], right: CartLine[]) {
  return left.length === right.length && left.every((line, index) => line === right[index]);
}

function cartTitle(name: string) {
  return name.replace(/\s*\([^)]*\)\s*$/, "");
}

function cartOptions(line: Pick<CartLine, "variant" | "addOns" | "specialInstructions">) {
  return [line.variant, ...line.addOns.map((addOn) => addOn.name), line.specialInstructions].filter(Boolean).join(" · ");
}

export function CustomerMenu({
  restaurant,
  categories: initialCategories,
  tableNumber,
  activeOrder = null,
}: {
  restaurant: RestaurantInfo;
  categories: Category[];
  tableNumber: number;
  activeOrder?: ActiveOrder | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const paths = orderFlowPaths(restaurant.slug, tableNumber);
  const cartStorageKey = `4am-cart:${restaurant.slug}:${tableNumber}`;
  const submitStorageKey = `4am-submit:${restaurant.slug}:${tableNumber}`;

  const [categories, setCategories] = useState(initialCategories);
  const [categoriesBaseline, setCategoriesBaseline] = useState(initialCategories);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartReady, setCartReady] = useState(false);
  const [search, setSearch] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [orderType, setOrderType] = useState<"DINE_IN" | "TAKE_AWAY">("DINE_IN");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId | "">("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [serviceBusy, setServiceBusy] = useState<"WAITER" | "BILL" | null>(null);
  const [hideGeoNote, setHideGeoNote] = useState(false);
  const [detailFor, setDetailFor] = useState<string | null>(null);
  const [detailQty, setDetailQty] = useState(1);
  const [detailVariant, setDetailVariant] = useState("");
  const [detailAddOns, setDetailAddOns] = useState<string[]>([]);
  const [detailInstructions, setDetailInstructions] = useState("");
  const submitLock = useRef(false);
  const categoriesRef = useRef(categories);
  categoriesRef.current = categories;

  const editingOrderId = searchParams.get("orderId");
  const editMode = searchParams.get("mode");
  const isEditMode = Boolean(editingOrderId);
  const itemId = searchParams.get("item");
  const activeCategory = searchParams.get("category") || "all";
  const viewParam = searchParams.get("view");
  const view: View =
    viewParam === "menu" || viewParam === "item" || viewParam === "cart" || viewParam === "checkout"
      ? viewParam
      : "home";

  const geofence = useTableGeofence(restaurant.slug, tableNumber);

  if (initialCategories !== categoriesBaseline) {
    setCategoriesBaseline(initialCategories);
    setCategories(initialCategories);
  }

  useEffect(() => {
    let cancelled = false;
    async function refreshMenu() {
      try {
        const res = await fetch(`/api/menu?slug=${encodeURIComponent(restaurant.slug)}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.categories)) setCategories(data.categories);
      } catch {
        /* Keep the last menu if the network drops. */
      }
    }
    refreshMenu();
    const id = setInterval(refreshMenu, 15000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [restaurant.slug]);

  useEffect(() => {
    let cancelled = false;
    async function initCart() {
      if (editingOrderId) {
        try {
          const res = await fetch(`/api/orders/${editingOrderId}`, { cache: "no-store" });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.order || cancelled) {
            if (!cancelled && !res.ok) setError("Could not load this order for editing.");
            return;
          }
          const order = data.order as {
            customerName?: string | null;
            customerPhone?: string | null;
            customerEmail?: string | null;
            orderType?: string | null;
            payments?: { method?: string | null }[];
            items?: {
              menuItemId: string | null;
              itemName: string;
              unitPrice: number;
              quantity: number;
              selectedOptions?: string | null;
              menuItem?: { imageUrl?: string | null } | null;
            }[];
          };
          const loaded: CartLine[] = [];
          let missing = false;
          for (const item of order.items ?? []) {
            if (!item.menuItemId) {
              missing = true;
              continue;
            }
            let variant: string | undefined;
            let addOns: { name: string; price: number }[] = [];
            let instructions: string | undefined;
            try {
              const parsed = JSON.parse(item.selectedOptions || "{}") as {
                variant?: string | null;
                addOns?: { name?: string; price?: number }[];
                specialInstructions?: string | null;
              };
              variant = parsed.variant || undefined;
              addOns = Array.isArray(parsed.addOns)
                ? parsed.addOns
                    .filter((addOn) => addOn?.name)
                    .map((addOn) => ({ name: String(addOn.name), price: Number(addOn.price) || 0 }))
                : [];
              instructions = parsed.specialInstructions || undefined;
            } catch {
              addOns = [];
            }
            loaded.push({
              key: lineKey(item.menuItemId, variant, addOns.map((addOn) => addOn.name), instructions),
              menuItemId: item.menuItemId,
              name: item.itemName,
              imageUrl: item.menuItem?.imageUrl ?? null,
              unitPrice: item.unitPrice,
              quantity: item.quantity,
              variant,
              addOns,
              specialInstructions: instructions,
            });
          }
          if (cancelled) return;
          setCart(repriceLines(loaded, categoriesRef.current).lines);
          setCustomerName(order.customerName && order.customerName !== "Guest" ? order.customerName : "");
          setCustomerPhone(order.customerPhone || "");
          setCustomerEmail(order.customerEmail || "");
          if (order.orderType === "TAKE_AWAY" || order.orderType === "DINE_IN") setOrderType(order.orderType);
          const method = order.payments?.[0]?.method;
          if (method === "PAY_AT_COUNTER" || method === "CASH" || method === "CARD" || method === "DIGITAL") {
            setPaymentMethod(method);
          }
          if (missing) setError("Part of this order is no longer on the menu.");
        } catch {
          if (!cancelled) setError("Could not load this order for editing.");
        } finally {
          if (!cancelled) setCartReady(true);
        }
        return;
      }

      try {
        const raw = sessionStorage.getItem(cartStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed) && !cancelled) {
            setCart(repriceLines(parsed.filter(isCartLine), categoriesRef.current).lines);
          }
        }
      } catch {
        /* Ignore a damaged saved cart. */
      } finally {
        if (!cancelled) setCartReady(true);
      }
    }
    initCart();
    return () => {
      cancelled = true;
    };
  }, [cartStorageKey, editingOrderId]);

  useEffect(() => {
    if (!cartReady) return;
    let dropped = 0;
    setCart((current) => {
      const result = repriceLines(current, categories);
      dropped = result.dropped;
      return sameLines(current, result.lines) ? current : result.lines;
    });
    if (dropped > 0) setToast("Some items are no longer available and were removed.");
  }, [categories, cartReady]);

  useEffect(() => {
    if (!cartReady) return;
    try {
      sessionStorage.setItem(cartStorageKey, JSON.stringify(cart));
    } catch {
      /* Storage can be unavailable in private browsing. */
    }
  }, [cart, cartReady, cartStorageKey]);

  useEffect(() => {
    if (editMode !== "edit" || !editingOrderId || searchParams.get("view") === "checkout") return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("view", "checkout");
    router.replace(`${pathname}?${params.toString()}`);
  }, [editMode, editingOrderId, pathname, router, searchParams]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(id);
  }, [toast]);

  const itemsById = useMemo(
    () => new Map(categories.flatMap((category) => category.items).map((item) => [item.id, item])),
    [categories]
  );

  const visibleItems = useMemo(() => {
    const source =
      activeCategory === "all"
        ? categories.flatMap((category) => category.items.filter((item) => item.available))
        : (categories.find((category) => category.id === activeCategory)?.items ?? []).filter((item) => item.available);
    const query = search.trim().toLowerCase();
    if (!query) return source;
    return source.filter(
      (item) => item.name.toLowerCase().includes(query) || (item.description?.toLowerCase().includes(query) ?? false)
    );
  }, [activeCategory, categories, search]);

  const quote = quoteTotals(cart.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0));
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const detailItem = itemId ? itemsById.get(itemId) ?? null : null;
  if (view === "item" && itemId && detailItem && detailFor !== itemId) {
    const parsed = resolveItemOptions(detailItem);
    setDetailFor(itemId);
    setDetailVariant(parsed.variants[0]?.name ?? "");
    setDetailAddOns([]);
    setDetailQty(1);
    setDetailInstructions("");
  }
  const availableItems = categories.flatMap((category) => category.items).filter((item) => item.available);
  const featured = availableItems.filter((item) => item.featured || item.todaySpecial || item.popular).slice(0, 4);
  const spotlight =
    availableItems.find((item) => /biryani/i.test(item.name)) ??
    featured[0] ??
    availableItems[0] ??
    null;

  function go(next: View, extra?: { item?: string; category?: string }) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "home") {
      params.delete("view");
      params.delete("item");
      params.delete("category");
    } else {
      params.set("view", next);
      if (next === "item" && extra?.item) params.set("item", extra.item);
      else params.delete("item");
      if (extra && "category" in extra) {
        if (extra.category && extra.category !== "all") params.set("category", extra.category);
        else params.delete("category");
      }
    }
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  function saveCart(recipe: (current: CartLine[]) => CartLine[]) {
    setCart((current) => {
      const next = recipe(current);
      try {
        sessionStorage.setItem(cartStorageKey, JSON.stringify(next));
      } catch {
        /* Storage can be unavailable in private browsing. */
      }
      return next;
    });
  }

  function flash(message: string) {
    setToast(message);
  }

  async function sendTableRequest(type: "WAITER" | "BILL") {
    if (serviceBusy) return;
    setServiceBusy(type);
    try {
      const res = await fetch("/api/table-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantSlug: restaurant.slug, tableNumber, type }),
      });
      const data = await res.json().catch(() => ({}));
      flash(res.ok ? data.request?.message || "Request sent." : "Could not send that request. Please try again.");
    } catch {
      flash("Could not send that request. Please try again.");
    } finally {
      setServiceBusy(null);
    }
  }

  function addCurrentItem() {
    if (!detailItem) return;
    try {
      const priced = priceRequestedLine(detailItem, {
        menuItemId: detailItem.id,
        quantity: detailQty,
        variant: detailVariant || null,
        addOns: detailAddOns,
        specialInstructions: detailInstructions,
      });
      const parsed = resolveItemOptions(detailItem);
      const line: CartLine = {
        key: lineKey(detailItem.id, detailVariant, detailAddOns, detailInstructions),
        menuItemId: detailItem.id,
        name: priced.itemName,
        imageUrl: detailItem.imageUrl,
        unitPrice: priced.unitPrice,
        quantity: detailQty,
        variant: detailVariant || undefined,
        addOns: detailAddOns.map((name) => ({
          name,
          price: parsed.addOns.find((addOn) => addOn.name === name)?.price ?? 0,
        })),
        specialInstructions: detailInstructions.trim() || undefined,
      };
      saveCart((current) => mergeCartLine(current, line));
      flash("Added to cart");
      go("cart");
    } catch (caught) {
      flash(caught instanceof PricingError ? caught.message : "Could not add this item.");
    }
  }

  async function placeOrder() {
    setError(null);
    if (!cart.length) {
      setError("Your cart is empty.");
      return;
    }
    if (!paymentMethod) {
      setError("Choose how you would like to pay at the café.");
      return;
    }
    if (customerPhone.trim() && !/^[+0-9][0-9\s()-]{6,}$/.test(customerPhone.trim())) {
      setError("Enter a valid phone number or leave it blank.");
      return;
    }
    if (submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    try {
      let sessionId: string | undefined;
      if (!isEditMode) {
        sessionId = sessionStorage.getItem(submitStorageKey) || crypto.randomUUID();
        sessionStorage.setItem(submitStorageKey, sessionId);
      }
      const res = await fetch(isEditMode ? `/api/orders/${editingOrderId}` : "/api/orders", {
        method: isEditMode ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantSlug: restaurant.slug,
          tableNumber,
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
          customerEmail: customerEmail.trim() || null,
          orderType,
          paymentMethod,
          sessionId,
          items: cart.map((line) => ({
            menuItemId: line.menuItemId,
            quantity: line.quantity,
            variant: line.variant ?? null,
            addOns: line.addOns.map((addOn) => addOn.name),
            specialInstructions: line.specialInstructions ?? null,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not place the order.");
        return;
      }
      const orderId = data.order?.id as string | undefined;
      if (!orderId) {
        setError("The café did not confirm this order. Please try again.");
        return;
      }
      sessionStorage.removeItem(cartStorageKey);
      sessionStorage.removeItem(submitStorageKey);
      saveCart(() => []);
      rememberPlacedOrder(restaurant.slug, orderId);
      const rewardPhone = readRewardSession(restaurant.slug);
      if (rewardPhone) {
        try {
          await saveRewardAccount({
            restaurantSlug: restaurant.slug,
            phone: rewardPhone,
            countryCode: "+92",
            orderIds: [orderId],
            tableNumber,
          });
        } catch {
          /* The order is already saved. Points stay pending until rewards opens. */
        }
      }
      router.push(paths.order(orderId, "confirm") + (isEditMode ? "&updated=1" : ""));
    } catch {
      setError("Network error. You can try again. If the order already went through, this will open the same order.");
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  const awayFromTable = geofence.status === "active" && geofence.locked && !geofence.bypassed;
  const showGeoNote =
    !hideGeoNote &&
    (awayFromTable ||
      geofence.status === "denied" ||
      geofence.status === "unsupported" ||
      geofence.status === "insecure" ||
      geofence.status === "error" ||
      (geofence.status === "requesting" && Boolean(geofence.message)) ||
      (geofence.bypassed && Boolean(geofence.message)));
  const detailParsed = detailItem ? resolveItemOptions(detailItem) : null;
  let detailQuote: { unitPrice: number; subtotal: number } | null = null;
  let detailError: string | null = null;
  if (detailItem) {
    try {
      const priced = priceRequestedLine(detailItem, {
        menuItemId: detailItem.id,
        quantity: detailQty,
        variant: detailVariant || null,
        addOns: detailAddOns,
        specialInstructions: detailInstructions,
      });
      detailQuote = { unitPrice: priced.unitPrice, subtotal: priced.subtotal };
    } catch (caught) {
      detailError = caught instanceof PricingError ? caught.message : "This item cannot be added.";
    }
  }

  return (
    <CustomerFrame
      slug={restaurant.slug}
      tableNumber={tableNumber}
      view={view}
      cartCount={cartCount}
      homeHref={paths.home}
      menuHref={paths.menu}
      cartHref={paths.cart}
      service={{
        busy: serviceBusy,
        onWaiter: () => sendTableRequest("WAITER"),
        onBill: () => sendTableRequest("BILL"),
      }}
    >
      {showGeoNote && (
        <div
          className={`mb-4 rounded-2xl border px-4 py-3 text-sm ${
            awayFromTable
              ? "border-amber-300 bg-amber-50 text-[var(--text)]"
              : "border-[var(--border)] bg-white text-[var(--text-muted)]"
          }`}
          role="status"
        >
          <div className="flex items-start gap-3">
            <MapPin className={`mt-0.5 h-5 w-5 shrink-0 ${awayFromTable ? "text-amber-700" : "text-[var(--gold)]"}`} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-[var(--text)]">
                {awayFromTable
                  ? "Table location check"
                  : geofence.status === "requesting"
                    ? "Finding your table"
                    : "Location notice"}
              </p>
              <p className="mt-1 leading-relaxed">
                {geofence.message ||
                  "Location access is off, so the table-distance check is paused. You can still order from this table link."}
              </p>
              {geofence.distanceM !== null && awayFromTable && (
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  About {geofence.distanceM}m from your table pin · limit ~{Math.round(geofence.limitM)}m
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {(geofence.status === "error" || geofence.status === "denied" || awayFromTable) && (
                  <button type="button" className="rounded-full border border-[var(--border)] bg-white px-3 py-2 text-xs font-semibold" onClick={() => geofence.retry()}>
                    Retry location
                  </button>
                )}
                {awayFromTable && (
                  <button type="button" className="rounded-full border border-[var(--border)] bg-white px-3 py-2 text-xs font-semibold" onClick={() => geofence.resetOrigin()}>
                    Reset table pin
                  </button>
                )}
                {(awayFromTable || geofence.status === "error" || geofence.status === "denied" || geofence.status === "unsupported" || geofence.status === "insecure") && (
                  <button type="button" className="rounded-full bg-[var(--gold)] px-3 py-2 text-xs font-semibold text-[#fffaf3]" onClick={() => geofence.continueWithoutLocation()}>
                    Continue without location
                  </button>
                )}
                <button type="button" className="rounded-full px-3 py-2 text-xs font-semibold text-[var(--gold-bright)]" onClick={() => setHideGeoNote(true)}>
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {view === "home" && (
        <div className="page-shell grid w-full max-w-5xl gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.85fr)] lg:items-start lg:gap-6">
          <section className="relative min-h-[20rem] overflow-hidden rounded-[1.75rem] shadow-[var(--shadow)] sm:min-h-[26rem] lg:min-h-[32rem]">
            <CoffeeImage src={COFFEE.hero} alt="Signature dishes at 4AM" className="absolute inset-0 h-full w-full object-cover" priority />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/20" />
            <div className="relative flex h-full min-h-[20rem] flex-col justify-end p-5 text-white sm:min-h-[26rem] sm:p-8 lg:min-h-[32rem]">
              <p className="text-xs font-semibold uppercase tracking-[0.28em]">Welcome to</p>
              <h1 className="font-display mt-2 text-5xl leading-none sm:text-7xl lg:text-8xl">4AM</h1>
              <p className="mt-3 max-w-md text-sm text-white/90 sm:text-base">Authentic Desi Flavors, Freshly Cooked.</p>
              <button type="button" onClick={() => go("menu")} className="menu-btn mt-6 w-full max-w-xs sm:w-auto">
                Explore Menu <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>

          <div className="grid min-w-0 gap-4">
            {spotlight && (
              <button type="button" onClick={() => go("item", { item: spotlight.id })} className="menu-card p-3 text-left">
                <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
                  <CoffeeImage src={spotlight.imageUrl || COFFEE.hero} alt={spotlight.name} className="h-24 w-full rounded-2xl object-cover sm:h-28" />
                  <span className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--gold)]">Our Signature</span>
                    <span className="mt-1 block font-display text-xl leading-tight sm:text-2xl">{spotlight.name}</span>
                    <span className="mt-1 line-clamp-2 block text-xs text-[var(--text-muted)]">{spotlight.description}</span>
                    <span className="mt-2 block text-sm font-semibold">{formatMoney(spotlight.price)}</span>
                  </span>
                </div>
              </button>
            )}
            {activeOrder && (activeOrder.status === "NEW" || activeOrder.status === "ACCEPTED") && (
              <Link href={`${paths.menu}&orderId=${encodeURIComponent(activeOrder.id)}&mode=edit`} className="menu-card block px-4 py-3 text-sm font-semibold text-[var(--gold-bright)]">
                Edit {activeOrder.orderNumber}
              </Link>
            )}
          </div>

          <div className="min-w-0 lg:col-span-2">
            {categories.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">The menu is being updated. Please check again in a moment.</p>
            ) : (
              <CategoryScroller label="Food categories">
                <button
                  type="button"
                  onClick={() => go("menu", { category: "all" })}
                  className="menu-card flex h-24 w-24 flex-col items-center justify-center gap-2 text-xs font-medium"
                >
                  <span className="text-[var(--gold)]">
                    <Coffee className="h-5 w-5" aria-hidden />
                  </span>
                  All
                </button>
                {categories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => go("menu", { category: category.id })}
                    className="menu-card flex h-24 w-28 flex-col items-center justify-center gap-2 px-2 text-center text-xs font-medium"
                  >
                    <span className="text-[var(--gold)]">
                      <CategoryIcon name={category.name} />
                    </span>
                    <span className="line-clamp-2">{category.name}</span>
                  </button>
                ))}
              </CategoryScroller>
            )}
          </div>
        </div>
      )}

      {view === "menu" && (
        <div className="page-shell w-full max-w-5xl">
          <section className="min-w-0">
            <button type="button" onClick={() => go("home")} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-[var(--gold-bright)]">
              <ChevronLeft className="h-4 w-4" /> Home
            </button>
            <h1 className="font-display text-4xl">Our Menu</h1>
            <p className="text-sm text-[var(--text-muted)]">Freshly made. Always.</p>
            <label className="mt-4 block">
              <span className="sr-only">Search for dishes</span>
              <span className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-dim)]" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search for dishes..."
                  className="menu-input pl-10"
                />
              </span>
            </label>
            <div className="sticky top-[4.25rem] z-20 -mx-3 mt-4 bg-[var(--bg)]/95 px-3 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
              <CategoryScroller label="Menu categories">
                <button
                  type="button"
                  aria-pressed={activeCategory === "all"}
                  onClick={() => go("menu", { category: "all" })}
                  className={`rounded-full px-4 py-2 text-sm font-medium ${
                    activeCategory === "all" ? "bg-[var(--gold)] text-[#fffaf3]" : "border border-[var(--border)] bg-white text-[var(--text-muted)]"
                  }`}
                >
                  All
                </button>
                {categories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    aria-pressed={activeCategory === category.id}
                    onClick={() => go("menu", { category: category.id })}
                    className={`rounded-full px-4 py-2 text-sm font-medium ${
                      activeCategory === category.id
                        ? "bg-[var(--gold)] text-[#fffaf3]"
                        : "border border-[var(--border)] bg-white text-[var(--text-muted)]"
                    }`}
                  >
                    {category.name}
                  </button>
                ))}
              </CategoryScroller>
            </div>
            <p className="sr-only">{visibleItems.length} items</p>
            {visibleItems.length === 0 ? (
              <div className="menu-card mt-4 p-6 text-center">
                <p className="font-display text-2xl">Nothing matches</p>
                <p className="mt-2 text-sm text-[var(--text-muted)]">Try another search or category.</p>
                <button type="button" className="menu-btn mt-4" onClick={() => { setSearch(""); go("menu", { category: "all" }); }}>
                  Clear search
                </button>
              </div>
            ) : (
              <ul className="mt-4 grid gap-3 md:grid-cols-2">
                {visibleItems.map((item) => (
                  <li key={item.id} className="min-w-0">
                    <article className="menu-card flex h-full items-center gap-3 p-2.5">
                      <button type="button" className="shrink-0 rounded-xl" onClick={() => go("item", { item: item.id })}>
                        <CoffeeImage src={item.imageUrl} alt={item.name} className="h-16 w-16 rounded-xl object-cover sm:h-20 sm:w-20" />
                      </button>
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => go("item", { item: item.id })}>
                        <span className="block truncate font-semibold">{item.name}</span>
                        <span className="mt-0.5 line-clamp-2 block text-xs text-[var(--text-muted)]">{item.description}</span>
                        <span className="mt-1 block text-sm font-semibold text-[var(--gold-bright)]">{formatMoney(item.price)}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => go("item", { item: item.id })}
                        className="shrink-0 rounded-full bg-[var(--gold)] px-3 py-2 text-xs font-bold text-[#fffaf3]"
                      >
                        ADD
                      </button>
                    </article>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {view === "item" && (
        <section className="page-shell w-full max-w-5xl">
          {!detailItem || !detailParsed ? (
            <div className="menu-card mx-auto max-w-md p-6 text-center">
              <h1 className="font-display text-3xl">Item unavailable</h1>
              <p className="mt-2 text-sm text-[var(--text-muted)]">This product is not on the menu right now.</p>
              <button type="button" className="menu-btn mt-4" onClick={() => go("menu")}>
                Back to Menu
              </button>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-start lg:gap-8">
              <div className="relative overflow-hidden rounded-[1.5rem]">
                <CoffeeImage src={detailItem.imageUrl || COFFEE.latte} alt={detailItem.name} className="aspect-[4/3] h-auto max-h-[28rem] w-full object-cover sm:aspect-square lg:max-h-none" priority />
                <button
                  type="button"
                  onClick={() => go("menu")}
                  className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-2 text-sm font-medium"
                >
                  Back
                </button>
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-3xl sm:text-4xl">{detailItem.name}</h1>
                <p className="mt-2 text-sm text-[var(--text-muted)]">{detailItem.description}</p>
                <p className="mt-3 text-2xl font-semibold text-[var(--gold-bright)]">{formatMoney(detailQuote?.unitPrice ?? detailItem.price)}</p>

                <fieldset className="mt-5">
                  <legend className="text-sm font-semibold">Size</legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {detailParsed.variants.map((variant) => (
                      <button
                        key={variant.name}
                        type="button"
                        aria-pressed={detailVariant === variant.name}
                        onClick={() => setDetailVariant(variant.name)}
                        className={`min-h-11 rounded-full border px-4 text-sm ${
                          detailVariant === variant.name
                            ? "border-[var(--gold)] bg-[var(--gold)] text-[#fffaf3]"
                            : "border-[var(--border)] bg-white"
                        }`}
                      >
                        {variant.name}
                        {variant.priceAdj > 0 ? ` · +${formatMoney(variant.priceAdj)}` : ""}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <fieldset className="mt-5">
                  <legend className="text-sm font-semibold">Add-ons</legend>
                  <div className="mt-2 grid gap-2">
                    {detailParsed.addOns.map((addOn) => (
                      <label key={addOn.name} className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-white px-3">
                        <span className="flex items-center gap-3 text-sm">
                          <input
                            type="checkbox"
                            checked={detailAddOns.includes(addOn.name)}
                            onChange={(event) =>
                              setDetailAddOns((current) =>
                                event.target.checked
                                  ? [...current, addOn.name]
                                  : current.filter((name) => name !== addOn.name)
                              )
                            }
                          />
                          {addOn.name}
                        </span>
                        <span className="text-sm font-medium">+{formatMoney(addOn.price)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <label className="mt-5 block text-sm font-semibold">
                  Special Instructions
                  <textarea
                    value={detailInstructions}
                    onChange={(event) => setDetailInstructions(event.target.value)}
                    maxLength={240}
                    rows={3}
                    placeholder="e.g. Less sugar, extra ice..."
                    className="menu-input mt-2 font-normal"
                  />
                </label>

                <div className="mt-5 flex items-center justify-center gap-4">
                  <button type="button" aria-label="Decrease quantity" className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border)] bg-white" onClick={() => setDetailQty((qty) => Math.max(1, qty - 1))}>
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center text-lg font-semibold" aria-live="polite">{detailQty}</span>
                  <button type="button" aria-label="Increase quantity" className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--gold)] text-[#fffaf3]" onClick={() => setDetailQty((qty) => Math.min(99, qty + 1))}>
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                {detailError && <p className="mt-3 text-sm text-[var(--danger)]">{detailError}</p>}
                <button type="button" className="menu-btn mt-5" disabled={!detailQuote} onClick={addCurrentItem}>
                  Add to Cart{detailQuote ? ` · ${formatMoney(detailQuote.subtotal)}` : ""}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {view === "cart" && (
        <section className="page-shell w-full max-w-4xl">
          <button type="button" onClick={() => go("menu")} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-[var(--gold-bright)]">
            <ChevronLeft className="h-4 w-4" /> Menu
          </button>
          <h1 className="font-display text-4xl">Your Cart</h1>
          {cart.length === 0 ? (
            <div className="menu-card mt-4 p-6 text-center">
              <p className="text-sm text-[var(--text-muted)]">Your cart is empty.</p>
              <button type="button" className="menu-btn mt-4" onClick={() => go("menu")}>
                Back to Menu
              </button>
            </div>
          ) : (
            <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)] lg:items-start">
              <ul className="grid min-w-0 gap-3">
                {cart.map((line) => (
                  <li key={line.key} className="menu-card flex gap-3 p-3">
                    <CoffeeImage src={line.imageUrl} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-semibold leading-snug">{cartTitle(line.name)}</p>
                        <p className="shrink-0 text-sm font-semibold tabular-nums">{formatMoney(line.unitPrice * line.quantity)}</p>
                      </div>
                      {cartOptions(line) && <p className="mt-0.5 text-xs text-[var(--text-muted)]">{cartOptions(line)}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button type="button" aria-label={`Decrease ${line.name}`} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)]" onClick={() => saveCart((current) => changeLineQty(current, line.key, line.quantity - 1))}>
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-6 text-center text-sm font-semibold" aria-live="polite">{line.quantity}</span>
                        <button type="button" aria-label={`Increase ${line.name}`} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)]" onClick={() => saveCart((current) => changeLineQty(current, line.key, line.quantity + 1))}>
                          <Plus className="h-4 w-4" />
                        </button>
                        <button type="button" aria-label={`Remove ${line.name}`} className="ml-auto inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--danger)]" onClick={() => saveCart((current) => changeLineQty(current, line.key, 0))}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <aside className="menu-card h-fit p-4 lg:sticky lg:top-24">
                <TotalRows quote={quote} />
                <button type="button" className="menu-btn mt-4" onClick={() => go("checkout")}>
                  Proceed to Checkout <ArrowRight className="h-4 w-4" />
                </button>
              </aside>
            </div>
          )}
        </section>
      )}

      {view === "checkout" && (
        <section className="page-shell w-full max-w-4xl">
          <button type="button" onClick={() => go("cart")} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-[var(--gold-bright)]">
            <ChevronLeft className="h-4 w-4" /> Cart
          </button>
          <h1 className="font-display text-4xl">{isEditMode ? "Update order" : "Customer Details"}</h1>
          <p className="text-sm text-[var(--text-muted)]">Optional</p>
          {cart.length === 0 ? (
            <div className="menu-card mt-4 p-6 text-center">
              <p className="text-sm text-[var(--text-muted)]">Add something from the menu before checkout.</p>
              <button type="button" className="menu-btn mt-4" onClick={() => go("menu")}>
                Back to Menu
              </button>
            </div>
          ) : (
            <form
              className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] lg:items-start"
              onSubmit={(event) => {
                event.preventDefault();
                void placeOrder();
              }}
            >
              <div className="grid min-w-0 gap-4">
                <label className="text-sm font-medium">
                  Full name <span className="font-normal text-[var(--text-dim)]">(optional)</span>
                  <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} maxLength={100} autoComplete="name" placeholder="Your name" className="menu-input mt-1" />
                </label>
                <label className="text-sm font-medium">
                  Phone number <span className="font-normal text-[var(--text-dim)]">(optional)</span>
                  <input value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} maxLength={30} autoComplete="tel" inputMode="tel" placeholder="Your phone" className="menu-input mt-1" />
                </label>
                <fieldset>
                  <legend className="text-sm font-medium">Order type</legend>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {([
                      ["DINE_IN", "Dine-in"],
                      ["TAKE_AWAY", "Takeaway"],
                    ] as const).map(([value, label]) => (
                      <label key={value} className={`flex min-h-12 items-center justify-center gap-2 rounded-full border text-sm font-medium ${orderType === value ? "border-[var(--gold)] bg-[var(--gold)] text-[#fffaf3]" : "border-[var(--border)] bg-white"}`}>
                        <input type="radio" name="orderType" value={value} checked={orderType === value} onChange={() => setOrderType(value)} className="sr-only" />
                        {value === "TAKE_AWAY" && <Heart className="h-4 w-4" aria-hidden />}
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {orderType === "DINE_IN" ? (
                  <label className="text-sm font-medium">
                    Table
                    <select className="menu-input mt-1" value={String(tableNumber)} aria-label="Table" onChange={() => undefined}>
                      <option value={String(tableNumber)}>Table {padTable(tableNumber)}</option>
                    </select>
                  </label>
                ) : (
                  <p className="text-sm text-[var(--text-muted)]">Takeaway from the table {padTable(tableNumber)} menu. The café still receives the table so they can find the order.</p>
                )}
                <fieldset>
                  <legend className="text-sm font-medium">Payment method</legend>
                  <div className="mt-2 grid gap-2">
                    {PAYMENT_METHODS.map((method) => (
                      <label key={method.id} className="flex min-h-12 items-center gap-3 rounded-2xl border border-[var(--border)] bg-white px-3 text-sm">
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={method.id}
                          checked={paymentMethod === method.id}
                          onChange={() => setPaymentMethod(method.id)}
                        />
                        {method.label}
                      </label>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-[var(--text-muted)]">This choice is sent with the order. Payment is taken at the café and is not charged in the app.</p>
                </fieldset>
              </div>
              <aside className="menu-card h-fit p-4 lg:sticky lg:top-24">
                <h2 className="font-display text-2xl">Order summary</h2>
                <ul className="mt-3 grid gap-2 text-sm">
                  {cart.map((line) => (
                    <li key={line.key} className="flex justify-between gap-3">
                      <span className="min-w-0">{line.quantity}× {line.name}</span>
                      <span className="shrink-0">{formatMoney(line.unitPrice * line.quantity)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3">
                  <TotalRows quote={quote} />
                </div>
                {error && (
                  <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-[var(--danger)]">
                    {error}
                  </p>
                )}
                <button type="submit" className="menu-btn mt-4" disabled={submitting || !cart.length || !paymentMethod || !cartReady}>
                  {submitting ? (isEditMode ? "Updating order…" : "Placing order…") : `${isEditMode ? "Update order" : "Place Order"} · ${formatMoney(quote.total)}`}
                </button>
              </aside>
            </form>
          )}
        </section>
      )}

      {cartCount > 0 && (view === "home" || view === "menu") && (
        <div className="sticky bottom-3 z-20 mx-auto mt-4 w-full max-w-md px-1 sm:max-w-lg">
          <button type="button" onClick={() => go("cart")} className="menu-btn shadow-lg">
            {cartCount} {cartCount === 1 ? "item" : "items"} · {formatMoney(quote.total)} · View Cart
          </button>
        </div>
      )}

      {toast && (
        <div role="status" className="fixed bottom-4 left-1/2 z-40 max-w-[calc(100vw-2rem)] -translate-x-1/2 truncate rounded-full bg-[var(--text)] px-4 py-2 text-sm text-[#fffaf3] shadow-lg">
          {toast}
        </div>
      )}
    </CustomerFrame>
  );
}

function TotalRows({ quote }: { quote: { subtotal: number; tax: number; total: number; taxRate: number } }) {
  return (
    <dl className="grid gap-2 text-sm">
      <div className="flex justify-between gap-3">
        <dt className="text-[var(--text-muted)]">Subtotal</dt>
        <dd>{formatMoney(quote.subtotal)}</dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-[var(--text-muted)]">Tax ({Math.round(quote.taxRate * 100)}%)</dt>
        <dd>{formatMoney(quote.tax)}</dd>
      </div>
      <div className="flex justify-between gap-3 border-t border-[var(--border)] pt-2 text-base font-semibold">
        <dt>Total</dt>
        <dd>{formatMoney(quote.total)}</dd>
      </div>
    </dl>
  );
}
