import assert from "node:assert/strict";
import Module from "node:module";
import test, { before } from "node:test";
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { I18nextProvider } from "react-i18next";
import type { ReceptionToolDetail as ReceptionToolDetailComponent } from "../src/app/_components/reception-tool-workspace";
import type { GiftDesk as GiftDeskComponent } from "../src/features/gifts/components/gift-desk";
import { createRuntime, RuntimeContext } from "../src/core/config/runtime";
import { CheckInResultBanner } from "../src/features/guests/components/check-in-result-banner";
import { CheckInOverview } from "../src/features/guests/components/check-in-overview";
import { WalkInOverrideForm } from "../src/features/guests/components/walk-in-room";
import { tableText } from "../src/features/guests/utils/check-in-counter";
import { emptyWalkInText } from "../src/features/guests/utils/walk-in";
import { createI18nInstance } from "../src/i18n/client";
import { LanguageProvider } from "../src/i18n/language-context";
import { WeddingAccessContext } from "../src/shared/components/permission-guard";
import { ReceptionScopeContext } from "../src/shared/layout/reception-scope-context";
import vi from "../src/i18n/locales/vi/guests.json";
import en from "../src/i18n/locales/en/guests.json";
import viGifts from "../src/i18n/locales/vi/gifts.json";
import enGifts from "../src/i18n/locales/en/gifts.json";

const weddingId = "11111111-1111-4111-8111-111111111111";
let ReceptionToolDetail: typeof ReceptionToolDetailComponent;
let GiftDesk: typeof GiftDeskComponent;

before(async () => {
  // Node cannot load the CSS modules this component pulls in.
  (
    Module as unknown as {
      _extensions: Record<string, (mod: { exports: unknown }) => void>;
    }
  )._extensions[".css"] = (mod) => {
    mod.exports = {};
  };
  ({ ReceptionToolDetail } = await import("../src/app/_components/reception-tool-workspace"));
  ({ GiftDesk } = await import("../src/features/gifts/components/gift-desk"));
});

function place(position: number, personName: string, result: "CHECKED_IN" | "ALREADY_CHECKED_IN") {
  return {
    placeId: `place-${position}`,
    position,
    personName,
    result,
    checkedInAt: "2026-12-25T05:25:00Z",
    checkInMethod: "NORMAL" as const,
    table: "Bàn 1",
    seatNumber: position,
  };
}

function banner(places: ReturnType<typeof place>[]) {
  const runtime = createRuntime();
  const i18n = createI18nInstance("vi");
  const Provider = LanguageProvider as ComponentType<{
    language: "vi";
    setLanguage: () => void;
    children?: ReactNode;
  }>;
  try {
    return renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          Provider,
          { language: "vi", setLanguage: () => {} },
          createElement(
            RuntimeContext.Provider,
            { value: runtime },
            createElement(
              QueryClientProvider,
              { client: runtime.queryClient },
              createElement(CheckInResultBanner, {
                weddingId,
                display: {
                  recipientName: "Nguyễn Văn An",
                  honorific: null,
                  places: places as never,
                  walkIn: false,
                  overCapacityBy: 0,
                },
                displayHeadingRef: { current: null },
                countdown: 5,
                totalSeconds: 10,
                paused: false,
                onTogglePause: () => {},
                onNextGuest: () => {},
              }),
            ),
          ),
        ),
      ),
    );
  } finally {
    runtime.queryClient.clear();
  }
}

test("the table label is not repeated when the table is already called 'Bàn …'", () => {
  assert.equal(tableText("Bàn", "Bàn 1"), "Bàn 1");
  assert.equal(tableText("Bàn", "bàn nhà gái"), "bàn nhà gái");
  assert.equal(tableText("Bàn", "DP 01"), "Bàn DP 01");
  assert.equal(tableText("Bàn", "12"), "Bàn 12");
  // Only a whole word counts as the label.
  assert.equal(tableText("Table", "Tables A"), "Table Tables A");
});

test("the result counts who just came in and hides the empty half", () => {
  const all = banner([
    place(1, "Nguyễn Văn An", "CHECKED_IN"),
    place(2, "Trần Thị Hoa", "CHECKED_IN"),
  ]);
  assert.match(all, /Đã check-in/);
  assert.match(all, /2 người vừa vào</);
  assert.doesNotMatch(all, /\b0 người/);

  const mixed = banner([
    place(1, "Nguyễn Văn An", "CHECKED_IN"),
    place(2, "Trần Thị Hoa", "ALREADY_CHECKED_IN"),
  ]);
  assert.match(mixed, /1 người vừa vào · 1 người đã vào trước đó/);

  assert.match(banner([place(1, "An", "ALREADY_CHECKED_IN")]), /1 người đã vào trước đó/);
});

test("the result never cuts a guest's name", () => {
  const html = banner([place(1, "Nguyễn Hoàng Phương Quỳnh Trâm", "CHECKED_IN")]);
  const name = html.match(/<p class="([^"]*)">Nguyễn Hoàng Phương Quỳnh Trâm</)?.[1] ?? "";
  assert.ok(name);
  assert.doesNotMatch(name, /truncate|line-clamp/);
});

