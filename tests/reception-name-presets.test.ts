import assert from "node:assert/strict";
import test from "node:test";
import {
  appendReceptionNameSuffix,
  buildReceptionNameSuggestions,
  isDuplicateReceptionName,
  MAX_RECEPTION_NAME_LENGTH,
  normalizeReceptionName,
} from "@/features/weddings/lib/reception-name-presets";

test("normalizeReceptionName trims, collapses spaces, and compares case-insensitively", () => {
  assert.equal(normalizeReceptionName("  Tiệc   NHÀ  Trai "), "tiệc nhà trai");
  assert.equal(normalizeReceptionName("Lễ Vu Quy"), normalizeReceptionName("lễ vu quy"));
});

test("buildReceptionNameSuggestions prioritizes unused presets first and marks existing ones", () => {
  const result = buildReceptionNameSuggestions(["Tiệc nhà trai", "  lễ vu quy  "]);

  const usedPrimary = result.primary.filter((item) => item.alreadyUsed).map((item) => item.label);
  const unusedPrimary = result.primary
    .filter((item) => !item.alreadyUsed)
    .map((item) => item.label);

  assert.deepEqual(usedPrimary, ["Tiệc nhà trai", "Lễ Vu Quy"]);
  assert.equal(result.primary[0]?.label, "Tiệc nhà gái");
  assert.equal(result.primary[0]?.alreadyUsed, false);
  assert.equal(result.primary.at(-1)?.alreadyUsed, true);
  assert.equal(unusedPrimary.length, 4);
});

test("isDuplicateReceptionName ignores the current reception being edited", () => {
  const existing = ["Tiệc nhà trai", "Tiệc nhà gái"];

  assert.equal(isDuplicateReceptionName("tiệc nhà trai", existing), true);
  assert.equal(isDuplicateReceptionName("Tiệc nhà trai", existing, "Tiệc nhà trai"), false);
  assert.equal(isDuplicateReceptionName("Tiệc nhà gái", existing, "Tiệc nhà trai"), true);
  assert.equal(isDuplicateReceptionName("Tiệc báo hỷ", existing, "Tiệc nhà trai"), false);
  assert.equal(isDuplicateReceptionName("   ", existing), false);
});

test("appendReceptionNameSuffix formats suffix cleanly and respects maxLength", () => {
  assert.equal(appendReceptionNameSuffix("Tiệc báo hỷ", "TP.HCM"), "Tiệc báo hỷ (TP.HCM)");

  const longName = "T".repeat(118);
  const combined = appendReceptionNameSuffix(longName, "Buổi tối");
  assert.ok(combined.length <= MAX_RECEPTION_NAME_LENGTH);
  assert.ok(combined.endsWith(" (Buổi tối)"));
});
