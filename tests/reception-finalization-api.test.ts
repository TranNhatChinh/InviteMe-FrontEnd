import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ApiClient } from "@/core/api/api-client";
import {
  finalizeReception,
  getFinalizationPreview,
  getPostReceptionSummary,
  postReceptionSummarySchema,
  receptionKeys,
  receptionSchema,
} from "../src/shared/api/receptions";
import { createRuntime, RuntimeContext } from "../src/core/config/runtime";
import { PostReceptionDashboard } from "../src/features/weddings/components/post-reception-dashboard";

const weddingId = "11111111-1111-4111-8111-111111111111";
const receptionId = "22222222-2222-4222-8222-222222222222";
const actorId = "33333333-3333-4333-8333-333333333333";

const summaryFixture = {
  reception: {
    id: receptionId,
    weddingId,
    name: "Tiệc nhà trai",
    status: "FINALIZED",
    startsAt: null,
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "White Palace",
    venueAddress: null,
    finalizedAt: "2026-12-06T09:15:00Z",
    finalizedBy: actorId,
    finalizedByName: "Nguyễn Minh Tuấn",
    version: 3,
  },
  overview: {
    maxCapacity: 200,
    invitedParties: 76,
    invitedPlaces: 180,
    namedInvitedPlaces: 165,
    unnamedInvitedPlaces: 15,
    rsvpConfirmedPlaces: 145,
    checkedInTotal: 156,
    exceptionAdmittedPeople: 4,
    actualEnteredTotal: 160,
    capacityUtilizationRate: 0.8,
    varianceVsConfirmed: 15,
    confirmedCheckInRate: 0.9103,
  },
  rsvpAnalysis: {
    attendingPlaces: 145,
    maybePlaces: 10,
    declinedPlaces: 15,
    notRespondedPlaces: 10,
    attendingParties: 60,
    maybeParties: 5,
    declinedParties: 6,
    notRespondedParties: 5,
    confirmedAndCheckedIn: 132,
    confirmedWithoutCheckIn: 13,
    confirmedCheckInRate: 0.9103,
    unplannedArrivalsFromMaybe: 4,
    unplannedArrivalsFromNotResponded: 6,
    unplannedArrivalsFromDeclined: 2,
    onlineParties: 52,
    onlinePlaces: 128,
    manualParties: 19,
    manualPlaces: 42,
    notRespondedSourceParties: 5,
    notRespondedSourcePlaces: 10,
    pendingChangeRequests: 0,
    pendingExtraPlaces: 0,
  },
  checkInAndArrival: {
    officialCheckInsTotal: 156,
    invitedPrimary: 130,
    invitedCompanion: 14,
    walkIn: 12,
    counterVerified: 6,
    unassignedSlotCheckIns: 3,
    methodNormal: 150,
    methodCounterVerified: 6,
    convertedOfficialArrivalsExcluded: 5,
    exceptionEntryRecords: 2,
    exceptionEntryPeople: 4,
    waitingRecords: 0,
    waitingPeople: 0,
    notAdmittedRecords: 1,
    notAdmittedPeople: 2,
  },
  seatingAndCapacity: {
    configuredTables: 20,
    configuredSeats: 200,
    allocatedSeats: 168,
    unallocatedSeats: 32,
    checkedInWithAssignedSeat: 138,
    checkedInWithoutSeat: 18,
    gapCapacityVsAllocated: 32,
    gapAllocatedVsActualEntered: 8,
    tables: [],
  },
  guestGroups: [],
  giftSummary: {
    receptionTransactions: 68,
    cashAndTransferCount: 64,
    physicalItemCount: 4,
    confirmedAmountVnd: 112500000,
    pendingReconciliationCount: 5,
    pendingAmountVnd: 8000000,
    weddingLevelUnmatchedCount: 2,
    weddingLevelUnmatchedAmountVnd: 3500000,
  },
};

test("receptionSchema accepts FINALIZED status and finalization metadata", () => {
  const parsed = receptionSchema.parse({
    id: receptionId,
    weddingId,
    name: "Tiệc nhà trai",
    status: "FINALIZED",
    startsAt: "2026-12-06T04:00:00Z",
    endsAt: "2026-12-06T07:30:00Z",
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "White Palace",
    venueAddress: null,
    rsvpDeadline: null,
    maxCapacity: 200,
    version: 3,
    finalizedAt: "2026-12-06T09:15:00Z",
    finalizedBy: actorId,
    finalizedByName: "Nguyễn Minh Tuấn",
  });
  assert.equal(parsed.status, "FINALIZED");
  assert.equal(parsed.finalizedByName, "Nguyễn Minh Tuấn");
});

