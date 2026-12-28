import assert from "node:assert/strict";
import test from "node:test";
import { ApiError } from "../src/core/api/api-error";
import { seatingRuleMessageKey } from "../src/features/guests/utils/seating-error-message";
import en from "../src/i18n/locales/en/guestPlanning.json";
import vi from "../src/i18n/locales/vi/guestPlanning.json";

const refused = (code: string) => new ApiError(422, "business-rule", "English text", {}, code);

test("seating rules the couple can act on are explained in their language", () => {
  assert.equal(seatingRuleMessageKey(refused("RESERVE_TABLE_NOT_EMPTY")), "tableNotEmpty");
  assert.equal(seatingRuleMessageKey(refused("TABLE_HAS_CHECKED_IN_GUESTS")), "tableNotEmpty");
  assert.equal(seatingRuleMessageKey(refused("TABLE_FULL")), "tableFull");
  for (const key of ["tableNotEmpty", "tableFull"] as const) {
    assert.ok(vi.seating[key]);
    assert.ok(en.seating[key]);
    assert.notEqual(vi.seating[key], en.seating[key]);
  }
});

test("other failures keep the general message", () => {
  assert.equal(seatingRuleMessageKey(refused("SOMETHING_ELSE")), null);
  assert.equal(seatingRuleMessageKey(new Error("offline")), null);
  assert.equal(seatingRuleMessageKey(undefined), null);
});
