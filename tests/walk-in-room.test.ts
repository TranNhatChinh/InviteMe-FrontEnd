import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentProps, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { createApiClient } from "../src/core/api/api-client";
import { ApiError } from "../src/core/api/api-error";
import { createRuntime, RuntimeContext } from "../src/core/config/runtime";
import {
  admitArrival,
  arrivalPageSchema,
  arrivalSchema,
} from "../src/features/guests/api/reception-arrivals.api";
import { WalkInDesk } from "../src/features/guests/components/walk-in-desk";
import {
  UnansweredGuestPolicy,
  WalkInOverrideForm,
  WalkInRoomSummary,
} from "../src/features/guests/components/walk-in-room";
import {
  arrivalErrorText,
  arrivalStatusText,
  companionNames,
  seatedCount,
} from "../src/features/guests/utils/walk-in";
import { checkInResultSchema } from "../src/features/guests/api/seat-lookup.api";
import { CheckInResultBanner } from "../src/features/guests/components/check-in-result-banner";
import { LanguageProvider } from "../src/i18n/language-context";
import { startReception } from "../src/shared/api/receptions";
import { WeddingAccessContext } from "../src/shared/components/permission-guard";

const weddingId = "11111111-1111-4111-8111-111111111111";
const receptionId = "22222222-2222-4222-8222-222222222222";
type Access = NonNullable<ComponentProps<typeof WeddingAccessContext.Provider>["value"]>;

const waiting = arrivalSchema.parse({
  id: "33333333-3333-4333-8333-333333333333",
  guestName: "Khách Lẻ",
  peopleCount: 2,
  arrivedAt: "2026-12-25T05:25:00Z",
  status: "WAITING",
  recordedBy: "44444444-4444-4444-8444-444444444444",
  note: null,
  linkedGuestId: null,
  officialCheckedIn: 0,
  version: 1,
  decidedBy: null,
  decidedAt: null,
});

type Numbers = {
  confirmedPeople?: number;
  otherPeopleInside?: number;
  unansweredPeople?: number;
  pendingRsvpRequests?: number;
  declinedSeated?: number;
};

function page(walkInRoom: number | null | undefined, numbers: Numbers = {}) {
  return arrivalPageSchema.parse({
    ...numbers,
    items: [waiting],
    totalItems: 1,
    page: 1,
    isReceiving: true,
    walkInRoom,
    reserveTables: [
      { id: "t1", name: "DP 01", capacity: 10, occupied: 0, isOpen: true },
      { id: "t2", name: "DP 02", capacity: 8, occupied: 3, isOpen: true },
    ],
    summary: {
      recordedPeople: 2,
      waitingPeople: 2,
      notAdmittedPeople: 0,
      exceptionPeople: 0,
      officialCheckedIn: 0,
      actualEntered: 7,
    },
  });
}

function render(
  room: number | null | undefined,
  child: ReactNode,
  numbers: Numbers = {},
  permissions: Access["permissions"] = ["WALK_IN_MANAGE"],
  raw = false,
) {
  const runtime = createRuntime();
  runtime.queryClient.setQueryData(
    ["reception-arrivals", weddingId, receptionId, 1],
    page(room, numbers),
  );
  const access: Access = { weddingId, isOwner: permissions.length > 0, permissions };
  try {
    const html = renderToStaticMarkup(
      createElement(
        RuntimeContext.Provider,
        { value: runtime },
        createElement(
          QueryClientProvider,
          { client: runtime.queryClient },
          createElement(WeddingAccessContext.Provider, { value: access }, child),
        ),
      ),
    );
    return raw ? html : html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  } finally {
    runtime.queryClient.clear();
  }
}

const summary = createElement(WalkInRoomSummary, {
  weddingId,
  receptionId,
  requestsHref: "/requests",
});
const desk = createElement(WalkInDesk, { weddingId, receptionId });

test("starting a reception shows the free places and what they are made of", () => {
  const text = render(10, summary, { confirmedPeople: 30, otherPeopleInside: 2 });

  assert.match(text, /Còn dư 10 chỗ/);
  assert.match(text, /30 khách đã xác nhận/);
  assert.match(text, /2 người khác đã vào/);
  assert.match(text, /2 bàn · 15 ghế trống/);
});

