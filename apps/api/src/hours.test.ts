import { test } from "node:test";
import assert from "node:assert/strict";
import { isOpenAt } from "./hours.js";
const b = { isOpen: true, opensAt: "18:00", closesAt: "02:00", days: [4] };
test("overnight hours in Lagos time", () => {
  assert.ok(isOpenAt(b, new Date("2026-12-25T00:00:00Z")));
  assert.ok(!isOpenAt(b, new Date("2026-12-24T12:00:00Z")));
});
