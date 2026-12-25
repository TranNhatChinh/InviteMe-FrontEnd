import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { createRuntime, RuntimeContext } from "@/core/config/runtime";
import { createI18nInstance } from "@/i18n/client";
import type { Language } from "@/i18n/config";
import { LanguageProvider } from "@/i18n/language-context";
import { WorkspaceContextProvider } from "@/shared/layout/workspace-context";
import { HostDashboard } from "@/features/weddings/components/host-dashboard";
import { buildDashboardHubPlan } from "@/features/weddings/lib/dashboard-hub";
import type { WeddingWorkspaceResolution } from "@/features/weddings/api/wedding.api";

const fakeRouter = {
  bfcacheId: "test-bfcache",
  back() {},
  forward() {},
  refresh() {},
  push() {},
  replace() {},
  prefetch() {},
};

function renderDashboard({
  workspace,
  language = "vi",
  receptions = [],
}: {
  workspace: WeddingWorkspaceResolution;
  language?: Language;
  receptions?: unknown[];
}) {
  const runtime = createRuntime();
  const i18n = createI18nInstance(language);
  const accountKey = "user-1";
  const weddingId = workspace.primaryWedding?.id;

  runtime.queryClient.setQueryData(["wedding-workspace", accountKey, "", false, 0], workspace);
  if (weddingId) {
    runtime.queryClient.setQueryData(["dashboard-receptions", weddingId, 0], receptions);
  }

  try {
    return renderToStaticMarkup(
      createElement(
        AppRouterContext.Provider,
        { value: fakeRouter as never },
        createElement(
          I18nextProvider,
          { i18n },
          createElement(
            LanguageProvider as ComponentType<{
              language: Language;
              setLanguage: (next: Language) => void;
              children?: ReactNode;
            }>,
            { language, setLanguage: () => {} },
            createElement(
              RuntimeContext.Provider,
              { value: runtime },
              createElement(
                QueryClientProvider,
                { client: runtime.queryClient },
                createElement(
                  WorkspaceContextProvider,
                  null,
                  createElement(HostDashboard, {
                    user: { id: accountKey, displayName: "Minh & Hoa", email: "minh@example.com" },
                    GuestCount: ({ count }) => createElement("span", null, String(count)),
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

test("buildDashboardHubPlan directs owner without receptions to overview hub and highlights creating first reception", () => {
  const plan = buildDashboardHubPlan({
    weddingId: "w-1",
    isOwner: true,
    activeReceptionCount: 0,
    receptionBasePath: null,
  });

  assert.equal(plan.hubHref, "/weddings/w-1/overview");
  assert.equal(plan.createReceptionHref, "/weddings/w-1/receptions?create=1");
  assert.equal(plan.planHref, "/weddings/w-1/plan");
  assert.deepEqual(plan.primarySteps, [
    { id: "website", href: "/weddings/w-1/website" },
    { id: "invitations", href: "/weddings/w-1/invitations" },
    {
      id: "receptions",
      href: "/weddings/w-1/receptions?create=1",
      highlightFirstReception: true,
    },
  ]);
  assert.equal(plan.quickModules.find((m) => m.id === "guests")?.href, "/weddings/w-1/guests");
  assert.equal(plan.quickModules.find((m) => m.id === "gifts")?.href, "/weddings/w-1/gifts");
  assert.equal(plan.quickModules.find((m) => m.id === "settings")?.href, "/weddings/w-1/settings");
});

test("buildDashboardHubPlan scopes reception shortcuts when an active reception is selected", () => {
  const plan = buildDashboardHubPlan({
    weddingId: "w 1",
    isOwner: true,
    activeReceptionCount: 2,
    receptionBasePath: "/weddings/w%201/receptions/rec-1",
  });

  assert.equal(plan.hubHref, "/weddings/w%201/overview");
  assert.equal(
    plan.primarySteps.find((step) => step.id === "receptions")?.href,
    "/weddings/w%201/receptions",
  );
  assert.equal(
    plan.primarySteps.find((step) => step.id === "receptions")?.highlightFirstReception,
    false,
  );
  assert.equal(
    plan.quickModules.find((m) => m.id === "seating")?.href,
    "/weddings/w%201/receptions/rec-1/seating",
  );
  assert.equal(
    plan.quickModules.find((m) => m.id === "checkin")?.href,
    "/weddings/w%201/receptions/rec-1/check-in",
  );
  assert.equal(plan.quickModules.find((m) => m.id === "gifts")?.href, "/weddings/w%201/gifts");
});

test("buildDashboardHubPlan routes co-hosts to assigned receptions and hides owner-only setup steps", () => {
  const plan = buildDashboardHubPlan({
    weddingId: "w-2",
    isOwner: false,
    activeReceptionCount: 1,
    receptionBasePath: "/weddings/w-2/receptions/r-9",
  });

  assert.equal(plan.hubHref, "/weddings/w-2/receptions");
  assert.deepEqual(plan.primarySteps, []);
  assert.deepEqual(
    plan.quickModules.map((m) => m.id),
    ["receptions", "guests", "checkin", "giftDesk"],
  );
  assert.equal(
    plan.quickModules.find((m) => m.id === "giftDesk")?.href,
    "/weddings/w-2/receptions/r-9/gift-desk",
  );
});

test("HostDashboard renders prominent primary management hub CTA, full hub shortcuts, and removes internal A+ label", () => {
  const weddingId = "11111111-1111-4111-8111-111111111111";
  const ownerWedding = {
    id: weddingId,
    title: "Lễ cưới Minh & Hoa",
    slug: "minh-hoa",
    weddingDate: null,
    isOwner: true,
    activePlanName: "Free",
    setupCompleted: true,
    participantCount: 12,
    maxCapacity: 200,
    version: 1,
  };
  const ownerWorkspace: WeddingWorkspaceResolution = {
    created: false,
    requiresSelection: false,
    primaryWedding: ownerWedding,
    workspaces: [ownerWedding],
  };

  const viHtml = renderDashboard({ workspace: ownerWorkspace, language: "vi" });
  assert.match(viHtml, /data-dashboard-primary-hub-cta/);
  assert.match(viHtml, /href="\/weddings\/11111111-1111-4111-8111-111111111111\/overview"/);
  assert.match(viHtml, /Vào trung tâm quản trị/);
  assert.match(viHtml, /Đi nhanh vào Trung tâm quản trị/);
  assert.match(viHtml, /Sơ đồ chỗ ngồi/);
  assert.match(viHtml, /Quà mừng &amp; lời chúc/);
  assert.doesNotMatch(viHtml, /Không gian cưới A\+/);

  const enHtml = renderDashboard({ workspace: ownerWorkspace, language: "en" });
  assert.match(enHtml, /Open management hub/);
  assert.match(enHtml, /Jump into the Management Hub/);
});

test("HostDashboard renders co-host workspace entry and hides owner-only website and settings links", () => {
  const weddingId = "22222222-2222-4222-8222-222222222222";
  const coHostWedding = {
    id: weddingId,
    title: "Tiệc nhà trai Tuấn & Vy",
    slug: "tuan-vy",
    weddingDate: null,
    isOwner: false,
    activePlanName: "Free",
    setupCompleted: true,
    participantCount: 5,
    maxCapacity: 100,
    version: 1,
  };
  const coHostWorkspace: WeddingWorkspaceResolution = {
    created: false,
    requiresSelection: false,
    primaryWedding: coHostWedding,
    workspaces: [coHostWedding],
  };

  const html = renderDashboard({ workspace: coHostWorkspace, language: "vi" });
  assert.match(html, /href="\/weddings\/22222222-2222-4222-8222-222222222222\/receptions"/);
  assert.match(html, /Mở không gian được mời/);
  assert.match(html, /Quầy ghi quà/);
  assert.doesNotMatch(html, /Cài đặt đám cưới/);
});