test("the reason form says the hall is out of spare places instead of 'only 0 left'", () => {
  const form = (committed: number) =>
    renderToStaticMarkup(
      createElement(WalkInOverrideForm, {
        capacity: { maxCapacity: 5, arrived: 2, committed, requested: 2, canOverride: true },
        busy: false,
        error: "",
        onCancel: () => {},
        onConfirm: () => {},
      }),
    );
  assert.match(form(5), /tiệc đã hết chỗ dư/);
  assert.match(form(7), /tiệc đã hết chỗ dư/);
  assert.doesNotMatch(form(5), /0 chỗ/);
  assert.match(form(4), /tiệc chỉ còn dư 1 chỗ/);
});

function texts(value: unknown): string[] {
  return typeof value === "string"
    ? [value]
    : Object.values(value as Record<string, unknown>).flatMap(texts);
}

test("the desk uses one name for walk-in guests and everyday words", () => {
  const desk = texts([vi.reception, vi.checkIn]);
  assert.deepEqual(
    desk.filter((text) => /ngoài danh sách|ghi nhận|tra cứu|chính sách/i.test(text)),
    [],
  );
  assert.equal(vi.reception.walkIn, "Khách vãng lai");
  // Declined guests are sent to that tab by name.
  assert.match(vi.reception.declinedBlocked, new RegExp(vi.reception.walkIn, "i"));
  assert.match(vi.reception.declinedSome, new RegExp(vi.reception.walkIn, "i"));
  // "Tổng quan" already means the wedding overview in the menu.
  assert.notEqual(vi.checkIn.overviewTab, "Tổng quan");
});

test("an empty tab never looks like the whole walk-in list is gone", () => {
  assert.equal(emptyWalkInText("ALL"), "Chưa có khách vãng lai nào.");
  assert.equal(emptyWalkInText("WAITING"), "Không có nhóm nào đang chờ.");
  assert.equal(emptyWalkInText("ADMITTED"), "Chưa có nhóm nào vào tiệc.");
});

test("one guest card says arrived or not in the same words", () => {
  assert.deepEqual(
    [
      vi.reception.status.notCheckedIn,
      vi.reception.status.checkedIn,
      vi.reception.status.alreadyCheckedIn,
      vi.reception.status.justCheckedIn,
    ],
    ["Chưa đến", "Đã đến", "Đã đến trước đó", "Vừa vào"],
  );
  // The field also takes a code typed by a hand-held scanner.
  assert.equal(vi.reception.manualLookupTitle, "Dán link hoặc mã thiệp");
});

const receptionId = "22222222-2222-4222-8222-222222222222";

function renderDesk(child: ReactNode, name?: string, seed: [readonly unknown[], unknown][] = []) {
  const runtime = createRuntime();
  for (const [key, data] of seed) runtime.queryClient.setQueryData(key, data);
  const Provider = LanguageProvider as ComponentType<{
    language: "vi";
    setLanguage: () => void;
    children?: ReactNode;
  }>;
  const access = {
    weddingId,
    isOwner: true,
    permissions: ["CHECKIN_MANAGE", "GIFT_RECORD", "GIFT_VIEW", "GIFT_EDIT"],
  };
  const wraps: [ComponentType<never>, object][] = [
    [AppRouterContext.Provider as never, { value: { push() {}, replace() {}, prefetch() {} } }],
    [I18nextProvider as never, { i18n: createI18nInstance("vi") }],
    [Provider as never, { language: "vi", setLanguage: () => {} }],
    [RuntimeContext.Provider as never, { value: runtime }],
    [QueryClientProvider as never, { client: runtime.queryClient }],
    [WeddingAccessContext.Provider as never, { value: access }],
    [ReceptionScopeContext.Provider as never, { value: { weddingId, receptionId, name } }],
  ];
  try {
    return renderToStaticMarkup(
      wraps.reduceRight<ReactNode>(
        (inner, [Wrap, props]) => createElement(Wrap, props as never, inner),
        child,
      ),
    );
  } finally {
    runtime.queryClient.clear();
  }
}

const toolHeader = (tool: "check-in" | "gift-desk" | "seating", name?: string) =>
  renderDesk(
    createElement(ReceptionToolDetail, { weddingId, receptionId, tool } as never, "desk"),
    name,
  );
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("phones drop the big header at both desks, but only when the banner names the reception", () => {
  for (const tool of ["check-in", "gift-desk"] as const) {
    assert.match(toolHeader(tool, "Tiệc nhà gái"), /max-md:hidden/);
    // The banner needs the loaded reception; without it the normal header has to stay.
    assert.doesNotMatch(toolHeader(tool), /max-md:hidden/);
  }
  // The seating plan is full screen and has no banner.
  const seating = toolHeader("seating", "Tiệc nhà gái");
  assert.doesNotMatch(seating, /max-md:hidden/);
  assert.match(seating, /Tiệc nhà gái/);
});

