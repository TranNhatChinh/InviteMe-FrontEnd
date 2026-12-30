import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { createRuntime, RuntimeContext } from "@/core/config/runtime";
import { RsvpReminderCenter } from "@/features/rsvp";
import { rsvpReminderKeys } from "@/features/rsvp/api/rsvp-reminders.api";
import { createI18nInstance } from "@/i18n/client";
import { LanguageProvider } from "@/i18n/language-context";
import { WeddingAccessContext } from "@/shared/components/permission-guard";

const WEDDING_ID = "c0861487-8158-443b-b6e8-9f70a7809951";

const SAMPLE_PLAN = {
  planCode: "PRO",
  planName: "Pro",
  limits: {
    guests: null,
    emailInvitations: null,
    smsInvitations: 500,
    reminderRounds: 3,
    seatingPlans: null,
    coHosts: null,
  },
  usage: {
    guests: 40,
    emailInvitations: 10,
    smsInvitations: 0,
    reminderRounds: 1,
    seatingPlans: 1,
    coHosts: 1,
  },
};

const SAMPLE_SUMMARY = {
  weddingId: WEDDING_ID,
  autoEnabled: true,
  rsvpDeadline: "2027-01-01T10:00:00Z",
  timezone: "Asia/Ho_Chi_Minh",
  notResponded: 42,
  maybe: 3,
  canRemindNow: 18,
  autoRounds: [
    { kind: "AUTO_3D" as const, at: "2026-12-29T02:00:00Z", state: "STARTED" as const },
    { kind: "AUTO_1D" as const, at: "2026-12-31T02:00:00Z", state: "UPCOMING" as const },
  ],
  counts: { pending: 2, sent: 12, failed: 1, cancelled: 4 },
  maxRemindersPerGuest: 2,
  sendingHours: "08:00 – 21:00",
  emailConfigured: true,
};

function renderCenter(options: {
  language?: "vi" | "en";
  initialView?: "manage" | "history";
  access?: {
    weddingId: string;
    isOwner: boolean;
    permissions: string[];
    scopes?: Array<{
      permission: string;
      weddingWide: boolean;
      groups: Array<{ id: string; name: string }>;
    }>;
  };
  summary?: typeof SAMPLE_SUMMARY;
  historyItems?: Array<Record<string, unknown>>;
}) {
  const runtime = createRuntime();
  const language = options.language ?? "vi";
  runtime.queryClient.setQueryData(["wedding-plan", WEDDING_ID], SAMPLE_PLAN);
  runtime.queryClient.setQueryData(
    rsvpReminderKeys.summary(WEDDING_ID),
    options.summary ?? SAMPLE_SUMMARY,
  );
  runtime.queryClient.setQueryData(
    [
      "rsvp-reminders",
      WEDDING_ID,
      "history",
      {
        status: undefined,
        kind: undefined,
        guestId: undefined,
        page: 1,
        pageSize: 25,
      },
    ],
    {
      items: options.historyItems ?? [],
      page: 1,
      pageSize: 25,
      totalCount: options.historyItems?.length ?? 0,
    },
  );

  const html = renderToStaticMarkup(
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
                value: (options.access ?? {
                  weddingId: WEDDING_ID,
                  isOwner: true,
                  permissions: ["RSVP_VIEW", "INVITATION_SEND"],
                }) as never,
              },
              createElement(RsvpReminderCenter, {
                weddingId: WEDDING_ID,
                showHeader: false,
                initialView: options.initialView ?? "manage",
              }),
            ),
          ),
        ),
      ),
    ),
  );
  runtime.queryClient.clear();
  return html;
}

test("RsvpReminderCenter manage view renders clean command bar, inline summary, auto strip, and manual CTA without clutter", () => {
  const html = renderCenter({ initialView: "manage" });

  assert.match(html, /data-testid="reminder-tab-manage"[^>]*aria-selected="true"/);
  assert.match(html, /data-testid="rsvp-reminder-summary-bar"/);
  assert.match(html, /42<\/strong> chưa phản hồi/);
  assert.match(html, /18<\/strong> có thể nhắc/);
  assert.match(html, /12<\/strong> đã gửi/);
  assert.match(html, /1 lỗi/);

  assert.match(html, /data-testid="auto-reminder-status-badge"[^>]*>.*Đang bật/);
  assert.match(html, /Đã chạy/);
  assert.match(html, /Sắp gửi/);
  assert.match(html, /Có 18 khách đủ điều kiện nhận email nhắc lúc này/);
  assert.match(html, /Lịch nhắc áp dụng cho toàn bộ khách của đám cưới/);
  // History table stays separated in the History tab to keep Manage view calm
  assert.doesNotMatch(html, /id="reminder-guest-search"/);
});

test("RsvpReminderCenter history view renders single guest search combobox, status pills, and FAILED retry button", () => {
  const html = renderCenter({
    initialView: "history",
    historyItems: [
      {
        id: "rem-1",
        guestId: "g-1",
        recipientName: "Nguyễn Văn An",
        kind: "MANUAL",
        channel: "EMAIL",
        recipient: "an@example.com",
        status: "FAILED",
        attemptCount: 1,
        nextAttemptAt: "2026-12-30T03:00:00Z",
        sentAt: null,
        lastErrorCode: "SMTP_TIMEOUT",
        requestedBy: "owner",
        createdAt: "2026-12-30T02:00:00Z",
      },
    ],
  });

  assert.match(html, /data-testid="reminder-tab-history"[^>]*aria-selected="true"/);
  assert.match(html, /id="reminder-guest-search"/);
  assert.doesNotMatch(html, /id="reminder-guest-filter"/);
  assert.match(html, /Nguyễn Văn An/);
  assert.match(html, /SMTP_TIMEOUT/);
  assert.match(html, /Gửi lại/);
});

test("RsvpReminderCenter enforces read-only and wedding-wide permissions cleanly", () => {
  const readOnlyHtml = renderCenter({
    access: {
      weddingId: WEDDING_ID,
      isOwner: false,
      permissions: ["RSVP_VIEW"],
      scopes: [{ permission: "RSVP_VIEW", weddingWide: true, groups: [] }],
    },
    summary: { ...SAMPLE_SUMMARY, autoEnabled: false },
  });
  assert.match(readOnlyHtml, /Chỉ xem/);
  assert.match(readOnlyHtml, /Đang tắt/);
  assert.doesNotMatch(readOnlyHtml, /manual-reminder-heading/);

  const scopedHtml = renderCenter({
    access: {
      weddingId: WEDDING_ID,
      isOwner: false,
      permissions: ["RSVP_VIEW"],
      scopes: [
        {
          permission: "RSVP_VIEW",
          weddingWide: false,
          groups: [{ id: "FRIENDS", name: "Bạn bè" }],
        },
      ],
    },
  });
  assert.match(scopedHtml, /Cần quyền xem phản hồi của toàn bộ khách mời/);
  assert.doesNotMatch(scopedHtml, /rsvp-reminder-summary-bar/);
});

test("RsvpReminderCenter renders English copy with zero raw i18n keys", () => {
  const html = renderCenter({
    language: "en",
    summary: { ...SAMPLE_SUMMARY, canRemindNow: 0, autoEnabled: false },
  });
  assert.match(html, /Send &amp; Schedule/);
  assert.match(html, /History/);
  assert.match(html, /No guests are eligible for a reminder right now/);
  assert.match(html, /View skipped reasons/);
  assert.match(html, /Reminders apply across all guests in this wedding/);
  assert.doesNotMatch(html, /reminder\.[a-zA-Z]+/);
});
