export type ThankYouStep = 1 | 2;
export type ThankYouTone = "WARM" | "FORMAL" | "FRIENDLY";
export type ThankYouChannel = "EMAIL" | "SMS";

export const THANK_YOU_TONES: readonly ThankYouTone[] = ["WARM", "FORMAL", "FRIENDLY"];
export const THANK_YOU_MAX_SMS_SEGMENTS = 3;
export const THANK_YOU_AI_HINT_KEYS = ["remoteGuests", "cozyParty", "shortWarm"] as const;
export type ThankYouAiHintKey = (typeof THANK_YOU_AI_HINT_KEYS)[number];

export type ThankYouSmsMeterTone = "safe" | "warning" | "over";

export type ThankYouSmsMeter = {
  segments: number;
  maxSegments: number;
  percent: number;
  tone: ThankYouSmsMeterTone;
};

/** Computes a compact 3-segment SMS budget meter for thank-you SMS messages. */
export function computeThankYouSmsMeter(segments: number): ThankYouSmsMeter {
  const safe = Math.max(0, Number.isFinite(segments) ? segments : 0);
  const percent = Math.min(100, Math.round((safe / THANK_YOU_MAX_SMS_SEGMENTS) * 100));
  const tone: ThankYouSmsMeterTone =
    safe > THANK_YOU_MAX_SMS_SEGMENTS
      ? "over"
      : safe === THANK_YOU_MAX_SMS_SEGMENTS
        ? "warning"
        : "safe";
  return {
    segments: safe,
    maxSegments: THANK_YOU_MAX_SMS_SEGMENTS,
    percent,
    tone,
  };
}

/** Keeps the active compose tab aligned when only a single channel is enabled. */
export function syncThankYouEditorChannel(
  current: ThankYouChannel,
  enabledChannels: readonly string[],
): ThankYouChannel {
  if (
    enabledChannels.length === 1 &&
    (enabledChannels[0] === "EMAIL" || enabledChannels[0] === "SMS")
  ) {
    return enabledChannels[0];
  }
  return current;
}

export type ThankYouChecklistItemId = "template" | "pronouns" | "recipients" | "sms";

export type ThankYouChecklistStatus = "ok" | "warning" | "blocked";

export type ThankYouChecklistItem = {
  id: ThankYouChecklistItemId;
  status: ThankYouChecklistStatus;
  fixStep: ThankYouStep;
  reasonKey: string;
};

export function buildThankYouChecklist(input: {
  hasActiveTemplate: boolean;
  hasConflict: boolean;
  hasBrokenMark: boolean;
  hasFixedPronounWarning: boolean;
  channels: readonly string[];
  selectedCount: number;
  maxRecipients: number;
  missingContactCount: number;
  smsContentBlank: boolean;
  smsChecking: boolean;
  smsPreviewFailed: boolean;
  smsIssueCount: number;
}): ThankYouChecklistItem[] {
  const items: ThankYouChecklistItem[] = [];

  const templateBlocked = !input.hasActiveTemplate || input.hasConflict;
  items.push({
    id: "template",
    status: templateBlocked ? "blocked" : "ok",
    fixStep: 1,
    reasonKey: !input.hasActiveTemplate ? "noTemplate" : input.hasConflict ? "conflict" : "ready",
  });

  items.push({
    id: "pronouns",
    status: input.hasBrokenMark ? "blocked" : input.hasFixedPronounWarning ? "warning" : "ok",
    fixStep: 1,
    reasonKey: input.hasBrokenMark
      ? "brokenMark"
      : input.hasFixedPronounWarning
        ? "fixedPronouns"
        : "ready",
  });

  const recipientsBlocked =
    input.channels.length === 0 ||
    input.selectedCount === 0 ||
    input.selectedCount > input.maxRecipients ||
    input.missingContactCount > 0;
  items.push({
    id: "recipients",
    status: recipientsBlocked ? "blocked" : "ok",
    fixStep: 2,
    reasonKey:
      input.channels.length === 0
        ? "noChannel"
        : input.selectedCount === 0
          ? "noRecipients"
          : input.selectedCount > input.maxRecipients
            ? "tooManyRecipients"
            : input.missingContactCount > 0
              ? "missingContacts"
              : "ready",
  });

  const wantsSms = input.channels.includes("SMS");
  let smsStatus: ThankYouChecklistStatus = "ok";
  let smsReason = "ready";
  if (wantsSms) {
    if (input.smsContentBlank) {
      smsStatus = "blocked";
      smsReason = "smsBlank";
    } else if (input.smsChecking) {
      smsStatus = "warning";
      smsReason = "smsChecking";
    } else if (input.smsPreviewFailed) {
      smsStatus = "blocked";
      smsReason = "smsPreviewFailed";
    } else if (input.smsIssueCount > 0) {
      smsStatus = "blocked";
      smsReason = "smsIssues";
    }
  }
  items.push({
    id: "sms",
    status: smsStatus,
    fixStep: smsReason === "smsBlank" || smsReason === "smsIssues" ? 1 : 2,
    reasonKey: smsReason,
  });

  return items;
}

