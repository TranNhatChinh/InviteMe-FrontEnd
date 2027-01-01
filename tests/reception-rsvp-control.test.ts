import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRuntime, RuntimeContext } from "../src/core/config/runtime";
import { receptionSchema } from "../src/shared/api/receptions";
import {
  ReceptionRsvpControl,
  RsvpWindowDialog,
} from "../src/shared/components/reception-rsvp-control";

const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
const receptions = [
  { id: "c0861487-8158-443b-b6e8-9f70a7809952", name: "Tiệc nhà trai", rsvpPhase: "OPEN" },
  {
    id: "c0861487-8158-443b-b6e8-9f70a7809953",
    name: "Tiệc nhà gái",
    rsvpPhase: "EXPIRED",
    rsvpLocked: true,
  },
].map((row) =>
  receptionSchema.parse({
    weddingId,
    status: "ACTIVE",
    startsAt: null,
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    venueName: null,
    venueAddress: null,
    maxCapacity: null,
    rsvpDeadline: "2027-06-15T16:59:00Z",
    rsvpOpensAt: "2027-06-01T00:00:00Z",
    version: 1,
    ...row,
  }),
);

function render(rows = receptions) {
  const runtime = createRuntime();
  return renderToStaticMarkup(
    createElement(
      RuntimeContext.Provider,
      { value: runtime },
      createElement(
        QueryClientProvider,
        { client: runtime.queryClient },
        createElement(ReceptionRsvpControl, {
          weddingId,
          receptions: rows,
          editable: true,
        }),
      ),
    ),
  );
}
test("all receptions view exposes each window and scoped actions without a wedding-wide mutation", () => {
  const html = render();
  assert.doesNotMatch(html, /Phạm vi xem/);
  assert.match(html, /Tình trạng RSVP theo tiệc/);
  assert.match(html, /Đang nhận RSVP/);
  assert.match(html, /Đã hết hạn RSVP/);
  assert.match(html, /Gia hạn không tự gỡ khóa/);
  assert.equal((html.match(/Cài đặt<\/button>/g) ?? []).length, 2);
  assert.doesNotMatch(html, /Khóa toàn đám cưới|Phát hành/);
});
test("the reception management view keeps one settings card and clearly names its scope", () => {
  const html = render(receptions.slice(0, 1));
  assert.equal((html.match(/Cài đặt<\/button>/g) ?? []).length, 1);
  assert.match(html, /Tình trạng RSVP theo tiệc/);
  assert.doesNotMatch(html, /Gia hạn không tự gỡ khóa/);
});

test("an already opened reception has editable lock controls and displays its own deadline", () => {
  const row = receptionSchema.parse({
    ...receptions[0],
    rsvpOpensAt: "2020-01-01T00:00:00Z",
    rsvpDeadline: "2027-06-15T16:59:00Z",
    allowAdditionalGuestRequests: false,
  });
  const html = renderToStaticMarkup(
    createElement(RsvpWindowDialog, {
      row,
      editable: true,
      onClose() {},
      async onSave() {
        return row;
      },
    }),
  );
  assert.match(html, /Mở nhận phản hồi/);
  assert.match(html, /Khóa — chỉ nhận yêu cầu chờ duyệt/);
  assert.match(html, /Hạn xác nhận tham dự/);
  assert.match(html, /Cho phép khách xin thêm người đi cùng/);
  assert.match(html, /2027-06-15T23:59/);
  assert.doesNotMatch(html, /Dùng hạn chung của đám cưới|Hạn riêng cho tiệc này/);
  assert.doesNotMatch(html, /\sdisabled(?:=""|(?=>|\s))|mm\/dd\/yyyy/);
  assert.doesNotMatch(html, /Hẹn thời điểm/);
});
