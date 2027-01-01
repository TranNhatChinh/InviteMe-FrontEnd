import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentProps, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { createRuntime, RuntimeContext } from "../src/core/config/runtime";
import { hostRsvpKeys } from "../src/features/rsvp/api/host-rsvp.api";
import { rsvpRequestSchema } from "../src/features/rsvp/api/rsvp.api";
import { HostRsvpQueues } from "../src/features/rsvp/components/host-rsvp-queues";
import { createI18nInstance } from "../src/i18n/client";
import { LanguageProvider } from "../src/i18n/language-context";
import { WeddingAccessContext } from "../src/shared/components/permission-guard";

type Access = NonNullable<ComponentProps<typeof WeddingAccessContext.Provider>["value"]>;

const weddingId = "11111111-1111-4111-8111-111111111111";

function request(status: string, reason: string) {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    guestId: "33333333-3333-4333-8333-333333333333",
    recipientName: "Chị Bảy",
    reason,
    status,
    change: {
      expectedVersion: 1,
      decision: "ATTENDING",
      attendees: [
        {
          participantId: "33333333-3333-4333-8333-333333333333",
          fullName: "Khách có tên",
          decision: "ATTENDING",
        },
        { participantId: null, fullName: "Minh", decision: "ATTENDING" },
        { participantId: null, fullName: "Minh", decision: "MAYBE" },
      ],
    },
    extraAttendees:
      reason === "EXTRA_PEOPLE"
        ? [
            { participantId: null, fullName: "Minh", decision: "ATTENDING" },
            { participantId: null, fullName: "Minh", decision: "MAYBE" },
          ]
        : null,
    requestedAt: "2026-12-25T05:25:00Z",
    resolvedAt: null,
  };
}

function renderQueue(reason: string, permissions: Access["permissions"], isOwner = false) {
  const runtime = createRuntime();
  for (const status of ["PENDING", "APPROVED", "REJECTED"])
    runtime.queryClient.setQueryData(hostRsvpKeys.requests(weddingId, status, 1), {
      items: status === "PENDING" ? [rsvpRequestSchema.parse(request(status, reason))] : [],
      page: 1,
      pageSize: 25,
      totalCount: status === "PENDING" ? 1 : 0,
    });
  try {
    return renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n: createI18nInstance("vi") },
        createElement(
          RuntimeContext.Provider,
          { value: runtime },
          createElement(
            QueryClientProvider,
            { client: runtime.queryClient },
            createElement(
              WeddingAccessContext.Provider,
              {
                value: {
                  weddingId,
                  isOwner,
                  permissions,
                  scopes: permissions.map((permission) => ({
                    permission,
                    weddingWide: true,
                    groups: [],
                  })),
                },
              },
              createElement(
                LanguageProvider as ComponentType<{
                  language: string;
                  setLanguage: () => void;
                  children?: ReactNode;
                }>,
                { language: "vi", setLanguage: () => undefined },
                createElement(HostRsvpQueues, { weddingId }),
              ),
            ),
          ),
        ),
      ),
    );
  } finally {
    runtime.queryClient.clear(); // its cache timer would keep the test process alive
  }
}

const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>(.*?)<\/button>/gs)].map((match) =>
    (match[1] ?? "").replace(/<[^>]*>/g, "").trim(),
  );

test("the host can approve or reject every kind of waiting request", () => {
  for (const reason of ["LOCKED", "DEADLINE_PASSED", "EXTRA_PEOPLE"]) {
    const labels = buttons(renderQueue(reason, ["RSVP_VIEW", "GUEST_EDIT"], true));
    assert.ok(labels.includes("Duyệt"), reason);
    assert.ok(labels.includes("Từ chối"), reason);
  }
});

test("pending extras require the server list instead of inferring it from the whole party", () => {
  const pending = request("PENDING", "EXTRA_PEOPLE");
  assert.equal(rsvpRequestSchema.safeParse({ ...pending, extraAttendees: null }).success, false);
  assert.ok(
    rsvpRequestSchema.safeParse({ ...pending, status: "APPROVED", extraAttendees: null }).success,
  );
});

test("extra requests list only proposed attendees, including two people with the same name", () => {
  const html = renderQueue("EXTRA_PEOPLE", ["RSVP_VIEW"]);
  assert.doesNotMatch(html, /Khách có tên/);
  assert.equal(html.match(/>Minh</g)?.length, 2);
  assert.match(renderQueue("LOCKED", ["RSVP_VIEW"]), /Khách có tên/);
});

test("a co-host who may only view answers gets no decision button", () => {
  const html = renderQueue("LOCKED", ["RSVP_VIEW"]);
  assert.match(html, /Chị Bảy/);
  const labels = buttons(html);
  assert.ok(!labels.includes("Duyệt"));
  assert.ok(!labels.includes("Từ chối"));
});

test("rejected requests can be looked up again in their own tab", () => {
  const labels = buttons(renderQueue("LOCKED", ["RSVP_VIEW"]));
  assert.ok(labels.some((label) => label.startsWith("Đã từ chối")));
});
