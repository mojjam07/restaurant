import { test } from "node:test";
import assert from "node:assert/strict";
import { needed } from "./stock.js";
test("adds up shared ingredients", () => {
  const meals = [{ _id: "a", recipe: [{ ingredientId: "rice", qty: 2 }] }, { _id: "b", recipe: [{ ingredientId: "rice", qty: 1 }] }];
  assert.equal(needed([{ foodId: "a", qty: 3 }, { foodId: "b", qty: 1 }], meals).get("rice"), 7);
});
