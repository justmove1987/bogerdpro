import assert from "node:assert/strict";
import test from "node:test";
import { normalizeCountry } from "./countries";

test("Dutch country names and country codes stay Netherlands", () => {
  for (const country of ["Países Bajos", "Països Baixos", "Nederland", "Netherlands", "Holanda", "NL", " nl "]) assert.equal(normalizeCountry(country), "Países Bajos");
});
test("other countries are preserved and only empty/Spanish values default to Spain", () => {
  assert.equal(normalizeCountry("Francia"), "Francia");
  assert.equal(normalizeCountry("Luxembourg"), "Luxembourg");
  assert.equal(normalizeCountry(null), "España");
  assert.equal(normalizeCountry("ES"), "España");
});
