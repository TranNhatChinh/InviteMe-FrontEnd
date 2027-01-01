import assert from "node:assert/strict";
import test from "node:test";
import {
  notificationCategory,
  notificationCtaLabel,
  notificationHref,
  notificationText,
  notificationTitle,
} from "../src/features/notifications/utils/notification-text";
import type { AppNotification } from "../src/features/notifications/api/notifications.api";
import { resources } from "../src/i18n/resources";

const item = (
  type: string,
  data: Record<string, unknown>,
  extra: Partial<AppNotification> = {},
): AppNotification => ({
  id: "n1",
  weddingId: "w1",
  weddingTitle: "Lễ cưới",
  type,
  data,
  createdAt: "2026-10-29T03:00:00Z",
  readAt: null,
  ...extra,
});

// Minimal i18next-like translator over the real dictionaries, to check every kind has text in both languages.
const translator =
  (language: "vi" | "en") =>
  (key: string, values: Record<string, unknown> = {}) => {
    const raw = key
      .split(".")
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown>)?.[part],
        resources[language].notifications,
      );
    assert.equal(typeof raw, "string", `${language}: missing notifications.${key}`);
    return (raw as string).replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
      String(values[name] ?? ""),
    );
  };

const samples = [
  item("RSVP_SUBMITTED", { guestName: "Chú Ba", decision: "ATTENDING", people: 3, maxAllowedGuests: 4 }),
  item("RSVP_UPDATED", { guestName: "Chú Ba", decision: "DECLINED", people: 0, maxAllowedGuests: 4 }),
  item("RSVP_OVER_LIMIT", {
    guestName: "Anh Tuấn",
    decision: "ATTENDING",
    people: 5,
    maxAllowedGuests: 3,
  }),
  item("RSVP_CHANGE_REQUESTED", {
    guestName: "Chị Lan",
    decision: "MAYBE",
    people: 1,
    maxAllowedGuests: 2,
  }),
  item("GIFT_CLAIMED", { giverName: "Bạn Minh", method: "QR", amount: 500000 }),
  item("GIFT_DESK_PENDING", { giverName: "Cô Hoa", method: "CASH", amount: null }),
  item("ARRIVAL_PENDING_REVIEW", { guestName: "Anh Nam", people: 3 }, { receptionId: "r1" }),
  item("RECEPTION_STARTED", { guestName: "Chú Bảy", people: 2 }, { receptionId: "r1" }),
  item("VIP_GUEST_ARRIVED", { guestName: "Bác Hùng", people: 2, group: "VIP" }, { receptionId: "r1" }),
  item(
    "CHECKIN_NO_SEAT",
    { guestName: "Cô Hương", people: 3 },
    { receptionId: "r1", businessStatus: "PENDING", canAct: true },
  ),
  item(
    "RESERVE_TABLE_OPENED",
    { tableName: "Bàn dự phòng 1", capacity: 10, actorName: "Lan" },
    { receptionId: "r1" },
  ),
  item(
    "CAPACITY_EXCEEDED",
    { overCapacityBy: 4 },
    { receptionId: "r1", businessStatus: "PENDING", canAct: true },
  ),
  item(
    "ARRIVAL_MILESTONE",
    { milestone: 50, arrivedCount: 50, expectedCount: 100 },
    { receptionId: "r1" },
  ),
  item(
    "EXCEPTION_ARRIVAL",
    { guestName: "Chú Sáu", people: 2 },
    { receptionId: "r1", businessStatus: "PENDING", canAct: true },
  ),
  item(
    "DUPLICATE_QR_ALERT",
    { guestName: "Anh An", minutesSinceFirstCheckIn: 6 },
    { receptionId: "r1" },
  ),
  item("SOMETHING_NEW", {}),
];

test("every notification kind renders title and body in Vietnamese and English", () => {
  for (const language of ["vi", "en"] as const) {
    const t = translator(language);
    const genericTitle = t("titles.generic");
    const genericBody = t("generic");
    for (const sample of samples) {
      const title = notificationTitle(sample, t);
      const line = notificationText(sample, t, language);
      assert.ok(title.length > 0 && !title.includes("{{"), `${language} title ${sample.type}: ${title}`);
      assert.ok(line.length > 0 && !line.includes("{{"), `${language} body ${sample.type}: ${line}`);
      if (sample.type !== "SOMETHING_NEW") {
        assert.notEqual(title, genericTitle, `${language} title fell back to generic for ${sample.type}`);
        assert.notEqual(line, genericBody, `${language} body fell back to generic for ${sample.type}`);
      }
    }
    const anonReserve = notificationText(
      item("RESERVE_TABLE_OPENED", { tableName: "Bàn DP 2", capacity: 8 }),
      t,
      language,
    );
    assert.match(anonReserve, /Bàn DP 2/);
    assert.match(anonReserve, /8/);
  }
});

