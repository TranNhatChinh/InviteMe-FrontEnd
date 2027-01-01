import test from "node:test";
import assert from "node:assert/strict";
import {
  validateCoupleRows,
  coupleHeaders,
  parseCoupleCsv,
  coupleCsv,
  parseCoupleSheet,
} from "../src/features/guests/utils/couple-import";
import {
  importActions,
  importSummary,
  importRowStatus,
  importDuplicateContext,
  importRowChip,
  importReviewTotals,
  matchesImportFilter,
} from "../src/features/guests/utils/planning-import-review";
import {
  checkImportGuests,
  importBody,
  importGuests,
  type PlanningImportPreview,
  type PlanningImportCommit,
} from "../src/features/guests/api/planning.api";
import type { ApiClient } from "../src/core/api/api-client";

const row = (line = 2, count = "4") => ({
  line,
  values: [
    "Nguyễn Văn An",
    "Bác",
    count,
    "Nhà gái",
    "Họ hàng",
    "0912345678",
    "Có trẻ nhỏ",
    "an@example.com",
  ],
});
const preview: PlanningImportPreview = {
  previewToken: "signed",
  expiresAt: "2099-01-01T00:00:00Z",
  quotaRemaining: 3,
  proposedGuestCount: 6,
  errors: [],
  rows: [
    {
      rowNumber: 2,
      status: "NEED_DECISION",
      reasons: ["EXACT_DUPLICATE_IN_WEDDING"],
      matches: [],
      matchCount: 1,
    },
    { rowNumber: 8, status: "WARNING", reasons: ["SHARED_PHONE"], matches: [], matchCount: 1 },
  ],
};

test("V2 UPDATE status, delta quota and error priority", () => {
  const rows = validateCoupleRows([row(), row(8, "2")]);
  const value = {
    ...preview,
    updates: [
      {
        rowNumber: 2,
        guestId: "guest",
        fields: ["expectedPeople"],
        noChange: false,
        guestCountDelta: 2,
        errors: [],
        warnings: [],
      },
    ],
  };
  const actions = { 2: "UPDATE", 8: "CREATE_SEPARATE" } as const;
  assert.equal(importRowStatus(rows[0]!, value, actions, new Set()), "UPDATE");
  assert.equal(importSummary(rows, value, actions).updated, 1);
  assert.equal(importSummary(rows, value, actions).places, 3);
  assert.equal(importSummary(rows, { ...value, quotaRemaining: 2 }, actions).overQuota, true);
  assert.equal(importSummary(rows, value, { ...actions, 2: "SKIP" }).places, 1);
  assert.equal(
    importRowStatus(
      rows[0]!,
      {
        ...value,
        errors: [
          { rowNumber: 2, field: "side", code: "SIDE_LOCKED_BY_SEATING", message: "Locked" },
        ],
      },
      actions,
      new Set(),
    ),
    "ERROR",
  );
});

test("V2 blank Excel preserves absence; explicit one and OTHER remain updateable", () => {
  const blank = validateCoupleRows([{ line: 2, values: ["An", "", "", "", "", "", "", ""] }]);
  const missing = importBody(blank).rows[0]!;
  assert.equal(missing.side, null);
  assert.equal(missing.group, null);
  assert.equal(missing.expectedPeople, null);
  const explicit = validateCoupleRows([
    { line: 2, values: ["An", "", "1", "Chung", "Khác", "", "", ""] },
  ]);
  const values = importBody(explicit).rows[0]!;
  assert.equal(values.side, "MUTUAL");
  assert.equal(values.group, "OTHER");
  assert.equal(values.expectedPeople, 1);
});
test("BR01 at most 500 nonblank rows are accepted", () => {
  const data = Array.from({ length: 500 }, (_, index) => row(index + 2).values);
  assert.equal(parseCoupleCsv(coupleCsv([coupleHeaders, ...data])).length, 500);
  assert.throws(() => parseCoupleCsv(coupleCsv([coupleHeaders, ...data, row(502).values])));
});

