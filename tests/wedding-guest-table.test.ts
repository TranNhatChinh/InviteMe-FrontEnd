import assert from "node:assert/strict";
import test from "node:test";
import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { createApiClient } from "../src/core/api/api-client";
import { createI18nInstance } from "../src/i18n/client";
import {
  GuestDeliveryCell,
  WeddingGuestTable,
} from "../src/features/guests/components/wedding-guest-table";
import { GuestSummaryCards } from "../src/features/guests/components/guest-summary-cards";
import {
  listWeddingGuests,
  weddingGuestListSummarySchema,
  weddingGuestRowSchema,
} from "../src/features/guests/api/planning.api";
import { receptionSchema } from "../src/shared/api/receptions";
import { Session } from "./helpers/api-session";

test("guest matrix renders reception phase, unselected guests and one anonymous capacity row", () => {
  const recId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const reception = receptionSchema.parse({
    id: recId,
    weddingId: recId,
    name: "Tiệc nhà trai",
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
    guestCount: 4,
    totalConfirmed: 1,
    published: true,
    receptions: [
      {
        receptionId: recId,
        receptionType: "GROOM",
        receptionInvitationId: "invitation",
        guestCount: 4,
        rsvpStatus: "ATTENDING",
        confirmedPartySize: 1,
        maybePartySize: 0,
        invitationPath: null,
        phase: "OPEN",
        additionalGuestLimitOverride: 2,
        effectiveAdditionalGuestLimit: 2,
        remainingAdditionalGuestCount: 2,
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
  assert.match(html, /Không mời/);
  assert.match(html, /Người đi cùng/);
  assert.match(html, /Còn được thêm 2 người/);
  assert.doesNotMatch(html, /Người đi kèm dự kiến/);
  assert.doesNotMatch(html, /<select/);
});

test("RSVP filter shows just matching guests, preserves the unfiltered party and respects reception scope", () => {
  const statuses = ["ATTENDING", "DECLINED", "PENDING", "MAYBE"];
  const names = ["GuestAlpha", "GuestBeta", "GuestGamma", "GuestDelta"];
  const party = weddingGuestRowSchema.parse({
    id: "mixed",
    version: 1,
    recipientName: "SharedInvitation",
    side: "GROOM",
    group: "FRIENDS",
    honorific: null,
    phone: null,
    email: null,
    note: null,
    published: true,
    guestCount: 5,
    totalConfirmed: 1,
    receptions: [],
    members: [
      ...statuses.map((status, i) => ({
        key: String(i),
        fullName: names[i],
        role: "MEMBER",
        statusByReception: { a: status },
      })),
      {
        key: "other",
        fullName: "OtherReception",
        role: "MEMBER",
        statusByReception: { b: "ATTENDING" },
      },
      { key: "none", fullName: "Uninvited", role: "MEMBER", statusByReception: {} },
    ],
  });
  function render(statusFilter: string, scopedReceptionId?: string, selectedReceptionId?: string) {
    return renderToStaticMarkup(
      createElement(WeddingGuestTable, {
        items: [party],
        receptions: [],
        statusFilter,
        scopedReceptionId,
        selectedReceptionId,
        onManage() {},
        onCopyLink() {},
        async refreshGuestRows() {},
      }),
    );
  }
  statuses.forEach((status, i) => {
    const html = render(status, "a");
    names.forEach((name, j) => assert.equal(html.includes(">" + name + "<"), i === j));
    assert.doesNotMatch(html, /OtherReception|Uninvited|SharedInvitation|Chỗ đi cùng/);
    // One card for the party, still named after the whole group, with only the matching guest in it.
    assert.equal((html.match(/<article/g) ?? []).length, 1);
    assert.match(html, /<article aria-label="GuestAlpha, GuestBeta \+2"/);
  });
  assert.doesNotMatch(render("ATTENDING", undefined, "a"), /OtherReception/);
  assert.match(render("ATTENDING"), /OtherReception/);
  // A party with one guest in the reception has no group header.
  assert.match(render("ATTENDING", "b"), /OtherReception/);
  assert.doesNotMatch(render("ATTENDING", "b"), /Quản lý nhóm/);
  assert.doesNotMatch(render("ATTENDING", "c"), /GuestAlpha|GuestBeta|OtherReception/);
  const full = render("", "a");
  for (const name of names) assert.ok(full.includes(name));
  assert.match(full, /Quản lý nhóm/);
  assert.match(full, /GuestAlpha, GuestBeta \+2/);
  assert.match(render("", "b"), /<article aria-label="OtherReception"/);
  party.partyName = "Gia đình anh An";
  assert.match(render("", "a"), /Gia đình anh An/);
  assert.match(render("ATTENDING", "a"), /<article aria-label="Gia đình anh An"/);
  party.partyName = null;
  assert.match(render("", "a"), /GuestAlpha, GuestBeta \+2/);
});

test("summary uses invited guests for capacity and preserves the RSVP status selection", () => {
  const summary = weddingGuestListSummarySchema.parse({
    totalParties: 6,
    totalInvitations: 8,
    totalGuests: 12,
    totalConfirmed: 7,
    attendingCount: 7,
    maybeCount: 1,
    declinedCount: 2,
    pendingCount: 2,
    incompleteRsvpParties: 2,
    incompleteRsvpGuests: 8,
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
  assert.match(html, /12 khách mời/);
  assert.match(html, /6 nhóm/);
  assert.match(html, /Chưa phản hồi/);
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /Hạn mức gói/);
  assert.match(html, /17 \/ 20 khách/);
  assert.match(html, /width:85%/);
  assert.doesNotMatch(html, /suất đã|chỗ đi cùng chưa có tên/);
  const scoped = renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18nInstance("vi") },
      createElement(GuestSummaryCards, {
        summary: { ...summary, totalConfirmed: 8, incompleteRsvpParties: 1 },
        receptionFilter: "rec",
        statusFilter: "PENDING",
        quotaUsed: 12,
        quotaLimit: 20,
        onToggleStatus() {},
      }),
    ),
  );
  const plain = scoped.replace(/<[^>]*>/g, "");
  assert.doesNotMatch(plain, /chỗ đi cùng chưa có tên|Đã giữ chỗ/);
  assert.match(plain, /Sẽ tham dự7 người/);
  assert.match(plain, /Chưa phản hồi2 người/);
  assert.match(plain, /Đã mời12 \/ 20 khách/);
  assert.match(plain, /Có thể thêm 8 khách/);
});

type ButtonElementProps = {
  onClick?: () => void;
  disabled?: boolean;
  children?: ReactNode;
};

function collectButtons(node: ReactNode): Array<ButtonElementProps> {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(collectButtons);
  if (!isValidElement(node)) return [];
  const props = node.props as { children?: ReactNode } & ButtonElementProps;
  const nested = collectButtons(props.children);
  if (node.type === "button") {
    return [props, ...nested];
  }
  return nested;
}

test("guest matrix delivery column renders badges, multi-reception prefixes, column alignment, and inline toggle callbacks", () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const brideId = "c0861487-8158-443b-b6e8-9f70a7809953";

  const groomReception = receptionSchema.parse({
    id: groomId,
    weddingId,
    name: "Tiệc nhà trai",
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
  const brideReception = receptionSchema.parse({
    id: brideId,
    weddingId,
    name: "Tiệc nhà gái",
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

  const invitedParty = weddingGuestRowSchema.parse({
    id: "party-invited",
    version: 1,
    recipientName: "Nguyễn Văn An",
    honorific: "Bác",
    side: "GROOM",
    group: "FAMILY",
    phone: "0901234567",
    email: null,
    note: null,
    guestCount: 4,
    totalConfirmed: 2,
    published: true,
    receptions: [
      {
        receptionId: groomId,
        receptionType: "GROOM",
        receptionInvitationId: "inv-groom",
        guestCount: 2,
        rsvpStatus: null,
        confirmedPartySize: 0,
        maybePartySize: 0,
        invitationPath: "/invite/token-1",
        invitationSent: false,
        handDelivered: false,
        handDeliveredAt: null,
        phase: "OPEN",
        additionalGuestLimitOverride: 1,
        effectiveAdditionalGuestLimit: 1,
        remainingAdditionalGuestCount: 1,
      },
      {
        receptionId: brideId,
        receptionType: "BRIDE",
        receptionInvitationId: "inv-bride",
        guestCount: 2,
        rsvpStatus: "ATTENDING",
        confirmedPartySize: 2,
        maybePartySize: 0,
        invitationPath: "/invite/token-2",
        invitationSent: true,
        handDelivered: true,
        handDeliveredAt: "2026-12-08T10:00:00Z",
        phase: "OPEN",
      },
    ],
    members: [
      {
        key: "m-an",
        fullName: "Nguyễn Văn An",
        role: "PRIMARY",
        statusByReception: { [groomId]: "PENDING", [brideId]: "ATTENDING" },
      },
    ],
  });

  const uninvitedParty = weddingGuestRowSchema.parse({
    id: "party-uninvited",
    version: 1,
    recipientName: "Trần Thị Bình",
    honorific: "Cô",
    side: "BRIDE",
    group: "FRIENDS",
    phone: null,
    email: null,
    note: null,
    guestCount: 0,
    totalConfirmed: 0,
    published: false,
    receptions: [],
    members: [],
  });

  const viHtml = renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18nInstance("vi") },
      createElement(WeddingGuestTable, {
        items: [invitedParty, uninvitedParty],
        receptions: [groomReception, brideReception],
        search: "Nguyễn",
        onManage() {},
        onCopyLink() {},
        canToggleHandDelivery: (group, recId) => group === "FAMILY" && recId === groomId,
        onToggleHandDelivery() {},
      }),
    ),
  );

  assert.match(viHtml, /Trạng thái trao thiệp/);
  assert.match(viHtml, /Tiệc nhà trai:/);
  assert.match(viHtml, /Tiệc nhà gái:/);
  assert.match(viHtml, /Chưa gửi/);
  assert.match(viHtml, /Đã gửi online/);
  assert.match(viHtml, /Đã trao thiệp/);
  assert.match(viHtml, /Đánh dấu đã trao/);
  assert.doesNotMatch(viHtml, /Bỏ đánh dấu/);
  assert.match(viHtml, /Chưa mời/);

  // Verify exact column alignment across header, party rows, expanded member rows, and unnamed-slot rows
  const headerCount = (viHtml.match(/<th\b/g) ?? []).length;
  assert.equal(headerCount, 5);
  const bodyRows = [...viHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].slice(1);
  assert.equal(bodyRows.length, 4);
  for (const [, rowContent] of bodyRows) {
    assert.equal((rowContent?.match(/<td\b/g) ?? []).length, headerCount);
  }

  // Single-reception view omits redundant reception prefix and supports English dictionary
  const enSingleHtml = renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18nInstance("en") },
      createElement(WeddingGuestTable, {
        items: [invitedParty],
        receptions: [brideReception],
        onManage() {},
        onCopyLink() {},
        canToggleHandDelivery: () => true,
        onToggleHandDelivery() {},
      }),
    ),
  );
  assert.match(enSingleHtml, /Invitation delivery/);
  assert.match(enSingleHtml, /Sent online/);
  assert.match(enSingleHtml, /Hand-delivered/);
  assert.match(enSingleHtml, /Unmark/);
  assert.doesNotMatch(enSingleHtml, /Bride:/);

  // Verify clicking inline delivery toggle invokes onToggleHandDelivery with exact reception, invitation ID, and flipped boolean
  const toggleCalls: Array<{
    receptionId: string;
    receptionInvitationId: string;
    delivered: boolean;
  }> = [];
  const viI18n = createI18nInstance("vi");
  const cellElement = GuestDeliveryCell({
    party: invitedParty,
    receptions: [groomReception, brideReception],
    t: (key) => viI18n.t(key, { ns: "guestPlanning" }),
    canToggleHandDelivery: () => true,
    pendingHandDeliveryId: "inv-bride",
    onToggleHandDelivery: (receptionId, receptionInvitationId, delivered) => {
      toggleCalls.push({ receptionId, receptionInvitationId, delivered });
    },
  });

  const buttons = collectButtons(cellElement);
  assert.equal(buttons.length, 2);
  assert.equal(buttons[0]?.disabled, false);
  assert.equal(buttons[1]?.disabled, true);
  buttons[0]?.onClick?.();
  buttons[1]?.onClick?.();

  assert.deepEqual(toggleCalls, [
    { receptionId: groomId, receptionInvitationId: "inv-groom", delivered: true },
    { receptionId: brideId, receptionInvitationId: "inv-bride", delivered: false },
  ]);
});

