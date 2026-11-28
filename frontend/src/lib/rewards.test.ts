import assert from "node:assert/strict";
import test from "node:test";
import {
  ORDER_REWARD_POINTS,
  claimOrders,
  computeRewardDiscount,
  describeRewardValue,
  emptyLedger,
  normalizeRewardPhone,
  parseEligibleItemIds,
  parseRewardWording,
  redeemReward,
  rewardApplicability,
  rewardBalance,
  sortTransactions,
} from "./rewards.ts";
import { quoteTotals, quoteTotalsWithDiscount } from "./order-pricing.ts";

const order = { id: "order_1", orderNumber: "4AM-1047", tableNumber: 1 };
const freeDrink = { id: "rw_1", name: "Free Drink", pointsCost: 100 };
const tenOff = { id: "rw_2", name: "10% Off on Next Order", pointsCost: 50 };

test("pakistani numbers with or without a leading zero share one profile", () => {
  const a = normalizeRewardPhone("300 1234567", "+92");
  const b = normalizeRewardPhone("03001234567", "+92");
  const c = normalizeRewardPhone("+92 300-1234567", "+92");
  assert.equal(a.ok && a.phone, "+923001234567");
  assert.equal(b.ok && b.phone, "+923001234567");
  assert.equal(c.ok && c.phone, "+923001234567");
  assert.equal(normalizeRewardPhone("12345", "+92").ok, false);
  assert.equal(normalizeRewardPhone("", "+92").ok, false);
});

test("an eligible order awards 10 points once, even for the same number twice", () => {
  const first = claimOrders(emptyLedger(), "+923001234567", [order]);
  assert.equal(first.created, true);
  assert.deepEqual(first.awardedOrderIds, ["order_1"]);
  assert.equal(rewardBalance(first.ledger.accounts["+923001234567"].transactions), ORDER_REWARD_POINTS);

  const second = claimOrders(first.ledger, "+923001234567", [order]);
  assert.equal(second.created, false);
  assert.deepEqual(second.awardedOrderIds, []);
  assert.equal(rewardBalance(second.ledger.accounts["+923001234567"].transactions), ORDER_REWARD_POINTS);
});

test("a second contact number cannot claim points already recorded for an order", () => {
  const first = claimOrders(emptyLedger(), "+923001234567", [order]);
  const other = claimOrders(first.ledger, "+923009999999", [order]);
  assert.equal(other.created, true);
  assert.deepEqual(other.awardedOrderIds, []);
  assert.equal(rewardBalance(other.ledger.accounts["+923009999999"].transactions), 0);
  assert.equal(rewardBalance(first.ledger.accounts["+923001234567"].transactions), 10);
});

test("welcome bonus and per-order points honour the admin-configured program", () => {
  const result = claimOrders(emptyLedger(), "+923001234567", [order], {
    welcomeBonus: 25,
    pointsPerOrder: 15,
  });
  assert.equal(result.created, true);
  assert.equal(rewardBalance(result.ledger.accounts["+923001234567"].transactions), 40);
  const labels = result.ledger.accounts["+923001234567"].transactions.map((tx) => tx.label);
  assert.ok(labels.includes("Welcome bonus"));
  assert.ok(labels.some((label) => label.includes("4AM-1047")));

  // Welcome bonus is only granted when the account is first created.
  const again = claimOrders(result.ledger, "+923001234567", [], { welcomeBonus: 25, pointsPerOrder: 15 });
  assert.equal(again.created, false);
  assert.equal(rewardBalance(again.ledger.accounts["+923001234567"].transactions), 40);
});

test("redemption checks the balance, records one debit, and repeats safely", () => {
  const orders = Array.from({ length: 5 }, (_, index) => ({
    id: `order_${index}`,
    orderNumber: `4AM-100${index}`,
    tableNumber: 1,
  }));
  let ledger = claimOrders(emptyLedger(), "+923001234567", orders).ledger;
  assert.equal(rewardBalance(ledger.accounts["+923001234567"].transactions), 50);

  const blocked = redeemReward(ledger, "+923001234567", freeDrink, "redeem-1");
  assert.match(blocked.error ?? "", /more points/i);
  assert.equal(blocked.redeemed, false);

  const ten = redeemReward(ledger, "+923001234567", tenOff, "redeem-2", 1);
  assert.equal(ten.error, undefined);
  assert.equal(ten.redeemed, true);
  ledger = ten.ledger;
  assert.equal(rewardBalance(ledger.accounts["+923001234567"].transactions), 0);

  const repeat = redeemReward(ledger, "+923001234567", tenOff, "redeem-2", 1);
  assert.equal(repeat.redeemed, false);
  assert.equal(repeat.error, undefined);
  assert.equal(rewardBalance(repeat.ledger.accounts["+923001234567"].transactions), 0);
});

