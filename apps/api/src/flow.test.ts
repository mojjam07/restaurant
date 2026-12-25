import { test } from "node:test";
import assert from "node:assert/strict";
import { steps } from "./flow.js";
const o = { status: "Ready", type: "delivery", rider: { email: "a@x.ng", acceptedAt: new Date() } };
test("only the assigned rider can dispatch", () => {
  assert.deepEqual(steps(o, "delivery", "a@x.ng"), ["Out for Delivery"]);
  assert.deepEqual(steps(o, "delivery", "b@x.ng"), []);
});
test("no dispatch without a rider", () => assert.ok(!steps({ ...o, rider: null }, "admin", "").includes("Out for Delivery")));
test("unpaid online orders can't be confirmed", () => assert.deepEqual(steps({ status: "Pending", payment: { method: "Paystack", status: "Pending" } }, "manager", ""), ["Rejected"]));
test("a failed delivery can be retried", () => assert.ok(steps({ ...o, status: "Delivery Failed" }, "delivery", "a@x.ng").includes("Out for Delivery")));
test("unreceived transfers can't be confirmed", () => assert.deepEqual(steps({ status: "Pending", payment: { method: "Bank Transfer", status: "Pending" } }, "admin", ""), ["Rejected"]));
test("delivery orders need a rider before confirmation", () => assert.ok(!steps({ status: "Pending", type: "delivery" }, "admin", "").includes("Confirmed")));
test("kitchen can't confirm", () => assert.deepEqual(steps({ status: "Pending" }, "kitchen", ""), []));
test("customers can't change orders", () => assert.deepEqual(steps({ status: "Pending" }, "customer", ""), []));
test("super admin can confirm", () => assert.ok(steps({ status: "Pending" }, "superadmin", "").includes("Confirmed")));