test("listWeddingGuests forwards delivery filter query parameter and parses handDelivered fields", async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  try {
    globalThis.fetch = async (input) => {
      capturedUrl = String(input);
      return Response.json({
        summary: {
          totalParties: 1,
          totalInvitations: 1,
          totalGuests: 1,
          totalConfirmed: 0,
          attendingCount: 0,
          maybeCount: 0,
          declinedCount: 0,
          pendingCount: 1,
        },
        items: [
          {
            id: "party-1",
            version: 1,
            recipientName: "Nguyễn Văn An",
            honorific: "Bác",
            side: "GROOM",
            group: "FAMILY",
            phone: null,
            email: null,
            note: null,
            guestCount: 2,
            totalConfirmed: 0,
            receptions: [
              {
                receptionId: "rec-1",
                receptionType: "GROOM",
                receptionInvitationId: "inv-1",
                guestCount: 2,
                rsvpStatus: null,
                confirmedPartySize: 0,
                maybePartySize: 0,
                invitationPath: null,
                invitationSent: false,
                handDelivered: true,
                handDeliveredAt: "2026-12-08T15:30:00Z",
                phase: "OPEN",
              },
            ],
            members: [],
          },
        ],
        page: 1,
        pageSize: 20,
        totalItems: 1,
      });
    };

    const session = new Session({
      refreshEnabled: false,
      refresh: async () => ({ accessToken: "unused", expiresIn: 3600 }),
      onClear: () => undefined,
    });
    session.accept({ accessToken: "host-jwt", expiresIn: 3600 });
    const api = createApiClient("https://api.example.test/api", session);

    const page = await listWeddingGuests(api, "wedding-1", 1, "", undefined, {
      delivery: "DELIVERY_HAND",
    });

    assert.match(capturedUrl, /delivery=DELIVERY_HAND/);
    assert.equal(page.items[0]?.receptions[0]?.handDelivered, true);
    assert.equal(page.items[0]?.receptions[0]?.handDeliveredAt, "2026-12-08T15:30:00Z");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
