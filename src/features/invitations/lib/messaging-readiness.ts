import type { InvitationChannel, InvitationSmsPreflight } from "../api/invitation-messaging.api";
import { MAX_SMS_SEGMENTS, PREFERRED_SMS_SEGMENTS } from "../utils/sms-segments";

export type MessagingStep = 1 | 2;

export type SmsMeterTone = "safe" | "warning" | "over";

export type SmsMeter = {
  segments: number;
  maxSegments: number;
  percent: number;
  tone: SmsMeterTone;
};

export function computeSmsMeter(segments: number): SmsMeter {
  const safeSegments = Math.max(0, Number.isFinite(segments) ? segments : 0);
  const percent = Math.min(100, Math.round((safeSegments / MAX_SMS_SEGMENTS) * 100));
  const tone: SmsMeterTone =
    safeSegments > MAX_SMS_SEGMENTS
      ? "over"
      : safeSegments > PREFERRED_SMS_SEGMENTS
        ? "warning"
        : "safe";
  return {
    segments: safeSegments,
    maxSegments: MAX_SMS_SEGMENTS,
    percent,
    tone,
  };
}

/**
 * Keeps the active compose tab aligned with the selected delivery channels so users never edit SMS
 * while unknowingly sending Email only (or vice versa).
 */
export function syncComposeChannel(
  currentCompose: InvitationChannel,
  selectedChannels: readonly InvitationChannel[],
): InvitationChannel {
  if (selectedChannels.length === 1 && selectedChannels[0]) {
    return selectedChannels[0];
  }
  return currentCompose;
}

export type SendChecklistItemId = "published" | "draft" | "preview" | "recipients" | "quotaAndSms";

export type SendChecklistStatus = "ok" | "warning" | "blocked";

export type SendChecklistItem = {
  id: SendChecklistItemId;
  status: SendChecklistStatus;
  fixStep: MessagingStep;
  reasonKey: string;
};

export function buildSendChecklist(input: {
  isPublished: boolean;
  hasDraft: boolean;
  dirty: boolean;
  hasConflict: boolean;
  templateErrorCount: number;
  previewReviewed: boolean;
  canViewGuests: boolean;
  channels: readonly InvitationChannel[];
  selectionCount: number;
  maxRecipients: number;
  deliverableCount: number;
  missingContactCount: number;
  planPending: boolean;
  planUnavailable: boolean;
  hasQuotaIssue: boolean;
  hasSmsTargets: boolean;
  smsPreflightPending: boolean;
  smsPreflightError: boolean;
  smsPreflight?: InvitationSmsPreflight;
  previewSmsOverLimit: boolean;
}): SendChecklistItem[] {
  const items: SendChecklistItem[] = [];

  items.push({
    id: "published",
    status: input.isPublished ? "ok" : "blocked",
    fixStep: 2,
    reasonKey: input.isPublished ? "ready" : "notPublished",
  });

  const draftBlocked =
    !input.hasDraft || input.dirty || input.hasConflict || input.templateErrorCount > 0;
  items.push({
    id: "draft",
    status: draftBlocked ? "blocked" : "ok",
    fixStep: 1,
    reasonKey: !input.hasDraft
      ? "noDraft"
      : input.hasConflict
        ? "conflict"
        : input.templateErrorCount > 0
          ? "invalidTemplate"
          : input.dirty
            ? "unsavedDraft"
            : "ready",
  });

  items.push({
    id: "preview",
    status: input.previewReviewed && !input.dirty ? "ok" : "blocked",
    fixStep: 1,
    reasonKey: input.previewReviewed && !input.dirty ? "ready" : "previewRequired",
  });

  const recipientsBlocked =
    !input.canViewGuests ||
    input.channels.length === 0 ||
    input.selectionCount === 0 ||
    input.deliverableCount === 0 ||
    input.selectionCount > input.maxRecipients ||
    input.missingContactCount > 0;
  items.push({
    id: "recipients",
    status: recipientsBlocked ? "blocked" : "ok",
    fixStep: 2,
    reasonKey: !input.canViewGuests
      ? "noGuestAccess"
      : input.channels.length === 0
        ? "noChannel"
        : input.selectionCount === 0 || input.deliverableCount === 0
          ? "noRecipients"
          : input.selectionCount > input.maxRecipients
            ? "tooManyRecipients"
            : input.missingContactCount > 0
              ? "missingContacts"
              : "ready",
  });

  let quotaAndSmsStatus: SendChecklistStatus = "ok";
  let quotaAndSmsReason = "ready";
  if (input.planPending) {
    quotaAndSmsStatus = "warning";
    quotaAndSmsReason = "planChecking";
  } else if (input.planUnavailable) {
    quotaAndSmsStatus = "warning";
    quotaAndSmsReason = "planUnavailable";
  } else if (input.hasQuotaIssue) {
    quotaAndSmsStatus = "blocked";
    quotaAndSmsReason = "quotaExceeded";
  } else if (input.hasSmsTargets) {
    if (input.smsPreflightPending) {
      quotaAndSmsStatus = "warning";
      quotaAndSmsReason = "smsPreflightPending";
    } else if (input.smsPreflightError) {
      quotaAndSmsStatus = "blocked";
      quotaAndSmsReason = "smsPreflightError";
    } else if (
      input.previewSmsOverLimit ||
      (input.smsPreflight &&
        (input.smsPreflight.unsendableCount > 0 || input.smsPreflight.shortenedCount > 0))
    ) {
      quotaAndSmsStatus = "blocked";
      quotaAndSmsReason = "smsIssues";
    } else if (input.smsPreflight && input.smsPreflight.maximumSegments > PREFERRED_SMS_SEGMENTS) {
      quotaAndSmsStatus = "warning";
      quotaAndSmsReason = "smsPreferredLimit";
    }
  }

  items.push({
    id: "quotaAndSms",
    status: quotaAndSmsStatus,
    fixStep: quotaAndSmsReason === "smsIssues" ? 1 : 2,
    reasonKey: quotaAndSmsReason,
  });

  return items;
}

/** Returns only actionable (blocked or warning) items so ready states stay clutter-free. */
export function getActionableChecklistItems(
  checklist: readonly SendChecklistItem[],
): SendChecklistItem[] {
  return checklist.filter((item) => item.status !== "ok");
}

export const AI_TONE_PRESET_KEYS = ["formal", "warm", "concise"] as const;
export type AiTonePresetKey = (typeof AI_TONE_PRESET_KEYS)[number];