test("each imported guest allows one to twelve places independently of the row limit", () => {
  for (const count of ["1", "12"]) {
    const [result] = validateCoupleRows([row(2, count)]);
    assert.deepEqual(result!.errors, []);
  }
  for (const count of ["0", "13", "500", "1.5"]) {
    const [result] = validateCoupleRows([row(2, count)]);
    assert.ok(result!.errors.some((message) => message.includes("1 đến 12")));
    assert.equal(importRowStatus(result!, null, {}, new Set()), "ERROR");
  }
});

test("BR04 validation rejects every text/count boundary before check", () => {
  for (const [column, value] of [
    [0, "a".repeat(151)],
    [1, "a".repeat(51)],
    [6, "a".repeat(2001)],
    [2, "13"],
    [2, "0"],
    [2, "1.5"],
    [5, "bad"],
    [7, "not-email"],
    [4, "Custom group"],
    [0, "=SUM(A1)"],
  ] as const) {
    const input = row();
    input.values[column] = value;
    const rows = validateCoupleRows([input]);
    assert.ok(rows[0]!.errors.length, `${column}: ${value.slice(0, 20)}`);
    assert.throws(() => importBody(rows));
  }
});
test("BR06 unknown group stays visible and is never silently changed to OTHER", () => {
  const input = row();
  input.values[4] = "Họ ngoại";
  const rows = validateCoupleRows([input]);
  assert.equal(rows[0]?.values[4], "Họ ngoại");
  assert.ok(rows[0]?.errors.length);
});
test("BR05 optional defaults do not warn and side errors survive a second validation", () => {
  const values = ["An", "", "", "", "", "", "", ""];
  const rows = validateCoupleRows([{ line: 17, values }]);
  assert.deepEqual(rows[0]!.warnings, []);
  assert.equal(importBody(rows).rows[0]?.group, null);
  const invalid = row();
  invalid.values[3] = "Sai phía";
  assert.ok(validateCoupleRows(validateCoupleRows([invalid]))[0]!.errors.length);
});
test("BR09 BR14 unresolved rows block confirmation and skip changes only new quota", () => {
  const rows = validateCoupleRows([row(), row(8, "2")]);
  const actions = importActions(preview);
  assert.equal(actions[2], undefined);
  assert.equal(actions[8], "CREATE_SEPARATE");
  assert.equal(importSummary(rows, preview, actions).unresolved, 1);
  const skip = importSummary(rows, preview, { ...actions, 2: "SKIP" });
  assert.deepEqual(skip, {
    created: 1,
    updated: 0,
    unchanged: 0,
    skipped: 1,
    unresolved: 0,
    places: 1,
    overQuota: false,
    overCapacity: false,
  });
  assert.equal(
    importSummary(rows, { ...preview, quotaRemaining: 1 }, { ...actions, 2: "CREATE_SEPARATE" })
      .overQuota,
    true,
  );
});
test("BR03 exclusion preserves original Excel row numbers and sends only explicitly selected rows", () => {
  const broken = row(17);
  broken.values[7] = "bad";
  const parsed = validateCoupleRows([row(2), broken, row(28, "2")]);
  const excluded = new Set([17]);
  assert.deepEqual(
    importBody(parsed.filter((r) => !excluded.has(r.line))).rows.map((r) => r.rowNumber),
    [2, 28],
  );
});
test("BR02 blank records and quoted multiline cells preserve physical CSV source row numbers", () => {
  const csv = coupleCsv([coupleHeaders, row().values, [""], row(8).values]);
  const rows = parseCoupleCsv(csv);
  assert.deepEqual(
    rows.map((r) => r.line),
    [2, 4],
  );
});
test("BR02 XLSX row numbers stay exact even with blank rows and multiline notes", () => {
  const first = row().values;
  first[6] = "Dòng ghi chú 1\nDòng ghi chú 2";
  const parsed = parseCoupleSheet([[...coupleHeaders], first, [], row(4).values]);
  assert.deepEqual(
    parsed.map((r) => r.line),
    [2, 4],
  );
  assert.equal(parsed[0]?.values[6], "Dòng ghi chú 1 Dòng ghi chú 2");
});
test("check is read-only API and commit carries token, decisions and the exact retry key", async () => {
  const calls: { path: string; options: Record<string, unknown> }[] = [];
  const api = {
    request: async (path: string, options: Record<string, unknown>) => {
      calls.push({ path, options });
      return preview;
    },
  } as unknown as ApiClient;
  const rows = validateCoupleRows([row()]);
  await checkImportGuests(api, "wedding", rows);
  assert.equal(calls[0]?.path, "/weddings/wedding/guest-planning/imports/check");
  const body: PlanningImportCommit = {
    ...importBody(rows),
    previewToken: "signed",
    decisions: [{ rowNumber: 2, action: "SKIP" }],
  };
  await importGuests(api, "wedding", body, "same-key");
  await importGuests(api, "wedding", body, "same-key");
  assert.deepEqual(calls[1]?.options, calls[2]?.options);
  assert.deepEqual(calls[1]?.options.headers, { "Idempotency-Key": "same-key" });
  assert.equal((calls[1]?.options.body as PlanningImportCommit).decisions[0]?.action, "SKIP");
});

