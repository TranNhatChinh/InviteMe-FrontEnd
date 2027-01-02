import assert from "node:assert/strict";
import Module from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import type { WeddingAccess } from "@/core/auth/auth.types";
import { createRuntime, RuntimeContext } from "@/core/config/runtime";
import {
  parseTemplateChannelFilter,
  parseWeddingTemplateTab,
} from "@/features/invitations/lib/template-hub";
import { receptionKeys, type Reception } from "@/shared/api/receptions";
import { createI18nInstance } from "@/i18n/client";
import { LanguageProvider } from "@/i18n/language-context";
import { WeddingAccessContext } from "@/shared/components/permission-guard";

// Stub CSS Modules before importing components that pull in transitive .module.css files.
const moduleWithExt = Module as unknown as {
  _extensions: Record<string, (m: { exports: unknown }, filename: string) => void>;
};
moduleWithExt._extensions[".css"] = (mod) => {
  mod.exports = new Proxy(
    {},
    {
      get: (_target, prop) => String(prop),
    },
  );
};

let InvitationManagement: typeof import("@/app/_components/invitation-management").InvitationManagement;
let SavedInvitation: typeof import("@/features/template-studio/components/saved-invitation").SavedInvitation;

test.before(async () => {
  const [mgmtMod, savedMod] = await Promise.all([
    import("@/app/_components/invitation-management"),
    import("@/features/template-studio/components/saved-invitation"),
  ]);
  InvitationManagement = mgmtMod.InvitationManagement;
  SavedInvitation = savedMod.SavedInvitation;
});

const WEDDING_ID = "b7dfe904-cd5a-47c3-9707-7c27532faf64";
const REC_1_ID = "b7dfe904-cd5a-47c3-9707-7c27532faf01";
const REC_2_ID = "b7dfe904-cd5a-47c3-9707-7c27532faf02";

const OWNER_ACCESS: WeddingAccess = {
  weddingId: WEDDING_ID,
  isOwner: true,
  permissions: ["WEDDING_VIEW", "WEDDING_EDIT", "GUEST_VIEW", "INVITATION_SEND"],
  scopes: [],
};

const VIEW_ONLY_ACCESS: WeddingAccess = {
  weddingId: WEDDING_ID,
  isOwner: false,
  permissions: ["WEDDING_VIEW", "INVITATION_SEND"],
  scopes: [],
};

const SAMPLE_RECEPTIONS: Reception[] = [
  {
    id: REC_1_ID,
    weddingId: WEDDING_ID,
    name: "Lễ Thành Hôn",
    status: "ACTIVE",
    startsAt: "2027-01-08T11:30:00+07:00",
    endsAt: "2027-01-08T14:30:00+07:00",
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "Mộc Garden Wedding Hall",
    venueAddress: "TP. Hồ Chí Minh",
    rsvpDeadline: null,
    maxCapacity: 150,
    readyForGuests: true,
    readyForPublish: true,
    version: 1,
  },
  {
    id: REC_2_ID,
    weddingId: WEDDING_ID,
    name: "Lễ Vu Quy",
    status: "ACTIVE",
    startsAt: "2027-01-09T17:30:00+07:00",
    endsAt: "2027-01-09T20:30:00+07:00",
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "White Palace",
    venueAddress: "TP. Hồ Chí Minh",
    rsvpDeadline: null,
    maxCapacity: 100,
    readyForGuests: true,
    readyForPublish: true,
    version: 1,
  },
];

const SAMPLE_OVERVIEW = {
  sharedVersion: 2,
  sharedStatus: "PUBLISHED" as const,
  hasUnpublishedSharedChanges: false,
  receptions: [
    {
      receptionId: REC_1_ID,
      name: "Lễ Thành Hôn",
      invitationTitle: "Lễ Thành Hôn",
      startsAt: "2027-01-08T11:30:00+07:00",
      venueName: "Mộc Garden Wedding Hall",
      designMode: "SHARED" as const,
      effectivePublished: true,
      hasSavedCustomDraft: false,
      pinnedSharedVersion: 2,
      latestSharedVersion: 2,
      readyForPublish: true,
    },
    {
      receptionId: REC_2_ID,
      name: "Lễ Vu Quy",
      invitationTitle: "Lễ Vu Quy",
      startsAt: "2027-01-09T17:30:00+07:00",
      venueName: "White Palace",
      designMode: "CUSTOM" as const,
      effectivePublished: false,
      hasSavedCustomDraft: true,
      pinnedSharedVersion: null,
      latestSharedVersion: 2,
      readyForPublish: true,
    },
  ],
};

const EMPTY_DESIGN = {
  music: null,
  version: 0,
  document: null,
  sharedDocument: null,
  status: "DRAFT" as const,
  hasUnpublishedChanges: false,
  wordingVersion: 0,
  warnings: [],
  effectivePublished: false,
  designMode: "SHARED" as const,
  pinnedSharedVersion: null,
  latestSharedVersion: 0,
  hasSavedCustomDraft: false,
  bindingContext: null,
};

