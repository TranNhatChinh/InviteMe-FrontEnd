import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  appendReceptionNameSuffix,
  buildReceptionNameSuggestions,
  evaluateReceptionFormReadiness,
  getAvailableCapacityPresets,
  isDuplicateReceptionName,
  isValidHttpMapUrl,
  MAX_RECEPTION_NAME_LENGTH,
  normalizeReceptionName,
  RECEPTION_TIME_PRESETS,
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

test("RECEPTION_TIME_PRESETS keeps welcome time before start time and capacity presets respect plan quota", () => {
  for (const preset of RECEPTION_TIME_PRESETS) {
    assert.ok(preset.welcomeTime < preset.startTime);
  }

  const capped = getAvailableCapacityPresets(200);
  assert.equal(capped.find((p) => p.value === 200)?.exceedsLimit, false);
  assert.equal(capped.find((p) => p.value === 300)?.exceedsLimit, true);

  const unlimited = getAvailableCapacityPresets(null);
  assert.ok(unlimited.every((p) => !p.exceedsLimit));
});

test("evaluateReceptionFormReadiness and isValidHttpMapUrl evaluate readiness accurately", () => {
  const draftOnly = evaluateReceptionFormReadiness({
    name: "Tiệc nhà trai",
    eventDate: "",
    startTime: "",
    venueName: "",
    maxCapacity: "",
  });
  assert.equal(draftOnly.hasName, true);
  assert.equal(draftOnly.readyForGuests, false);
  assert.equal(draftOnly.readyForPublish, false);
  assert.equal(draftOnly.completedCount, 1);

  const full = evaluateReceptionFormReadiness({
    name: "Tiệc nhà trai",
    eventDate: "2026-12-20",
    startTime: "18:00",
    venueName: "White Palace",
    maxCapacity: "250",
  });
  assert.equal(full.readyForGuests, true);
  assert.equal(full.readyForPublish, true);
  assert.equal(full.completedCount, 3);

  assert.equal(isValidHttpMapUrl("https://maps.google.com/?q=White+Palace"), true);
  assert.equal(isValidHttpMapUrl("javascript:alert(1)"), false);
  assert.equal(isValidHttpMapUrl("https://user:pass@maps.google.com"), false);
});

test("ReceptionForm keeps live preview & readiness checklist while removing legacy 'suất' wording", () => {
  const source = readFileSync(
    path.join(process.cwd(), "src/features/weddings/components/reception-form.tsx"),
    "utf8",
  );
  assert.doesNotMatch(source, /suất/i, "ReceptionForm should not use legacy 'suất' wording");
  assert.match(source, /Xem trước buổi tiệc/);
  assert.match(source, /Mức độ sẵn sàng/);
  assert.match(source, /Tạo buổi tiệc mới/);
  assert.match(source, /Tùy chọn nâng cao/);
});
