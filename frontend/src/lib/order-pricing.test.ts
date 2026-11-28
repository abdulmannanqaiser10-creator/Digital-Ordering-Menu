import assert from "node:assert/strict";
import test from "node:test";
import {
  changeLineQty,
  customerStatusMessage,
  customerStepIndex,
  mergeCartLine,
  optionSummary,
  orderFlowPaths,
  priceOrderRequest,
  priceRequestedLine,
  quoteTotals,
  quoteTotalsWithDiscount,
  splitStoredTotal,
  type MenuOptionSource,
} from "./order-pricing.ts";

const latte: MenuOptionSource = {
  id: "latte",
  name: "Classic Latte",
  price: 450,
  options: JSON.stringify({
    variants: [
      { name: "Regular", priceAdj: 0 },
      { name: "Large", priceAdj: 100 },
    ],
    addOns: [
      { name: "Extra Shot", price: 50 },
      { name: "Oat Milk", price: 40 },
    ],
  }),
};

const tea: MenuOptionSource = {
  id: "tea",
  name: "Mint Tea",
  price: 300,
  options: null,
};

test("size and add-ons change the trusted unit price", () => {
  const line = priceRequestedLine(latte, {
    menuItemId: latte.id,
    quantity: 2,
    variant: "Large",
    addOns: ["Oat Milk", "Extra Shot"],
    specialInstructions: "less sugar",
  });
  assert.equal(line.unitPrice, 640);
  assert.equal(line.subtotal, 1280);
  assert.equal(line.itemName, "Classic Latte (Large, Oat Milk, Extra Shot)");
  assert.match(line.selectedOptions, /less sugar/);
});

test("client prices are not an input to the quote", () => {
  const priced = priceOrderRequest(
    [latte, tea],
    [
      { menuItemId: "latte", quantity: 1, variant: "Regular" },
      { menuItemId: "tea", quantity: 2, variant: "Regular" },
    ]
  );
  assert.equal(priced.quote.subtotal, 1050);
  assert.equal(priced.quote.tax, 105);
  assert.equal(priced.quote.total, 1155);
});

test("items without stored options still get size and add-ons", () => {
  const line = priceRequestedLine(tea, {
    menuItemId: tea.id,
    quantity: 1,
    variant: "Large",
    addOns: ["Extra Ice"],
  });
  assert.equal(line.unitPrice, 450);
  assert.match(line.itemName, /Large/);
  assert.match(line.itemName, /Extra Ice/);
});

test("10% tax is added to the bill: 850 subtotal is charged as 935", () => {
  const quote = quoteTotals(850);
  assert.equal(quote.subtotal, 850);
  assert.equal(quote.tax, 85);
  assert.equal(quote.total, 935);
});

test("reported 3,600 bill: tax 360 is added, with a 10% reward tax is 324", () => {
  // Original 3,600 → tax 360 → final payable 3,960.
  const plain = quoteTotals(3600);
  assert.equal(plain.subtotal, 3600);
  assert.equal(plain.discount ?? 0, 0);
  assert.equal(plain.tax, 360);
  assert.equal(plain.total, 3960);

  // Original 3,600 − 360 reward → 3,240 → tax 324 → final payable 3,564.
  const rewarded = quoteTotalsWithDiscount(3600, 360);
  assert.equal(rewarded.subtotal, 3600);
  assert.equal(rewarded.discount, 360);
  assert.equal(rewarded.tax, 324);
  assert.equal(rewarded.total, 3564);
});

test("reward examples: 10% charges 450 + 45 tax, 20% charges 400 + 40 tax", () => {
  const ten = quoteTotalsWithDiscount(500, 50);
  assert.equal(ten.subtotal, 500);
  assert.equal(ten.discount, 50);
  assert.equal(ten.tax, 45);
  assert.equal(ten.total, 495);

  const twenty = quoteTotalsWithDiscount(500, 100);
  assert.equal(twenty.subtotal, 500);
  assert.equal(twenty.discount, 100);
  assert.equal(twenty.tax, 40);
  assert.equal(twenty.total, 440);
});