test("database duplicates need a decision, not a validation error; 5 new + 5 existing", () => {
  const rows = validateCoupleRows(
    Array.from({ length: 10 }, (_, i) => {
      const item = row(i + 2, "1");
      item.values[0] = `Khách ${i}`;
      item.values[5] = `09170000${String(i).padStart(2, "0")}`;
      return item;
    }),
  );
  const value: PlanningImportPreview = {
    ...preview,
    errors: [],
    quotaRemaining: 30,
    rows: rows.map((item, i) => ({
      rowNumber: item.line,
      status: i < 5 ? "NEED_DECISION" : "NEW",
      reasons: i < 5 ? ["EXACT_DUPLICATE_IN_WEDDING", "SHARED_PHONE", "SHARED_EMAIL"] : [],
      matches: [],
      matchCount: i < 5 ? 1 : 0,
    })),
  };
  const actions = importActions(value);
  assert.deepEqual(
    rows.map((item) => importRowStatus(item, value, actions, new Set())),
    [...Array(5).fill("DECISION"), ...Array(5).fill("VALID")],
  );
  assert.equal(importSummary(rows, value, actions).created, 5);
  assert.equal(importSummary(rows, value, actions).unresolved, 5);
  const skipped = {
    ...actions,
    ...Object.fromEntries(rows.slice(0, 5).map((item) => [item.line, "SKIP" as const])),
  };
  assert.equal(importSummary(rows, value, skipped).skipped, 5);
  assert.equal(importSummary(rows, value, skipped).created, 5);
  assert.equal(importSummary(rows, value, skipped).unresolved, 0);
  assert.equal(
    importRowStatus({ ...rows[0]!, errors: ["Sai email"] }, value, actions, new Set()),
    "ERROR",
  );
});

