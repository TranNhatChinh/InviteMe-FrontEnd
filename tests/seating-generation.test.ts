import test from "node:test";
import assert from "node:assert/strict";
import { createApiClient } from "../src/core/api/api-client";
import {
  generateSeatingPreview,
  applySeatingGeneration,
  seatingGenerationSchema,
  defaultPositionPriority,
  seatingPlanSchema,
  type SeatingPlan,
} from "../src/features/guests/api/planning-seating.api";
import {
  canGenerateSeatingPlan,
  generationIssues,
  hasMainTables,
  hasTableSlot,
  sideSlots,
  validSlotMove,
  wouldSplitParty,
} from "../src/features/guests/utils/seating-layout";
import { previewSeatMove } from "../src/features/guests/utils/planning-seat-move";
import { seatingDropFeedback } from "../src/features/guests/utils/seating-drag-preview";
import {
  changeGenerationDraft,
  generationDraftPlan,
  generationDraftInput,
} from "../src/features/guests/utils/seating-generation-draft";
function plan(): SeatingPlan {
  return {
    weddingId: "w",
    version: 0,
    brideTablesPerRow: 2,
    groomTablesPerRow: 2,
    tables: [],
    guests: [
      {
        id: "g",
        version: 1,
        recipientName: "An",
        honorific: null,
        guestCount: 4,
        side: "GROOM",
        group: null,
        phone: null,
        note: null,
      },
    ],
    places: [1, 2, 3, 4].map((position) => ({
      id: `p${position}`,
      receptionInvitationId: "g",
      position,
      person: null,
    })),
    assignments: [],
  };
}
test("single reception stays in the draft and apply contract and shares slots across sides", () => {
  const source = plan();
  for (const mode of ["GROOM", "BRIDE"] as const) {
    const config = {
      expectedVersion: 0,
      tableCapacity: 10 as const,
      receptionMode: mode,
      tablesPerRow: { bride: 2, groom: 2 },
    };
    const proposal = seatingGenerationSchema.parse({
      sourceVersion: 0,
      sourceFingerprint: "fp",
      algorithmVersion: "v2",
      receptionMode: mode,
      optimizationStatus: "FEASIBLE_NOT_PROVEN",
      summary: { guests: 0, places: 0, tables: 2, emptySeats: 20 },
      warnings: [],
      assignments: [],
      tables: [
        { code: "G01", side: "BRIDE", row: 1, column: 1, capacity: 10, group: null, receptionInvitationIds: [] },
        { code: "T01", side: "GROOM", row: 1, column: 2, capacity: 10, group: null, receptionInvitationIds: [] },
      ],
    });
    const draft = generationDraftPlan(source, proposal, config);
    assert.equal(draft.canvasLayout?.receptionMode, mode);
    const edited = changeGenerationDraft(draft, {
      action: "CREATE_TABLE",
      name: "Third",
      capacity: 10,
      side: "BRIDE",
    });
    assert.equal(edited.tables[2]?.row, 2);
    assert.equal(edited.tables[2]?.column, 1);
    const changedSide = changeGenerationDraft(edited, {
      action: "UPDATE_TABLE",
      tableId: "draft:G01",
      name: "G01",
      capacity: 10,
      side: "GROOM",
    });
    assert.equal(changedSide.tables[0]?.row, 1);
    assert.equal(changedSide.tables[0]?.column, 1);
    const moved = changeGenerationDraft(changedSide, {
      action: "MOVE_TABLE_SLOT",
      tableId: "draft:G01",
      targetRow: 2,
      targetColumn: 1,
    });
    assert.equal(moved.tables[2]?.row, 1);
    const input = generationDraftInput(moved, {
      ...config,
      sourceFingerprint: "fp",
      algorithmVersion: "v2",
    });
    assert.equal(input.receptionMode, mode);
    assert.equal(input.draft?.tables.length, 3);
    const parsed = seatingPlanSchema.parse({
      ...moved,
      canvasLayout: { ...moved.canvasLayout, receptionMode: mode },
    });
    assert.equal(parsed.canvasLayout?.receptionMode, mode);
  }
});
test("generated draft edits remain local and serialize the edited tables and seats for one save", () => {
  const source = plan();
  const config = {
    expectedVersion: 0,
    tableCapacity: 10 as const,
    tablesPerRow: { bride: 2, groom: 2 },
  };
  const proposal = seatingGenerationSchema.parse({
    sourceVersion: 0,
    sourceFingerprint: "fingerprint",
    algorithmVersion: "v1",
    optimizationStatus: "PROVEN_OPTIMAL",
    summary: { guests: 1, places: 4, tables: 1, emptySeats: 6 },
    tables: [
      { code: "T01", side: "GROOM", row: 1, column: 1, capacity: 10, group: null, receptionInvitationIds: ["g"] },
    ],
    assignments: source.places.map((p, i) => ({
      guestId: p.id,
      tableCode: "T01",
      seatNumber: i + 1,
    })),
    warnings: [],
  });
  let draft = generationDraftPlan(source, proposal, config);
  draft = changeGenerationDraft(draft, {
    action: "UPDATE_TABLE",
    tableId: "draft:T01",
    name: "Bạn thân",
    capacity: 8,
  });
  assert.throws(() =>
    changeGenerationDraft(draft, {
      action: "UPDATE_TABLE",
      tableId: "draft:T01",
      name: "Too small",
      capacity: 3,
    }),
  );
  draft = changeGenerationDraft(draft, { action: "MOVE_PLACES", guestIds: ["p4"], tableId: null });
  draft = changeGenerationDraft(draft, {
    action: "MOVE_TABLE_SLOT",
    tableId: "draft:T01",
    targetRow: 2,
    targetColumn: 2,
  });
  const request = generationDraftInput(draft, {
    ...config,
    sourceFingerprint: "fingerprint",
    algorithmVersion: "v1",
  });
  assert.equal(request.expectedVersion, 0);
  assert.equal(request.draft?.tables[0]?.name, "Bạn thân");
  assert.equal(request.draft?.tables[0]?.row, 2);
  assert.equal(request.draft?.assignments.length, 3);
  assert.equal(source.tables.length, 0);
  assert.equal(source.assignments.length, 0);
  assert.equal(
    changeGenerationDraft(draft, { action: "DELETE_TABLE", tableId: "draft:T01" }).assignments
      .length,
    0,
  );
});
test("legacy layouts remain unpositioned and mixed-group tables never acquire a group scope", () => {
  const source = plan();
  const parsed = seatingPlanSchema.parse({
    ...source,
    tables: [
      { id: "t", name: "T01", capacity: 10, group: null, side: "GROOM", row: 1, column: 1 },
      { id: "old", name: "Old", capacity: 10, group: "OTHER" },
    ],
  });
  assert.equal(parsed.tables[0]?.groupId, undefined);
  assert.equal(hasTableSlot(parsed.tables[0]!), true);
  assert.equal(hasTableSlot(parsed.tables[1]!), false);
  assert.equal(parsed.tables[1]?.side, undefined);
});
test("slot generation preserves holes and adds an empty row without mixing sides", () => {
  const tables = [
    { id: "t", name: "T01", capacity: 10, side: "GROOM" as const, row: 2, column: 2 },
    { id: "g", name: "G01", capacity: 10, side: "BRIDE" as const, row: 1, column: 1 },
  ];
  const slots = sideSlots(tables, "GROOM", 2);
  assert.equal(slots.length, 6);
  assert.equal(slots[0]?.table, undefined);
  assert.equal(slots[3]?.table?.id, "t");
  assert.equal(validSlotMove(tables[0]!, "BRIDE", 1, 1, 2), false);
  assert.equal(validSlotMove(tables[0]!, "GROOM", 1, 3, 2), false);
  assert.equal(validSlotMove(tables[0]!, "GROOM", 1, 1, 2), true);
});
test("generation counts places including declined guests and allows shared guests and reports oversize invitations", () => {
  const source = plan();
  source.places[0]!.person = {
    id: "person",
    fullName: "An",
    role: "PRIMARY",
    attendanceStatus: "DECLINED",
  };
  source.guests[0]!.guestCount = 1;
  assert.equal(generationIssues(source, 10).lowerBound, 1);
  assert.equal(generationIssues(source, 3).oversized.length, 1);
  source.guests[0]!.side = "MUTUAL";
  assert.equal(generationIssues(source, 10).lowerBound, 1);
});
test("manual move preview allows opposite sides and identifies splitting a whole invitation", () => {
  const source = plan();
  source.tables = [
    { id: "a", name: "A", capacity: 10, side: "GROOM", row: 1, column: 1 },
    { id: "b", name: "B", capacity: 10, side: "GROOM", row: 1, column: 2 },
    { id: "c", name: "C", capacity: 10, side: "BRIDE", row: 1, column: 1 },
  ];
  source.assignments = source.places.map((p, i) => ({
    guestId: p.id,
    tableId: "a",
    seatNumber: i + 1,
  }));
  assert.equal(previewSeatMove(source, ["p1"], "c")?.assignments.at(-1)?.tableId, "c");
  assert.equal(seatingDropFeedback(source, ["p1"], { tableId: "c" })?.valid, true);
  assert.equal(wouldSplitParty(source, ["p1"], "b"), true);
  assert.equal(wouldSplitParty(source, ["p1"], null), false);
  assert.equal(wouldSplitParty(source, ["p1", "p2", "p3", "p4"], "b"), false);
});
test("preview and apply use the same config and forward the snapshot token and algorithm without client assignments", async (context) => {
  const requests: { path: string; body: unknown }[] = [];
  const response = {
    sourceVersion: 0,
    positionPriority: [...defaultPositionPriority].reverse(),
    sourceFingerprint: "fingerprint",
    algorithmVersion: "party-bfd-search-v2",
    optimizationStatus: "PROVEN_OPTIMAL",
    summary: { guests: 1, places: 4, tables: 1, emptySeats: 6 },
    tables: [
      { code: "T01", side: "GROOM", row: 1, column: 1, capacity: 10, group: null, receptionInvitationIds: ["g"] },
    ],
    assignments: plan().places.map((p, i) => ({
      guestId: p.id,
      tableCode: "T01",
      seatNumber: i + 1,
    })),
    warnings: [],
  };
  const originalFetch = globalThis.fetch;
  context.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async (input, init) => {
    requests.push({ path: String(input), body: JSON.parse(String(init?.body)) });
    return Response.json(requests.length === 1 ? response : plan());
  };
  const api = createApiClient("https://api.example.test/api", {
    getToken: async () => "test-access",
    getGeneration: () => 1,
    recover: async () => null,
    clear: () => {},
  });
  const config = {
    expectedVersion: 0,
    tableCapacity: 10 as const,
    positionPriority: response.positionPriority,
    tablesPerRow: { bride: 2, groom: 2 },
  };
  const preview = await generateSeatingPreview(api, "w", config);
  assert.deepEqual(preview.positionPriority, config.positionPriority);
  assert.deepEqual(requests[0]?.body, config);
  await applySeatingGeneration(api, "w", {
    ...config,
    sourceFingerprint: preview.sourceFingerprint,
    algorithmVersion: preview.algorithmVersion,
  });
  assert.ok(requests[0]?.path.endsWith("/seating-plan/generate-preview"));
  assert.ok(requests[1]?.path.endsWith("/seating-plan/generate-apply"));
  assert.deepEqual(requests[1]?.body, {
    ...config,
    sourceFingerprint: "fingerprint",
    algorithmVersion: "party-bfd-search-v2",
  });
  assert.equal(
    seatingGenerationSchema.safeParse({ ...response, optimizationStatus: "UNKNOWN" }).success,
    false,
  );
});

