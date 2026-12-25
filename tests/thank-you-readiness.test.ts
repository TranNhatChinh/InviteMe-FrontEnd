import assert from "node:assert/strict";
import test from "node:test";
import {
  buildThankYouChecklist,
  computeThankYouSmsMeter,
  getActionableThankYouChecklist,
  groupDuplicateContacts,
  resolveEffectiveSendGuestIds,
  syncThankYouEditorChannel,
} from "@/features/ai-thank-you/lib/thank-you-readiness";

test("computeThankYouSmsMeter classifies safe, warning, and over-limit segments", () => {
  assert.deepEqual(computeThankYouSmsMeter(1), {
    segments: 1,
    maxSegments: 3,
    percent: 33,
    tone: "safe",
  });
  assert.deepEqual(computeThankYouSmsMeter(3), {
    segments: 3,
    maxSegments: 3,
    percent: 100,
    tone: "warning",
  });
  assert.deepEqual(computeThankYouSmsMeter(4), {
    segments: 4,
    maxSegments: 3,
    percent: 100,
    tone: "over",
  });
});

test("syncThankYouEditorChannel aligns active tab when only one channel is enabled", () => {
  assert.equal(syncThankYouEditorChannel("EMAIL", ["SMS"]), "SMS");
  assert.equal(syncThankYouEditorChannel("SMS", ["EMAIL"]), "EMAIL");
  assert.equal(syncThankYouEditorChannel("SMS", ["EMAIL", "SMS"]), "SMS");
  assert.equal(syncThankYouEditorChannel("EMAIL", []), "EMAIL");
});

test("buildThankYouChecklist returns zero actionable items when all requirements pass", () => {
  const checklist = buildThankYouChecklist({
    hasActiveTemplate: true,
    hasConflict: false,
    hasBrokenMark: false,
    hasFixedPronounWarning: false,
    channels: ["EMAIL", "SMS"],
    selectedCount: 15,
    maxRecipients: 5000,
    missingContactCount: 0,
    smsContentBlank: false,
    smsChecking: false,
    smsPreviewFailed: false,
    smsIssueCount: 0,
  });

  assert.equal(getActionableThankYouChecklist(checklist).length, 0);
});

test("buildThankYouChecklist surfaces exact blockers and fix steps for missing template, contacts, and SMS issues", () => {
  const checklist = buildThankYouChecklist({
    hasActiveTemplate: false,
    hasConflict: false,
    hasBrokenMark: true,
    hasFixedPronounWarning: false,
    channels: ["SMS"],
    selectedCount: 3,
    maxRecipients: 5000,
    missingContactCount: 1,
    smsContentBlank: false,
    smsChecking: false,
    smsPreviewFailed: false,
    smsIssueCount: 2,
  });

  const actionable = getActionableThankYouChecklist(checklist);
  assert.deepEqual(
    actionable.map((item) => [item.id, item.status, item.reasonKey, item.fixStep]),
    [
      ["template", "blocked", "noTemplate", 1],
      ["pronouns", "blocked", "brokenMark", 1],
      ["recipients", "blocked", "missingContacts", 2],
      ["sms", "blocked", "smsIssues", 1],
    ],
  );
});

test("groupDuplicateContacts clusters shared emails/phones and resolves SINGLE vs SEPARATE send ids", () => {
  const guests = [
    { id: "g1", plainName: "Nguyễn An", email: "an@example.com", phone: "0901234567" },
    { id: "g2", plainName: "Nguyen An", email: "AN@example.com", phone: null },
    { id: "g3", plainName: "Trần Bình", email: "binh@example.com", phone: "0907654321" },
  ];

  const groups = groupDuplicateContacts(guests);
  assert.equal(groups.length, 1);
  assert.deepEqual(
    groups[0]?.members.map((m) => m.id),
    ["g1", "g2"],
  );

  const singleDefault = resolveEffectiveSendGuestIds(["g1", "g2", "g3"], groups, "SINGLE", {});
  assert.deepEqual(singleDefault, ["g1", "g3"]);

  const singleChosen = resolveEffectiveSendGuestIds(["g1", "g2", "g3"], groups, "SINGLE", {
    [groups[0]!.key]: "g2",
  });
  assert.deepEqual(singleChosen, ["g2", "g3"]);

  const separate = resolveEffectiveSendGuestIds(["g1", "g2", "g3"], groups, "SEPARATE", {});
  assert.deepEqual(separate, ["g1", "g2", "g3"]);
});
