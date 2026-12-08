import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { createI18nInstance } from "../src/i18n/client";
import { WeddingGuestTable } from "../src/features/guests/components/wedding-guest-table";
import { GuestSummaryCards } from "../src/features/guests/components/guest-summary-cards";
import {
  weddingGuestListSummarySchema,
  weddingGuestRowSchema,
} from "../src/features/guests/api/planning.api";
import { receptionSchema } from "../src/shared/api/receptions";

test("guest matrix renders reception phase, unselected guests and one anonymous capacity row", () => {
  const recId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const reception = receptionSchema.parse({
    id: recId,
    weddingId: recId,
    type: "GROOM",
    status: "ACTIVE",
    startsAt: null,
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    venueName: null,
    venueAddress: null,
    rsvpDeadline: null,
    maxCapacity: null,
    version: 1,
    rsvpPhase: "OPEN",
  });
  const party = weddingGuestRowSchema.parse({
    id: "party",
    version: 1,
    recipientName: "Gia đình An",
    honorific: null,
    side: "GROOM",
    group: "FRIENDS",
    phone: null,
    email: null,
    note: null,
    totalSlots: 4,
    totalConfirmed: 1,
    published: true,
    receptions: [
      {
        receptionId: recId,
        receptionType: "GROOM",
        receptionInvitationId: "invitation",
        expectedPeople: 4,
        rsvpStatus: "ATTENDING",
        confirmedPartySize: 1,
        maybePartySize: 0,
        invitationPath: null,
        phase: "OPEN",
        unnamedSlots: 2,
      },
    ],
    members: [
      { key: "an", fullName: "An", role: "PRIMARY", statusByReception: { [recId]: "ATTENDING" } },
      { key: "nhi", fullName: "Nhi", role: "COMPANION", statusByReception: {} },
    ],
  });
  const html = renderToStaticMarkup(
    createElement(WeddingGuestTable, {
      items: [party],
      receptions: [reception],
      search: "Nhi",
      onManage() {},
      onCopyLink() {},
    }),
  );
  assert.doesNotMatch(html, /phát hành/);
  assert.match(html, /Đang nhận RSVP/);
  assert.match(html, /Không chọn/);
  assert.match(html, /Suất chưa có tên/);
  assert.match(html, /2 suất/);
  assert.doesNotMatch(html, /Người đi kèm dự kiến/);
  assert.doesNotMatch(html, /<select/);
});

test("summary cards render slot stats, progress bar, distinct incomplete RSVP and active filter state", () => {
  const summary = weddingGuestListSummarySchema.parse({
    namedGuests: 12,
    totalGuests: 6,
    totalInvitations: 8,
    totalSlots: 16,
    totalConfirmed: 7,
    attendingCount: 7,
    maybeCount: 1,
    declinedCount: 2,
    pendingCount: 2,
    incompleteRsvpParties: 2,
    incompleteRsvpSlots: 8,
    uniqueAttendingGuests: 5,
  });
  const html = renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18nInstance("vi") },
      createElement(GuestSummaryCards, {
        summary,
        receptionFilter: "",
        statusFilter: "ATTENDING",
        quotaUsed: 17,
        quotaLimit: 20,
        onToggleStatus() {},
      }),
    ),
  );
  assert.match(html, /6 nhóm khách · 12 khách có tên · 16 suất đã cấp/);
  assert.match(html, /7 lượt sẽ đi \(5 cá nhân duy nhất\)/);
  assert.match(html, /7 \/ 16/);
  assert.match(html, /44% suất đã xác nhận đi/);
  assert.match(html, /2 nhóm/);
  assert.match(html, /8 suất thuộc các tiệc chưa phản hồi/);
  assert.match(html, /1 người/);
  assert.match(html, /2 người/);
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /Suất mời/);
  assert.match(html, /17 \/ 20/);
  assert.match(html, /width:85%/);
});
