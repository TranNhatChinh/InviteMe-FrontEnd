import assert from "node:assert/strict";
import test from "node:test";
import type { InvitationBatch } from "@/features/invitations/api/invitation-messaging.api";
import {
  buildInvitationSendBodies,
  isRecipientEligibleForChannels,
  mergeInvitationBatches,
  parseStoredBatchIds,
  partitionInvitationRecipients,
} from "@/features/invitations/utils/recipient-routing";

const guestBoth = {
  id: "both",
  recipientName: "An",
  email: "an@example.test",
  phone: "0901111111",
};
const guestEmailOnly = {
  id: "email-only",
  recipientName: "Bình",
  email: "binh@example.test",
  phone: null,
};
const guestPhoneOnly = {
  id: "phone-only",
  recipientName: "Chi",
  email: "   ",
  phone: "0902222222",
};
const guestNeither = {
  id: "neither",
  recipientName: "Dũng",
  email: "",
  phone: " ",
};
const guests = [guestBoth, guestEmailOnly, guestPhoneOnly, guestNeither];
test("deduplicate contacts within a shared invitation by channel, preserving separate invitations", () => {
  const listed = [
    { ...guestBoth, partyId: "a" },
    { ...guestBoth, id: "mai", email: "AN@example.test", phone: "+84 901 111 111", partyId: "a" },
    { ...guestBoth, id: "other", partyId: "b" },
    { ...guestEmailOnly, partyId: "a" },
  ];
  const routing = partitionInvitationRecipients(
    listed,
    listed.map((g) => g.id),
    ["EMAIL", "SMS"],
  );
  assert.deepEqual(routing.emailIds, ["both", "other", "email-only"]);
  assert.deepEqual(routing.smsIds, ["both", "other"]);
  assert.deepEqual(routing.missingIds, []);
  assert.deepEqual(partitionInvitationRecipients(listed, ["mai"], ["EMAIL"]).emailIds, ["mai"]);
});

test("eligibility checks follow selected channels strictly", () => {
  assert.equal(isRecipientEligibleForChannels(guestBoth, ["EMAIL"]), true);
  assert.equal(isRecipientEligibleForChannels(guestEmailOnly, ["EMAIL"]), true);
  assert.equal(isRecipientEligibleForChannels(guestPhoneOnly, ["EMAIL"]), false);
  assert.equal(isRecipientEligibleForChannels(guestNeither, ["EMAIL"]), false);

  assert.equal(isRecipientEligibleForChannels(guestBoth, ["SMS"]), true);
  assert.equal(isRecipientEligibleForChannels(guestEmailOnly, ["SMS"]), false);
  assert.equal(isRecipientEligibleForChannels(guestPhoneOnly, ["SMS"]), true);
  assert.equal(isRecipientEligibleForChannels(guestNeither, ["SMS"]), false);

  assert.equal(isRecipientEligibleForChannels(guestBoth, ["EMAIL", "SMS"]), true);
  assert.equal(isRecipientEligibleForChannels(guestEmailOnly, ["EMAIL", "SMS"]), true);
  assert.equal(isRecipientEligibleForChannels(guestPhoneOnly, ["EMAIL", "SMS"]), true);
  assert.equal(isRecipientEligibleForChannels(guestNeither, ["EMAIL", "SMS"]), false);

  // Before a channel is chosen, only guests without any contact are already known to be unreachable.
  assert.equal(isRecipientEligibleForChannels(guestBoth, []), true);
  assert.equal(isRecipientEligibleForChannels(guestEmailOnly, []), true);
  assert.equal(isRecipientEligibleForChannels(guestPhoneOnly, []), true);
  assert.equal(isRecipientEligibleForChannels(guestNeither, []), false);
});

test("partitionInvitationRecipients separates missing contacts per channel and routes partial contacts", () => {
  const emailOnly = partitionInvitationRecipients(
    guests,
    ["both", "email-only", "phone-only", "neither", "stale"],
    ["EMAIL"],
  );
  assert.deepEqual(emailOnly.emailIds, ["both", "email-only"]);
  assert.deepEqual(emailOnly.smsIds, []);
  assert.deepEqual(emailOnly.missingIds, ["phone-only", "neither", "stale"]);
  assert.equal(emailOnly.needsSplitBatches, false);

  const smsOnly = partitionInvitationRecipients(
    guests,
    ["both", "email-only", "phone-only", "neither"],
    ["SMS"],
  );
  assert.deepEqual(smsOnly.emailIds, []);
  assert.deepEqual(smsOnly.smsIds, ["both", "phone-only"]);
  assert.deepEqual(smsOnly.missingIds, ["email-only", "neither"]);
  assert.equal(smsOnly.needsSplitBatches, false);

  const mixedBoth = partitionInvitationRecipients(
    guests,
    ["both", "email-only", "phone-only", "neither"],
    ["EMAIL", "SMS"],
  );
  assert.deepEqual(mixedBoth.emailIds, ["both", "email-only"]);
  assert.deepEqual(mixedBoth.smsIds, ["both", "phone-only"]);
  assert.deepEqual(mixedBoth.missingIds, ["neither"]);
  assert.equal(mixedBoth.bothCount, 1);
  assert.equal(mixedBoth.emailOnlyCount, 1);
  assert.equal(mixedBoth.smsOnlyCount, 1);
  assert.equal(mixedBoth.needsSplitBatches, true);
});

