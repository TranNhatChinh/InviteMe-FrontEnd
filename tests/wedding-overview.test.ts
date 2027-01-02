import assert from "node:assert/strict";
import Module from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import type { WeddingAccess } from "@/core/auth/auth.types";
import { createRuntime, RuntimeContext } from "@/core/config/runtime";
import { weddingKeys } from "@/features/weddings/api/wedding.keys";
import {
  receptionKeys,
  type Reception,
  type ReceptionOperationalMetrics,
  type WeddingOperationalOverview,
} from "@/features/weddings/api/reception.api";
import type { WeddingSetup } from "@/features/weddings/schemas/wedding.schema";
import { weddingPlanDtoSchema, type WeddingPlanDto } from "@/features/plans/api/plans.api";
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

let WeddingOverview: typeof import("@/features/weddings/components/wedding-overview").WeddingOverview;
let OverviewAccessRestricted: typeof import("@/features/weddings/components/wedding-overview").OverviewAccessRestricted;
let resolveReceptionCapacityState: typeof import("@/features/weddings/components/wedding-overview").resolveReceptionCapacityState;
let calculateCapacityPercent: typeof import("@/features/weddings/components/wedding-overview").calculateCapacityPercent;

test.before(async () => {
  const mod = await import("@/features/weddings/components/wedding-overview");
  WeddingOverview = mod.WeddingOverview;
  OverviewAccessRestricted = mod.OverviewAccessRestricted;
  resolveReceptionCapacityState = mod.resolveReceptionCapacityState;
  calculateCapacityPercent = mod.calculateCapacityPercent;
});

const WEDDING_ID = "1c96a5bb-3797-4357-ab7f-4731d1ba2fe5";
const REC_READY_ID = "2c96a5bb-3797-4357-ab7f-4731d1ba2f01";
const REC_FULL_ID = "2c96a5bb-3797-4357-ab7f-4731d1ba2f02";
const REC_OVER_ID = "2c96a5bb-3797-4357-ab7f-4731d1ba2f03";
const REC_NO_CAP_ID = "2c96a5bb-3797-4357-ab7f-4731d1ba2f04";
const REC_FINAL_ID = "2c96a5bb-3797-4357-ab7f-4731d1ba2f05";

const OWNER_ACCESS: WeddingAccess = {
  weddingId: WEDDING_ID,
  isOwner: true,
  permissions: [
    "WEDDING_VIEW",
    "WEDDING_EDIT",
    "GUEST_VIEW",
    "GUEST_EDIT",
    "INVITATION_SEND",
    "RSVP_VIEW",
    "SEATING_VIEW",
    "SEATING_EDIT",
    "CHECKIN_MANAGE",
  ],
  scopes: [],
};

const COHOST_ACCESS: WeddingAccess = {
  weddingId: WEDDING_ID,
  isOwner: false,
  permissions: ["WEDDING_VIEW", "GUEST_VIEW", "CHECKIN_MANAGE"],
  scopes: [],
};

const SAMPLE_WEDDING: WeddingSetup = {
  id: WEDDING_ID,
  name: "Lễ cưới Minh & Lan",
  slug: "minh-lan-2027",
  eventDateTime: "2027-01-03T11:30:00+07:00",
  timeZoneId: "Asia/Ho_Chi_Minh",
  venueName: "The Reverie Saigon",
  venueAddress: "22-36 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh",
  capacity: 200,
  rsvpDeadline: "2026-12-25T23:59:00+07:00",
  coverImageUrl: "https://cdn.example.com/covers/minh-lan.jpg",
  status: "PUBLISHED",
  version: 1,
  createdAt: "2026-10-01T00:00:00+07:00",
  updatedAt: "2026-12-01T00:00:00+07:00",
};

function makeReception(overrides: Partial<Reception> & { id: string; name: string }): Reception {
  return {
    weddingId: WEDDING_ID,
    status: "ACTIVE",
    startsAt: "2027-01-03T11:30:00+07:00",
    endsAt: "2027-01-03T14:30:00+07:00",
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "The Reverie Saigon — Grand Ballroom",
    venueAddress: "22-36 Nguyễn Huệ, Quận 1",
    rsvpDeadline: "2026-12-25T23:59:00+07:00",
    maxCapacity: 200,
    readyForGuests: true,
    readyForPublish: true,
    version: 1,
    ...overrides,
  };
}