function renderHub({
  language = "vi",
  access = OWNER_ACCESS,
  design = EMPTY_DESIGN,
  overview = SAMPLE_OVERVIEW,
  receptions = SAMPLE_RECEPTIONS,
}: {
  language?: "vi" | "en";
  access?: WeddingAccess;
  design?: Record<string, unknown>;
  overview?: typeof SAMPLE_OVERVIEW;
  receptions?: Reception[];
} = {}) {
  const runtime = createRuntime();
  runtime.queryClient.setQueryData(["invitation-design", WEDDING_ID], design);
  runtime.queryClient.setQueryData(["invitation-design-overview", WEDDING_ID], overview);
  runtime.queryClient.setQueryData(receptionKeys.list(WEDDING_ID), receptions);

  const i18n = createI18nInstance(language);
  try {
    return renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          LanguageProvider,
          { language, setLanguage: () => {} },
          createElement(
            RuntimeContext.Provider,
            { value: runtime },
            createElement(
              QueryClientProvider,
              { client: runtime.queryClient },
              createElement(
                WeddingAccessContext.Provider,
                { value: access },
                createElement(InvitationManagement, { weddingId: WEDDING_ID }),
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

test("parseWeddingTemplateTab normalizes URL channels into clean 2-tab workspace (online default, print explicit)", () => {
  assert.equal(parseWeddingTemplateTab(null), "online");
  assert.equal(parseWeddingTemplateTab(""), "online");
  assert.equal(parseWeddingTemplateTab("all"), "online");
  assert.equal(parseWeddingTemplateTab("online"), "online");
  assert.equal(parseWeddingTemplateTab("print"), "print");
  // Keep parseTemplateChannelFilter backward compatible
  assert.equal(parseTemplateChannelFilter("print"), "print");
  assert.equal(parseTemplateChannelFilter("online"), "online");
});

test("wedding invitations hub defaults to clean Luxury White Online tab without sky/amber gradients or 'all' wall", () => {
  const html = renderHub({ language: "vi" });

  // Exactly 1 H1 inside the hub
  const h1Matches = html.match(/<h1[\s>]/g) ?? [];
  assert.equal(h1Matches.length, 1, `Expected 1 <h1>, found ${h1Matches.length}`);

  // Clean 2-tab switcher (online + print, no 'all' filter)
  assert.match(html, /data-testid="template-channel-filter-online"/);
  assert.match(html, /data-testid="template-channel-filter-print"/);
  assert.doesNotMatch(html, /data-testid="template-channel-filter-all"/);

  // Default tab shows Online section only (Print section not stacked below)
  assert.match(html, /data-testid="wedding-online-cards-section"/);
  assert.doesNotMatch(html, /data-testid="wedding-print-cards-section"/);

  // No loud sky/amber gradient containers
  assert.doesNotMatch(html, /from-sky-50|from-amber-50|border-sky-200|border-amber-200/);

  // Reception online cards show mode & quick send link
  assert.match(html, /Lễ Thành Hôn/);
  assert.match(html, /Lễ Vu Quy/);
  assert.match(html, /Gửi thiệp online/);
});

test("wedding invitations hub and SavedInvitation render completely in English without hardcoded Vietnamese", () => {
  const html = renderHub({ language: "en" });

  assert.doesNotMatch(html, /Mẫu thiệp chung/);
  assert.doesNotMatch(html, /Chưa có mẫu thiệp chung/);
  assert.doesNotMatch(html, /Thiết kế riêng/);
  assert.doesNotMatch(html, /Gửi thiệp online/);
  assert.doesNotMatch(html, /Dùng lại mẫu chung/);

  assert.match(html, /Invitation templates/);
  assert.match(html, /Online cards/);
  assert.match(html, /Paper cards/);
  assert.match(html, /Send online/);
  assert.match(html, /Custom design/);
});

test("SavedInvitation hides edit/start actions for users without WEDDING_EDIT permission", () => {
  const runtime = createRuntime();
  runtime.queryClient.setQueryData(["invitation-design", WEDDING_ID], EMPTY_DESIGN);
  const i18n = createI18nInstance("vi");
  try {
    const html = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          LanguageProvider,
          { language: "vi", setLanguage: () => {} },
          createElement(
            RuntimeContext.Provider,
            { value: runtime },
            createElement(
              QueryClientProvider,
              { client: runtime.queryClient },
              createElement(
                WeddingAccessContext.Provider,
                { value: VIEW_ONLY_ACCESS },
                createElement(SavedInvitation, { weddingId: WEDDING_ID, plain: true }),
              ),
            ),
          ),
        ),
      ),
    );
    assert.doesNotMatch(html, /Bắt đầu thiết kế/);
    assert.match(html, /Chưa có mẫu thiệp chung/);
  } finally {
    runtime.queryClient.clear();
  }
});
