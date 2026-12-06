import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WeddingGuestTable } from "../src/features/guests/components/wedding-guest-table";
import { weddingGuestRowSchema } from "../src/features/guests/api/planning.api";
import { receptionSchema } from "../src/shared/api/receptions";

test("guest matrix renders reception phase, unselected guests and one anonymous capacity row", () => {
  const recId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const reception = receptionSchema.parse({
    id: recId,
    weddingId: recId,
    type: "GROOM",
    status: "ACTIVE",
    startsAt: null,
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    venueName: null,
    venueAddress: null,
    rsvpDeadline: null,
    maxCapacity: null,
    version: 1,
    rsvpPhase: "OPEN",
  });
  const party = weddingGuestRowSchema.parse({
    id: "party",
    version: 1,
    recipientName: "Gia đình An",
    honorific: null,
    side: "GROOM",
    group: "FRIENDS",
    phone: null,
    email: null,
    note: null,
    totalSlots: 4,
    totalConfirmed: 1,
    published: true,
    receptions: [
      {
        receptionId: recId,
        receptionType: "GROOM",
        planningGuestId: "invitation",
        expectedPeople: 4,
        rsvpStatus: "ATTENDING",
        confirmedPartySize: 1,
        maybePartySize: 0,
        invitationPath: null,
        phase: "OPEN",
        unnamedSlots: 2,
      },
    ],
    members: [
      { key: "an", fullName: "An", role: "PRIMARY", statusByReception: { [recId]: "ATTENDING" } },
      { key: "nhi", fullName: "Nhi", role: "COMPANION", statusByReception: {} },
    ],
  });
  const html = renderToStaticMarkup(
    createElement(WeddingGuestTable, {
      items: [party],
      receptions: [reception],
      search: "Nhi",
      onManage() {},
      onCopyLink() {},
    }),
  );
  assert.doesNotMatch(html, /phát hành/);
  assert.match(html, /Đang nhận RSVP/);
  assert.match(html, /Không chọn/);
  assert.match(html, /Suất chưa có tên/);
  assert.match(html, /2 suất/);
  assert.doesNotMatch(html, /Người đi kèm dự kiến/);
  assert.doesNotMatch(html, /<select/);
});