/** Returns only active blockers or warnings so ready states stay clean. */
export function getActionableThankYouChecklist(
  checklist: readonly ThankYouChecklistItem[],
): ThankYouChecklistItem[] {
  return checklist.filter((item) => item.status !== "ok");
}

export function normalizeDuplicatePersonName(value: string): string {
  return value
    .trim()
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export type DuplicateCheckRecipient = {
  id: string;
  plainName: string;
  email?: string | null;
  phone?: string | null;
};

/** Groups selected recipients that share an email or phone number into connected clusters. */
export function groupDuplicateContacts<T extends DuplicateCheckRecipient>(
  guests: readonly T[],
): Array<{ key: string; members: T[] }> {
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    const p = parent.get(id) ?? id;
    if (p === id) return id;
    const root = find(p);
    parent.set(id, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  const byKey = new Map<string, string>();
  for (const guest of guests) {
    parent.set(guest.id, guest.id);
    const nameKey = normalizeDuplicatePersonName(guest.plainName);
    const email = guest.email?.trim().toLowerCase() ?? "";
    const phone = (guest.phone ?? "").replace(/\D/g, "");
    const keys: string[] = [];
    if (email) keys.push(`EMAIL|${email}`);
    if (phone.length >= 7) keys.push(`PHONE|${phone}`);
    if (nameKey && email) keys.push(`NAME_EMAIL|${nameKey}|${email}`);
    if (nameKey && phone.length >= 7) keys.push(`NAME_PHONE|${nameKey}|${phone}`);
    for (const k of keys) {
      const prev = byKey.get(k);
      if (prev) union(prev, guest.id);
      else byKey.set(k, guest.id);
    }
  }
  const grouped = new Map<string, T[]>();
  for (const guest of guests) {
    const root = find(guest.id);
    const arr = grouped.get(root) ?? [];
    arr.push(guest);
    grouped.set(root, arr);
  }
  return [...grouped.entries()]
    .filter(([, members]) => members.length > 1)
    .map(([key, members]) => ({ key, members }));
}

export function resolveEffectiveSendGuestIds<T extends DuplicateCheckRecipient>(
  selectedGuestIds: readonly string[],
  duplicateGroups: readonly { key: string; members: readonly T[] }[],
  strategy: "SINGLE" | "SEPARATE",
  sourceChoice: Readonly<Record<string, string>>,
): string[] {
  if (duplicateGroups.length === 0 || strategy === "SEPARATE") {
    return [...selectedGuestIds];
  }
  const dropped = new Set<string>();
  for (const group of duplicateGroups) {
    const chosen =
      group.members.find((m) => m.id === sourceChoice[group.key])?.id ?? group.members[0]?.id;
    for (const member of group.members) {
      if (member.id !== chosen) dropped.add(member.id);
    }
  }
  return selectedGuestIds.filter((id) => !dropped.has(id));
}
