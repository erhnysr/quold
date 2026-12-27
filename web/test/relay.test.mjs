import test from "node:test";
import assert from "node:assert/strict";
import { createRelay } from "../server/relay.mjs";
const channel = "a".repeat(22), box = "b".repeat(16) + ".xyz";
test("delivers to the other side only, once, for a day", () => {
  let now = 1e12; const r = createRelay({ now: () => now });
  assert.equal(r.handle({ method: "POST", channel, from: "phone", box }).status, 201);
  assert.deepEqual(r.handle({ method: "GET", channel, from: "phone" }).body, [{ n: 1, box }]);
  assert.deepEqual(r.handle({ method: "GET", channel, from: "phone", after: 1 }).body, []);
  assert.deepEqual(r.handle({ method: "GET", channel, from: "computer" }).body, []);
  assert.deepEqual(r.handle({ method: "GET", channel: "c".repeat(22), from: "phone" }).body, []);
  now += 864e5 + 1; assert.deepEqual(r.handle({ method: "GET", channel, from: "phone" }).body, []);
});
test("refuses what is not a sealed box, and does not grow without end", () => {
  const r = createRelay();
  for (const bad of ["", "hello", "b".repeat(16) + "." + "x".repeat(17000)]) assert.equal(r.handle({ method: "POST", channel, from: "phone", box: bad }).status, 400);
  assert.equal(r.handle({ method: "POST", channel: "../x", from: "phone", box }).status, 400);
  assert.equal(r.handle({ method: "POST", channel, from: "thief", box }).status, 400);
  for (let i = 0; i < 100; i++) r.handle({ method: "POST", channel, from: "phone", box });
  assert.equal(r.handle({ method: "GET", channel, from: "phone" }).body.length, 40);
});
