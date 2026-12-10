export type AuditFilterGroupKey =
  | "guests"
  | "checkIn"
  | "rsvp"
  | "invitations"
  | "seating"
  | "gifts"
  | "thankYou"
  | "website"
  | "cohosts"
  | "wedding";

export type AuditEntityOption = {
  value: string;
  actions: readonly string[];
};

export type AuditFilterGroup = {
  key: AuditFilterGroupKey;
  entities: readonly AuditEntityOption[];
};

export const AUDIT_FILTER_GROUPS: readonly AuditFilterGroup[] = [
  {
    key: "guests",
    entities: [
      {
        value: "reception_invitations",
        actions: [
          "GUEST_CREATED",
          "GUEST_UPDATED",
          "GUEST_ARCHIVED",
          "GUEST_RESTORED",
          "GUEST_IMPORT_UPDATED",
          "GUEST_WALK_IN",
          "INVITED_COMPANIONS_ADDED",
          "RSVP_EXTRA_PLACES_ALLOCATED",
          "INVITATION_HAND_DELIVERY_UPDATED",
          "INVITATION_PRINT_CARDS_EXPORTED",
          "THANK_YOU_RECIPIENT_PROFILES_LINKED",
        ],
      },
      { value: "parties", actions: ["PARTY_UPDATED", "GUEST_IMPORT_UPDATED"] },
      { value: "guests", actions: ["PARTY_MEMBER_CREATED", "PARTY_MEMBER_ARCHIVED"] },
      { value: "wedding_guests", actions: ["GUEST_RECEPTIONS_UPDATED"] },
      { value: "invitation_slots", actions: ["SLOT_REGISTRATION_UPDATED", "SEAT_NEEDS_ATTENTION"] },
      { value: "idempotency_receipts", actions: ["GUESTS_IMPORTED"] },
    ],
  },
  {
    key: "checkIn",
    entities: [
      { value: "guest_check_ins", actions: ["GUEST_CHECKED_IN", "GUEST_CHECK_IN_VOIDED"] },
      { value: "reception_arrival_records", actions: ["GUEST_WALK_IN", "GUEST_CHECKED_IN"] },
    ],
  },
  {
    key: "rsvp",
    entities: [
      { value: "rsvp_responses", actions: ["RSVP_NOTE_UPDATED", "RSVP_OVER_LIMIT_ACCEPTED"] },
      {
        value: "rsvp_change_requests",
        actions: ["RSVP_CHANGE_REQUESTED", "RSVP_CHANGE_APPROVED", "RSVP_CHANGE_REJECTED"],
      },
      { value: "invitation_rsvp_locks", actions: ["RSVP_LOCKED", "RSVP_UNLOCKED"] },
      { value: "reception_rsvp_policies", actions: ["RSVP_POLICY_CHANGED"] },
      { value: "wedding_rsvp_settings", actions: ["CHECKIN_POLICY_CHANGED"] },
    ],
  },
  {
    key: "invitations",
    entities: [
      { value: "invitation_design", actions: ["INVITATION_PUBLISHED", "INVITATION_UNPUBLISHED"] },
      {
        value: "reception_invitation",
        actions: ["INVITATION_PUBLISHED", "INVITATION_UNPUBLISHED"],
      },
      {
        value: "invitation_drafts",
        actions: ["INVITATION_DRAFT_SAVED", "INVITATION_SMS_DRAFT_GENERATED"],
      },
      {
        value: "invitation_send_batches",
        actions: ["INVITATIONS_QUEUED", "INVITATIONS_RETRY_REQUESTED"],
      },
      {
        value: "invitation_send_jobs",
        actions: [
          "INVITATION_SENT",
          "INVITATION_SMS_ACCEPTED",
          "INVITATION_SMS_PROVIDER_STATUS_UPDATED",
          "INVITATION_DELIVERY_FAILED",
          "INVITATION_DELIVERY_RETRY_SCHEDULED",
          "INVITATION_SMS_SIMULATED",
          "INVITATION_SMS_OUTCOME_UNKNOWN",
          "INVITATION_TEST_SENT",
        ],
      },
    ],
  },
  {
    key: "seating",
    entities: [{ value: "seat_assignments", actions: ["SEAT_NEEDS_ATTENTION"] }],
  },
  {
    key: "gifts",
    entities: [
      { value: "gifts", actions: ["GIFT_ITEM_DECLARED", "GIFT_ITEM_WITHDRAWN", "GIFT_PROOF_SENT"] },
      {
        value: "gift_bank_accounts",
        actions: [
          "GIFT_ACCOUNT_ADDED",
          "GIFT_ACCOUNT_REMOVED",
          "GIFT_ACCOUNT_DISPLAY_CHANGED",
          "GIFT_ACCOUNT_BANK_HUB_LINKED",
          "GIFT_ACCOUNT_BANK_HUB_UNLINKED",
        ],
      },
      { value: "gift_transactions", actions: ["GIFT_TRANSFER_DISMISSED"] },
    ],
  },
  {
    key: "thankYou",
    entities: [
      {
        value: "thank_you_messages",
        actions: [
          "THANK_YOU_MESSAGE_GENERATED",
          "THANK_YOU_MESSAGE_EDITED",
          "THANK_YOU_MESSAGE_APPROVED",
        ],
      },
      {
        value: "thank_you_send_batches",
        actions: ["THANK_YOU_MESSAGES_QUEUED", "THANK_YOU_MESSAGES_RETRY_REQUESTED"],
      },
      {
        value: "thank_you_send_jobs",
        actions: [
          "THANK_YOU_MESSAGE_SENT",
          "THANK_YOU_SMS_ACCEPTED",
          "THANK_YOU_SMS_PROVIDER_STATUS_UPDATED",
          "THANK_YOU_MESSAGE_DELIVERY_FAILED",
          "THANK_YOU_SMS_SIMULATED",
          "THANK_YOU_SMS_OUTCOME_UNKNOWN",
        ],
      },
      { value: "ai_thank_you_runs", actions: ["AI_THANK_YOU_RUN"] },
    ],
  },
  {
    key: "website",
    entities: [
      {
        value: "wedding_website",
        actions: ["WEBSITE_PUBLISHED", "WEBSITE_UNPUBLISHED", "WEBSITE_VERSION_RESTORED"],
      },
      { value: "story_wishes", actions: ["STORY_WISH_DELETED"] },
      { value: "story_wish_interactions", actions: ["STORY_WISH_COMMENT_DELETED"] },
    ],
  },
  {
    key: "cohosts",
    entities: [
      {
        value: "cohost_invitations",
        actions: ["COHOST_INVITATION_CREATED", "COHOST_INVITATION_REVOKED"],
      },
      {
        value: "wedding_members",
        actions: ["COHOST_INVITATION_ACCEPTED", "COHOST_SCOPES_UPDATED", "COHOST_REVOKED"],
      },
    ],
  },
  {
    key: "wedding",
    entities: [
      {
        value: "weddings",
        actions: [
          "WEDDING_CREATED",
          "WEDDING_UPDATED",
          "WEDDING_COVER_IMAGE_UPDATED",
          "WEDDING_COVER_IMAGE_REMOVED",
          "WEDDING_SLUG_CHANGED",
          "WEDDING_DELETION_REQUESTED",
          "DEMO_RSVP_RESET",
          "DEMO_GIFTS_RESET",
          "DEMO_CHECKIN_RESET",
        ],
      },
      {
        value: "wedding_receptions",
        actions: [
          "RECEPTION_CREATED",
          "RECEPTION_UPDATED",
          "RECEPTION_FINALIZED",
          "RSVP_WINDOW_UPDATED",
          "RECEPTION_DELETION_REQUESTED",
          "RECEPTION_PURGED",
          "RECEPTION_PROVIDER_RECONCILED",
        ],
      },
      {
        value: "wedding_event",
        actions: ["WEDDING_EVENT_CREATED", "WEDDING_EVENT_UPDATED", "WEDDING_EVENT_DELETED"],
      },
      { value: "subscriptions", actions: ["PLAN_GRANTED", "PLAN_ACTIVATED"] },
      {
        value: "plan_orders",
        actions: [
          "PLAN_ORDER_CREATED",
          "PLAN_ORDER_PAID",
          "PLAN_ORDER_APPROVED",
          "PLAN_ORDER_CANCELLED",
          "PLAN_ORDER_REPLACED",
          "PLAN_ORDER_CLOSED",
          "PLAN_ORDER_UNDERPAID",
        ],
      },
    ],
  },
];

