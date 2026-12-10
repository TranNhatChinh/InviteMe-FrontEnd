import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyScopeDraft,
  grantsFromScopeDraft,
  includeSeatingViewScope,
  scopeDraftFromGrants,
  scopeValidationMessage,
} from "../src/features/co-hosts/utils/scopes";
import type { PermissionScope } from "../src/features/co-hosts/api/co-host.api";

test("permission grants round-trip wedding-wide and selected guest-group scopes", () => {
  const grants: PermissionScope[] = [
    { permission: "GUEST_VIEW", weddingWide: false, groupIds: ["group-a", "group-b"] },
    { permission: "CHECKIN_MANAGE", weddingWide: true, groupIds: [] },
  ];

  assert.deepEqual(grantsFromScopeDraft(scopeDraftFromGrants(grants)), grants);
});

test("wedding-wide grants never send stale group IDs", () => {
  const draft = scopeDraftFromGrants([
    { permission: "SEATING_VIEW", weddingWide: true, groupIds: ["stale-group"] },
  ]);

  assert.deepEqual(grantsFromScopeDraft(draft), [
    { permission: "SEATING_VIEW", weddingWide: true, groupIds: [] },
  ]);
});

test("check-in cannot be assigned to guest groups", () => {
  assert.equal(
    scopeValidationMessage(
      [{ permission: "CHECKIN_MANAGE", weddingWide: false, groupIds: ["group-a"] }],
      (key) => key,
    ),
    "validation.checkInWeddingWide",
  );
  assert.equal(
    scopeValidationMessage([{ permission: "CHECKIN_MANAGE", weddingWide: true, groupIds: [] }]),
    "",
  );
});

test("seating edit automatically includes view permission for the same scope", () => {
  const draft = scopeDraftFromGrants([
    { permission: "SEATING_EDIT", weddingWide: false, groupIds: ["group-a"] },
  ]);

  assert.deepEqual(grantsFromScopeDraft(draft), [
    { permission: "SEATING_VIEW", weddingWide: false, groupIds: ["group-a"] },
    { permission: "SEATING_EDIT", weddingWide: false, groupIds: ["group-a"] },
  ]);
  assert.equal(scopeValidationMessage(grantsFromScopeDraft(draft)), "");
});

test("seating edit scope must be covered by its view scope", () => {
  assert.match(
    scopeValidationMessage([
      { permission: "SEATING_VIEW", weddingWide: false, groupIds: ["group-a"] },
      { permission: "SEATING_EDIT", weddingWide: false, groupIds: ["group-b"] },
    ]),
    /cần quyền xem sơ đồ/,
  );
});

test("empty scope draft defaults newly toggled permissions to wedding-wide", () => {
  const draft = emptyScopeDraft();
  draft.GUEST_VIEW = { ...draft.GUEST_VIEW, enabled: true };
  draft.SEATING_EDIT = { ...draft.SEATING_EDIT, enabled: true };
  const grants = grantsFromScopeDraft(includeSeatingViewScope(draft));

  assert.deepEqual(grants, [
    { permission: "GUEST_VIEW", weddingWide: true, groupIds: [] },
    { permission: "SEATING_VIEW", weddingWide: true, groupIds: [] },
    { permission: "SEATING_EDIT", weddingWide: true, groupIds: [] },
  ]);
  assert.equal(scopeValidationMessage(grants), "");
});
