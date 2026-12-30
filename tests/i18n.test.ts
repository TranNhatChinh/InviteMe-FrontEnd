import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { defaultLanguage, getIntlLocale, isLanguage } from "../src/i18n/config";
import { formatDate, formatNumber } from "../src/i18n/format";
import { namespaces, resources } from "../src/i18n/resources";
import { localizeNavigationLabel } from "../src/shared/layout/dashboard-shell";
import { ReceptionSwitcherMenu } from "../src/features/weddings/components/reception-switcher-menu";
import {
  formatGuestSide,
  formatRecipientLabel,
  seatingStrategyLabel,
} from "../src/features/guests/utils/seating-demo-i18n";

function leafPaths(value: unknown, prefix = ""): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    leafPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

test("Vietnamese and English dictionaries have matching translation keys", () => {
  const normalize = (keys: string[]) =>
    [...new Set(keys.map((key) => key.replace(/_(one|other)$/, "")))].sort();
  for (const namespace of namespaces) {
    const vietnamese = normalize(leafPaths(resources.vi[namespace]));
    const english = normalize(leafPaths(resources.en[namespace]));
    assert.deepEqual(english, vietnamese, `Translation keys differ in ${namespace}`);
  }
});

test("Vietnamese is the default and unsupported language values are rejected", () => {
  assert.equal(defaultLanguage, "vi");
  assert.equal(isLanguage("vi"), true);
  assert.equal(isLanguage("en"), true);
  assert.equal(isLanguage("fr"), false);
  assert.equal(getIntlLocale("vi"), "vi-VN");
  assert.equal(getIntlLocale("en"), "en-US");
});

