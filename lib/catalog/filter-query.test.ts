import assert from "node:assert/strict";
import test from "node:test";
import { updateFilterQuery } from "./filter-query";

test("adding any filter preserves every previously selected dimension", () => {
  let query = "catalog=high-visibility&page=8&sort=newest&q=trabajo";
  for (const [name, value] of [["brand", "roly"], ["category", "family-pants-shorts"], ["color", "blue"], ["size", "l"], ["gender", "Unisex"], ["material", "cotton"], ["attribute", "certified"]]) {
    const before = new URLSearchParams(query);
    query = updateFilterQuery(query, name, value, true);
    const after = new URLSearchParams(query);
    for (const key of new Set(before.keys())) if (key !== "page") assert.deepEqual(after.getAll(key), before.getAll(key));
    assert.equal(after.get(name), value);
    assert.equal(after.has("page"), false);
  }
});
test("unchecking removes only that value; multiple choices and other dimensions survive", () => {
  const result = new URLSearchParams(updateFilterQuery("catalog=healthcare&brand=roly&brand=garys&color=white", "brand", "roly", false));
  assert.deepEqual(result.getAll("brand"), ["garys"]);
  assert.equal(result.get("catalog"), "healthcare");
  assert.equal(result.get("color"), "white");
});
test("search, prices and clearing search retain the selected filters", () => {
  let query = updateFilterQuery("catalog=high-visibility&brand=velilla", "q", "chaqueta");
  query = updateFilterQuery(query, "minPrice", "25");
  query = updateFilterQuery(query, "q", "");
  const params = new URLSearchParams(query);
  assert.equal(params.get("catalog"), "high-visibility");
  assert.equal(params.get("brand"), "velilla");
  assert.equal(params.get("minPrice"), "25");
  assert.equal(params.has("q"), false);
});
