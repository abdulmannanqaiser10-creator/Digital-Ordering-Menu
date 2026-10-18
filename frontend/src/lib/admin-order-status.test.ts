import assert from "node:assert/strict";
import test from "node:test";
import { adminOrderStatus } from "./admin-order-status.ts";

test("current and legacy in-progress order states are displayed as New", () => {
  for (const status of ["NEW", "ACCEPTED", "PREPARING", "READY"]) {
    assert.equal(adminOrderStatus(status, null), "NEW");
  }
});

test("completed orders are displayed as Complete unless explicitly Reported", () => {
  assert.equal(adminOrderStatus("COMPLETED", null), "COMPLETE");
  assert.equal(adminOrderStatus("COMPLETED", new Date()), "REPORTED");
});

test("manual Reported label takes precedence without changing kitchen status", () => {
  assert.equal(adminOrderStatus("PREPARING", "2026-10-16T00:00:00.000Z"), "REPORTED");
});