const entityToActions = new Map<string, readonly string[]>();
const entityToGroup = new Map<string, AuditFilterGroupKey>();

for (const group of AUDIT_FILTER_GROUPS) {
  for (const entity of group.entities) {
    entityToActions.set(entity.value, entity.actions);
    entityToGroup.set(entity.value, group.key);
  }
}

export function getAuditActionsForEntity(entityType: string): readonly string[] | null {
  if (!entityType) return null;
  return entityToActions.get(entityType) ?? null;
}

export function getAuditGroupForEntity(entityType: string): AuditFilterGroupKey | null {
  return entityToGroup.get(entityType) ?? null;
}

export function getGroupedAuditActions(): readonly {
  key: AuditFilterGroupKey;
  actions: readonly string[];
}[] {
  return AUDIT_FILTER_GROUPS.map((group) => ({
    key: group.key,
    actions: [...new Set(group.entities.flatMap((entity) => entity.actions))],
  }));
}

export type QuickDatePreset = "ALL" | "TODAY" | "LAST_7_DAYS" | "LAST_30_DAYS";

function toLocalDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function resolveQuickDatePreset(
  preset: QuickDatePreset,
  now = new Date(),
): { from: string; to: string } {
  if (preset === "ALL") return { from: "", to: "" };
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end);
  if (preset === "LAST_7_DAYS") start.setDate(start.getDate() - 6);
  else if (preset === "LAST_30_DAYS") start.setDate(start.getDate() - 29);
  return { from: toLocalDateInput(start), to: toLocalDateInput(end) };
}