test("finalization API helpers call expected endpoints and validate payloads", async () => {
  const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
  const api = {
    request: async (path: string, options?: { method?: string; body?: unknown }) => {
      calls.push({ path, method: options?.method, body: options?.body });
      if (path.endsWith("/finalization-preview")) {
        return {
          receptionId,
          name: "Tiệc nhà trai",
          version: 2,
          pendingRsvpChangeRequests: 1,
          pendingRsvpExtraPlaces: 2,
          pendingArrivalRecords: 1,
          pendingArrivalPeople: 3,
          pendingInvitationJobs: 0,
        };
      }
      if (path.endsWith("/finalize")) {
        return {
          id: receptionId,
          weddingId,
          name: "Tiệc nhà trai",
          status: "FINALIZED",
          startsAt: null,
          endsAt: null,
          timezone: "Asia/Ho_Chi_Minh",
          venueName: null,
          venueAddress: null,
          rsvpDeadline: null,
          maxCapacity: 200,
          version: 3,
          finalizedAt: "2026-12-06T09:15:00Z",
          finalizedBy: actorId,
          finalizedByName: "Nguyễn Minh Tuấn",
        };
      }
      return summaryFixture;
    },
  } as unknown as ApiClient;

  const preview = await getFinalizationPreview(api, weddingId, receptionId);
  assert.equal(preview.pendingRsvpChangeRequests, 1);

  const finalized = await finalizeReception(api, weddingId, receptionId, 2);
  assert.equal(finalized.status, "FINALIZED");

  const summary = await getPostReceptionSummary(api, weddingId, receptionId);
  assert.equal(postReceptionSummarySchema.parse(summary).overview.actualEnteredTotal, 160);
  assert.deepEqual(receptionKeys.summary(weddingId, receptionId), [
    "receptions",
    weddingId,
    receptionId,
    "summary",
  ]);
  assert.equal(calls.length, 3);
  assert.equal(calls[1]?.method, "POST");
  assert.deepEqual(calls[1]?.body, { expectedVersion: 2 });
});

function renderSummary(giftSummary: typeof summaryFixture.giftSummary | null) {
  const runtime = createRuntime();
  runtime.queryClient.setQueryData(
    receptionKeys.summary(weddingId, receptionId),
    postReceptionSummarySchema.parse({ ...summaryFixture, giftSummary }),
  );
  const noExport = async () => new Blob();
  const html = renderToStaticMarkup(
    createElement(
      RuntimeContext.Provider,
      { value: runtime },
      createElement(
        QueryClientProvider,
        { client: runtime.queryClient },
        createElement(PostReceptionDashboard, {
          weddingId,
          receptionId,
          exportCheckInsExcel: noExport,
          exportGiftsExcel: noExport,
        }),
      ),
    ),
  );
  runtime.queryClient.clear(); // its cache timer would keep the test process alive
  return html;
}

test("the summary shows the gift tab and export only when the API sends gift figures", () => {
  const owner = renderSummary(summaryFixture.giftSummary);
  assert.match(owner, />Quà mừng</);
  assert.match(owner, /Xuất quà mừng/);

  const deskStaff = renderSummary(null);
  assert.doesNotMatch(deskStaff, /quà mừng/i);
  assert.match(deskStaff, /Xuất check-in/);
  assert.match(deskStaff, />Bàn tiệc</);
});

test("the summary says how many walk-ins came in, in plain words", () => {
  const html = renderSummary(null).replace(/<!-- -->/g, "");
  const { walkIn, arrivalOnlyPeople = 0 } = summaryFixture.checkInAndArrival as {
    walkIn: number;
    arrivalOnlyPeople?: number;
  };
  assert.match(html, new RegExp(`Gồm ${walkIn + arrivalOnlyPeople} khách vãng lai`));
  assert.doesNotMatch(html, /Walk-in|Maybe|Tổng kết tiệc/);
});