function makeMetrics(
  overrides: Partial<ReceptionOperationalMetrics> & { receptionId: string; name: string },
): ReceptionOperationalMetrics {
  return {
    invitationTitle: null,
    status: "ACTIVE",
    startsAt: "2027-01-03T11:30:00+07:00",
    welcomeAt: null,
    endsAt: "2027-01-03T14:30:00+07:00",
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "The Reverie Saigon — Grand Ballroom",
    venueAddress: "22-36 Nguyễn Huệ, Quận 1",
    maxCapacity: 200,
    readyForGuests: true,
    readyForPublish: true,
    canViewGuests: true,
    canViewRsvp: true,
    canViewCheckIn: true,
    invitedParties: 75,
    invitedPlaces: 103,
    namedGuests: 103,
    attendingRegistrations: 95,
    maybeRegistrations: 2,
    declinedRegistrations: 2,
    unrespondedParties: 0,
    unrespondedPlaces: 0,
    checkedInCount: 133,
    ...overrides,
  };
}

const SAMPLE_PLAN: WeddingPlanDto = weddingPlanDtoSchema.parse({
  weddingId: WEDDING_ID,
  planCode: "PRO",
  planName: "Gói Cao cấp",
  legacy: false,
  publicLinkUntil: null,
  limits: {
    guestPlaces: 500,
    receptions: 5,
  },
  usage: {
    guestPlaces: 304,
    receptions: 3,
  },
});