test("duplicate context distinguishes DB, Excel and conflicting contacts without inventing snapshots", () => {
  const item = validateCoupleRows([row()])[0]!;
  const phone = {
    guestId: "a",
    sourceRowNumber: null,
    recipientName: "Khách A",
    differences: [{ field: "email", existing: "a@example.com", incoming: "an@example.com" }],
  };
  const email = {
    guestId: "b",
    sourceRowNumber: null,
    recipientName: "Khách B",
    differences: [{ field: "phone", existing: "0900000000", incoming: "0912345678" }],
  };
  const check = {
    rowNumber: 2,
    status: "NEED_DECISION" as const,
    reasons: ["SHARED_PHONE", "SHARED_EMAIL"],
    matches: [phone, email],
    matchCount: 2,
  };
  const context = importDuplicateContext(check, item);
  assert.equal(context.label, "Cần xác minh");
  assert.equal(context.canUpdate, false);
  assert.equal(context.target, undefined);
  assert.match(context.candidates[0]!.message, /SĐT trùng với Khách A trong hệ thống/);
  assert.match(context.candidates[1]!.message, /Email trùng với Khách B trong hệ thống/);
  const file = importDuplicateContext(
    { ...check, matches: [{ ...phone, guestId: null, sourceRowNumber: 7 }], matchCount: 1 },
    item,
  );
  assert.equal(file.label, "Trùng trong Excel");
  assert.match(file.candidates[0]!.message, /dòng 7: Khách A trong file Excel/);
  assert.equal(file.target, undefined);
  const missingSnapshot = importDuplicateContext(
    { ...check, matches: [phone], matchCount: 1 },
    item,
  );
  assert.equal(missingSnapshot.target, undefined);
  assert.equal(missingSnapshot.canUpdate, false);
  const empty = importDuplicateContext({ ...check, matches: [], matchCount: 1 }, item);
  assert.equal(empty.label, "Cần xác minh");
});

test("single-reception imports send only the names even when a total and allocations are present", () => {
  const [item] = validateCoupleRows([row(2, "4")]);
  const group = {
    ...item!,
    people: [
      { line: 2, values: item!.values },
      { line: 3, values: ["Lan", "", "", "", "", "", "", ""] },
    ],
  };
  const body = importBody(
    [group],
    { 2: [{ receptionId: "bride", expectedPeople: 4 }] },
    ["bride"],
    true,
  );
  assert.ok(!("defaultReceptionIds" in body));
  assert.ok(!("expectedPeople" in body.rows[0]!));
  assert.ok(!("receptionAllocations" in body.rows[0]!));
  assert.deepEqual(
    body.rows[0]!.members?.map((person) => person.fullName),
    ["Lan"],
  );
});

test("an existing party is marked as cross-reception only when the target lacks its invitation", () => {
  const [item] = validateCoupleRows([row()]);
  const check: PlanningImportPreview["rows"][number] = {
    rowNumber: 2,
    status: "NEED_DECISION",
    reasons: ["SHARED_PHONE"],
    matchCount: 1,
    matches: [
      {
        guestId: "party-an",
        sourceRowNumber: null,
        recipientName: "Nguyễn Văn An",
        differences: [],
        guest: {
          id: "party-an",
          version: 1,
          recipientName: "Nguyễn Văn An",
          honorific: "Bác",
          guestCount: 1,
          additionalGuestAllowance: 3,
          side: "GROOM",
          group: "FAMILY",
          phone: "0912345678",
          email: null,
          note: null,
          seated: false,
          invitationSent: true,
          hasRsvp: false,
          confirmedPeople: 0,
          protectedGuestCount: 0,
          existingReceptions: [
            {
              receptionId: "groom",
              receptionType: "GROOM",
              guestCount: 1,
              additionalGuestAllowance: 3,
            },
          ],
        },
      },
    ],
  };
  assert.equal(importDuplicateContext(check, item!, ["bride"]).label, "Đã có ở tiệc khác");
  assert.equal(importDuplicateContext(check, item!, ["groom"]).label, "Trùng khách đã có");
  const unallocatedCheck: PlanningImportPreview["rows"][number] = {
    ...check,
    matches: [
      {
        ...check.matches[0]!,
        guest: {
          ...check.matches[0]!.guest!,
          existingReceptions: [],
        },
      },
    ],
  };
  const unallocatedCtx = importDuplicateContext(unallocatedCheck, item!, ["bride"]);
  assert.equal(unallocatedCtx.isCrossReceptionInvite, true);
  assert.equal(unallocatedCtx.label, "Chưa mời tiệc này");
  assert.equal(
    importDuplicateContext({ ...check, matchCount: 2 }, item!, ["bride"]).isCrossReceptionInvite,
    false,
  );
});