test("rejects unknown add-ons, missing sizes, duplicates, and bad quantities", () => {
  assert.throws(() => priceRequestedLine(latte, { menuItemId: "latte", quantity: 1 }), /size/i);
  assert.throws(
    () => priceRequestedLine(latte, { menuItemId: "latte", quantity: 1, variant: "Large", addOns: ["Whip"] }),
    /add-on/i
  );
  assert.throws(
    () =>
      priceRequestedLine(latte, {
        menuItemId: "latte",
        quantity: 1,
        variant: "Large",
        addOns: ["Oat Milk", "Oat Milk"],
      }),
    /duplicate/i
  );
  assert.throws(() => priceRequestedLine(tea, { menuItemId: "tea", quantity: 0, variant: "Regular" }), /quantity/i);
  assert.throws(() => priceRequestedLine(tea, { menuItemId: "tea", quantity: 1 }), /size/i);
  assert.throws(
    () => priceOrderRequest([tea], [{ menuItemId: "missing", quantity: 1 }]),
    /unavailable/i
  );
});

test("the same customized item merges and cannot go negative or past 99", () => {
  const first = mergeCartLine([], { key: "a", quantity: 2 });
  const merged = mergeCartLine(first, { key: "a", quantity: 3 });
  assert.deepEqual(merged, [{ key: "a", quantity: 5 }]);
  assert.deepEqual(changeLineQty(merged, "a", 0), []);
  assert.equal(changeLineQty([{ key: "a", quantity: 90 }], "a", 150)[0].quantity, 99);
});

test("status copy follows the backend status and served uses the exact message", () => {
  assert.equal(customerStepIndex("NEW"), 0);
  assert.equal(customerStepIndex("ACCEPTED"), 0);
  assert.equal(customerStepIndex("PREPARING"), 1);
  assert.equal(customerStepIndex("READY"), 2);
  assert.equal(customerStepIndex("COMPLETED"), 3);
  assert.equal(customerStepIndex("CANCELLED"), null);
  assert.equal(customerStatusMessage("PREPARING"), "Your order is being prepared");
  assert.equal(customerStatusMessage("READY"), "Your order is ready");
  assert.equal(customerStatusMessage("COMPLETED"), "Your order has been Served");
  assert.equal(customerStatusMessage("READY") === customerStatusMessage("COMPLETED"), false);
});

test("served actions open the menu and the table home", () => {
  const paths = orderFlowPaths("4am", 12);
  assert.equal(paths.menu, "/r/4am/t/12?view=menu");
  assert.equal(paths.home, "/r/4am/t/12");
  assert.equal(paths.home.includes("checkout"), false);
  assert.equal(paths.menu.includes("view=menu"), true);
  assert.equal(paths.order("abc", "track"), "/r/4am/t/12/order/abc?view=track");
});

test("stored totals split back into order amount, discount, and tax", () => {
  // Stored total = 850 items + 85 tax.
  const plain = splitStoredTotal(850, 935);
  assert.equal(plain.tax, 85);
  assert.equal(plain.total, 935);
  assert.equal(plain.discount, 0);

  // Stored total = 1,050 items − 200 reward + 85 tax on the discounted amount.
  const discounted = splitStoredTotal(1050, 935, 200);
  assert.equal(discounted.subtotal, 1050);
  assert.equal(discounted.discount, 200);
  assert.equal(discounted.total, 935);
  assert.equal(discounted.tax, 85);

  // An old order stored without a separate tax line does not invent one.
  const legacy = splitStoredTotal(850, 850);
  assert.equal(legacy.tax, 0);
  assert.equal(legacy.total, 850);
});

test("option summary stays readable", () => {
  assert.equal(
    optionSummary(JSON.stringify({ variant: "Large", addOns: [{ name: "Oat Milk" }], specialInstructions: "hot" })),
    "Large · Oat Milk · hot"
  );
  assert.equal(optionSummary("not-json"), "");
});
