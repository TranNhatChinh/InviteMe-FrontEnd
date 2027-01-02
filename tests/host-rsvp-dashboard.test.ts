import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { createRuntime, RuntimeContext } from "@/core/config/runtime";
import {
  computeRsvpBreakdown,
  formatCapacityTone,
  HostRsvpDashboard,
  hostRsvpKeys,
  rsvpGuestInitials,
  type RsvpDashboard,
} from "@/features/rsvp";
import { createI18nInstance } from "@/i18n/client";
import { LanguageProvider } from "@/i18n/language-context";
import { WeddingAccessContext } from "@/shared/components/permission-guard";

function sampleDashboard(overrides?: Partial<RsvpDashboard>): RsvpDashboard {
  return {
    weddingId: "w-1",
    generatedAt: "2026-12-26T10:00:00Z",
    rsvpDeadline: "2026-12-30T11:00:00Z",
    capacity: {
      max: 100,
      expected: 60,
      remaining: 40,
      allocated: 65,
      allocationRemaining: 35,
      overCapacity: false,
      overBy: 0,
      maybeMayExceed: false,
    },
    invitations: {
      invited: 50,
      attending: 30,
      maybe: 5,
      declined: 5,
      notResponded: 10,
      responseRate: 80,
    },
    needsAction: { invitations: 3, overLimit: 1, changeRequests: 2 },
    people: {
      expected: 60,
      companions: 12,
      maybe: 8,
      confirmedInvitations: 30,
      hostInvitedConfirmed: 48,
      guestPlusOneConfirmed: 8,
      hostApprovedExtraConfirmed: 4,
      walkInConfirmed: 0,
    },
    seats: null,
    lockedGuests: 2,
    notes: { invitationsWithDietaryNote: 1, invitationsWithNote: 2, topDietaryNotes: [] },
    bySide: [],
    ...overrides,
  };
}

test("computeRsvpBreakdown calculates percentages, filter counts and handles empty invitations", () => {
  const breakdown = computeRsvpBreakdown(sampleDashboard());
  assert.equal(breakdown.totalInvited, 50);
  assert.equal(breakdown.respondedCount, 40);
  assert.equal(breakdown.respondedPct, 80);
  assert.equal(breakdown.attendingPct, 60);
  assert.equal(breakdown.maybePct, 10);
  assert.equal(breakdown.declinedPct, 10);
  assert.equal(breakdown.notRespondedPct, 20);
  assert.equal(breakdown.filterCounts[""], 50);
  assert.equal(breakdown.filterCounts.ATTENDING, 30);
  assert.equal(breakdown.filterCounts.NEEDS_ACTION, 3);

  const empty = computeRsvpBreakdown(
    sampleDashboard({
      invitations: {
        invited: 0,
        attending: 0,
        maybe: 0,
        declined: 0,
        notResponded: 0,
        responseRate: 0,
      },
      needsAction: { invitations: 0, overLimit: 0, changeRequests: 0 },
    }),
  );
  assert.equal(empty.respondedPct, 0);
  assert.equal(empty.attendingPct, 0);
  assert.equal(empty.notRespondedPct, 0);
});

test("formatCapacityTone and rsvpGuestInitials handle edge states", () => {
  assert.equal(
    formatCapacityTone({
      max: null,
      expected: 10,
      remaining: null,
      overCapacity: false,
      overBy: 0,
      maybeMayExceed: false,
    }),
    "unlimited",
  );
  assert.equal(
    formatCapacityTone({
      max: 100,
      expected: 105,
      remaining: 0,
      overCapacity: true,
      overBy: 5,
      maybeMayExceed: false,
    }),
    "over",
  );
  assert.equal(
    formatCapacityTone({
      max: 100,
      expected: 92,
      remaining: 8,
      overCapacity: false,
      overBy: 0,
      maybeMayExceed: false,
    }),
    "warning",
  );
  assert.equal(
    formatCapacityTone({
      max: 100,
      expected: 40,
      remaining: 60,
      overCapacity: false,
      overBy: 0,
      maybeMayExceed: false,
    }),
    "healthy",
  );
  assert.equal(rsvpGuestInitials("Bác Nguyễn Văn An"), "BA");
  assert.equal(rsvpGuestInitials("Lan"), "LA");
  assert.equal(rsvpGuestInitials("   "), "?");
});

