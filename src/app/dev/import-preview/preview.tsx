"use client";

import { useRouter } from "next/navigation";
import { CoupleImport, validateCoupleRows } from "@/features/guests";
import {
  importBody,
  type PlanningImportCommit,
  type PlanningImportDecision,
  type PlanningImportPreview,
  type PlanningImportResult,
} from "@/features/guests";
import type { CoupleRow } from "@/features/guests";

import type { Reception } from "@/shared/api/receptions";

const mockReceptions: Reception[] = [
  {
    id: "11111111-1111-1111-1111-111111111111",
    weddingId: "00000000-0000-0000-0000-000000000000",
    name: "Tiệc nhà trai",
    status: "ACTIVE",
    startsAt: "2026-01-20T10:30:00Z",
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "Nhà hàng Hoa Sen",
    venueAddress: null,
    rsvpDeadline: null,
    maxCapacity: 200,
    version: 1,
  },
  {
    id: "22222222-2222-2222-2222-222222222222",
    weddingId: "00000000-0000-0000-0000-000000000000",
    name: "Tiệc nhà gái",
    status: "ACTIVE",
    startsAt: "2026-01-21T10:30:00Z",
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "Trung tâm Tiệc cưới Diamond",
    venueAddress: null,
    rsvpDeadline: null,
    maxCapacity: 200,
    version: 1,
  },
  {
    id: "33333333-3333-3333-3333-333333333333",
    weddingId: "00000000-0000-0000-0000-000000000000",
    name: "Tiệc chung",
    status: "ACTIVE",
    startsAt: null,
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    venueName: null,
    venueAddress: null,
    rsvpDeadline: null,
    maxCapacity: 300,
    version: 1,
  },
];

type Candidate = PlanningImportPreview["rows"][number]["matches"][number];
const names = [
  "Nguyễn Văn An",
  "Trần Thị Bình",
  "Lê Minh Châu",
  "Phạm Quốc Dũng",
  "Hoàng Thu Hà",
  "Đỗ Anh Khoa",
  "Vũ Ngọc Lan",
  "Bùi Đức Minh",
  "Đặng Thanh Nga",
  "Hồ Bảo Phúc",
];
const mockRows = validateCoupleRows(
  names.map((name, i) => ({
    line: i + 2,
    values: [
      name,
      i === 0 ? "Bác" : "Anh/Chị",
      i === 0 ? "4" : "2",
      i % 2 ? "Nhà trai" : "Nhà gái",
      i % 2 ? "Bạn bè" : "Họ hàng",
      `09170000${String(i + 1).padStart(2, "0")}`,
      i === 0 ? "Có trẻ nhỏ" : "",
      `khach${i + 1}@example.com`,
    ],
  })),
);
const existing = importBody(mockRows.slice(0, 5)).rows.map((row, i) => ({
  ...row,
  id: `demo-guest-${i + 1}`,
  version: 1,
  recipientName: row.recipientName ?? "",
  honorific: row.honorific ?? null,
  expectedPeople: i === 0 ? 2 : (row.expectedPeople ?? 1),
  side: row.side ?? "UNSPECIFIED",
  group: row.group ?? "OTHER",
  seated: false,
  invitationSent: false,
  hasRsvp: false,
  confirmedPeople: 0,
  protectedGuestCount: 0,
}));