function renderOverview({
  language = "vi",
  access = OWNER_ACCESS,
  receptions = [
    makeReception({ id: REC_READY_ID, name: "Lễ Thành Hôn", maxCapacity: 200 }),
    makeReception({ id: REC_FULL_ID, name: "Lễ Vu Quy", maxCapacity: 100 }),
    makeReception({ id: REC_OVER_ID, name: "Tiệc Báo Hỷ", maxCapacity: 100 }),
  ],
  metrics = {
    receptions: [
      makeMetrics({
        receptionId: REC_READY_ID,
        name: "Lễ Thành Hôn",
        invitedPlaces: 103,
        maxCapacity: 200,
        readyForGuests: true,
      }),
      makeMetrics({
        receptionId: REC_FULL_ID,
        name: "Lễ Vu Quy",
        invitedPlaces: 100,
        maxCapacity: 100,
        readyForGuests: true,
      }),
      makeMetrics({
        receptionId: REC_OVER_ID,
        name: "Tiệc Báo Hỷ",
        invitedPlaces: 105,
        maxCapacity: 100,
        readyForGuests: true,
        canViewGuests: false,
      }),
      makeMetrics({
        receptionId: REC_NO_CAP_ID,
        name: "Tiệc Chưa Đặt Sức Chứa",
        invitedPlaces: 0,
        maxCapacity: null,
        readyForGuests: false,
      }),
      makeMetrics({
        receptionId: REC_FINAL_ID,
        name: "Tiệc Đã Xong",
        status: "FINALIZED",
        invitedPlaces: 80,
        maxCapacity: 100,
        readyForGuests: true,
      }),
    ],
    totalInvitedPartiesAcrossReceptions: 225,
    totalInvitedPlacesAcrossReceptions: 304,
    totalNamedRegistrationsAcrossReceptions: 304,
    totalAttendingRegistrations: 190,
    totalMaybeRegistrations: 4,
    totalDeclinedRegistrations: 6,
    totalUnrespondedParties: 73,
    totalUnrespondedPlaces: 98,
    totalCheckedInRegistrations: 230,
  },
}: {
  language?: "vi" | "en";
  access?: WeddingAccess;
  receptions?: Reception[];
  metrics?: WeddingOperationalOverview;
} = {}) {
  const runtime = createRuntime();
  runtime.queryClient.setQueryData(weddingKeys.detail(WEDDING_ID), SAMPLE_WEDDING);
  runtime.queryClient.setQueryData(receptionKeys.list(WEDDING_ID), receptions);
  runtime.queryClient.setQueryData(["dashboard-receptions", WEDDING_ID, 0], receptions);
  runtime.queryClient.setQueryData(receptionKeys.overviewMetrics(WEDDING_ID), metrics);
  runtime.queryClient.setQueryData(["overview-website-status", WEDDING_ID], {
    status: "PUBLISHED",
    hasUnpublishedChanges: false,
  });
  runtime.queryClient.setQueryData(["invitation-design-overview", WEDDING_ID], {
    status: "PUBLISHED",
    document: { version: 1 },
  });
  runtime.queryClient.setQueryData(["wedding-plan", WEDDING_ID], SAMPLE_PLAN);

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
                createElement(WeddingOverview, { weddingId: WEDDING_ID }),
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

test("reproduces capacity badge bug: 100/100 and 105/100 receptions must NOT show 'Có thể thêm khách'", () => {
  const html = renderOverview({ language: "vi" });

  const fullCardMatch = html.match(
    new RegExp(`data-overview-reception-card="${REC_FULL_ID}"[\\s\\S]*?</article>`),
  );
  assert.ok(fullCardMatch, "Expected full reception card to render");
  assert.doesNotMatch(fullCardMatch[0], /Có thể thêm khách|Sẵn sàng thêm khách/);
  assert.match(fullCardMatch[0], /Đã đủ sức chứa/);

  const overCardMatch = html.match(
    new RegExp(`data-overview-reception-card="${REC_OVER_ID}"[\\s\\S]*?</article>`),
  );
  assert.ok(overCardMatch, "Expected over-capacity reception card to render");
  assert.doesNotMatch(overCardMatch[0], /Có thể thêm khách|Sẵn sàng thêm khách/);
  assert.match(overCardMatch[0], /Vượt sức chứa/);

  const readyCardMatch = html.match(
    new RegExp(`data-overview-reception-card="${REC_READY_ID}"[\\s\\S]*?</article>`),
  );
  assert.ok(readyCardMatch, "Expected open reception card to render");
  assert.match(readyCardMatch[0], /Sẵn sàng thêm khách/);

  const noCapMatch = html.match(
    new RegExp(`data-overview-reception-card="${REC_NO_CAP_ID}"[\\s\\S]*?</article>`),
  );
  assert.ok(noCapMatch, "Expected missing-capacity card to render");
  assert.match(noCapMatch[0], /Chưa đặt sức chứa/);

  const finalMatch = html.match(
    new RegExp(`data-overview-reception-card="${REC_FINAL_ID}"[\\s\\S]*?</article>`),
  );
  assert.ok(finalMatch, "Expected finalized card to render");
  assert.match(finalMatch[0], /Đã kết thúc/);
});

test("renders full English overview with zero hardcoded Vietnamese copy and no legacy 'suất'", () => {
  const html = renderOverview({ language: "en" });

  assert.doesNotMatch(html, /suất/i);
  assert.doesNotMatch(html, /Các buổi tiệc/);
  assert.doesNotMatch(html, /Có thể thêm khách/);
  assert.doesNotMatch(html, /Mẫu thiệp chung/);
  assert.doesNotMatch(html, /Gói dịch vụ/);
  assert.doesNotMatch(html, /Tạo buổi tiệc/);
  assert.doesNotMatch(html, /Thông tin tiệc/);

  assert.match(html, /At full capacity/);
  assert.match(html, /Over capacity/);
  assert.match(html, /Open for guests/);
  assert.match(html, /Capacity not set/);
  assert.match(html, /Finalized/);
  assert.match(html, /Shared invitation template|Invitation template/i);
  assert.match(html, /Subscription plan|Service plan|Wedding plan/i);
});

test("uses clean luxury-white hero with object-cover photo, avoids duplicate create-reception CTA, and unifies 3-column shared space", () => {
  const html = renderOverview({ language: "vi" });

  assert.doesNotMatch(html, /bg-\[#fffdfa\]|bg-\[#f3ebe4\]|border-\[#e8ddd2\]/);
  assert.match(html, /object-cover/);
  assert.doesNotMatch(html, /suất/i);

  const createLinks = html.match(/\?create=1/g) ?? [];
  assert.equal(
    createLinks.length,
    1,
    `Expected 1 create-reception link, found ${createLinks.length}`,
  );

  assert.match(html, /data-overview-shared-space/);
  assert.match(html, /Website đám cưới/);
  assert.match(html, /Mẫu thiệp chung/);
  assert.match(html, /Gói dịch vụ/);

  const overCardMatch = html.match(
    new RegExp(`data-overview-reception-card="${REC_OVER_ID}"[\\s\\S]*?</article>`),
  );
  assert.ok(overCardMatch);
  assert.doesNotMatch(overCardMatch[0], /\/guests"/);
});

test("renders empty-receptions guidance cleanly when wedding has zero receptions", () => {
  const html = renderOverview({
    language: "vi",
    receptions: [],
    metrics: {
      receptions: [],
      totalInvitedPartiesAcrossReceptions: 0,
      totalInvitedPlacesAcrossReceptions: 0,
      totalNamedRegistrationsAcrossReceptions: 0,
      totalAttendingRegistrations: 0,
      totalMaybeRegistrations: 0,
      totalDeclinedRegistrations: 0,
      totalUnrespondedParties: 0,
      totalUnrespondedPlaces: 0,
      totalCheckedInRegistrations: 0,
    },
  });

  assert.match(html, /Chưa có buổi tiệc nào/);
  assert.match(html, /Tạo buổi tiệc đầu tiên|Tạo tiệc đầu tiên/);
});

test("co-host accounts are routed to CoHostWeddingWorkspace and do not see owner shared-space cards", () => {
  const html = renderOverview({ language: "vi", access: COHOST_ACCESS });

  assert.doesNotMatch(html, /data-overview-shared-space/);
  assert.doesNotMatch(html, /Mẫu thiệp chung/);
});

test("resolveReceptionCapacityState and calculateCapacityPercent handle all boundary values", () => {
  assert.equal(
    resolveReceptionCapacityState({
      status: "FINALIZED",
      readyForGuests: true,
      invitedPlaces: 120,
      maxCapacity: 100,
    }),
    "finalized",
  );
  assert.equal(
    resolveReceptionCapacityState({
      status: "ACTIVE",
      readyForGuests: false,
      invitedPlaces: 0,
      maxCapacity: null,
    }),
    "missing_capacity",
  );
  assert.equal(
    resolveReceptionCapacityState({
      status: "ACTIVE",
      readyForGuests: true,
      invitedPlaces: 0,
      maxCapacity: 0,
    }),
    "missing_capacity",
  );
  assert.equal(
    resolveReceptionCapacityState({
      status: "ACTIVE",
      readyForGuests: true,
      invitedPlaces: 100,
      maxCapacity: 100,
    }),
    "full",
  );
  assert.equal(
    resolveReceptionCapacityState({
      status: "ACTIVE",
      readyForGuests: true,
      invitedPlaces: 101,
      maxCapacity: 100,
    }),
    "over_capacity",
  );
  assert.equal(
    resolveReceptionCapacityState({
      status: "ACTIVE",
      readyForGuests: true,
      invitedPlaces: 99,
      maxCapacity: 100,
    }),
    "ready",
  );

  assert.equal(calculateCapacityPercent(103, 200), 52);
  assert.equal(calculateCapacityPercent(100, 100), 100);
  assert.equal(calculateCapacityPercent(105, 100), 105);
  assert.equal(calculateCapacityPercent(0, 100), 0);
  assert.equal(calculateCapacityPercent(10, null), null);
  assert.equal(calculateCapacityPercent(10, 0), null);
});

test("OverviewAccessRestricted renders localized copy in both Vietnamese and English", () => {
  const viHtml = renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18nInstance("vi") },
      createElement(OverviewAccessRestricted),
    ),
  );
  assert.match(viHtml, /Không có quyền truy cập/);
  assert.doesNotMatch(viHtml, /Access restricted/);

  const enHtml = renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18nInstance("en") },
      createElement(OverviewAccessRestricted),
    ),
  );
  assert.match(enHtml, /Access restricted/);
});
