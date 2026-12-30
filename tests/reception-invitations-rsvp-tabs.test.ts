import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { ReceptionInvitationsRsvpTabs } from "@/app/_components/reception-invitations-rsvp-tabs";
import { createI18nInstance } from "@/i18n/client";

test("ReceptionInvitationsRsvpTabs renders natural Vietnamese labels without awkward jargon", () => {
  const html = renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18nInstance("vi") },
      createElement(ReceptionInvitationsRsvpTabs, {
        weddingId: "w-1",
        receptionId: "r-1",
        active: "invitations",
      }),
    ),
  );

  assert.match(html, /Phản hồi tham dự/);
  assert.match(html, /Thiết kế &amp; Gửi thiệp/);
  assert.match(html, /Duyệt khách đi kèm/);
  assert.match(html, /Nhắc xác nhận/);
  assert.match(html, /Danh sách khách mời/);
  assert.match(
    html,
    /aria-current="page"[^>]*href="\/weddings\/w-1\/receptions\/r-1\/invitations"/,
  );
  assert.doesNotMatch(html, /AI \/ SMS \/ Giấy/);
  assert.doesNotMatch(html, /Cần duyệt \(\+1\)/);
  assert.doesNotMatch(html, /Nhắc hẹn RSVP/);
});

test("ReceptionInvitationsRsvpTabs renders English labels and URL-encodes route segments", () => {
  const html = renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18nInstance("en") },
      createElement(ReceptionInvitationsRsvpTabs, {
        weddingId: "w/1",
        receptionId: "r 2",
        active: "waitlist",
      }),
    ),
  );

  assert.match(html, /Attendance &amp; RSVP/);
  assert.match(html, /Design &amp; Send/);
  assert.match(html, /Guest Approvals/);
  assert.match(html, /Reminders/);
  assert.match(html, /Guest list/);
  assert.match(
    html,
    /aria-current="page"[^>]*href="\/weddings\/w%2F1\/receptions\/r%202\/waitlist"/,
  );
  assert.doesNotMatch(html, /Theo dõi|Gửi thiệp|Cần duyệt|Nhắc hẹn/);
});