test("four summary cards count validated creates and updates while keeping warnings non-blocking", () => {
  const counts = importReviewTotals([
    "VALID",
    "WARNING",
    "UPDATE",
    "DECISION",
    "ERROR",
    "SKIPPED",
    "PENDING",
  ]);
  assert.deepEqual(counts, { total: 7, ready: 3, decision: 1, error: 1, skipped: 1, pending: 1 });
  assert.equal(
    counts.total,
    counts.ready + counts.decision + counts.error + counts.skipped + counts.pending,
  );
  assert.equal(importRowChip.VALID, "Sẽ tạo mới");
  assert.equal(importRowChip.WARNING, "Sẽ tạo mới");
  assert.equal(importRowChip.UPDATE, "Sẽ cập nhật khách cũ");
});

test("skipping a broken row removes it from errors; an update without preview stays pending", () => {
  const item = validateCoupleRows([row()])[0]!;
  assert.equal(importRowStatus(item, null, { 2: "UPDATE" }, new Set()), "PENDING");
  const broken = { ...item, errors: ["Sai dữ liệu"] };
  assert.equal(importRowStatus(broken, preview, { 2: "SKIP" }, new Set()), "SKIPPED");
  assert.equal(importRowStatus(broken, preview, { 2: "UPDATE" }, new Set()), "ERROR");
});

test("detail filters overlap by action and warning without inflating the ready total", () => {
  assert.equal(matchesImportFilter("READY", "UPDATE", "UPDATE", true), true);
  assert.equal(matchesImportFilter("WARNING", "UPDATE", "UPDATE", true), true);
  assert.equal(matchesImportFilter("UPDATE", "UPDATE", "UPDATE", true), true);
  // A rejected update is still discoverable by the chosen action but never ready.
  assert.equal(matchesImportFilter("UPDATE", "ERROR", "UPDATE", false), true);
  assert.equal(matchesImportFilter("READY", "ERROR", "UPDATE", false), false);
  assert.equal(matchesImportFilter("WARNING", "SKIPPED", "SKIP", true), false);
  assert.equal(matchesImportFilter("UPDATE", "SKIPPED", "UPDATE", true), false);
  assert.deepEqual(importReviewTotals(["SKIPPED", "SKIPPED"]), {
    total: 2,
    ready: 0,
    decision: 0,
    error: 0,
    skipped: 2,
    pending: 0,
  });
});

test("reception capacity uses the net CREATE/UPDATE/SKIP change", () => {
  const rows = validateCoupleRows([row(2, "4"), row(3, "2"), row(4, "9")]);
  rows[0] = {
    ...rows[0]!,
    people: [
      { line: 2, values: rows[0]!.values },
      { line: 5, values: ["B", "", "1", "Nhà trai", "Bạn bè", "", "", ""] },
      { line: 6, values: ["C", "", "1", "Nhà trai", "Bạn bè", "", "", ""] },
      { line: 7, values: ["D", "", "1", "Nhà trai", "Bạn bè", "", "", ""] },
    ],
  };
  const preview = {
    rows: [],
    errors: [],
    previewToken: "demo",
    expiresAt: null,
    quotaRemaining: 100,
    capacityRemaining: 3,
    proposedGuestCount: 15,
    updates: [
      {
        rowNumber: 3,
        guestId: "existing",
        fields: ["expectedPeople"],
        noChange: false,
        guestCountDelta: -1,
        errors: [],
        warnings: [],
      },
    ],
  } as PlanningImportPreview;
  const exact = importSummary(rows, preview, { 2: "CREATE_SEPARATE", 3: "UPDATE", 4: "SKIP" });
  assert.equal(exact.places, 3);
  assert.equal(exact.overCapacity, false);
  const over = importSummary(
    rows,
    { ...preview, capacityRemaining: 2 },
    { 2: "CREATE_SEPARATE", 3: "UPDATE", 4: "SKIP" },
  );
  assert.equal(over.overCapacity, true);
  assert.equal(over.overQuota, false);
});