test("reserve-only seating plans still allow generating main tables and do not lock out suggestion flow", () => {
  const reserveOnly: SeatingPlan = {
    ...plan(),
    tables: [
      { id: "r1", name: "DP 01", capacity: 10, isReserve: true, side: "GROOM", row: 1, column: 1 },
    ],
  };
  assert.equal(hasMainTables(reserveOnly), false);
  assert.equal(canGenerateSeatingPlan(reserveOnly, 10), true);

  const withMain: SeatingPlan = {
    ...reserveOnly,
    tables: [
      ...reserveOnly.tables,
      { id: "m1", name: "Bàn 1", capacity: 10, isReserve: false, side: "GROOM", row: 2, column: 1 },
    ],
  };
  assert.equal(hasMainTables(withMain), true);
  assert.equal(canGenerateSeatingPlan(withMain, 10), false);
});

test("seatingPlanSchema parses optional maxCapacity and generationIssues counts declined places separately", () => {
  const parsed = seatingPlanSchema.parse({
    ...plan(),
    maxCapacity: 100,
    places: [
      { id: "p1", receptionInvitationId: "g", position: 1, isDeclined: false, person: null },
      { id: "p2", receptionInvitationId: "g", position: 2, isDeclined: true, person: null },
    ],
  });
  assert.equal(parsed.maxCapacity, 100);
  const allIssues = generationIssues(parsed, 10, false);
  assert.equal(allIssues.activePlaces, 2);
  assert.equal(allIssues.declinedPlaces, 1);
  const withoutDeclined = generationIssues(parsed, 10, true);
  assert.equal(withoutDeclined.activePlaces, 1);
});
