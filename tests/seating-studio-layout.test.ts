import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import type { WeddingAccess } from "@/core/auth/auth.types";
import { createRuntime, RuntimeContext } from "@/core/config/runtime";
import { PlanningSeating } from "@/features/guests/components/planning-seating";
import {
  seatingBaselineKey,
  seatingComparisonKey,
  seatingKey,
  seatingPublicationKey,
  type SeatingPlan,
} from "@/features/guests/api/planning-seating.api";
import { SeatingInsights } from "@/features/guests/components/seating-insights";
import { createI18nInstance } from "@/i18n/client";
import { LanguageProvider } from "@/i18n/language-context";
import { WeddingAccessContext } from "@/shared/components/permission-guard";
import { ReceptionScopeContext } from "@/shared/layout/reception-scope-context";
import { WorkspaceContextProvider } from "@/shared/layout/workspace-context";

const WEDDING_ID = "c0861487-8158-443b-b6e8-9f70a7809951";
const RECEPTION_ID = "c0861487-8158-443b-b6e8-9f70a7809952";

function samplePlan(withBaseline = true): SeatingPlan {
  return {
    weddingId: WEDDING_ID,
    version: 3,
    brideTablesPerRow: 2,
    groomTablesPerRow: 2,
    tables: [
      {
        id: "t-1",
        name: "Bàn 1",
        capacity: 10,
        side: "GROOM",
        tableType: "MAIN",
        tableNumber: 1,
        section: null,
        row: 1,
        column: 1,
        shape: "round",
        x: 200,
        y: 200,
        rotation: 0,
      },
    ],
    guests: [
      {
        id: "g-1",
        recipientName: "Nguyễn Văn An",
        honorific: "Bác",
        side: "GROOM",
        group: { id: "FAMILY", name: "Gia đình" },
        guestCount: 2,
        phone: null,
        email: null,
        note: null,
        version: 1,
        invitationSent: false,
      },
    ],
    places: [
      {
        id: "p-1",
        receptionInvitationId: "g-1",
        position: 1,
        person: {
          id: "per-1",
          fullName: "Nguyễn Văn An",
          attendanceStatus: "ATTENDING",
          dietaryNote: null,
          isGuest: true,
        },
        isDeclined: false,
        isCheckedIn: false,
      },
      {
        id: "p-2",
        receptionInvitationId: "g-1",
        position: 2,
        person: null,
        isDeclined: true,
        isCheckedIn: false,
      },
    ],
    assignments: [
      { id: "a-1", tableId: "t-1", guestId: "p-1", seatNumber: 1 },
      { id: "a-2", tableId: "t-1", guestId: "p-2", seatNumber: 2 },
    ],
    baseline: withBaseline
      ? {
          capturedAt: "2026-12-20T08:00:00Z",
          trigger: "MANUAL",
          sourcePlanVersion: 1,
        }
      : null,
  } as unknown as SeatingPlan;
}

