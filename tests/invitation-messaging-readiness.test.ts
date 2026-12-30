import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { createRuntime, RuntimeContext } from "@/core/config/runtime";
import { InvitationMessaging } from "@/features/invitations";
import {
  buildSendChecklist,
  computeSmsMeter,
  getActionableChecklistItems,
  syncComposeChannel,
} from "@/features/invitations/lib/messaging-readiness";
import { createI18nInstance } from "@/i18n/client";
import { LanguageProvider } from "@/i18n/language-context";
import { WeddingAccessContext } from "@/shared/components/permission-guard";
import { ReceptionScopeContext } from "@/shared/layout/reception-scope-context";
import { WorkspaceContextProvider } from "@/shared/layout/workspace-context";

test("computeSmsMeter classifies safe, warning, and over-limit segment counts accurately", () => {
  const safe = computeSmsMeter(2);
  assert.equal(safe.tone, "safe");
  assert.equal(safe.percent, 33);

  const preferredEdge = computeSmsMeter(3);
  assert.equal(preferredEdge.tone, "safe");

  const warning = computeSmsMeter(4);
  assert.equal(warning.tone, "warning");
  assert.equal(warning.percent, 67);

  const over = computeSmsMeter(7);
  assert.equal(over.tone, "over");
  assert.equal(over.percent, 100);
});

test("syncComposeChannel aligns compose editor when a single channel is active and preserves choice when both are selected", () => {
  assert.equal(syncComposeChannel("EMAIL", ["SMS"]), "SMS");
  assert.equal(syncComposeChannel("SMS", ["EMAIL"]), "EMAIL");
  assert.equal(syncComposeChannel("SMS", ["EMAIL", "SMS"]), "SMS");
  assert.equal(syncComposeChannel("EMAIL", ["EMAIL", "SMS"]), "EMAIL");
  assert.equal(syncComposeChannel("EMAIL", []), "EMAIL");
});

test("buildSendChecklist and getActionableChecklistItems return zero alerts when ready", () => {
  const items = buildSendChecklist({
    isPublished: true,
    hasDraft: true,
    dirty: false,
    hasConflict: false,
    templateErrorCount: 0,
    previewReviewed: true,
    canViewGuests: true,
    channels: ["EMAIL"],
    selectionCount: 10,
    maxRecipients: 5000,
    deliverableCount: 10,
    missingContactCount: 0,
    planPending: false,
    planUnavailable: false,
    hasQuotaIssue: false,
    hasSmsTargets: false,
    smsPreflightPending: false,
    smsPreflightError: false,
    previewSmsOverLimit: false,
  });

  assert.equal(items.length, 5);
  assert.equal(getActionableChecklistItems(items).length, 0);
});

test("buildSendChecklist surfaces exact blocked items for unsaved draft, unreviewed preview, missing contacts, and SMS issues", () => {
  const items = buildSendChecklist({
    isPublished: false,
    hasDraft: true,
    dirty: true,
    hasConflict: false,
    templateErrorCount: 0,
    previewReviewed: false,
    canViewGuests: true,
    channels: ["SMS"],
    selectionCount: 5,
    maxRecipients: 5000,
    deliverableCount: 3,
    missingContactCount: 2,
    planPending: false,
    planUnavailable: false,
    hasQuotaIssue: false,
    hasSmsTargets: true,
    smsPreflightPending: false,
    smsPreflightError: false,
    smsPreflight: {
      recipientCount: 3,
      maximumSegments: 7,
      shortenedCount: 1,
      unsendableCount: 1,
      recommendedCopyLimit: 120,
      issues: [],
      additionalIssueCount: 0,
    },
    previewSmsOverLimit: true,
  });

  const actionable = getActionableChecklistItems(items);
  assert.equal(actionable.length, 5);
  const byId = new Map(actionable.map((item) => [item.id, item]));
  assert.equal(byId.get("published")?.status, "blocked");
  assert.equal(byId.get("draft")?.reasonKey, "unsavedDraft");
  assert.equal(byId.get("draft")?.fixStep, 1);
  assert.equal(byId.get("preview")?.reasonKey, "previewRequired");
  assert.equal(byId.get("recipients")?.reasonKey, "missingContacts");
  assert.equal(byId.get("recipients")?.fixStep, 2);
  assert.equal(byId.get("quotaAndSms")?.status, "blocked");
  assert.equal(byId.get("quotaAndSms")?.reasonKey, "smsIssues");
  assert.equal(byId.get("quotaAndSms")?.fixStep, 1);
});

