import assert from "node:assert/strict";
import test from "node:test";
import { parseShippingForm } from "./shipping";

test("same-as-billing submission accepts absent disabled address fields", () => {
  const form = new FormData();
  form.set("sameAsBilling", "on");
  const parsed = parseShippingForm(form);
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.sameAsBilling, true);
    assert.equal(parsed.data.country, undefined);
  }
});

test("an independent Dutch shipping address retains its submitted country", () => {
  const form = new FormData();
  form.set("country", "Países Bajos");
  form.set("postalCode", "1012 AB");
  const parsed = parseShippingForm(form);
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.sameAsBilling, false);
    assert.equal(parsed.data.country, "Países Bajos");
    assert.equal(parsed.data.postalCode, "1012 AB");
  }
});
