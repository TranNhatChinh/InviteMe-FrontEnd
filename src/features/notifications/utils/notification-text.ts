import { formatCurrency } from "@/i18n/format";
import type { Language } from "@/i18n/config";
import type { AppNotification } from "../api/notifications.api";

type Translate = (key: string, options?: Record<string, unknown>) => string;

const text = (value: unknown) => (typeof value === "string" ? value : "");
const count = (value: unknown) => (typeof value === "number" ? value : 0);

const ACTION_REQUIRED_TYPES = new Set([
  "RSVP_CHANGE_REQUESTED",
  "GIFT_CLAIMED",
  "GIFT_DESK_PENDING",
  "GIFT_ITEM_DECLARED",
  "GIFT_UNMATCHED",
  "ARRIVAL_PENDING_REVIEW",
  "CHECKIN_NO_SEAT",
  "CAPACITY_EXCEEDED",
  "EXCEPTION_ARRIVAL",
]);

export function notificationCategory(item: AppNotification): "ACTION_REQUIRED" | "UPDATES" {
  if (item.category === "ACTION_REQUIRED" || item.category === "UPDATES") return item.category;
  return ACTION_REQUIRED_TYPES.has(item.type) ? "ACTION_REQUIRED" : "UPDATES";
}

export function notificationDecision(item: AppNotification): "ATTENDING" | "MAYBE" | "DECLINED" {
  const value = text(item.data.decision);
  if (value === "MAYBE" || value === "DECLINED") return value;
  return "ATTENDING";
}

export function notificationTitle(item: AppNotification, t: Translate): string {
  switch (item.type) {
    case "RSVP_SUBMITTED":
      return t(`titles.rsvpSubmitted.${notificationDecision(item)}`);
    case "RSVP_UPDATED":
      return t("titles.rsvpUpdated");
    case "RSVP_OVER_LIMIT":
      return t("titles.rsvpOverLimit");
    case "RSVP_CHANGE_REQUESTED":
      return t("titles.rsvpChangeRequested");
    case "GIFT_CLAIMED":
      return t("titles.giftClaimed");
    case "GIFT_DESK_PENDING":
      return t("titles.giftDeskPending");
    case "GIFT_ITEM_DECLARED":
      return t("titles.giftItemDeclared");
    case "GIFT_RECEIVED":
      return t("titles.giftReceived");
    case "GIFT_UNMATCHED":
      return t("titles.giftUnmatched");
    case "ARRIVAL_PENDING_REVIEW":
      return t("titles.arrivalPendingReview");
    case "RECEPTION_STARTED":
      return t("titles.receptionStarted");
    case "VIP_GUEST_ARRIVED":
      return t("titles.vipGuestArrived");
    case "CHECKIN_NO_SEAT":
      return t("titles.checkInNoSeat");
    case "RESERVE_TABLE_OPENED":
      return t("titles.reserveTableOpened");
    case "CAPACITY_EXCEEDED":
      return t("titles.capacityExceeded");
    case "ARRIVAL_MILESTONE":
      return t("titles.arrivalMilestone");
    case "EXCEPTION_ARRIVAL":
      return t("titles.exceptionArrival");
    case "DUPLICATE_QR_ALERT":
      return t("titles.duplicateQrAlert");
    default:
      return t("titles.generic");
  }
}

/** One line of the bell, in the viewer's language. Data comes from the backend payload of each kind. */
export function notificationText(item: AppNotification, t: Translate, language: Language): string {
  const d = item.data;
  const decision = notificationDecision(item);
  const amount = typeof d.amount === "number" ? formatCurrency(d.amount, language) : t("noAmount");
  const actor = text(d.actorName).trim();
  const values = {
    name: text(d.guestName) || t("aGuest"),
    giver: text(d.giverName) || t("aGuest"),
    people: count(d.people) || count(d.peopleCount) || 1,
    max: count(d.maxAllowedGuests),
    amount,
    itemName: text(d.itemName) || t("aGiftItem"),
    tableName: text(d.tableName) || t("aTable"),
    capacity: count(d.capacity),
    over: count(d.overCapacityBy),
    milestone: count(d.milestone),
    arrived: count(d.arrivedCount),
    expected: count(d.expectedCount),
    minutes: count(d.minutesSinceFirstCheckIn) || 2,
    actor,
  };
  switch (item.type) {
    case "RSVP_SUBMITTED":
      return t(`rsvpSubmitted.${decision}`, values);
    case "RSVP_UPDATED":
      return t(`rsvpUpdated.${decision}`, values);
    case "RSVP_OVER_LIMIT":
      return t("rsvpOverLimit", values);
    case "RSVP_CHANGE_REQUESTED":
      return t(`rsvpChangeRequested.${decision}`, values);
    case "GIFT_CLAIMED":
      return t("giftClaimed", values);
    case "GIFT_DESK_PENDING":
      return t(text(d.method) === "CASH" ? "giftDeskEnvelope" : "giftDeskTransfer", values);
    case "GIFT_ITEM_DECLARED":
      return t("giftItemDeclared", values);
    case "GIFT_RECEIVED":
      return t("giftReceived", values);
    case "GIFT_UNMATCHED":
      return t("giftUnmatched", values);
    case "ARRIVAL_PENDING_REVIEW":
      return t("arrivalPendingReview", values);
    case "RECEPTION_STARTED":
      return t("receptionStarted", values);
    case "VIP_GUEST_ARRIVED":
      return t("vipGuestArrived", values);
    case "CHECKIN_NO_SEAT":
      return t("checkInNoSeat", values);
    case "RESERVE_TABLE_OPENED":
      return t(actor ? "reserveTableOpened" : "reserveTableOpenedAnonymous", values);
    case "CAPACITY_EXCEEDED":
      return t("capacityExceeded", values);
    case "ARRIVAL_MILESTONE":
      return t("arrivalMilestone", values);
    case "EXCEPTION_ARRIVAL":
      return t("exceptionArrival", values);
    case "DUPLICATE_QR_ALERT":
      return t("duplicateQrAlert", values);
    default:
      return t("generic");
  }
}

