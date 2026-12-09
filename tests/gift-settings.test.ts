import test from "node:test";
import assert from "node:assert/strict";
import {
  studioDocumentSchema,
  giftConfigurationError,
} from "../src/features/template-studio/schemas/document";
import { importedDocument } from "../src/features/template-studio/imported/document";
import { manualGiftQrUrl } from "../src/shared/api/invitation-gift-settings";
const doc = () => ({
  ...importedDocument([{ id: "p", imageUrl: "/media/p.png", width: 100, height: 200, order: 0 }]),
  widgets: [
    {
      id: "g",
      pageId: "p",
      type: "GIFT" as const,
      enabled: true,
      x: 0,
      y: 0,
      width: 0.5,
      height: 0.1,
      label: "Gift",
      backgroundColor: "#ffffff",
      textColor: "#000000",
    },
  ],
});
test("gift validation blocks missing configuration, permits disabling and complete uploads", () => {
  const d = doc();
  assert.ok(giftConfigurationError(d));
  d.widgets[0]!.enabled = false;
  assert.equal(giftConfigurationError(d), null);
  d.widgets[0]!.enabled = true;
  d.nodes.ROOT!.props.gift = { mode: "UPLOADED", recipients: [{ role: "BRIDE", enabled: true }] };
  assert.ok(giftConfigurationError(d));
  d.nodes.ROOT!.props.gift.recipients[0]!.imageUrl = "/media/qr.png";
  assert.equal(giftConfigurationError(studioDocumentSchema.parse(d)), null);
});
test("gift validation rejects incomplete linked accounts, duplicate roles and mixed modes", () => {
  const d = doc();
  d.nodes.ROOT!.props.gift = { mode: "LINKED", recipients: [{ role: "BRIDE", enabled: true }] };
  assert.ok(giftConfigurationError(d));
  assert.equal(
    studioDocumentSchema.safeParse({
      ...d,
      nodes: {
        ...d.nodes,
        ROOT: {
          ...d.nodes.ROOT,
          props: {
            gift: {
              mode: "UPLOADED",
              recipients: [
                {
                  role: "BRIDE",
                  enabled: true,
                  imageUrl: "/media/qr.png",
                  accountId: "4ffb79c4-0bc2-46b5-a798-b4eeb2a97977",
                },
              ],
            },
          },
        },
      },
    }).success,
    false,
  );
});
import { storedInvitationDocument } from "../src/features/template-studio/api/design.api";
test("gift QR media uses portable storage paths without changing external URLs", () => {
  const d = doc();
  d.nodes.ROOT!.props.gift = {
    mode: "UPLOADED",
    recipients: [
      { role: "BRIDE", enabled: true, imageUrl: "http://localhost:5043/media/wedding/qr.png" },
      { role: "GROOM", enabled: true, imageUrl: "https://other.example/qr.png" },
    ],
  };
  const saved = storedInvitationDocument(d);
  assert.equal(saved.nodes.ROOT?.props.gift?.recipients[0]?.imageUrl, "/media/wedding/qr.png");
  assert.equal(
    saved.nodes.ROOT?.props.gift?.recipients[1]?.imageUrl,
    "https://other.example/qr.png",
  );
});

test("manual QR requires bank and account number without a holder name or guest code", () => {
  const d = doc();
  d.nodes.ROOT!.props.gift = {
    mode: "MANUAL",
    recipients: [
      { role: "BRIDE", enabled: true, bankBin: "970422", accountNumber: "000000001010" },
    ],
  };
  assert.equal(giftConfigurationError(studioDocumentSchema.parse(d)), null);
  const url = new URL(manualGiftQrUrl("970422", "000000001010"));
  assert.equal(url.search, "");
  assert.ok(url.pathname.includes("000000001010"));
  d.nodes.ROOT!.props.gift.recipients[0]!.accountNumber = "123";
  assert.ok(giftConfigurationError(d));
});

test("admin templates may keep gift placeholders while Couple invitations still require configuration", () => {
  const document = studioDocumentSchema.parse(doc());
  assert.equal(giftConfigurationError(document, { template: true }), null);
  assert.ok(giftConfigurationError(document));
  assert.ok(giftConfigurationError(document, { template: false }));
  document.nodes.ROOT!.props.gift = {
    mode: "UPLOADED",
    recipients: [{ role: "BRIDE", enabled: true }],
  };
  assert.equal(giftConfigurationError(document, { template: true }), null);
  assert.ok(giftConfigurationError(document));
});

import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { createApiClient } from "../src/core/api/api-client";
import { RuntimeContext, createRuntime } from "../src/core/config/runtime";
import { createI18nInstance } from "../src/i18n/client";
import { LanguageProvider } from "../src/i18n/language-context";
import { WeddingAccessContext } from "../src/shared/components/permission-guard";
import { WorkspaceContextProvider } from "../src/shared/layout/workspace-context";
import { confirmGift } from "../src/features/gifts/api/gifts.api";
import { GiftDesk } from "../src/features/gifts/components/gift-desk";
import { Session } from "./helpers/api-session";

test("confirmGift sends { amount } when counting a sealed envelope and {} when confirming an expected-amount transfer", async () => {
  const bodies: unknown[] = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    bodies.push(init?.body ? JSON.parse(String(init.body)) : null);
    return Response.json({});
  };
  try {
    const session = new Session({
      refreshEnabled: false,
      refresh: async () => ({ accessToken: "", expiresIn: 0 }),
      onClear: () => {},
    });
    session.accept({ accessToken: "jwt-token", expiresIn: 3600 });
    const api = createApiClient("https://api.example.test/api", session);
    await confirmGift(api, "w-1", "g-expected");
    await confirmGift(api, "w-1", "g-sealed", 1_000_000);
    assert.deepEqual(bodies, [{}, { amount: 1_000_000 }]);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("legacy GiftDesk without receptionId exposes only CASH and ITEM and hides forbidden TRANSFER, amount, and itemValue inputs", () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const runtime = createRuntime();
  const i18n = createI18nInstance("vi");
  try {
    const html = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          LanguageProvider as ComponentType<{
            language: "vi" | "en";
            setLanguage: (language: "vi" | "en") => void;
            children?: ReactNode;
          }>,
          { language: "vi", setLanguage: () => {} },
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
                    isOwner: true,
                    permissions: ["GIFT_RECORD", "GIFT_VIEW", "GIFT_EDIT", "CHECKIN_MANAGE"],
                  },
                },
                createElement(
                  WorkspaceContextProvider,
                  null,
                  createElement(GiftDesk, { weddingId }),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    assert.match(html, /Phong bì/);
    assert.match(html, /Quà hiện vật/);
    assert.doesNotMatch(html, /aria-label="Chuyển khoản"/);
    assert.doesNotMatch(html, /Số tiền \(nếu khách cho biết\)/);
    assert.doesNotMatch(html, /Giá trị ước tính/);
  } finally {
    runtime.queryClient.clear();
  }
});
