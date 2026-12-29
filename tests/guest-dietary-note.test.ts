import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createPlanningGuestCreateSchema,
  createPlanningGuestUpdateSchema,
} from "../src/features/guests/api/planning.api";
import { DIETARY_NOTE_MAX } from "../src/features/guests/utils/party-limits";
import { RSVP_DIETARY_NOTE_MAX } from "../src/features/rsvp/api/rsvp.api";

const messages = new Proxy({}, { get: (_, key) => String(key) }) as Parameters<
  typeof createPlanningGuestCreateSchema
>[0];
const guest = {
  recipientName: "Nguyễn Văn An",
  honorific: null,
  expectedPeople: 1,
  side: "GROOM",
  groupId: null,
  phone: "",
  note: null,
  email: "",
};

test("a dietary note fits the 200 characters the server keeps, like on the RSVP page", () => {
  assert.equal(DIETARY_NOTE_MAX, 200);
  assert.equal(DIETARY_NOTE_MAX, RSVP_DIETARY_NOTE_MAX);
  for (const [name, schema] of [
    ["create", createPlanningGuestCreateSchema(messages)],
    ["update", createPlanningGuestUpdateSchema(messages)],
  ] as const) {
    const save = (dietaryNote: string | null) =>
      schema.safeParse({ ...guest, expectedVersion: 1, dietaryNote });
    assert.ok(save("a".repeat(200)).success, name);
    assert.ok(save("  " + "a".repeat(200) + "  ").success, name);
    assert.ok(save(null).success, name);
    const refused = save("a".repeat(201));
    assert.deepEqual(
      refused.error?.issues.map((issue) => issue.path.join(".")),
      ["dietaryNote"],
      name,
    );
  }
});

test("every dietary field stops typing at the limit", () => {
  for (const [file, fields] of [
    ["existing-group-member-form", 1],
    ["party-management-drawer", 1],
    ["planning-guest-create-form", 2],
  ] as const) {
    const source = readFileSync(
      new URL(`../src/features/guests/components/${file}.tsx`, import.meta.url),
      "utf8",
    );
    assert.equal(source.split("maxLength={DIETARY_NOTE_MAX}").length - 1, fields, file);
  }
});