function gift(id: string, patch: object) {
  return {
    id,
    giverName: "Lê Văn Bình",
    method: "CASH",
    status: "PENDING",
    createdAt: "2026-12-25T05:25:00Z",
    ...patch,
  };
}

function giftDesk(gifts: object[]) {
  return renderDesk(
    createElement(
      ReceptionToolDetail,
      {
        weddingId,
        receptionId,
        tool: "gift-desk",
      } as never,
      createElement(GiftDesk, { weddingId, receptionId, showHeader: false }),
    ),
    "Tiệc nhà gái",
    [[["gift-desk", weddingId, receptionId], gifts]],
  );
}

test("the gift desk never shows a guessed envelope number before the server gives one", () => {
  // Another desk may take #02 first: only the number returned after saving may be written down.
  const text = plain(giftDesk([gift("g1", { deskNumber: 1 })]));
  assert.match(text, /#01/);
  assert.doesNotMatch(text, /#02/);
});

test("the gift desk says each thing once and nothing about an amount field it does not have", () => {
  const html = giftDesk([
    gift("g1", { deskNumber: 1 }),
    gift("g2", { deskNumber: 2, method: "ITEM", itemName: "Bộ ấm trà", status: "PAID" }),
    gift("g3", { method: "ITEM", itemName: "Rượu vang", declaredByGuest: true }),
  ]);
  const text = plain(html);
  assert.doesNotMatch(text, /Đồng bộ trực tiếp|không ghi tiền|Để trống nếu/);
  // The menu already opens the gift book; guests can see this screen.
  assert.doesNotMatch(html, /Sổ quà mừng|href="[^"]*\/gifts"/i);
  assert.equal(text.match(/Phong bì dán kín/g), null);
  // The counts stay, on the filter buttons.
  assert.match(text, /Tất cả 2 Phong bì 1 Quà hiện vật 1 Chờ nhận 1/);
  assert.match(text, /Khách báo tặng quà trước \(1 chờ nhận\)/);
  assert.match(html, /aria-label="Phong bì"/);
});

test("a desk with only declared presents says nothing is recorded yet, not that a filter hides it", () => {
  const text = plain(
    giftDesk([gift("g3", { method: "ITEM", itemName: "Rượu vang", declaredByGuest: true })]),
  );
  assert.match(text, /Chưa ghi món nào/);
  assert.doesNotMatch(text, /Không tìm thấy món nào|Xoá bộ lọc/);
});

test("a counted amount still shows in the gift list", () => {
  assert.match(
    plain(giftDesk([gift("g1", { deskNumber: 1, status: "PAID", amountReceived: 1_000_000 })])),
    /1\.000\.000/,
  );
});

test("the numbers tab says once how many are missing and gives no rate for guests without a side", () => {
  const data = {
    expectedPlaces: 42,
    checkedIn: 38,
    checkedInExpected: 28,
    checkedInConfirmed: 28,
    checkedInInvitedCompanions: 0,
    checkedInWalkIns: 10,
    checkedInCounterVerified: 0,
    checkedInExceptions: 0,
    checkedInUnconfirmed: 0,
    unassigned: 2,
    bySide: [
      { side: "GROOM", expectedPlaces: 12, checkedIn: 8 },
      { side: "UNSPECIFIED", expectedPlaces: 18, checkedIn: 21 },
    ],
  };
  const text = plain(
    renderDesk(createElement(CheckInOverview, { weddingId } as never), "Tiệc nhà trai", [
      [["check-in-summary", weddingId], data],
    ]),
  );
  assert.match(text, /Chưa đến 14/);
  assert.doesNotMatch(text, /chỗ dự kiến chưa đến/);
  assert.match(text, /8 \/ 12 \( ?67 ?%\)/);
  // Walk-ins land here without being expected, so a rate would read 117%.
  assert.match(text, /Chưa xác định 21 người/);
  assert.doesNotMatch(text, /117|\/ 18/);
});

test("the gift list is split into pages of ten and has no pager when it fits on one", () => {
  const rows = (count: number) =>
    giftDesk(
      Array.from({ length: count }, (_, index) => gift(`g${index}`, { deskNumber: index + 1 })),
    );
  const numbers = (html: string) => new Set(plain(html).match(/#\d\d\b/g));
  assert.match(plain(rows(12)), /Trang 1 trên 2 · 12 kết quả/);
  assert.equal(numbers(rows(12).split("<ul").at(-1)!).size, 10);
  assert.doesNotMatch(plain(rows(10)), /Trang 1/);
  assert.equal(numbers(rows(10).split("<ul").at(-1)!).size, 10);
});

test("both languages keep the same desk texts and placeholders", () => {
  const keys = (value: object, path = ""): string[] =>
    Object.entries(value).flatMap(([key, item]) =>
      typeof item === "string"
        ? [`${path}${key} ${(item.match(/{{\w+}}/g) ?? []).sort().join()}`]
        : keys(item as object, `${path}${key}.`),
    );
  assert.deepEqual(keys(vi.reception), keys(en.reception));
  assert.deepEqual(keys(vi.checkIn), keys(en.checkIn));
  assert.deepEqual(keys(viGifts.desk), keys(enGifts.desk));
});