test("the start dialog says plainly when there is no room, too many people or no limit", () => {
  assert.match(render(0, summary), /Không còn chỗ dư/);
  assert.match(render(-3, summary), /Đang vượt sức chứa 3 chỗ/);
  assert.match(render(null, summary), /Không giới hạn sức chứa/);
  // An older server does not send the number: say nothing rather than guess.
  assert.doesNotMatch(render(undefined, summary), /chỗ dư|sức chứa/);
});

test("the start dialog reminds about work left over from preparation only when there is any", () => {
  const text = render(5, summary, { pendingRsvpRequests: 2, declinedSeated: 3 });
  assert.match(text, /2 yêu cầu đổi RSVP chưa xử lý/);
  assert.match(text, /3 khách đã từ chối vẫn còn ghế/);
  assert.doesNotMatch(
    render(5, summary, { pendingRsvpRequests: 0, declinedSeated: 0 }),
    /yêu cầu đổi|vẫn còn ghế/,
  );
});

test("the rule for guests who have not answered shows how many it affects", () => {
  const html = renderToStaticMarkup(
    createElement(UnansweredGuestPolicy, { value: "OPTIONAL", people: 12, onChange: () => {} }),
  );
  assert.match(html, /12 khách chưa trả lời hoặc phân vân/);
  assert.match(
    html,
    /<input[^>]*value="OPTIONAL"[^>]*checked=""|<input[^>]*checked=""[^>]*value="OPTIONAL"/,
  );
  assert.doesNotMatch(html, /checked=""[^>]*value="REQUIRED"|value="REQUIRED"[^>]*checked=""/);
});

test("the walk-in desk keeps the remaining room in view", () => {
  assert.match(render(4, desk), /Còn 4 chỗ cho khách vãng lai/);
  assert.match(render(0, desk), /Hết chỗ dư/);
  assert.match(render(-2, desk), /vượt 2 chỗ/);
  assert.match(render(null, desk), /Không giới hạn sức chứa/);
});

test("the desk lets people in with one button, only with the walk-in permission", () => {
  const text = render(4, desk);
  assert.match(text, /Cho vào \(1\)/);
  assert.match(text, /7 người trong tiệc/);
  assert.doesNotMatch(text, /Tiếp nhận tạm/);
  const readOnly = render(4, desk, {}, []);
  assert.doesNotMatch(readOnly, /Cho vào/);
  assert.match(readOnly, /Thêm vào danh sách \(1\)/);
});

test("the desk asks how many people once and shows the open reserve tables once", () => {
  const text = render(4, desk);
  assert.match(text, /Thêm khách vãng lai/);
  assert.match(text, /Mấy người\?/);
  assert.equal(text.match(/2\/2/g)?.length, 1);
});

test("walk-in desk hides emergency add while closed reserves remain and restricts override to owners", () => {
  const renderWith = (
    reserveTables: NonNullable<ReturnType<typeof page>["reserveTables"]>,
    isOwner: boolean,
  ) => {
    const runtime = createRuntime();
    runtime.queryClient.setQueryData(["reception-arrivals", weddingId, receptionId, 1], {
      ...page(0),
      reserveTables,
    });
    const access: Access = {
      weddingId,
      isOwner,
      permissions: ["WALK_IN_MANAGE", "SEATING_EDIT", "SEATING_VIEW"],
    };
    try {
      return renderToStaticMarkup(
        createElement(
          RuntimeContext.Provider,
          { value: runtime },
          createElement(
            QueryClientProvider,
            { client: runtime.queryClient },
            createElement(WeddingAccessContext.Provider, { value: access }, desk),
          ),
        ),
      ).replace(/<[^>]+>/g, " ");
    } finally {
      runtime.queryClient.clear();
    }
  };

  // Still has an unopened committed reserve -> emergency button MUST stay hidden even for owner
  const withClosed = renderWith(
    [
      { id: "t1", name: "DP 01", capacity: 10, occupied: 10, isOpen: true },
      { id: "t2", name: "DP 02", capacity: 10, occupied: 0, isOpen: false },
    ],
    true,
  );
  assert.doesNotMatch(withClosed, /Kê phát sinh ngoài dự phòng/);
  assert.match(withClosed, /Mở bàn/);

  // All committed reserves opened -> owner sees emergency override, co-host does not
  const allOpenOwner = renderWith(
    [{ id: "t1", name: "DP 01", capacity: 10, occupied: 10, isOpen: true }],
    true,
  );
  assert.match(allOpenOwner, /Kê phát sinh ngoài dự phòng \(Chủ tiệc\)/);

  const allOpenCoHost = renderWith(
    [{ id: "t1", name: "DP 01", capacity: 10, occupied: 10, isOpen: true }],
    false,
  );
  assert.doesNotMatch(allOpenCoHost, /Kê phát sinh ngoài dự phòng \(Chủ tiệc\)/);
  assert.match(allOpenCoHost, /Chỉ chủ tiệc mới có thể kê thêm bàn phát sinh/);
});