test("buildSendChecklist reports warning when SMS exceeds preferred 3 segments but stays within 6", () => {
  const items = buildSendChecklist({
    isPublished: true,
    hasDraft: true,
    dirty: false,
    hasConflict: false,
    templateErrorCount: 0,
    previewReviewed: true,
    canViewGuests: true,
    channels: ["SMS"],
    selectionCount: 3,
    maxRecipients: 5000,
    deliverableCount: 3,
    missingContactCount: 0,
    planPending: false,
    planUnavailable: false,
    hasQuotaIssue: false,
    hasSmsTargets: true,
    smsPreflightPending: false,
    smsPreflightError: false,
    smsPreflight: {
      recipientCount: 3,
      maximumSegments: 5,
      shortenedCount: 0,
      unsendableCount: 0,
      recommendedCopyLimit: 160,
      issues: [],
      additionalIssueCount: 0,
    },
    previewSmsOverLimit: false,
  });

  const actionable = getActionableChecklistItems(items);
  assert.equal(actionable.length, 1);
  assert.equal(actionable[0]?.id, "quotaAndSms");
  assert.equal(actionable[0]?.status, "warning");
  assert.equal(actionable[0]?.reasonKey, "smsPreferredLimit");
});

test("InvitationMessaging starts with zero guests selected instead of auto-selecting all recipients before drafting", () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const receptionId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const runtime = createRuntime();
  try {
    runtime.queryClient.setQueryData(
      ["invitation-messaging", weddingId, receptionId, "all-recipients"],
      [
        {
          id: "guest-1",
          partyId: "party-1",
          recipientName: "Nguyễn Văn An",
          phone: "0901111111",
          email: "an@example.com",
          group: { id: "FRIENDS", name: "Bạn bè" },
          deliveryPreference: "UNASSIGNED",
        },
        {
          id: "guest-2",
          partyId: "party-2",
          recipientName: "Trần Thị Bình",
          phone: "0902222222",
          email: "binh@example.com",
          group: { id: "FAMILY", name: "Gia đình" },
          deliveryPreference: "ONLINE",
        },
      ],
    );
    runtime.queryClient.setQueryData(["invitation-messaging", weddingId, "draft"], null);

    const html = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n: createI18nInstance("vi") },
        createElement(
          LanguageProvider,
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
                    permissions: ["INVITATION_SEND", "GUEST_VIEW"],
                  },
                },
                createElement(
                  ReceptionScopeContext.Provider,
                  {
                    value: {
                      weddingId,
                      receptionId,
                      name: "Lễ Thành Hôn",
                      startsAt: "2027-01-08T04:30:00Z",
                      timezone: "Asia/Ho_Chi_Minh",
                      venueName: "Mộc Garden Wedding Hall",
                    },
                  },
                  createElement(
                    WorkspaceContextProvider,
                    null,
                    createElement(InvitationMessaging, {
                      weddingId,
                      isPublished: true,
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );

    // Opens on Step 1 (Compose) first, before Step 2 (Select recipients), with 0 guests pre-selected
    const step1Idx = html.indexOf('data-testid="messaging-step-1"');
    const step2Idx = html.indexOf('data-testid="messaging-step-2"');
    assert.ok(step1Idx > -1 && step2Idx > -1 && step1Idx < step2Idx);
    assert.match(html, /data-testid="messaging-step-1"[^>]*aria-current="step"/);
    assert.doesNotMatch(html, /data-testid="messaging-step-2"[^>]*aria-current="step"/);
    assert.match(html, /0 đã chọn/);
    assert.doesNotMatch(html, /2 đã chọn/);
    assert.match(html, /Tiêu đề email/);
  } finally {
    runtime.queryClient.clear();
  }
});