test("date and number display follows the selected locale without changing values", () => {
  const date = new Date("2026-10-23T12:00:00.000Z");
  const vietnameseDate = formatDate(date, "vi", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
  const englishDate = formatDate(date, "en", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  assert.equal(vietnameseDate, "23/10/2026");
  assert.equal(englishDate, "Oct 23, 2026");
  assert.equal(formatNumber(1234567, "en"), "1,234,567");
  assert.equal(Number(formatNumber(1234567, "vi").replaceAll(".", "")), 1234567);
});

test("seating preview translates interface labels while preserving guest-provided names", () => {
  const translate = (key: string) =>
    ({
      family: "Family",
      groupPrefix: "Group",
      "sideValues.BRIDE": "Bride's side",
      "affinity.label": "Keep familiar groups together",
    })[key] ?? key;

  assert.equal(
    formatRecipientLabel({ name: "Nguyễn Văn An", address: "Bác" }, "en"),
    "Bác Nguyễn Văn An",
  );
  assert.equal(formatRecipientLabel({ name: "Nhóm bạn K45", address: "" }, "en"), "Nhóm bạn K45");
  assert.equal(formatGuestSide("BRIDE", translate), "Bride's side");
  assert.equal(seatingStrategyLabel("affinity", translate), "Keep familiar groups together");
});

test("audit dictionaries define both English and Vietnamese labels for newly added actions", () => {
  const required = [
    "WEDDING_COVER_IMAGE_UPDATED",
    "WEDDING_COVER_IMAGE_REMOVED",
    "RECEPTION_CREATED",
    "RECEPTION_UPDATED",
    "RSVP_WINDOW_UPDATED",
    "RECEPTION_DELETION_REQUESTED",
    "RECEPTION_PURGED",
    "RECEPTION_PROVIDER_RECONCILED",
    "PARTY_UPDATED",
    "PARTY_MEMBER_CREATED",
    "PARTY_MEMBER_ARCHIVED",
    "GUEST_RECEPTIONS_UPDATED",
    "SLOT_REGISTRATION_UPDATED",
    "INVITATION_PUBLISHED",
    "INVITATION_PRINT_CARDS_EXPORTED",
    "INVITATION_HAND_DELIVERY_UPDATED",
    "RSVP_POLICY_CHANGED",
    "RSVP_EXTRA_PLACES_ALLOCATED",
    "DEMO_RSVP_RESET",
    "DEMO_GIFTS_RESET",
    "DEMO_CHECKIN_RESET",
    "SEAT_NEEDS_ATTENTION",
    "STORY_WISH_DELETED",
    "STORY_WISH_COMMENT_DELETED",
    "THANK_YOU_RECIPIENT_PROFILES_LINKED",
    "AI_THANK_YOU_RUN",
  ] as const;
  for (const key of required) {
    assert.ok(resources.en.audit.actions[key]?.trim(), `Missing EN audit label for ${key}`);
    assert.ok(resources.vi.audit.actions[key]?.trim(), `Missing VI audit label for ${key}`);
  }
});

test("screen-reader labels on invitations and thank-you pages exist in both Vietnamese and English", () => {
  const invitationAriaKeys = [
    "workspaceTabs",
    "composeChannel",
    "recipientMode",
    "workflowSteps",
    "deliveryChannels",
    "aiInstructionsPlaceholder",
    "linkShareSearchPlaceholder",
    "assignPreferenceLabel",
  ] as const;
  for (const key of invitationAriaKeys) {
    assert.ok(resources.vi.invitations[key]?.trim(), `Missing VI invitations.${key}`);
    assert.ok(resources.en.invitations[key]?.trim(), `Missing EN invitations.${key}`);
  }

  assert.ok(resources.vi.thankYou.compact.aiInstructionsPlaceholder?.trim());
  assert.ok(resources.en.thankYou.compact.aiInstructionsPlaceholder?.trim());
  assert.ok(resources.vi.thankYou.compact.aiSmsInstructionsPlaceholder?.trim());
  assert.ok(resources.en.thankYou.compact.aiSmsInstructionsPlaceholder?.trim());

  assert.ok(resources.vi.admin.accessPermissionNames.ADMIN_WEDDINGS_MANAGE?.trim());
  assert.ok(resources.en.admin.accessPermissionNames.ADMIN_WEDDINGS_MANAGE?.trim());
  assert.ok(resources.vi.weddings.announcement.public.openEnvelopeAria?.trim());
  assert.ok(resources.en.weddings.announcement.public.openEnvelopeAria?.trim());
});

test("sidebar navigation labels translate Thông báo hỷ, Thiệp & RSVP, and Announcement Templates into English and Vietnamese", () => {
  const tEn = (key: string) =>
    resources.en.navigation[key as keyof typeof resources.en.navigation] ?? key;
  const tVi = (key: string) =>
    resources.vi.navigation[key as keyof typeof resources.vi.navigation] ?? key;

  assert.equal(localizeNavigationLabel("Thông báo hỷ", tEn), "Announcement");
  assert.equal(localizeNavigationLabel("Thông báo hỷ", tVi), "Thông báo hỷ");
  assert.equal(localizeNavigationLabel("Thiệp & RSVP", tEn), "Invitations & RSVP");
  assert.equal(localizeNavigationLabel("Thiệp & RSVP", tVi), "Thiệp & RSVP");
  assert.equal(localizeNavigationLabel("Announcement Templates", tEn), "Announcement templates");
  assert.equal(localizeNavigationLabel("Announcement Templates", tVi), "Mẫu thông báo hỷ");
});

test("ReceptionSwitcherMenu renders compact trigger with full tooltip and count without overflowing venue text", () => {
  const html = renderToStaticMarkup(
    createElement(ReceptionSwitcherMenu, {
      value: "r-2",
      options: [
        {
          id: "r-1",
          label: "Lễ Thành Hôn",
          description: "03/01/2027 · The Reverie Saigon",
          dateLabel: "03/01/2027",
          venueName: "The Reverie Saigon",
          status: "ACTIVE",
        },
        {
          id: "r-2",
          label: "Lễ Vu Quy",
          description: "09/01/2027 · Mộc Garden Wedding Hall",
          dateLabel: "09/01/2027",
          venueName: "Mộc Garden Wedding Hall",
          status: "ACTIVE",
        },
      ],
      onSelect: () => {},
      managementHref: "/weddings/w-1/receptions",
      createHref: "/weddings/w-1/receptions?create=1",
      labels: {
        selectReception: "Chọn tiệc",
        menuTitle: "Chuyển buổi tiệc",
        emptyTitle: "Chưa có tiệc",
        emptyDescription: "",
        manage: "Quản lý tiệc",
        createNew: "Tạo buổi tiệc mới",
        countLabel: "2 tiệc",
        statusActive: "Đang mở",
        statusFinalized: "Đã kết thúc",
      },
    }),
  );

  assert.match(html, /Lễ Vu Quy/);
  assert.match(html, /09\/01\/2027 · 2 tiệc/);
  assert.match(html, /title="Lễ Vu Quy · 09\/01\/2027 · Mộc Garden Wedding Hall"/);
  assert.match(html, /aria-haspopup="menu"/);
});