// Development-only fixture. No API writes: all decisions are previewed in memory.
async function handleCheck(
  rows: CoupleRow[],
  decisions: PlanningImportDecision[] = [],
): Promise<PlanningImportPreview> {
  const checks = importBody(rows).rows.map((row) => {
    const matches: Candidate[] = existing
      .filter(
        (guest) =>
          guest.recipientName === row.recipientName ||
          (!!row.phone && guest.phone === row.phone) ||
          (!!row.email && guest.email === row.email),
      )
      .map((guest) => ({
        guestId: guest.id,
        sourceRowNumber: null,
        recipientName: guest.recipientName,
        guest,
        differences: (
          [
            "recipientName",
            "honorific",
            "expectedPeople",
            "side",
            "group",
            "phone",
            "email",
            "note",
          ] as const
        )
          .filter((field) => (guest[field] ?? "") !== (row[field] ?? ""))
          .map((field) => ({
            field,
            existing: guest[field] == null ? null : String(guest[field]),
            incoming: row[field] == null ? null : String(row[field]),
          })),
      }));
    const reasons: string[] = [];
    if (matches.length) {
      reasons.push(
        matches.some((match) => !match.differences.length)
          ? "EXACT_DUPLICATE_IN_WEDDING"
          : "SAME_NAME_AND_CONTACT_CHANGED",
      );
      if (matches.some((match) => row.phone && match.guest?.phone === row.phone))
        reasons.push("SHARED_PHONE");
      if (matches.some((match) => row.email && match.guest?.email === row.email))
        reasons.push("SHARED_EMAIL");
    }
    return {
      rowNumber: row.rowNumber,
      status: matches.length ? ("NEED_DECISION" as const) : ("NEW" as const),
      reasons,
      matches,
      matchCount: matches.length,
    };
  });
  return {
    previewToken: "development-only",
    expiresAt: "2099-01-01T00:00:00Z",
    quotaRemaining: 100,
    receptionCapacities: {
      "11111111-1111-1111-1111-111111111111": 150,
      "22222222-2222-2222-2222-222222222222": 150,
      "33333333-3333-3333-3333-333333333333": 250,
    },
    proposedGuestCount: 10,
    errors: [],
    rows: checks,
    updates: decisions
      .filter((decision) => decision.action === "UPDATE")
      .map((decision) => {
        const guest = existing.find((item) => item.id === decision.targetGuestId);
        const count = decision.selectedFields?.includes("expectedPeople")
          ? decision.updateValues?.expectedPeople
          : guest?.expectedPeople;
        return {
          rowNumber: decision.rowNumber,
          guestId: decision.targetGuestId ?? "",
          fields: decision.selectedFields ?? [],
          noChange: false,
          guestCountDelta: (count ?? 0) - (guest?.expectedPeople ?? 0),
          errors: [],
          warnings: [],
        };
      }),
  };
}
async function handleImport(input: PlanningImportCommit): Promise<PlanningImportResult> {
  const created = input.decisions.filter((decision) => decision.action === "CREATE_SEPARATE");
  const updated = input.decisions.filter((decision) => decision.action === "UPDATE");
  const createdRows = input.rows.filter((row) =>
    created.some((decision) => decision.rowNumber === row.rowNumber),
  );
  const createdGuestCount = createdRows.reduce(
    (sum, row) =>
      sum +
      (row.receptionAllocations
        ? row.receptionAllocations.reduce((s, a) => s + a.expectedPeople, 0)
        : (row.expectedPeople ?? 1)),
    0,
  );
  return {
    importId: "mock-import-id",
    createdGroupCount: created.length,
    createdGuestCount,
    items: created.map((decision) => {
      const row = input.rows.find((r) => r.rowNumber === decision.rowNumber);
      const guestCount = row?.receptionAllocations
        ? row.receptionAllocations.reduce((s, a) => s + a.expectedPeople, 0)
        : (row?.expectedPeople ?? 1);
      return {
        rowNumber: decision.rowNumber,
        guestId: `new-${decision.rowNumber}`,
        guestCount,
        action: "CREATE_SEPARATE",
      };
    }),
    updatedGuestCount: updated.length,
    updated: updated.map((decision) => ({
      rowNumber: decision.rowNumber,
      guestId: decision.targetGuestId ?? "",
      guestCount:
        decision.updateValues?.expectedPeople ??
        existing.find((guest) => guest.id === decision.targetGuestId)?.expectedPeople ??
        1,
      action: "UPDATE",
    })),
    noChangeCount: 0,
    noChange: [],
    tasks: [],
    warnings: [],
    skippedCount: input.decisions.filter((decision) => decision.action === "SKIP").length,
    skipped: input.decisions
      .filter((decision) => decision.action === "SKIP")
      .map((decision) => ({ rowNumber: decision.rowNumber, action: "SKIP" })),
  };
}
export function ImportPreview() {
  const router = useRouter();
  return (
    <main id="main-content" className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
      <CoupleImport
        receptions={mockReceptions}
        onClose={() => router.push("/")}
        onCheck={handleCheck}
        onImport={handleImport}
        weddingTitle="Đám cưới mẫu · Preview import"
        initialFilename="demo-10-khach-5-trung.xlsx"
        initialRows={mockRows}
        isMock
      />
    </main>
  );
}
