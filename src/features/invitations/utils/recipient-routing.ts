import type { MessageRecipient } from "@/shared/lib/message-recipients";
import type {
  InvitationBatch,
  InvitationChannel,
  InvitationSendBody,
} from "../api/invitation-messaging.api";

export function hasRecipientEmail(guest: Pick<MessageRecipient, "email">): boolean {
  return Boolean(guest.email?.trim());
}

export function hasRecipientPhone(guest: Pick<MessageRecipient, "phone">): boolean {
  return Boolean(guest.phone?.trim());
}

/**
 * Checks whether a guest can receive an invitation via at least one of the selected channels.
 * - EMAIL only: requires email
 * - SMS only: requires phone
 * - EMAIL + SMS: requires email OR phone (guests with only email get Email; guests with only phone get SMS)
 * - No channel selected: requires email OR phone, so guests without any contact stay listed as missing one
 */
export function isRecipientEligibleForChannels(
  guest: Pick<MessageRecipient, "email" | "phone">,
  channels: readonly InvitationChannel[],
): boolean {
  if (!channels.length) return hasRecipientEmail(guest) || hasRecipientPhone(guest);
  const wantsEmail = channels.includes("EMAIL");
  const wantsSms = channels.includes("SMS");
  if (wantsEmail && wantsSms) return hasRecipientEmail(guest) || hasRecipientPhone(guest);
  if (wantsEmail) return hasRecipientEmail(guest);
  if (wantsSms) return hasRecipientPhone(guest);
  return false;
}

export type InvitationRecipientRouting = {
  emailIds: string[];
  smsIds: string[];
  missingIds: string[];
  emailOnlyCount: number;
  smsOnlyCount: number;
  bothCount: number;
  needsSplitBatches: boolean;
};

/**
 * Partitions selected guest IDs by what channels they can actually receive.
 * Guests that cannot receive ANY of the chosen channels (or are stale/missing) are placed in `missingIds`.
 */
export function partitionInvitationRecipients(
  recipients: readonly MessageRecipient[],
  selectedIds: readonly string[],
  channels: readonly InvitationChannel[],
): InvitationRecipientRouting {
  if (!channels.length) {
    return {
      emailIds: [],
      smsIds: [],
      missingIds: [],
      emailOnlyCount: 0,
      smsOnlyCount: 0,
      bothCount: 0,
      needsSplitBatches: false,
    };
  }

  const sent = new Set<string>();
  const byId = new Map(recipients.map((guest) => [guest.id, guest]));
  const wantsEmail = channels.includes("EMAIL");
  const wantsSms = channels.includes("SMS");

  const emailIds: string[] = [];
  const smsIds: string[] = [];
  const missingIds: string[] = [];
  let emailOnlyCount = 0;
  let smsOnlyCount = 0;
  let bothCount = 0;

  for (const id of selectedIds) {
    const guest = byId.get(id);
    if (!guest) {
      missingIds.push(id);
      continue;
    }
    const emailKey = (guest.partyId ?? guest.id) + ":email:" + guest.email?.trim().toLowerCase();
    const phoneKey =
      (guest.partyId ?? guest.id) + ":sms:" + guest.phone?.replace(/\D/g, "").replace(/^84/, "0");
    const hasEmail = wantsEmail && hasRecipientEmail(guest);
    const hasSms = wantsSms && hasRecipientPhone(guest);
    const canEmail = hasEmail && !sent.has(emailKey);
    const canSms = hasSms && !sent.has(phoneKey);
    if (canEmail) sent.add(emailKey);
    if (canSms) sent.add(phoneKey);
    if (!canEmail && !canSms && (hasEmail || hasSms)) continue;

    if (!canEmail && !canSms) {
      missingIds.push(id);
      continue;
    }
    if (canEmail) emailIds.push(id);
    if (canSms) smsIds.push(id);

    if (canEmail && canSms) bothCount += 1;
    else if (canEmail) emailOnlyCount += 1;
    else if (canSms) smsOnlyCount += 1;
  }

  const needsSplitBatches =
    wantsEmail &&
    wantsSms &&
    emailIds.length > 0 &&
    smsIds.length > 0 &&
    (emailOnlyCount > 0 || smsOnlyCount > 0);

  return {
    emailIds,
    smsIds,
    missingIds,
    emailOnlyCount,
    smsOnlyCount,
    bothCount,
    needsSplitBatches,
  };
}

/**
 * Builds 1 or 2 backend send payloads depending on whether every selected recipient
 * supports every requested channel or whether Email and SMS need separate recipient lists.
 */
