import { test } from "node:test";
import assert from "node:assert/strict";
import type { ApiClient } from "../src/core/api/api-client";
import {
  coupleCsv,
  coupleHeaders,
  parseCoupleCsv,
  validateCoupleRows,
} from "../src/features/guests/utils/couple-import";
import {
  importActions,
  importDuplicateContext,
} from "../src/features/guests/utils/planning-import-review";
import {
  checkImportGuests,
  copyGuestsFromReception,
  importBody,
  importGuests,
  previewCopyGuests,
  type PlanningImportPreview,
} from "../src/features/guests/api/planning.api";

test("single-reception CSV parser rejects legacy multi-reception headcount columns with guidance", () => {
  const legacyCsv = coupleCsv([
    [...coupleHeaders, "Số suất nhà trai", "Số suất nhà gái"],
    [
      "Nguyễn Văn An",
      "Anh",
      "2",
      "Nhà trai",
      "Bạn bè",
      "0901234567",
      "",
      "an@example.com",
      "2",
      "1",
    ],
  ]);
  assert.throws(
    () => parseCoupleCsv(legacyCsv, { singleReceptionOnly: true }),
    /cột phân bổ nhiều tiệc cũ.*Số khách nhà trai, Số khách nhà gái/i,
  );
});

test("single-reception import defaults intra-file duplicates to SKIP while keeping DB duplicates unresolved", () => {
  const preview: PlanningImportPreview = {
    previewToken: "tok",
    expiresAt: "2099-01-01T00:00:00Z",
    quotaRemaining: 50,
    proposedPlaces: 4,
    errors: [],
    rows: [
      { rowNumber: 2, status: "NEW", reasons: [], matches: [], matchCount: 0 },
      {
        rowNumber: 3,
        status: "NEED_DECISION",
        reasons: ["EXACT_DUPLICATE_IN_FILE"],
        matches: [
          { guestId: null, sourceRowNumber: 2, recipientName: "Đặng Quốc Bảo", differences: [] },
        ],
        matchCount: 1,
      },
      {
        rowNumber: 4,
        status: "NEED_DECISION",
        reasons: ["EXACT_DUPLICATE_IN_WEDDING"],
        matches: [
          {
            guestId: "inv-existing",
            sourceRowNumber: null,
            recipientName: "Nguyễn Văn Minh",
            differences: [],
          },
        ],
        matchCount: 1,
      },
    ],
  };

  const actions = importActions(preview, { singleReceptionMode: true });
  assert.equal(actions[2], "CREATE_SEPARATE");
  assert.equal(actions[3], "SKIP");
  assert.equal(actions[4], undefined);

  const [row] = validateCoupleRows([
    {
      line: 4,
      values: ["Nguyễn Văn Minh", "Anh", "2", "Nhà trai", "Bạn bè", "0901234567", "", ""],
    },
  ]);
  const ctx = importDuplicateContext(preview.rows[2]!, row!, ["rec-a"], true);
  assert.equal(ctx.isCrossReceptionInvite, false);
  assert.match(ctx.candidates[0]!.message, /Chọn Bỏ qua hoặc Vẫn tạo riêng/);
});

test("reception-scoped import and copy API helpers hit /receptions/{receptionId}/guest-planning endpoints", async () => {
  const calls: { path: string; options: Record<string, unknown> }[] = [];
  const api = {
    request: async (path: string, options: Record<string, unknown>) => {
      calls.push({ path, options });
      return {};
    },
  } as unknown as ApiClient;

  const rows = validateCoupleRows([
    {
      line: 2,
      values: ["Nguyễn Văn Minh", "Anh", "2", "Nhà trai", "Bạn bè", "0901234567", "", ""],
    },
  ]);

  await checkImportGuests(api, "w-1", rows, undefined, undefined, undefined, "rec-a");
  assert.equal(calls[0]?.path, "/weddings/w-1/receptions/rec-a/guest-planning/imports/check");

  await importGuests(
    api,
    "w-1",
    {
      ...importBody(rows),
      previewToken: "tok",
      decisions: [{ rowNumber: 2, action: "CREATE_SEPARATE" }],
    },
    "idem-1",
    "rec-a",
  );
  assert.equal(calls[1]?.path, "/weddings/w-1/receptions/rec-a/guest-planning/imports");

  await previewCopyGuests(api, "w-1", "rec-b", {
    sourceReceptionId: "rec-a",
    copyContacts: true,
    copyMembers: true,
    keepExpectedPeople: false,
  });
  assert.equal(calls[2]?.path, "/weddings/w-1/receptions/rec-b/guest-planning/copy/preview");

  await copyGuestsFromReception(
    api,
    "w-1",
    "rec-b",
    {
      sourceReceptionId: "rec-a",
      partyIds: ["p-1"],
      decisions: [{ sourcePartyId: "p-1", action: "CREATE_SEPARATE" }],
    },
    "idem-copy-1",
  );
  assert.equal(calls[3]?.path, "/weddings/w-1/receptions/rec-b/guest-planning/copy");
  assert.deepEqual(calls[3]?.options.headers, { "Idempotency-Key": "idem-copy-1" });
});