test("history is newest first and the balance is the sum of the transactions", () => {
  const earned = claimOrders(emptyLedger(), "+923001234567", [
    order,
    { id: "order_2", orderNumber: "4AM-1048", tableNumber: 1 },
    { id: "order_3", orderNumber: "4AM-1049", tableNumber: 1 },
    { id: "order_4", orderNumber: "4AM-1050", tableNumber: 1 },
    { id: "order_5", orderNumber: "4AM-1051", tableNumber: 1 },
  ]);
  const redeemed = redeemReward(
    earned.ledger,
    "+923001234567",
    tenOff,
    "redeem-3",
    1,
    new Date(Date.now() + 60_000)
  );
  const history = sortTransactions(redeemed.ledger.accounts["+923001234567"].transactions);
  assert.equal(history[0]?.type, "REDEEM");
  assert.equal(history.filter((tx) => tx.type === "EARN").length, 5);
  assert.equal(rewardBalance(history), 0);
});

const lines = [
  { menuItemId: "item_coffee", unitPrice: 400, subtotal: 800 },
  { menuItemId: "item_cake", unitPrice: 300, subtotal: 300 },
];

test("flat discount never exceeds the cart subtotal", () => {
  const small = computeRewardDiscount(
    { type: "FLAT_DISCOUNT", value: 200, eligibleItemIds: [], minSubtotal: null },
    lines
  );
  assert.equal(small, 200);
  const huge = computeRewardDiscount(
    { type: "FLAT_DISCOUNT", value: 5000, eligibleItemIds: [], minSubtotal: null },
    lines
  );
  assert.equal(huge, 1100);
});

test("percentage discount rounds to whole rupees", () => {
  const tenPercent = computeRewardDiscount(
    { type: "PERCENT_DISCOUNT", value: 10, eligibleItemIds: [], minSubtotal: null },
    lines
  );
  assert.equal(tenPercent, 110);
  const full = computeRewardDiscount(
    { type: "PERCENT_DISCOUNT", value: 100, eligibleItemIds: [], minSubtotal: null },
    lines
  );
  assert.equal(full, 1100);
});

test("free item discounts the most expensive eligible item only", () => {
  const anyItem = computeRewardDiscount(
    { type: "FREE_ITEM", value: 0, eligibleItemIds: [], minSubtotal: null },
    lines
  );
  assert.equal(anyItem, 400);
  const onlyCake = computeRewardDiscount(
    { type: "FREE_ITEM", value: 0, eligibleItemIds: ["item_cake"], minSubtotal: null },
    lines
  );
  assert.equal(onlyCake, 300);
  const missing = computeRewardDiscount(
    { type: "FREE_ITEM", value: 0, eligibleItemIds: ["item_not_in_cart"], minSubtotal: null },
    lines
  );
  assert.equal(missing, 0);
});

test("minimum subtotal gates the discount", () => {
  const blocked = computeRewardDiscount(
    { type: "FLAT_DISCOUNT", value: 200, eligibleItemIds: [], minSubtotal: 2000 },
    lines
  );
  assert.equal(blocked, 0);
  const allowed = computeRewardDiscount(
    { type: "FLAT_DISCOUNT", value: 200, eligibleItemIds: [], minSubtotal: 1000 },
    lines
  );
  assert.equal(allowed, 200);
});

test("applicability explains why a reward cannot be used yet", () => {
  const reward = { id: "rw_3", name: "Rs. 200 Off", pointsCost: 150, type: "FLAT_DISCOUNT" as const, value: 200, eligibleItemIds: [], minSubtotal: 1000 };
  const poor = rewardApplicability(reward, 40, lines);
  assert.equal(poor.eligible, false);
  assert.match(poor.reason ?? "", /more points/i);

  const smallCart = rewardApplicability(reward, 200, [{ menuItemId: "item_coffee", unitPrice: 400, subtotal: 400 }]);
  assert.equal(smallCart.eligible, false);
  assert.match(smallCart.reason ?? "", /more to use/i);

  const ok = rewardApplicability(reward, 200, lines);
  assert.equal(ok.eligible, true);
  assert.equal(ok.discount, 200);
});

test("applicability shows the exact remaining amount and unlocks when the cart grows", () => {
  const rs200 = { id: "rw_3", name: "Rs. 200 Off", pointsCost: 150, type: "FLAT_DISCOUNT" as const, value: 200, eligibleItemIds: [], minSubtotal: 1000 };
  const cart = (subtotal: number) => [{ menuItemId: "item_combo", unitPrice: subtotal, subtotal }];

  const shortPoints = rewardApplicability(rs200, 120, cart(2000));
  assert.equal(shortPoints.eligible, false);
  assert.equal(shortPoints.reason, "You need 30 more points to use Rs. 200 Off.");

  const shortCart = rewardApplicability(rs200, 150, cart(480));
  assert.equal(shortCart.eligible, false);
  assert.equal(shortCart.reason, "Add Rs. 520 more to use Rs. 200 Off.");

  const unlocked = rewardApplicability(rs200, 150, cart(1000));
  assert.equal(unlocked.eligible, true);
  assert.equal(unlocked.discount, 200);

  const tenOff = { id: "rw_4", name: "10% Off", pointsCost: 200, type: "PERCENT_DISCOUNT" as const, value: 10, eligibleItemIds: [], minSubtotal: 1500 };
  assert.equal(
    rewardApplicability(tenOff, 200, cart(980)).reason,
    "Add Rs. 520 more to use 10% Off."
  );
  const pctOk = rewardApplicability(tenOff, 200, cart(1500));
  assert.equal(pctOk.eligible, true);
  assert.equal(pctOk.discount, 150);

  const freeDrink = { id: "rw_1", name: "Free Drink", pointsCost: 100, type: "FREE_ITEM" as const, value: 0, eligibleItemIds: [], minSubtotal: null };
  const freeOk = rewardApplicability(freeDrink, 100, cart(350));
  assert.equal(freeOk.eligible, true);
  assert.equal(freeOk.discount, 350);
});