function renderStudio(options: {
  initialLens?: "official" | "baseline" | "comparison";
  withBaseline?: boolean;
  permissions?: WeddingAccess["permissions"];
  isOwner?: boolean;
}) {
  const runtime = createRuntime();
  const plan = samplePlan(options.withBaseline ?? true);
  runtime.queryClient.setQueryData(seatingKey(WEDDING_ID, RECEPTION_ID), plan);
  runtime.queryClient.setQueryData(seatingPublicationKey(WEDDING_ID, RECEPTION_ID), {
    published: true,
  });
  runtime.queryClient.setQueryData(seatingBaselineKey(WEDDING_ID, RECEPTION_ID), {
    weddingId: WEDDING_ID,
    meta: {
      capturedAt: "2026-12-20T08:00:00Z",
      trigger: "MANUAL",
      sourcePlanVersion: 1,
    },
    snapshot: {
      brideTablesPerRow: 2,
      groomTablesPerRow: 2,
      canvasLayout: null,
      tables: plan.tables,
      assignments: [],
    },
  });
  runtime.queryClient.setQueryData(seatingComparisonKey(WEDDING_ID, RECEPTION_ID), {
    weddingId: WEDDING_ID,
    baseline: {
      capturedAt: "2026-12-20T08:00:00Z",
      trigger: "MANUAL",
      sourcePlanVersion: 1,
    },
    officialVersion: 3,
    summary: {
      totalGuests: 1,
      unchangedCount: 1,
      movedTableCount: 0,
      movedSeatSameTableCount: 0,
      addedToOfficialCount: 0,
      removedFromOfficialCount: 0,
      walkInCount: 0,
      adherenceRate: 100,
    },
    guests: [],
    tables: [],
  });

  try {
    return renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n: createI18nInstance("vi") },
        createElement(
          LanguageProvider,
          { language: "vi", setLanguage: () => undefined },
          createElement(
            RuntimeContext.Provider,
            { value: runtime },
            createElement(
              QueryClientProvider,
              { client: runtime.queryClient },
              createElement(
                WeddingAccessContext.Provider,
                {
                  value: {
                    weddingId: WEDDING_ID,
                    isOwner: options.isOwner ?? true,
                    permissions: options.permissions ?? [
                      "SEATING_VIEW",
                      "SEATING_EDIT",
                      "RSVP_VIEW",
                    ],
                  },
                },
                createElement(
                  ReceptionScopeContext.Provider,
                  {
                    value: {
                      weddingId: WEDDING_ID,
                      receptionId: RECEPTION_ID,
                      name: "Lễ Thành Hôn",
                      startsAt: "2027-01-08T04:30:00Z",
                      timezone: "Asia/Ho_Chi_Minh",
                      venueName: "Mộc Garden Wedding Hall",
                    },
                  },
                  createElement(
                    WorkspaceContextProvider,
                    null,
                    createElement(PlanningSeating, {
                      weddingId: WEDDING_ID,
                      receptionId: RECEPTION_ID,
                      initialLens: options.initialLens ?? "official",
                      secondaryTools: createElement("div", null, "Demo RSVP Tool"),
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  } finally {
    runtime.queryClient.clear();
  }
}

test("PlanningSeating official mode places Publish and More Tools in header and View toggle in canvas toolbar", () => {
  const html = renderStudio({ initialLens: "official" });

  assert.match(html, /data-testid="seating-studio-header"/);
  assert.match(html, /data-testid="seating-publish-button"/);
  assert.match(html, /data-testid="seating-more-tools-button"/);
  assert.match(html, /data-testid="seating-more-tools-menu"/);
  assert.match(html, /Ưu tiên xếp bàn/);
  assert.match(html, /Thống kê theo bàn/);
  assert.match(html, /Demo RSVP Tool/);

  assert.match(html, /data-testid="seating-guest-sidebar"/);
  assert.match(html, /data-testid="seating-canvas-toolbar"/);
  assert.doesNotMatch(html, /botanical-flower\.webp/);
  assert.doesNotMatch(html, /Sơ đồ dự kiến \(Gợi ý\)/);
});

test("PlanningSeating comparison and baseline modes hide edit canvas toolbar and guest sidebar for full-width map", () => {
  const comparisonHtml = renderStudio({ initialLens: "comparison" });
  assert.match(comparisonHtml, /data-testid="seating-studio-header"/);
  assert.doesNotMatch(comparisonHtml, /data-testid="seating-canvas-toolbar"/);
  assert.doesNotMatch(comparisonHtml, /data-testid="seating-guest-sidebar"/);

  const baselineHtml = renderStudio({ initialLens: "baseline" });
  assert.match(baselineHtml, /data-testid="seating-studio-header"/);
  assert.doesNotMatch(baselineHtml, /data-testid="seating-canvas-toolbar"/);
  assert.doesNotMatch(baselineHtml, /data-testid="seating-guest-sidebar"/);
});

test("PlanningSeating read-only viewer omits edit controls and SeatingInsights removes legacy term", () => {
  const readOnlyHtml = renderStudio({
    initialLens: "official",
    withBaseline: false,
    isOwner: false,
    permissions: ["SEATING_VIEW"],
  });
  assert.doesNotMatch(readOnlyHtml, /Chốt mốc dự kiến/);
  assert.doesNotMatch(readOnlyHtml, /Thêm đối tượng/);

  const insightsHtml = renderToStaticMarkup(
    createElement(SeatingInsights, {
      plan: samplePlan(false),
      kind: "attention",
      onLocate: () => undefined,
    }),
  );
  assert.match(insightsHtml, /1 chỗ dự phòng chưa đặt tên/);
  assert.doesNotMatch(insightsHtml, /suất/i);
});