export function notificationReceptionLabel(item: AppNotification, t: Translate): string | null {
  const raw = item.receptionName ?? (typeof item.data.receptionName === "string" ? item.data.receptionName : null);
  if (!raw) return null;
  if (raw === "GROOM" || raw === "BRIDE" || raw === "JOINT") return t(`receptions.${raw}`);
  return raw;
}

export type NotificationStatusTone = "pending" | "success" | "danger" | "muted";

export function notificationStatusMeta(
  item: AppNotification,
  t: Translate,
): { label: string; tone: NotificationStatusTone } | null {
  if (notificationCategory(item) !== "ACTION_REQUIRED") return null;
  switch (item.businessStatus) {
    case "PENDING":
      return { label: t("status.PENDING"), tone: "pending" };
    case "APPROVED":
      return { label: t("status.APPROVED"), tone: "success" };
    case "PAID":
      return { label: t("status.PAID"), tone: "success" };
    case "REJECTED":
      return { label: t("status.REJECTED"), tone: "danger" };
    case "CANCELLED":
      return { label: t("status.CANCELLED"), tone: "muted" };
    case "SUPERSEDED":
      return { label: t("status.SUPERSEDED"), tone: "muted" };
    case "RESOLVED":
      return { label: t("status.RESOLVED"), tone: "success" };
    default:
      return null;
  }
}

export function isActionableNotification(item: AppNotification): boolean {
  if (notificationCategory(item) !== "ACTION_REQUIRED") return false;
  if (item.canAct === false) return false;
  return item.businessStatus === "PENDING" || item.businessStatus == null;
}

export function notificationCtaLabel(item: AppNotification, t: Translate): string | null {
  if (!isActionableNotification(item)) return null;
  switch (item.type) {
    case "RSVP_CHANGE_REQUESTED":
      return t("cta.reviewRequest");
    case "GIFT_CLAIMED":
    case "GIFT_DESK_PENDING":
    case "GIFT_ITEM_DECLARED":
      return t("cta.reconcileGift");
    case "GIFT_UNMATCHED":
      return t("cta.matchTransaction");
    case "ARRIVAL_PENDING_REVIEW":
      return t("cta.reviewArrival");
    case "CHECKIN_NO_SEAT":
      return t("cta.assignSeat");
    case "CAPACITY_EXCEEDED":
      return t("cta.manageCapacity");
    case "EXCEPTION_ARRIVAL":
      return t("cta.reviewException");
    default:
      return null;
  }
}

/** Where a click goes: the RSVP list, the change requests page, check-in desk, seating map or the gift book of that wedding/reception. */
export function notificationHref(item: AppNotification): string {
  const wedding = `/weddings/${encodeURIComponent(item.weddingId)}`;
  const receptionId = item.receptionId ?? (typeof item.data.receptionId === "string" ? item.data.receptionId : null);
  const receptionPrefix = receptionId ? `${wedding}/receptions/${encodeURIComponent(receptionId)}` : wedding;
  if (item.type === "RSVP_CHANGE_REQUESTED") return `${receptionPrefix}/waitlist`;
  if (item.type.startsWith("RSVP_")) return `${receptionPrefix}/rsvp`;
  if (
    item.type === "ARRIVAL_PENDING_REVIEW" ||
    item.type === "RECEPTION_STARTED" ||
    item.type === "VIP_GUEST_ARRIVED" ||
    item.type === "ARRIVAL_MILESTONE" ||
    item.type === "EXCEPTION_ARRIVAL" ||
    item.type === "DUPLICATE_QR_ALERT"
  ) {
    return `${receptionPrefix}/check-in`;
  }
  if (item.type === "CHECKIN_NO_SEAT") return `${receptionPrefix}/seating?filter=arrived-unseated`;
  if (item.type === "RESERVE_TABLE_OPENED" || item.type === "CAPACITY_EXCEEDED") {
    return `${receptionPrefix}/seating`;
  }
  if (item.type.startsWith("GIFT_")) return `${wedding}/gifts`;
  return wedding;
}