test("the desk can let people in without typing any name", () => {
  const html = render(4, desk, {}, ["WALK_IN_MANAGE"], true);
  const button = html.match(/<button[^>]*type="submit"[^>]*>/)?.[0] ?? "";
  assert.ok(button);
  assert.doesNotMatch(button, / disabled=""/);
  assert.match(html, /placeholder="Không bắt buộc"/);
  assert.doesNotMatch(html, /<input[^>]*required/);
});

test("the desk gives away a kept place only with a reason", () => {
  const html = renderToStaticMarkup(
    createElement(WalkInOverrideForm, {
      capacity: { maxCapacity: 5, arrived: 2, committed: 4, requested: 2, canOverride: true },
      busy: false,
      error: "",
      onCancel: () => {},
      onConfirm: () => {},
    }),
  );

  assert.match(html, /Nhóm này có 2 người, tiệc chỉ còn dư 1 chỗ/);
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""[^>]*>Vẫn cho vào/);
});

test("the desk says a group is already saved when only letting it in failed", () => {
  const full = new ApiError(422, "business-rule", "full", {}, "CAPACITY_EXCEEDED");
  assert.match(
    arrivalErrorText(full, true),
    /đã đủ người.*đã có trong danh sách, không cần nhập lại/,
  );
  assert.match(
    arrivalErrorText(new TypeError("Failed to fetch"), true),
    /Chưa kết nối được.*không cần nhập lại/,
  );
  // Nothing was saved, or the group was already a row of the list.
  assert.doesNotMatch(arrivalErrorText(full, false), /không cần nhập lại/);
  assert.match(arrivalErrorText(new ApiError(500, "server", "?"), false), /Chưa thực hiện được/);
});

test("the desk lists only companions whose names were really given", () => {
  const names = (memberNames: string[] | null, guestName = "Cô Tư") =>
    companionNames({ ...waiting, guestName, memberNames });
  // The server numbers people whose name was not asked; the head count already covers them.
  assert.deepEqual(names(["Cô Tư", "Cô Tư - người 2", "Cô Tư - người 3"]), []);
  assert.deepEqual(names(["Cô Tư", "Lưu Kim Oanh", "Cô Tư - người 3"]), ["Lưu Kim Oanh"]);
  // Only the server's own pattern is hidden, not a name that happens to look close to it.
  assert.deepEqual(names(["Cô Tư", "Bạn Hà - người yêu An"]), ["Bạn Hà - người yêu An"]);
  assert.deepEqual(names(["Cô Tư", " "]), []);
  assert.deepEqual(names(null), []);
});

