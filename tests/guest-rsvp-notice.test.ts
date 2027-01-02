import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { ApiError } from "../src/core/api/api-error";
import { createRuntime, RuntimeContext } from "../src/core/config/runtime";
import { createI18nInstance } from "../src/i18n/client";
import type { Language } from "../src/i18n/config";
import { rsvpSchema, type Rsvp, type RsvpHub } from "../src/features/rsvp/api/rsvp.api";
import {
  defaultDecisionForNewCompanion,
  friendlyGuestRsvpError,
  RsvpForm,
} from "../src/features/rsvp/components/guest-rsvp-form";

const notice = "Gia đình chưa thể áp dụng thay đổi chị gửi.";

function answer(changes: Partial<Rsvp>): Rsvp {
  return rsvpSchema.parse({
    guestId: "33333333-3333-4333-8333-333333333333",
    recipientName: "Chị Bảy",
    version: 1,
    rsvpId: "44444444-4444-4444-8444-444444444444",
    status: "ATTENDING",
    partySize: 1,
    maxAllowedGuests: 1,
    overLimit: false,
    thankYouMessage: null,
    message: notice,
    note: null,
    dietaryNote: null,
    places: [],
    participants: [
      {
        id: "55555555-5555-4555-8555-555555555555",
        fullName: "Chị Bảy",
        role: "MEMBER",
        attendanceStatus: "ATTENDING",
        guestId: "55555555-5555-4555-8555-555555555555",
      },
    ],
    locked: true,
    phase: "LOCKED",
    rsvpDeadline: null,
    pendingRequest: null,
    submittedAt: "2026-12-25T05:00:00Z",
    updatedAt: "2026-12-25T05:00:00Z",
    response: {
      expectedVersion: 1,
      decision: "ATTENDING",
      attendees: [
        {
          namedGuestId: "55555555-5555-4555-8555-555555555555",
          guestId: "55555555-5555-4555-8555-555555555555",
          fullName: "Chị Bảy",
          decision: "ATTENDING",
        },
      ],
    },
    receiptNotice: notice,
    ...changes,
  });
}

function render(rsvp: Rsvp, hub: RsvpHub | null = null, language: Language = "vi") {
  const runtime = createRuntime();
  const i18n = createI18nInstance(language);
  try {
    return renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          RuntimeContext.Provider,
          { value: runtime },
          createElement(
            QueryClientProvider,
            { client: runtime.queryClient },
            createElement(RsvpForm, {
              token: "a".repeat(64),
              hub,
              fallbackRsvp: rsvp,
              refresh: () => undefined,
            }),
          ),
        ),
      ),
    );
  } finally {
    runtime.queryClient.clear();
  }
}

test("a guest whose change was not accepted is told and sees the saved answer", () => {
  const html = render(answer({ changeRejected: true }));
  assert.ok(html.includes(notice));
  assert.match(html, /Sẽ đến \(1 người\)/);
});

test("the notice is also shown when no answer was ever saved", () => {
  const html = render(
    answer({
      changeRejected: true,
      rsvpId: null,
      version: 0,
      status: "PENDING",
      partySize: 0,
      response: null,
    }),
  );
  assert.ok(html.includes(notice));
});

test("a normal answer, or an API without the new field, shows no such notice", () => {
  assert.ok(!render(answer({ changeRejected: false })).includes(notice));
  assert.ok(!render(answer({})).includes(notice));
});

test("with several receptions the notice names the one it is about", () => {
  const reception = (id: string, receptionType: string, rsvp: Rsvp) => ({
    receptionInvitationId: id,
    receptionId: id,
    receptionType,
    venueName: null,
    startsAt: null,
    rsvp,
  });
  const html = render(answer({}), {
    weddingGuestId: "g",
    weddingTitle: "Minh & Lan",
    recipientName: "Chị Bảy",
    honorific: null,
    knownCompanions: [],
    receptions: [
      reception("groom", "GROOM", answer({})),
      reception("bride", "BRIDE", answer({ changeRejected: true })),
    ],
  });
  assert.ok(html.includes(`Nhà gái: ${notice}`));
  assert.ok(!html.includes(`Nhà trai: ${notice}`));
});

test("an auto-approved response shows the personalized thank-you message from the backend", () => {
  const thankYou = "Cảm ơn chị đã xác nhận! Cô dâu chú rể rất mong được gặp chị trong ngày vui.";
  const html = render(answer({ thankYouMessage: thankYou, receiptNotice: null }));
  assert.ok(html.includes(thankYou));
  assert.ok(!html.includes("Đã nhận phản hồi của bạn."));
});

