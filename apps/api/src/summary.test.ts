import { test } from "node:test";
import assert from "node:assert/strict";
import { summarise, period, type SaleOrder } from "./summary.js";
const o: SaleOrder = { createdAt: new Date("2026-12-24T23:30:00Z"), status: "Delivered", total: 1000, customer: { name: "A", phone: "1" },
  payment: { method: "Paystack", status: "Partially Refunded", refunded: 300 }, items: [], history: [] };
test("revenue is net of refunds and skips cancelled orders", () => assert.equal(summarise([o, { ...o, status: "Cancelled" }], new Map(), "day", new Set()).totals.revenue, 700));
test("days follow Lagos time", () => assert.equal(period(o.createdAt, "day"), "2026-12-25"));