test("an official group is seated and described by who is still checked in", () => {
  const official = { ...waiting, status: "OFFICIAL" as const, officialCheckedIn: 1 };
  assert.equal(seatedCount(official), 1);
  assert.equal(seatedCount({ ...waiting, status: "WALK_IN_ADMITTED" }), 2);
  assert.match(arrivalStatusText(official, []), /Đã check-in 1\/2 người · Chưa có bàn/);
  assert.match(arrivalStatusText({ ...official, officialCheckedIn: 0 }, []), /Đã hủy check-in/);
  const seated = { ...official, officialCheckedIn: 2, tableId: "t1", seatNumbers: [3, 4] };
  assert.match(arrivalStatusText(seated, [{ id: "t1", name: "DP 01" }]), /DP 01 · Ghế 3, 4/);
  // The owner may have moved them to an ordinary table, or to different ones, on the seating plan.
  assert.match(arrivalStatusText(seated, []), /Đã xếp bàn trên sơ đồ/);
  assert.match(arrivalStatusText({ ...seated, tableId: null }, []), /Đã xếp bàn trên sơ đồ/);
});

test("the check-in result warns when the hall is over its capacity", () => {
  const banner = (overCapacityBy: number) =>
    render(
      0,
      createElement(
        LanguageProvider as ComponentType<{
          language: "vi";
          setLanguage: () => void;
          children?: ReactNode;
        }>,
        { language: "vi", setLanguage: () => {} },
        createElement(CheckInResultBanner, {
          weddingId,
          display: {
            recipientName: "An",
            honorific: null,
            places: [],
            walkIn: false,
            overCapacityBy,
          },
          displayHeadingRef: { current: null },
          countdown: 5,
          totalSeconds: 10,
          paused: false,
          onTogglePause: () => {},
          onNextGuest: () => {},
        }),
      ),
    );
  assert.match(banner(2), /overCapacityBy|vượt sức chứa 2 người/);
  assert.doesNotMatch(banner(0), /overCapacityBy|vượt sức chứa/);
  // The older server does not send the number.
  const old = { guestId: "g", recipientName: "An", honorific: null, places: [] };
  assert.equal(checkInResultSchema.parse(old).overCapacityBy, undefined);
});

test("letting a group in sends the reason and the confirmation only when asked for", async () => {
  const bodies: unknown[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return bodies.length === 1
      ? Response.json(
          {
            code: "CAPACITY_COMMITTED_EXCEEDED",
            maxCapacity: 5,
            arrived: 2,
            committed: 4,
            requested: 2,
            canOverride: true,
          },
          { status: 422 },
        )
      : Response.json({ ...waiting, status: "OFFICIAL", officialCheckedIn: 2, version: 2 });
  };
  try {
    const runtime = createRuntime();
    runtime.session.setToken({ accessToken: "staff", expiresIn: 3600 });
    const api = createApiClient("https://api.example.test", runtime.session);
    await assert.rejects(
      admitArrival(api, weddingId, waiting),
      (error: unknown) => error instanceof ApiError && error.capacity?.canOverride === true,
    );
    await admitArrival(api, weddingId, waiting, null, false, undefined, {
      capacityOverrideReason: "Người quen của chủ tiệc",
      confirmDifferentPerson: true,
    });
    await startReception(api, weddingId, receptionId, 3, true, "OPTIONAL").catch(() => undefined);
    runtime.queryClient.clear();
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.deepEqual(bodies, [
    { expectedVersion: 1, useExistingPlaces: false },
    {
      expectedVersion: 1,
      existingGuestId: null,
      useExistingPlaces: false,
      capacityOverrideReason: "Người quen của chủ tiệc",
      confirmDifferentPerson: true,
    },
    { expectedVersion: 3, enableWalkIns: true, rsvpCheckInPolicy: "OPTIONAL" },
  ]);
});

test("walk-in helpers map TABLE_NOT_FOUND cleanly and show main table names when full", () => {
  const err = new ApiError(404, "not-found", "Not found", {}, "TABLE_NOT_FOUND");
  assert.match(arrivalErrorText(err, false), /Không tìm thấy bàn/);
  const seated = {
    ...waiting,
    status: "OFFICIAL" as const,
    officialCheckedIn: 1,
    peopleCount: 1,
    tableId: "main-1",
    seatNumbers: [10],
  };
  assert.equal(
    arrivalStatusText(seated, [{ id: "main-1", name: "T01" }]),
    "Đã check-in · T01 · Ghế 10",
  );
});
