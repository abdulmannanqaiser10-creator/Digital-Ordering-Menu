import assert from "node:assert/strict";
import test from "node:test";
import {
  ORDER_REWARD_POINTS,
  claimOrders,
  emptyLedger,
  normalizeRewardPhone,
  redeemReward,
  rewardBalance,
  sortTransactions,
} from "./rewards.ts";

const order = { id: "order_1", orderNumber: "4AM-1047", tableNumber: 1 };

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

test("redemption checks the balance, records one debit, and repeats safely", () => {
  const orders = Array.from({ length: 5 }, (_, index) => ({
    id: `order_${index}`,
    orderNumber: `4AM-100${index}`,
    tableNumber: 1,
  }));
  let ledger = claimOrders(emptyLedger(), "+923001234567", orders).ledger;
  assert.equal(rewardBalance(ledger.accounts["+923001234567"].transactions), 50);

  const blocked = redeemReward(ledger, "+923001234567", "free-drink", "redeem-1");
  assert.match(blocked.error ?? "", /more points/i);
  assert.equal(blocked.redeemed, false);

  const ten = redeemReward(ledger, "+923001234567", "ten-off", "redeem-2", 1);
  assert.equal(ten.error, undefined);
  assert.equal(ten.redeemed, true);
  ledger = ten.ledger;
  assert.equal(rewardBalance(ledger.accounts["+923001234567"].transactions), 0);

  const repeat = redeemReward(ledger, "+923001234567", "ten-off", "redeem-2", 1);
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
    "ten-off",
    "redeem-3",
    1,
    new Date(Date.now() + 60_000)
  );
  const history = sortTransactions(redeemed.ledger.accounts["+923001234567"].transactions);
  assert.equal(history[0]?.type, "REDEEM");
  assert.equal(history.filter((tx) => tx.type === "EARN").length, 5);
  assert.equal(rewardBalance(history), 0);
});
