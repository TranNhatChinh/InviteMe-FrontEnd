import assert from "node:assert/strict";
import Module from "node:module";
import test, { before } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { I18nextProvider } from "react-i18next";
import type { WeddingAccess } from "@/core/auth/auth.types";
import { createRuntime, RuntimeContext } from "@/core/config/runtime";
import type { ReceptionToolOverview as ReceptionToolOverviewComponent } from "@/app/_components/reception-tool-workspace";
import { createI18nInstance } from "@/i18n/client";
import { LanguageProvider } from "@/i18n/language-context";
import { receptionKeys } from "@/shared/api/receptions";
import { WeddingAccessContext } from "@/shared/components/permission-guard";

const WEDDING_ID = "c0861487-8158-443b-b6e8-9f70a7809951";
const REC_BRIDE = "c0861487-8158-443b-b6e8-9f70a7809952";
const REC_MAIN = "c0861487-8158-443b-b6e8-9f70a7809953";

let ReceptionToolOverview: typeof ReceptionToolOverviewComponent;

before(async () => {
  (
    Module as unknown as {
      _extensions: Record<string, (mod: { exports: unknown }) => void>;
    }
  )._extensions[".css"] = (mod) => {
    mod.exports = {};
  };
  ({ ReceptionToolOverview } = await import("../src/app/_components/reception-tool-workspace"));
});

const stubRouter = {
  back: () => undefined,
  forward: () => undefined,
  refresh: () => undefined,
  push: () => undefined,
  replace: () => undefined,
  prefetch: () => undefined,
} as never;

function renderOverview(options?: {
  language?: "vi" | "en";
  access?: WeddingAccess;
  withReceptions?: boolean;
}) {
  const runtime = createRuntime();
  const language = options?.language ?? "vi";
  const receptions =
    options?.withReceptions === false
      ? []
      : [
          {
            id: REC_BRIDE,
            weddingId: WEDDING_ID,
            name: "Tiệc nhà gái",
            status: "ACTIVE",
            startsAt: "2026-12-31T11:00:00Z",
            endsAt: null,
            timezone: "Asia/Ho_Chi_Minh",
            venueName: "Mộc Garden Wedding Hall 3",
            venueAddress: null,
            rsvpDeadline: null,
            maxCapacity: 100,
            version: 1,
          },
          {
            id: REC_MAIN,
            weddingId: WEDDING_ID,
            name: "Lễ Thành Hôn",
            status: "ACTIVE",
            startsAt: "2027-01-08T04:30:00Z",
            endsAt: null,
            timezone: "Asia/Ho_Chi_Minh",
            venueName: "Mộc Garden Wedding Hall",
            venueAddress: null,
            rsvpDeadline: null,
            maxCapacity: 150,
            version: 1,
          },
        ];

  runtime.queryClient.setQueryData(receptionKeys.list(WEDDING_ID), receptions);
  runtime.queryClient.setQueryData(
    ["reception-tool-summary", WEDDING_ID, REC_BRIDE, "seating", 0],
    {
      counts: [
        { label: "tables", value: 8 },
        { label: "seatsAssigned", value: 76 },
        { label: "seatsUnassigned", value: 0 },
      ],
      seatingPublished: true,
      seatingAssigned: 76,
      seatingTotal: 76,
      seatingHasBaseline: true,
    },
  );
  runtime.queryClient.setQueryData(["reception-tool-summary", WEDDING_ID, REC_MAIN, "seating", 0], {
    counts: [
      { label: "tables", value: 11 },
      { label: "seatsAssigned", value: 101 },
      { label: "seatsUnassigned", value: 3 },
    ],
    seatingPublished: false,
    seatingAssigned: 101,
    seatingTotal: 104,
    seatingHasBaseline: false,
  });

  try {
    return renderToStaticMarkup(
      createElement(
        AppRouterContext.Provider,
        { value: stubRouter },
        createElement(
          I18nextProvider,
          { i18n: createI18nInstance(language) },
          createElement(
            LanguageProvider,
            { language, setLanguage: () => undefined },
            createElement(
              RuntimeContext.Provider,
              { value: runtime },
              createElement(
                QueryClientProvider,
                { client: runtime.queryClient },
                createElement(
                  WeddingAccessContext.Provider,
                  {
                    value: options?.access ?? {
                      weddingId: WEDDING_ID,
                      isOwner: true,
                      permissions: ["SEATING_VIEW", "SEATING_EDIT"],
                    },
                  },
                  createElement(ReceptionToolOverview, {
                    weddingId: WEDDING_ID,
                    tool: "seating",
                    view: "floor",
                    legacy: createElement("div", null, "legacy"),
                  }),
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

test("ReceptionToolOverview for seating renders visibility badges, progress bars, unassigned highlight, and zero legacy term", () => {
  const html = renderOverview();

  assert.match(html, /Tiệc nhà gái/);
  assert.match(html, /Lễ Thành Hôn/);
  assert.match(html, /Khách xem được/);
  assert.match(html, /Đang ẩn/);
  assert.match(html, /100%/);
  assert.match(html, /97%/);
  assert.match(html, /101\/104 khách/);
  assert.match(html, /Đã chốt mốc/);
  assert.match(html, /Đã xếp chỗ/);
  assert.match(html, /Chưa xếp/);
  assert.match(html, /Mở sơ đồ bàn/);
  assert.match(html, /text-amber-700/);
  assert.doesNotMatch(html, /suất/i);
});

test("ReceptionToolOverview for seating renders English labels cleanly and enforces empty-access guard", () => {
  const enHtml = renderOverview({ language: "en" });
  assert.match(enHtml, /Visible to guests/);
  assert.match(enHtml, /Hidden/);
  assert.match(enHtml, /Seating progress/);
  assert.match(enHtml, /Baseline saved/);
  assert.match(enHtml, /Open seating plan/);
  assert.doesNotMatch(enHtml, /receptionTools\.[a-zA-Z]+/);

  const noAccessHtml = renderOverview({
    access: { weddingId: WEDDING_ID, isOwner: false, permissions: [] },
  });
  assert.match(noAccessHtml, /Chưa có tiệc phù hợp với quyền của bạn/);
  assert.doesNotMatch(noAccessHtml, /reception-tool-card-/);
});