test("HostRsvpDashboard defaults to guest responses tab with KPIs, pending banner, quick pills and hides rules/demo clutter", () => {
  const weddingId = "11111111-1111-4111-8111-111111111111";
  const runtime = createRuntime();
  try {
    runtime.queryClient.setQueryData(
      hostRsvpKeys.dashboard(weddingId, undefined),
      sampleDashboard(),
    );
    runtime.queryClient.setQueryData(hostRsvpKeys.settings(weddingId), {
      weddingId,
      receptionId: null,
      defaultAdditionalGuestLimit: 2,
      allowAdditionalGuestRequests: true,
      overrideInvitationCount: 0,
      overrideSamples: [],
      version: 1,
      rsvpDeadline: "2026-12-30T11:00:00Z",
      rsvpCheckInPolicy: "REQUIRED",
      allowWalkIns: false,
    });
    runtime.queryClient.setQueryData(
      hostRsvpKeys.guests(weddingId, {
        status: undefined,
        search: "",
        side: undefined,
        page: 1,
        pageSize: 25,
      }),
      {
        items: [
          {
            guestId: "g-1",
            recipientName: "Bác Nguyễn Văn An",
            side: "GROOM",
            groupId: "FAMILY",
            groupName: "Gia đình",
            phone: "0900100001",
            email: null,
            rsvpStatus: "ATTENDING",
            maxAllowedGuests: 4,
            people: 4,
            maybePeople: 0,
            overLimit: false,
            needsAction: false,
            pendingRequest: false,
            locked: false,
            dietaryNote: "Ăn chay",
            note: null,
            respondedAt: "2026-12-26T08:00:00Z",
            updatedAt: "2026-12-26T08:00:00Z",
            remindersSent: 0,
            lastRemindedAt: null,
            lastReminderStatus: null,
          },
        ],
        page: 1,
        pageSize: 25,
        totalCount: 1,
      },
    );

    const html = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n: createI18nInstance("vi") },
        createElement(
          LanguageProvider as ComponentType<{
            language: string;
            setLanguage: () => void;
            children?: ReactNode;
          }>,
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
                    weddingId,
                    isOwner: true,
                    permissions: ["RSVP_VIEW", "GUEST_EDIT", "GUEST_VIEW"],
                  },
                },
                createElement(HostRsvpDashboard, {
                  weddingId,
                  receptionName: "Tiệc nhà trai",
                  receptionPhase: "OPEN",
                  requestsHref: `/weddings/${weddingId}/waitlist`,
                  remindersHref: `/weddings/${weddingId}/rsvp/reminders`,
                }),
              ),
            ),
          ),
        ),
      ),
    );

    assert.match(html, /Tiệc nhà trai/);
    assert.match(html, /Đang nhận phản hồi/);
    assert.match(html, /Có 2 yêu cầu thêm người/);
    assert.match(html, /Duyệt ngay/);
    assert.match(html, /80% đã phản hồi/);
    assert.match(html, /Tự thêm \+2 · Vượt duyệt tay/);
    assert.match(html, /Từ 30 thiệp · 48 mời gốc · 12 đi kèm/);
    assert.match(html, /Bác Nguyễn Văn An/);
    assert.match(html, /Ăn chay/);
    // Rules editor & demo simulator stay neatly tucked inside Tab 2
    assert.doesNotMatch(html, /Quy định người đi cùng \(\+1\) của tiệc/);
    assert.doesNotMatch(html, /Công cụ mô phỏng RSVP/);
  } finally {
    runtime.queryClient.clear();
  }
});

test("HostRsvpDashboard badge respects allowAdditionalGuestRequests=false", () => {
  const weddingId = "22222222-2222-4222-8222-222222222222";
  const renderWithSettings = (settings: {
    defaultAdditionalGuestLimit: number;
    allowAdditionalGuestRequests: boolean;
  }) => {
    const runtime = createRuntime();
    try {
      runtime.queryClient.setQueryData(
        hostRsvpKeys.dashboard(weddingId, undefined),
        sampleDashboard({ weddingId }),
      );
      runtime.queryClient.setQueryData(hostRsvpKeys.settings(weddingId), {
        weddingId,
        receptionId: null,
        ...settings,
        overrideInvitationCount: 0,
        overrideSamples: [],
        version: 1,
        rsvpDeadline: null,
        rsvpCheckInPolicy: "REQUIRED",
        allowWalkIns: false,
      });
      runtime.queryClient.setQueryData(
        hostRsvpKeys.guests(weddingId, {
          status: undefined,
          search: "",
          side: undefined,
          page: 1,
          pageSize: 25,
        }),
        { items: [], page: 1, pageSize: 25, totalCount: 0 },
      );
      return renderToStaticMarkup(
        createElement(
          I18nextProvider,
          { i18n: createI18nInstance("vi") },
          createElement(
            LanguageProvider as ComponentType<{
              language: string;
              setLanguage: () => void;
              children?: ReactNode;
            }>,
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
                      weddingId,
                      isOwner: true,
                      permissions: ["RSVP_VIEW", "GUEST_EDIT", "GUEST_VIEW"],
                    },
                  },
                  createElement(HostRsvpDashboard, {
                    weddingId,
                    receptionName: "Tiệc nhà gái",
                    receptionPhase: "OPEN",
                    requestsHref: `/weddings/${weddingId}/waitlist`,
                    remindersHref: `/weddings/${weddingId}/rsvp/reminders`,
                  }),
                ),
              ),
            ),
          ),
        ),
      );
    } finally {
      runtime.queryClient.clear();
    }
  };

  const disabledZeroHtml = renderWithSettings({
    defaultAdditionalGuestLimit: 0,
    allowAdditionalGuestRequests: false,
  });
  assert.match(disabledZeroHtml, /Tắt xin thêm người/);

  const selfAddCappedHtml = renderWithSettings({
    defaultAdditionalGuestLimit: 3,
    allowAdditionalGuestRequests: false,
  });
  assert.match(selfAddCappedHtml, /Tự thêm \+3 · Chặn vượt/);

  const zeroApproveHtml = renderWithSettings({
    defaultAdditionalGuestLimit: 0,
    allowAdditionalGuestRequests: true,
  });
  assert.match(zeroApproveHtml, /Duyệt tay/);
  assert.doesNotMatch(zeroApproveHtml, /Tự thêm \+/);
});