export function buildInvitationSendBodies(params: {
  routing: InvitationRecipientRouting;
  selectedIds: readonly string[];
  channels: readonly InvitationChannel[];
  groupId: string;
  isCompleteSingleGroupSelection: boolean;
}): InvitationSendBody[] {
  const { routing, channels, groupId, isCompleteSingleGroupSelection } = params;
  const wantsEmail = channels.includes("EMAIL");
  const wantsSms = channels.includes("SMS");
  const canUseGroupId = isCompleteSingleGroupSelection && routing.missingIds.length === 0;

  if (wantsEmail && wantsSms) {
    if (routing.emailIds.length > 0 && routing.smsIds.length > 0) {
      if (!routing.needsSplitBatches) {
        return [
          canUseGroupId
            ? { groupId, channels: ["EMAIL", "SMS"] }
            : { guestIds: [...routing.emailIds], channels: ["EMAIL", "SMS"] },
        ];
      }
      return [
        { guestIds: [...routing.emailIds], channels: ["EMAIL"] },
        { guestIds: [...routing.smsIds], channels: ["SMS"] },
      ];
    }
    if (routing.emailIds.length > 0) {
      return [
        canUseGroupId
          ? { groupId, channels: ["EMAIL"] }
          : { guestIds: [...routing.emailIds], channels: ["EMAIL"] },
      ];
    }
    if (routing.smsIds.length > 0) {
      return [
        canUseGroupId
          ? { groupId, channels: ["SMS"] }
          : { guestIds: [...routing.smsIds], channels: ["SMS"] },
      ];
    }
    return [];
  }

  if (wantsEmail && routing.emailIds.length > 0) {
    return [
      canUseGroupId
        ? { groupId, channels: ["EMAIL"] }
        : { guestIds: [...routing.emailIds], channels: ["EMAIL"] },
    ];
  }

  if (wantsSms && routing.smsIds.length > 0) {
    return [
      canUseGroupId
        ? { groupId, channels: ["SMS"] }
        : { guestIds: [...routing.smsIds], channels: ["SMS"] },
    ];
  }

  return [];
}

/**
 * Merges multiple batches (e.g. a split Email + SMS send) into a unified view
 * matching the backend's InvitationMessagingStore status aggregation order.
 */
export function mergeInvitationBatches(
  batches: readonly InvitationBatch[],
): InvitationBatch | undefined {
  const first = batches[0];
  if (!first) return undefined;
  if (batches.length === 1) return first;

  const jobs = batches.flatMap((batch) => batch.jobs);
  const totalCount = batches.reduce((sum, batch) => sum + batch.totalCount, 0);
  const sentCount = batches.reduce((sum, batch) => sum + batch.sentCount, 0);
  const failedCount = batches.reduce((sum, batch) => sum + batch.failedCount, 0);
  const pendingCount = batches.reduce((sum, batch) => sum + batch.pendingCount, 0);
  const acceptedCount = batches.reduce((sum, batch) => sum + (batch.acceptedCount ?? 0), 0);
  const deliveredCount = batches.reduce((sum, batch) => sum + (batch.deliveredCount ?? 0), 0);
  const unknownCount = batches.reduce((sum, batch) => sum + (batch.unknownCount ?? 0), 0);
  const simulatedCount = batches.reduce((sum, batch) => sum + (batch.simulatedCount ?? 0), 0);

  const status: InvitationBatch["status"] =
    totalCount === 0
      ? "SENT"
      : pendingCount > 0
        ? "PENDING"
        : unknownCount > 0
          ? "NEEDS_REVIEW"
          : failedCount === totalCount
            ? "FAILED"
            : failedCount > 0
              ? "PARTIAL_FAILED"
              : acceptedCount > 0
                ? "ACCEPTED"
                : simulatedCount === totalCount
                  ? "SIMULATED"
                  : simulatedCount > 0
                    ? "COMPLETED"
                    : deliveredCount === totalCount
                      ? "DELIVERED"
                      : "SENT";

  const latestCreatedAt =
    batches
      .map((batch) => batch.createdAt)
      .sort()
      .at(-1) ?? first.createdAt;

  return {
    id: batches.map((batch) => batch.id).join(","),
    status,
    totalCount,
    sentCount,
    failedCount,
    pendingCount,
    acceptedCount,
    deliveredCount,
    unknownCount,
    simulatedCount,
    createdAt: latestCreatedAt,
    jobs,
  };
}

export function parseStoredBatchIds(raw: string): string[] {
  return raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}