test("eligible item ids survive bad JSON and non-array shapes", () => {
  assert.deepEqual(parseEligibleItemIds('["a","b"]'), ["a", "b"]);
  assert.deepEqual(parseEligibleItemIds('{"a":1}'), []);
  assert.deepEqual(parseEligibleItemIds("not json"), []);
  assert.deepEqual(parseEligibleItemIds(null), []);
  assert.deepEqual(parseEligibleItemIds('["a",1,"b"]'), ["a", "b"]);
});

test("reward value descriptions match the guest-facing wording", () => {
  assert.equal(describeRewardValue({ type: "FLAT_DISCOUNT", value: 200 }), "Rs. 200 off");
  assert.equal(describeRewardValue({ type: "PERCENT_DISCOUNT", value: 10 }), "10% off");
  assert.equal(describeRewardValue({ type: "FREE_ITEM", value: 0 }), "Free item");
});

test("reward discount comes off the subtotal so tax follows the discounted amount", () => {
  const free = quoteTotalsWithDiscount(350, 350);
  assert.equal(free.discount, 350);
  assert.equal(free.tax, 0);
  assert.equal(free.total, 0);

  // 1,050 − 200 = 850 payable, 10% tax on that = 85, final bill 935.
  const flat = quoteTotalsWithDiscount(1050, 200);
  assert.equal(flat.discount, 200);
  assert.equal(flat.tax, 85);
  assert.equal(flat.total, 935);

  const noDiscount = quoteTotalsWithDiscount(500, 0);
  assert.equal(noDiscount.discount, 0);
  assert.equal(noDiscount.total, quoteTotals(500).total);
  assert.equal(noDiscount.tax, quoteTotals(500).tax);
  assert.equal(noDiscount.total, 550);

  const capped = quoteTotalsWithDiscount(150, 999);
  assert.equal(capped.discount, 150);
  assert.equal(capped.tax, 0);
  assert.equal(capped.total, 0);
});

test("a 10% reward takes Rs. 50 off a Rs. 500 bill and charges Rs. 45 tax", () => {
  const bill = [{ menuItemId: "item_tea", unitPrice: 500, subtotal: 500 }];
  const rewardLines = (value: number) => ({
    type: "PERCENT_DISCOUNT" as const,
    value,
    eligibleItemIds: [],
    minSubtotal: null,
  });

  const tenOff = computeRewardDiscount(rewardLines(10), bill);
  assert.equal(tenOff, 50);
  const tenQuote = quoteTotalsWithDiscount(500, tenOff);
  assert.equal(tenQuote.subtotal, 500);
  assert.equal(tenQuote.discount, 50);
  assert.equal(tenQuote.tax, 45);
  assert.equal(tenQuote.total, 495);

  const twentyOff = computeRewardDiscount(rewardLines(20), bill);
  assert.equal(twentyOff, 100);
  const twentyQuote = quoteTotalsWithDiscount(500, twentyOff);
  assert.equal(twentyQuote.subtotal, 500);
  assert.equal(twentyQuote.discount, 100);
  assert.equal(twentyQuote.tax, 40);
  assert.equal(twentyQuote.total, 440);
});

test("reward wording reads the percentage or flat amount back out of the name", () => {
  assert.deepEqual(parseRewardWording("10% Discount"), { type: "PERCENT_DISCOUNT", value: 10 });
  assert.deepEqual(parseRewardWording("20%"), { type: "PERCENT_DISCOUNT", value: 20 });
  assert.deepEqual(parseRewardWording("15 percent off your order"), { type: "PERCENT_DISCOUNT", value: 15 });
  assert.deepEqual(parseRewardWording("Rs. 200 Off"), { type: "FLAT_DISCOUNT", value: 200 });
  assert.deepEqual(parseRewardWording("Free Drink on us"), null);
  assert.deepEqual(parseRewardWording(null, "Save PKR 150 today"), { type: "FLAT_DISCOUNT", value: 150 });
  // Percentages are capped at a full free order, not 150% off.
  assert.deepEqual(parseRewardWording("150% Discount"), { type: "PERCENT_DISCOUNT", value: 100 });
  // A plain number with no money-off wording is not a discount.
  assert.deepEqual(parseRewardWording("Kids special 3"), null);
});