test("buildInvitationSendBodies splits batches only when partial contacts require different channel targets", () => {
  const mixedRouting = partitionInvitationRecipients(
    guests,
    ["both", "email-only", "phone-only"],
    ["EMAIL", "SMS"],
  );
  assert.deepEqual(
    buildInvitationSendBodies({
      routing: mixedRouting,
      selectedIds: ["both", "email-only", "phone-only"],
      channels: ["EMAIL", "SMS"],
      groupId: "group-1",
      isCompleteSingleGroupSelection: true,
    }),
    [
      { guestIds: ["both", "email-only"], channels: ["EMAIL"] },
      { guestIds: ["both", "phone-only"], channels: ["SMS"] },
    ],
  );

  const uniformBothRouting = partitionInvitationRecipients(guests, ["both"], ["EMAIL", "SMS"]);
  assert.deepEqual(
    buildInvitationSendBodies({
      routing: uniformBothRouting,
      selectedIds: ["both"],
      channels: ["EMAIL", "SMS"],
      groupId: "group-1",
      isCompleteSingleGroupSelection: true,
    }),
    [{ groupId: "group-1", channels: ["EMAIL", "SMS"] }],
  );

  const emailOnlyUnderBothChannels = partitionInvitationRecipients(
    guests,
    ["email-only"],
    ["EMAIL", "SMS"],
  );
  assert.deepEqual(
    buildInvitationSendBodies({
      routing: emailOnlyUnderBothChannels,
      selectedIds: ["email-only"],
      channels: ["EMAIL", "SMS"],
      groupId: "",
      isCompleteSingleGroupSelection: false,
    }),
    [{ guestIds: ["email-only"], channels: ["EMAIL"] }],
  );
});

test("mergeInvitationBatches and parseStoredBatchIds aggregate split batches accurately", () => {
  assert.deepEqual(parseStoredBatchIds("batch-1, batch-2 , "), ["batch-1", "batch-2"]);
  assert.deepEqual(parseStoredBatchIds(""), []);

  const emailBatch: InvitationBatch = {
    id: "batch-email",
    status: "SENT",
    totalCount: 2,
    sentCount: 2,
    failedCount: 0,
    pendingCount: 0,
    acceptedCount: 0,
    deliveredCount: 0,
    unknownCount: 0,
    simulatedCount: 0,
    createdAt: "2026-01-01T10:00:00Z",
    jobs: [
      {
        id: "job-1",
        guestId: "both",
        channel: "EMAIL",
        recipient: "an@example.test",
        status: "SENT",
        attemptCount: 1,
        errorCode: null,
        sentAt: "2026-01-01T10:00:05Z",
      },
      {
        id: "job-2",
        guestId: "email-only",
        channel: "EMAIL",
        recipient: "binh@example.test",
        status: "SENT",
        attemptCount: 1,
        errorCode: null,
        sentAt: "2026-01-01T10:00:06Z",
      },
    ],
  };

  const smsBatch: InvitationBatch = {
    id: "batch-sms",
    status: "PARTIAL_FAILED",
    totalCount: 2,
    sentCount: 1,
    failedCount: 1,
    pendingCount: 0,
    acceptedCount: 0,
    deliveredCount: 0,
    unknownCount: 0,
    simulatedCount: 0,
    createdAt: "2026-01-01T10:00:10Z",
    jobs: [
      {
        id: "job-3",
        guestId: "both",
        channel: "SMS",
        recipient: "0901111111",
        status: "SENT",
        attemptCount: 1,
        errorCode: null,
        sentAt: "2026-01-01T10:00:11Z",
      },
      {
        id: "job-4",
        guestId: "phone-only",
        channel: "SMS",
        recipient: "0902222222",
        status: "FAILED",
        attemptCount: 1,
        errorCode: "SMS_CARRIER_REJECTED",
        sentAt: null,
      },
    ],
  };

  const merged = mergeInvitationBatches([emailBatch, smsBatch]);
  assert.ok(merged);
  assert.equal(merged.id, "batch-email,batch-sms");
  assert.equal(merged.status, "PARTIAL_FAILED");
  assert.equal(merged.totalCount, 4);
  assert.equal(merged.sentCount, 3);
  assert.equal(merged.failedCount, 1);
  assert.equal(merged.jobs.length, 4);
  assert.equal(merged.createdAt, "2026-01-01T10:00:10Z");
});