test("an extra-people pending response renders the polite backend receipt notice instead of blunt text", () => {
  const politeNotice =
    "Cảm ơn chị đã chia sẻ thông tin 3 người đi cùng bổ sung. Vì số lượng khách đi cùng tăng thêm so với dự kiến ban đầu của thiệp, thông tin đã được chuyển tới cô dâu chú rể để sắp xếp bàn tiệc chu đáo nhất. Gia đình sẽ liên hệ để thống nhất việc đón tiếp.";
  const html = render(
    answer({
      thankYouMessage:
        "Cảm ơn chị đã xác nhận! Cô dâu chú rể rất mong được gặp chị trong ngày vui.",
      receiptNotice: politeNotice,
      pendingRequest: {
        id: "66666666-6666-4666-8666-666666666666",
        guestId: "33333333-3333-4333-8333-333333333333",
        recipientName: "Chị Bảy",
        reason: "EXTRA_PEOPLE",
        status: "PENDING",
        change: {
          expectedVersion: 1,
          decision: "ATTENDING",
          attendees: [
            {
              namedGuestId: "55555555-5555-4555-8555-555555555555",
              fullName: "Chị Bảy",
              decision: "ATTENDING",
            },
            { namedGuestId: null, fullName: "Người đi cùng 1", decision: "ATTENDING" },
            { namedGuestId: null, fullName: "Người đi cùng 2", decision: "ATTENDING" },
            { namedGuestId: null, fullName: "Người đi cùng 3", decision: "ATTENDING" },
          ],
        },
        extraAttendees: [
          { namedGuestId: null, fullName: "Người đi cùng 1", decision: "ATTENDING" },
          { namedGuestId: null, fullName: "Người đi cùng 2", decision: "ATTENDING" },
          { namedGuestId: null, fullName: "Người đi cùng 3", decision: "ATTENDING" },
        ],
        requestedAt: "2026-12-26T10:00:00Z",
        resolvedAt: null,
      },
    }),
  );
  assert.ok(html.includes(politeNotice));
  assert.ok(!html.includes("Người đi cùng đang chờ cô dâu chú rể duyệt."));
  assert.match(html, /Sẽ đến \(1 \+ 3 đi cùng\)/);
});

test("new companions default into open receptions and never silently disappear, while locked receptions stay untouched", () => {
  assert.equal(defaultDecisionForNewCompanion("OPEN", 1), "ATTENDING");
  assert.equal(defaultDecisionForNewCompanion(undefined, 1), "ATTENDING");
  assert.equal(defaultDecisionForNewCompanion("OPEN", 2), "PENDING");
  assert.equal(defaultDecisionForNewCompanion("LOCKED", 1), "NOT_REGISTERED");
  assert.equal(defaultDecisionForNewCompanion("CLOSED", 1), "NOT_REGISTERED");
});

test("RSVP form disables extra companion button when allowAdditionalGuestRequests is false and translates 422 errors to Vietnamese", () => {
  const html = render(
    answer({
      rsvpId: null,
      version: 0,
      status: "PENDING",
      partySize: 0,
      locked: false,
      phase: "OPEN",
      response: null,
      receiptNotice: null,
      allowAdditionalGuestRequests: false,
      remainingAdditionalGuestCount: 0,
    }),
  );
  assert.match(html, /không mở xin thêm người bổ sung/);
  assert.doesNotMatch(html, /sẽ được chuyển tới cô dâu chú rể/);

  const extraErr = new ApiError(
    422,
    "business-rule",
    "This action cannot be completed with the current information.",
    {},
    "RSVP_EXTRA_PEOPLE",
  );
  const translated = friendlyGuestRsvpError(extraErr);
  assert.doesNotMatch(translated, /This action cannot be completed/i);
  assert.match(translated, /không mở xin thêm người bổ sung/);

  const generic422 = friendlyGuestRsvpError(
    new ApiError(
      422,
      "business-rule",
      "This action cannot be completed with the current information.",
    ),
  );
  assert.doesNotMatch(generic422, /This action cannot be completed/i);
});

test("RSVP form and friendlyGuestRsvpError render in English when locale is en", () => {
  const html = render(
    answer({
      rsvpId: null,
      version: 0,
      status: "PENDING",
      partySize: 0,
      locked: false,
      phase: "OPEN",
      response: null,
      receiptNotice: null,
      allowAdditionalGuestRequests: false,
      remainingAdditionalGuestCount: 0,
    }),
    null,
    "en",
  );
  assert.match(html, /People in your party/);
  assert.match(html, /does not allow extra seat requests/);
  assert.doesNotMatch(html, /Thành viên trong nhóm|không mở xin thêm người bổ sung/);

  const enExtra = friendlyGuestRsvpError(
    new ApiError(422, "business-rule", "raw", {}, "RSVP_EXTRA_PEOPLE"),
    "en",
  );
  assert.match(enExtra, /does not allow extra seat requests/i);
  assert.doesNotMatch(enExtra, /không mở/);

  const enCapacity = friendlyGuestRsvpError(
    new ApiError(422, "business-rule", "raw", {}, "RECEPTION_CAPACITY_EXCEEDED"),
    "en",
  );
  assert.match(enCapacity, /remaining capacity/i);
});

