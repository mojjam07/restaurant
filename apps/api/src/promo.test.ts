import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPromo } from "./promo.js";
test("fixed discounts never exceed the subtotal", () => assert.equal(applyPromo({ active: true, type: "fixed", value: 5000 }, "a", "pickup", 3000).discount, 3000));
test("rejects expired and other-branch codes", () => {
  assert.ok(applyPromo({ active: true, type: "percent", value: 10, expiresAt: new Date(0) }, "a", "pickup", 100).error);
  assert.ok(applyPromo({ active: true, type: "percent", value: 10, branchId: "b" }, "a", "pickup", 100).error);
});
