import { test } from "node:test";
import assert from "node:assert/strict";
import { priceItem } from "./pricing.js";
const f = { name: "Rice", price: 1000, options: [{ group: "size", name: "Large", price: 500 }, { group: "extra", name: "Egg", price: 200 }] };
test("adds size and extras", () => assert.equal(priceItem(f, ["Large", "Egg"])?.price, 1700));
test("rejects missing size or unknown option", () => { assert.equal(priceItem(f, ["Egg"]), null); assert.equal(priceItem(f, ["Large", "Gold"]), null); });
