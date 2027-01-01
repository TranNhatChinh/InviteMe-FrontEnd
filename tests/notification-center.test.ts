import { describe, it } from "node:test";
import assert from "node:assert/strict";
import viNotifications from "../src/i18n/locales/vi/notifications.json";
import enNotifications from "../src/i18n/locales/en/notifications.json";
import {
  notificationPageSchema,
  notificationTypes,
  type AppNotification,
} from "../src/features/notifications/api/notifications.api";
import {
  isActionableNotification,
  notificationCategory,
  notificationCtaLabel,
  notificationHref,
  notificationReceptionLabel,
  notificationStatusMeta,
  notificationText,
  notificationTitle,
} from "../src/features/notifications/utils/notification-text";

function makeTranslator(dict: Record<string, unknown>) {
  return (key: string, values?: Record<string, unknown>) => {
    const parts = key.split(".");
    let cur: unknown = dict;
    for (const part of parts) {
      if (cur && typeof cur === "object" && part in cur) {
        cur = (cur as Record<string, unknown>)[part];
      } else {
        return key;
      }
    }
    if (typeof cur !== "string") return key;
    return cur.replace(/\{\{(\w+)\}\}/g, (_, k) =>
      values && k in values ? String(values[k]) : "",
    );
  };
}

const tVi = makeTranslator(viNotifications as Record<string, unknown>);
const tEn = makeTranslator(enNotifications as Record<string, unknown>);

function baseNotification(overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    weddingId: "22222222-2222-2222-2222-222222222222",
    weddingTitle: "Mai và Lam",
    type: "RSVP_SUBMITTED",
    data: {
      guestName: "Nguyễn Hữu Anh",
      giverName: "Bạch Thị Vân",
      decision: "ATTENDING",
      people: 2,
      maxAllowedGuests: 2,
      amount: 500000,
      method: "TRANSFER",
      itemName: "Bộ ấm trà",
      peopleCount: 3,
    },
    createdAt: "2026-12-10T10:00:00Z",
    readAt: null,
    ...overrides,
  };
}

describe("Notification Center mappings & lifecycle", () => {
  it("renders all 10 declared types in Vietnamese and English without falling back to generic", () => {
    for (const type of notificationTypes) {
      const item = baseNotification({ type });
      const viText = notificationText(item, tVi, "vi");
      const enText = notificationText(item, tEn, "en");
      const viTitle = notificationTitle(item, tVi);
      const enTitle = notificationTitle(item, tEn);

      assert.notEqual(viText, viNotifications.generic);
      assert.notEqual(enText, enNotifications.generic);
      assert.notEqual(viTitle, viNotifications.titles.generic);
      assert.notEqual(enTitle, enNotifications.titles.generic);
    }
  });

  it("classifies action-required vs informational updates consistently", () => {
    assert.equal(notificationCategory(baseNotification({ type: "RSVP_CHANGE_REQUESTED" })), "ACTION_REQUIRED");
    assert.equal(notificationCategory(baseNotification({ type: "GIFT_CLAIMED" })), "ACTION_REQUIRED");
    assert.equal(notificationCategory(baseNotification({ type: "GIFT_DESK_PENDING" })), "ACTION_REQUIRED");
    assert.equal(notificationCategory(baseNotification({ type: "GIFT_ITEM_DECLARED" })), "ACTION_REQUIRED");
    assert.equal(notificationCategory(baseNotification({ type: "GIFT_UNMATCHED" })), "ACTION_REQUIRED");
    assert.equal(notificationCategory(baseNotification({ type: "ARRIVAL_PENDING_REVIEW" })), "ACTION_REQUIRED");

    assert.equal(notificationCategory(baseNotification({ type: "RSVP_SUBMITTED" })), "UPDATES");
    assert.equal(notificationCategory(baseNotification({ type: "RSVP_UPDATED" })), "UPDATES");
    assert.equal(notificationCategory(baseNotification({ type: "GIFT_RECEIVED" })), "UPDATES");
    assert.equal(notificationCategory(baseNotification({ type: "RSVP_OVER_LIMIT" })), "UPDATES");
  });

  it("keeps read pending requests actionable and hides CTA for resolved, superseded, or unauthorized items", () => {
    const readPending = baseNotification({
      type: "RSVP_CHANGE_REQUESTED",
      readAt: "2026-12-10T10:05:00Z",
      businessStatus: "PENDING",
      canAct: true,
    });
    assert.equal(isActionableNotification(readPending), true);
    assert.equal(notificationCtaLabel(readPending, tVi), "Xem yêu cầu");
    assert.equal(notificationStatusMeta(readPending, tVi)?.label, "Chờ xử lý");

    for (const status of ["APPROVED", "REJECTED", "SUPERSEDED", "CANCELLED", "PAID", "RESOLVED"]) {
      const resolved = baseNotification({
        type: "RSVP_CHANGE_REQUESTED",
        businessStatus: status,
        canAct: true,
      });
      assert.equal(isActionableNotification(resolved), false);
      assert.equal(notificationCtaLabel(resolved, tVi), null);
    }

    const viewOnlyCoHost = baseNotification({
      type: "RSVP_CHANGE_REQUESTED",
      businessStatus: "PENDING",
      canAct: false,
    });
    assert.equal(isActionableNotification(viewOnlyCoHost), false);
    assert.equal(notificationCtaLabel(viewOnlyCoHost, tVi), null);
  });

  it("routes multi-reception notifications to the exact reception workspace", () => {
    const recId = "33333333-3333-3333-3333-333333333333";
    const waitlistWithRec = baseNotification({
      type: "RSVP_CHANGE_REQUESTED",
      receptionId: recId,
      receptionName: "BRIDE",
    });
    assert.equal(
      notificationHref(waitlistWithRec),
      `/weddings/22222222-2222-2222-2222-222222222222/receptions/${recId}/waitlist`,
    );
    assert.equal(notificationReceptionLabel(waitlistWithRec, tVi), "Tiệc nhà gái");

    const rsvpWithoutRec = baseNotification({ type: "RSVP_SUBMITTED", receptionId: null });
    assert.equal(
      notificationHref(rsvpWithoutRec),
      "/weddings/22222222-2222-2222-2222-222222222222/rsvp",
    );

    const arrivalWithRec = baseNotification({
      type: "ARRIVAL_PENDING_REVIEW",
      receptionId: recId,
    });
    assert.equal(
      notificationHref(arrivalWithRec),
      `/weddings/22222222-2222-2222-2222-222222222222/receptions/${recId}/check-in`,
    );

    const unmatchedGift = baseNotification({ type: "GIFT_UNMATCHED" });
    assert.equal(
      notificationHref(unmatchedGift),
      "/weddings/22222222-2222-2222-2222-222222222222/gifts",
    );
  });

  it("parses backend page responses with 100+ total unread counts per category", () => {
    const parsed = notificationPageSchema.parse({
      items: [
        baseNotification({
          type: "GIFT_RECEIVED",
          category: "UPDATES",
          businessStatus: "PAID",
          canAct: false,
        }),
      ],
      unreadCount: 147,
      page: 1,
      pageSize: 20,
      totalCount: 180,
      unreadByCategory: {
        count: 147,
        actionRequired: 12,
        updates: 135,
      },
    });
    assert.equal(parsed.unreadByCategory?.actionRequired, 12);
    assert.equal(parsed.unreadByCategory?.updates, 135);
    assert.equal(parsed.totalCount, 180);
  });
});
