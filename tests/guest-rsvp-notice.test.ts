import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRuntime, RuntimeContext } from "../src/core/config/runtime";
import { rsvpSchema, type Rsvp, type RsvpHub } from "../src/features/rsvp/api/rsvp.api";
import { RsvpForm } from "../src/features/rsvp/components/guest-rsvp-form";

const notice = "Gia đình chưa thể áp dụng thay đổi chị gửi.";

function answer(changes: Partial<Rsvp>): Rsvp {
  return rsvpSchema.parse({
    guestId: "33333333-3333-4333-8333-333333333333",
    recipientName: "Chị Bảy",
    version: 1,
    rsvpId: "44444444-4444-4444-8444-444444444444",
    status: "ATTENDING",
    partySize: 1,
    maxPeople: 1,
    overLimit: false,
    thankYouMessage: null,
    message: notice,
    note: null,
    dietaryNote: null,
    places: [],
    participants: [
      {
        id: "55555555-5555-4555-8555-555555555555",
        fullName: "Chị Bảy",
        role: "MEMBER",
        attendanceStatus: "ATTENDING",
        guestId: "55555555-5555-4555-8555-555555555555",
      },
    ],
    locked: true,
    phase: "LOCKED",
    rsvpDeadline: null,
    pendingRequest: null,
    submittedAt: "2026-12-25T05:00:00Z",
    updatedAt: "2026-12-25T05:00:00Z",
    response: {
      expectedVersion: 1,
      decision: "ATTENDING",
      attendees: [
        {
          participantId: "55555555-5555-4555-8555-555555555555",
          guestId: "55555555-5555-4555-8555-555555555555",
          fullName: "Chị Bảy",
          decision: "ATTENDING",
        },
      ],
    },
    receiptNotice: notice,
    ...changes,
  });
}

function render(rsvp: Rsvp, hub: RsvpHub | null = null) {
  const runtime = createRuntime();
  try {
    return renderToStaticMarkup(
      createElement(
        RuntimeContext.Provider,
        { value: runtime },
        createElement(
          QueryClientProvider,
          { client: runtime.queryClient },
          createElement(RsvpForm, {
            token: "a".repeat(64),
            hub,
            fallbackRsvp: rsvp,
            refresh: () => undefined,
          }),
        ),
      ),
    );
  } finally {
    runtime.queryClient.clear();
  }
}

test("a guest whose change was not accepted is told and sees the saved answer", () => {
  const html = render(answer({ changeRejected: true }));
  assert.ok(html.includes(notice));
  assert.match(html, /Sẽ đến \(1 người\)/);
});

test("the notice is also shown when no answer was ever saved", () => {
  const html = render(
    answer({
      changeRejected: true,
      rsvpId: null,
      version: 0,
      status: "PENDING",
      partySize: 0,
      response: null,
    }),
  );
  assert.ok(html.includes(notice));
});

test("a normal answer, or an API without the new field, shows no such notice", () => {
  assert.ok(!render(answer({ changeRejected: false })).includes(notice));
  assert.ok(!render(answer({})).includes(notice));
});

test("with several receptions the notice names the one it is about", () => {
  const reception = (id: string, receptionType: string, rsvp: Rsvp) => ({
    receptionInvitationId: id,
    receptionId: id,
    receptionType,
    venueName: null,
    startsAt: null,
    rsvp,
  });
  const html = render(answer({}), {
    weddingGuestId: "g",
    weddingTitle: "Minh & Lan",
    recipientName: "Chị Bảy",
    honorific: null,
    knownCompanions: [],
    receptions: [
      reception("groom", "GROOM", answer({})),
      reception("bride", "BRIDE", answer({ changeRejected: true })),
    ],
  });
  assert.ok(html.includes(`Nhà gái: ${notice}`));
  assert.ok(!html.includes(`Nhà trai: ${notice}`));
});