test("RSVP text carries the guest and the number of people", () => {
  const line = notificationText(samples[0]!, translator("vi"), "vi");
  assert.match(line, /Chú Ba/);
  assert.match(line, /3/);
});

test("day-of-event notifications map to expected categories and CTAs", () => {
  const checkInNoSeat = samples.find((s) => s.type === "CHECKIN_NO_SEAT")!;
  const capacityExceeded = samples.find((s) => s.type === "CAPACITY_EXCEEDED")!;
  const receptionStarted = samples.find((s) => s.type === "RECEPTION_STARTED")!;
  const vipArrived = samples.find((s) => s.type === "VIP_GUEST_ARRIVED")!;
  const reserveOpened = samples.find((s) => s.type === "RESERVE_TABLE_OPENED")!;
  const arrivalMilestone = samples.find((s) => s.type === "ARRIVAL_MILESTONE")!;
  const exceptionArrival = samples.find((s) => s.type === "EXCEPTION_ARRIVAL")!;
  const duplicateQr = samples.find((s) => s.type === "DUPLICATE_QR_ALERT")!;

  assert.equal(notificationCategory(checkInNoSeat), "ACTION_REQUIRED");
  assert.equal(notificationCategory(capacityExceeded), "ACTION_REQUIRED");
  assert.equal(notificationCategory(exceptionArrival), "ACTION_REQUIRED");
  assert.equal(notificationCategory(receptionStarted), "UPDATES");
  assert.equal(notificationCategory(vipArrived), "UPDATES");
  assert.equal(notificationCategory(reserveOpened), "UPDATES");
  assert.equal(notificationCategory(arrivalMilestone), "UPDATES");
  assert.equal(notificationCategory(duplicateQr), "UPDATES");

  for (const language of ["vi", "en"] as const) {
    assert.ok(notificationCtaLabel(checkInNoSeat, translator(language)));
    assert.ok(notificationCtaLabel(capacityExceeded, translator(language)));
    assert.ok(notificationCtaLabel(exceptionArrival, translator(language)));
  }

  // Resolved or read-only action items must not show a CTA.
  assert.equal(
    notificationCtaLabel({ ...checkInNoSeat, businessStatus: "RESOLVED" }, translator("vi")),
    null,
  );
  assert.equal(
    notificationCtaLabel({ ...checkInNoSeat, canAct: false }, translator("vi")),
    null,
  );
});

test("a click opens the expected wedding or reception destination", () => {
  assert.equal(notificationHref(samples[0]!), "/weddings/w1/rsvp");
  assert.equal(notificationHref(samples[3]!), "/weddings/w1/waitlist");
  assert.equal(notificationHref(samples[4]!), "/weddings/w1/gifts");
  assert.equal(
    notificationHref(samples.find((s) => s.type === "ARRIVAL_PENDING_REVIEW")!),
    "/weddings/w1/receptions/r1/check-in",
  );
  assert.equal(
    notificationHref(samples.find((s) => s.type === "RECEPTION_STARTED")!),
    "/weddings/w1/receptions/r1/check-in",
  );
  assert.equal(
    notificationHref(samples.find((s) => s.type === "VIP_GUEST_ARRIVED")!),
    "/weddings/w1/receptions/r1/check-in",
  );
  assert.equal(
    notificationHref(samples.find((s) => s.type === "CHECKIN_NO_SEAT")!),
    "/weddings/w1/receptions/r1/seating?filter=arrived-unseated",
  );
  assert.equal(
    notificationHref(samples.find((s) => s.type === "RESERVE_TABLE_OPENED")!),
    "/weddings/w1/receptions/r1/seating",
  );
  assert.equal(
    notificationHref(samples.find((s) => s.type === "CAPACITY_EXCEEDED")!),
    "/weddings/w1/receptions/r1/seating",
  );
  assert.equal(
    notificationHref(samples.find((s) => s.type === "ARRIVAL_MILESTONE")!),
    "/weddings/w1/receptions/r1/check-in",
  );
  assert.equal(
    notificationHref(samples.find((s) => s.type === "EXCEPTION_ARRIVAL")!),
    "/weddings/w1/receptions/r1/check-in",
  );
  assert.equal(
    notificationHref(samples.find((s) => s.type === "DUPLICATE_QR_ALERT")!),
    "/weddings/w1/receptions/r1/check-in",
  );
});