test("Plan D guest RSVP form hides + button when requests disabled & exhausted, allows rename/remove only for GUEST_PLUS_ONE, and maps new errors", () => {
  // 1. Requests disabled + 0 remaining -> + button hidden completely
  const hiddenBtnHtml = render(
    answer({
      rsvpId: null,
      version: 0,
      status: "PENDING",
      partySize: 0,
      locked: false,
      phase: "OPEN",
      response: null,
      receiptNotice: null,
      allowAdditionalGuestRequests: false,
      remainingAdditionalGuestCount: 0,
    }),
  );
  assert.doesNotMatch(hiddenBtnHtml, /Thêm người đi cùng|Gửi yêu cầu xin thêm người/);

  // 2. Requests enabled + 0 remaining -> button switches to "Gửi yêu cầu xin thêm người"
  const requestBtnHtml = render(
    answer({
      rsvpId: null,
      version: 0,
      status: "PENDING",
      partySize: 0,
      locked: false,
      phase: "OPEN",
      response: null,
      receiptNotice: null,
      allowAdditionalGuestRequests: true,
      remainingAdditionalGuestCount: 0,
    }),
  );
  assert.match(requestBtnHtml, /Gửi yêu cầu xin thêm người/);

  // 3. Origin-based edit/remove permissions on persisted participants
  const mixedParticipantsHtml = render(
    answer({
      rsvpId: null,
      version: 0,
      status: "PENDING",
      partySize: 0,
      locked: false,
      phase: "OPEN",
      response: null,
      receiptNotice: null,
      allowAdditionalGuestRequests: true,
      remainingAdditionalGuestCount: 1,
      participants: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          guestId: "11111111-1111-4111-8111-111111111111",
          fullName: "Khách Gốc",
          role: "MEMBER",
          attendanceStatus: "ATTENDING",
          origin: "HOST_INVITED",
          canGuestEditName: false,
          canGuestRemove: false,
          guestRemoveBlockedReason: null,
        },
        {
          id: "22222222-2222-4222-8222-222222222222",
          guestId: "22222222-2222-4222-8222-222222222222",
          fullName: "Đi Cùng Tự Thêm",
          role: "MEMBER",
          attendanceStatus: "ATTENDING",
          origin: "GUEST_PLUS_ONE",
          canGuestEditName: true,
          canGuestRemove: true,
          guestRemoveBlockedReason: null,
        },
        {
          id: "33333333-3333-4333-8333-333333333333",
          guestId: "33333333-3333-4333-8333-333333333333",
          fullName: "Đi Cùng Có Quà",
          role: "MEMBER",
          attendanceStatus: "ATTENDING",
          origin: "GUEST_PLUS_ONE",
          canGuestEditName: true,
          canGuestRemove: false,
          guestRemoveBlockedReason: "HAS_GIFT",
        },
      ],
    }),
  );
  assert.match(mixedParticipantsHtml, /Người đi cùng bạn đã thêm · có thể sửa tên hoặc bỏ/);
  assert.match(mixedParticipantsHtml, /Đã ghi nhận trong sổ quà mừng, không thể gỡ khỏi thiệp/);
  assert.match(mixedParticipantsHtml, /Xóa thành viên 2/);
  assert.doesNotMatch(mixedParticipantsHtml, /Xóa thành viên 1/);
  assert.doesNotMatch(mixedParticipantsHtml, /Xóa thành viên 3/);

  // 4. Error translations for new Plan D codes
  assert.match(
    friendlyGuestRsvpError(new ApiError(422, "business-rule", "raw", {}, "RSVP_REMOVE_FORBIDDEN")),
    /Chỉ có thể gỡ người đi cùng do nhóm tự thêm/,
  );
  assert.match(
    friendlyGuestRsvpError(new ApiError(422, "business-rule", "raw", {}, "RSVP_GUEST_HAS_GIFT")),
    /sổ quà mừng/,
  );
  assert.match(
    friendlyGuestRsvpError(new ApiError(422, "business-rule", "raw", {}, "PARTY_SIZE_LIMIT")),
    /tối đa 10 khách/,
  );
});
