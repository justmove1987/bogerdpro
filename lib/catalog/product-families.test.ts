import assert from "node:assert/strict";
import test from "node:test";
import { productFamily, productFamilies, productFamilyLabel } from "./product-families";

test("supplier names in different languages share a public family", () => {
  for (const name of ["Pants", "PANTALONES", "Pantalón", "Work pants", "Thermo pants", "Shorts", "Leggings"]) {
    assert.equal(productFamily({ name: "Modelo", category: { name } }), "family-pants-shorts", name);
  }
  for (const name of ["Jacket", "Winter jacket", "Blazer", "Chaquetas", "Workshell"]) {
    assert.equal(productFamily({ name: "Modelo", category: { name } }), "family-jackets-vests", name);
  }
});
test("specific types beat overlapping words and unrelated descriptions", () => {
  assert.equal(productFamily({ name: "Polo Sweater" }), "family-knit-sweatshirts");
  assert.equal(productFamily({ name: "Delantal con peto" }), "family-aprons");
  assert.equal(productFamily({ name: "Fleece Jacket" }), "family-knit-sweatshirts");
  assert.equal(productFamily({ name: "Corbata" }), "family-bags-accessories");
  assert.equal(productFamily({ name: "Casaca", category: { name: "WOMAN" } }), "family-tunics-scrubs");
});
test("structured supplier family is used before ambiguous category collections", () => {
  assert.equal(productFamily({ name: "Mederi", category: { name: "Salud" }, specifications: [{ label: "Familia", value: "BATAS" }] }), "family-tunics-scrubs");
  assert.equal(productFamily({ name: "PANTALON CLASICO", category: { name: "Blusas, Pantalones" } }), "family-pants-shorts");
  assert.equal(productFamily({ name: "Modelo", category: { name: "Pantalones" }, manualCategory: true, specifications: [{ label: "Familia", value: "CAMISAS" }] }), "family-pants-shorts");
});
test("all families have labels in every supported language", () => {
  for (const family of productFamilies) for (const locale of ["es", "ca", "en", "nl"] as const) assert.ok(productFamilyLabel(family.slug, locale));
});
