import { test } from "node:test";
import assert from "node:assert/strict";
import type { ApiClient } from "../src/core/api/api-client";
import {
  coupleCsv,
  coupleHeaders,
  guestImportHeaders,
  isValidGuestEmail,
  parseCoupleCsv,
  validateCoupleRows,
} from "../src/features/guests/utils/couple-import";
import { normalizeExcelPhoneCell } from "../src/features/guests/utils/read-couple-file";
import {
  importActions,
  importDuplicateContext,
  importSummary,
} from "../src/features/guests/utils/planning-import-review";
import {
  checkImportGuests,
  importBody,
  importGuests,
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
    proposedGuestCount: 4,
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

test("reception-scoped import API helpers hit /receptions/{receptionId}/guest-planning endpoints", async () => {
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
});

test("import parser accepts NFD Vietnamese headers, round-trip InviteMe Export CSV, and strict email/formula rules", () => {
  const nfdHeaders = guestImportHeaders.map((h) => h.normalize("NFD"));
  const nfdCsv = coupleCsv([
    nfdHeaders,
    ["Bùi Đức Mạnh", "Anh", "0912345678", "manh@example.com", "", "Nhà trai", "Bạn bè", "Ghi chú"],
  ]);
  const nfdRows = parseCoupleCsv(nfdCsv, { singleReceptionOnly: true });
  assert.equal(nfdRows.length, 1);
  assert.equal(nfdRows[0]?.errors.length, 0);

  const exportCsv = coupleCsv([
    [
      ...guestImportHeaders,
      "Tên nhóm nội bộ",
      "Ăn uống / dị ứng",
      "Trạng thái RSVP",
      "Số người có tên",
    ],
    [
      "Trần Văn Minh",
      "Anh",
      "0912000111",
      "minh@example.com",
      "1",
      "Nhà trai",
      "Họ hàng",
      "Ghi chú A",
      "Hội Đồng Hương",
      "Ăn chay trường",
      "ATTENDING",
      "2",
    ],
    [
      "Nguyễn Ngọc Lan",
      "Chị",
      "0912000222",
      "",
      "1",
      "Nhà gái",
      "Họ hàng",
      "",
      "Hội Đồng Hương",
      "Không ăn hải sản",
      "PENDING",
      "",
    ],
  ]);
  const rtRows = parseCoupleCsv(exportCsv, { singleReceptionOnly: true });
  assert.equal(rtRows.length, 1);
  assert.equal(rtRows[0]?.errors.length, 0);
  assert.equal(rtRows[0]?.partyName, "Hội Đồng Hương");
  assert.equal(rtRows[0]?.dietaryNote, "Ăn chay trường");
  assert.equal(rtRows[0]?.people?.[1]?.dietaryNote, "Không ăn hải sản");
  const payload = importBody(rtRows);
  assert.equal(payload.rows[0]?.partyName, "Hội Đồng Hương");
  assert.equal(payload.rows[0]?.dietaryNote, "Ăn chay trường");
  assert.equal(payload.rows[0]?.members?.[0]?.dietaryNote, "Không ăn hải sản");

  assert.equal(isValidGuestEmail("mai sai@abc .com"), false);
  assert.equal(isValidGuestEmail("nam@notld"), false);
  assert.equal(isValidGuestEmail("abc@abc"), false);
  assert.equal(isValidGuestEmail("user+1@sub.domain.vn"), true);

  const [formulaRow] = validateCoupleRows([
    { line: 2, values: ["=CMD", "", "1", "Nhà trai", "Bạn bè", "", "", ""] },
  ]);
  assert.equal(formulaRow?.errors.length, 1);

  const restored = normalizeExcelPhoneCell(912345678);
  assert.deepEqual(restored, { text: "0912345678", restoredLeadingZero: true });
});

test("importSummary counts named guests rather than legacy expectedPeople so submit is never silently blocked", () => {
  const legacyCsv = coupleCsv([
    [...coupleHeaders],
    ["Nguyễn Văn An", "Anh", "3", "Nhà trai", "Bạn bè", "", "", ""],
  ]);
  const rows = parseCoupleCsv(legacyCsv, { singleReceptionOnly: true });
  const preview: PlanningImportPreview = {
    previewToken: "tok",
    expiresAt: "2099-01-01T00:00:00Z",
    quotaRemaining: 1,
    capacityRemaining: 1,
    proposedGuestCount: 1,
    rows: [{ rowNumber: 2, status: "NEW", reasons: [], matchCount: 0, matches: [] }],
    errors: [],
  };
  const summary = importSummary(rows, preview, { 2: "CREATE_SEPARATE" }, {
    2: [{ receptionId: "r1", expectedPeople: 3 }],
  });
  assert.equal(summary.places, 1);
  assert.equal(summary.overQuota, false);
  assert.equal(summary.overCapacity, false);
});
