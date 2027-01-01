import assert from "node:assert/strict";
import Module from "node:module";
import { afterEach, before, test } from "node:test";
import { act, createElement, type ComponentType, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { createApiClient } from "@/core/api/api-client";
import type { WeddingAccess } from "@/core/auth/auth.types";
import { createRuntime, RuntimeContext } from "@/core/config/runtime";
import { createI18nInstance } from "@/i18n/client";
import type { Language } from "@/i18n/config";
import { LanguageProvider } from "@/i18n/language-context";
import {
  demoActiveReceptionsKey,
  demoCheckInKey,
  demoGiftsKey,
  demoRsvpKey,
} from "@/shared/api/demo-workflows.api";
import { WeddingAccessContext } from "@/shared/components/permission-guard";
import {
  ReceptionScopeContext,
  type ReceptionScope,
} from "@/shared/layout/reception-scope-context";
import { WorkspaceContextProvider } from "@/shared/layout/workspace-context";
import { Session } from "./helpers/api-session";

type DemoPanelProps = {
  weddingId: string;
  receptionId?: string;
  compact?: boolean;
};

let DemoRsvpPanel: ComponentType<DemoPanelProps>;
let DemoGiftPanel: ComponentType<DemoPanelProps>;
let DemoCheckInPanel: ComponentType<DemoPanelProps>;
let CoupleGiftManager: ComponentType<{ weddingId: string }>;
let GiftDesk: ComponentType<{ weddingId: string; receptionId?: string; showHeader?: boolean }>;
let CheckInWorkspaceClient: ComponentType<{
  weddingId: string;
  initialView: "desk" | "overview";
  showHeader?: boolean;
}>;

before(async () => {
  (
    Module as unknown as {
      _extensions: Record<string, (mod: { exports: unknown }) => void>;
    }
  )._extensions[".css"] = (mod) => {
    mod.exports = {};
  };

  const rsvpMod = await import("@/features/rsvp");
  const giftsMod = (await import("@/features/gifts")) as Record<string, unknown>;
  const guestsMod = (await import("@/features/guests")) as Record<string, unknown>;
  const checkInMod =
    await import("@/app/(host)/weddings/[weddingId]/check-in/check-in-workspace-client");

  DemoRsvpPanel = rsvpMod.DemoRsvpPanel;
  DemoGiftPanel = giftsMod.DemoGiftPanel as ComponentType<DemoPanelProps>;
  CoupleGiftManager = giftsMod.CoupleGiftManager as ComponentType<{ weddingId: string }>;
  GiftDesk = giftsMod.GiftDesk as ComponentType<{
    weddingId: string;
    receptionId?: string;
    showHeader?: boolean;
  }>;
  DemoCheckInPanel = guestsMod.DemoCheckInPanel as ComponentType<DemoPanelProps>;
  CheckInWorkspaceClient = checkInMod.CheckInWorkspaceClient;
});

const originalFetch = globalThis.fetch;
const originalWindow = (globalThis as Record<string, unknown>).window;
const originalSelf = (globalThis as Record<string, unknown>).self;
const originalDocument = (globalThis as Record<string, unknown>).document;
const originalActEnv = (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;

afterEach(() => {
  globalThis.fetch = originalFetch;
  const g = globalThis as Record<string, unknown>;
  if (originalWindow === undefined) {
    Reflect.deleteProperty(g, "window");
  } else {
    g.window = originalWindow;
  }
  if (originalSelf === undefined) {
    Reflect.deleteProperty(g, "self");
  } else {
    g.self = originalSelf;
  }
  if (originalDocument === undefined) {
    Reflect.deleteProperty(g, "document");
  } else {
    g.document = originalDocument;
  }
  if (originalActEnv === undefined) {
    Reflect.deleteProperty(g, "IS_REACT_ACT_ENVIRONMENT");
  } else {
    g.IS_REACT_ACT_ENVIRONMENT = originalActEnv;
  }
});

function createAuthenticatedRuntime() {
  const session = new Session({
    refreshEnabled: false,
    refresh: async () => ({ accessToken: "owner-token", expiresIn: 3600 }),
    onClear: () => undefined,
  });
  session.accept({ accessToken: "owner-token", expiresIn: 3600 });
  const base = createRuntime();
  return {
    ...base,
    api: createApiClient("https://api.example.test/api", session),
  };
}

function wrapWithProviders(
  node: ReactElement,
  options: {
    weddingId: string;
    isOwner: boolean;
    language?: Language;
    scope?: ReceptionScope | null;
    permissions?: WeddingAccess["permissions"];
    runtime?: ReturnType<typeof createAuthenticatedRuntime>;
  },
) {
  const runtime = options.runtime ?? createAuthenticatedRuntime();
  const language = options.language ?? "vi";
  const i18n = createI18nInstance(language);
  const permissions: WeddingAccess["permissions"] = options.permissions ?? [
    "GUEST_VIEW",
    "GUEST_EDIT",
    "RSVP_VIEW",
    "GIFT_VIEW",
    "GIFT_EDIT",
    "GIFT_RECORD",
    "CHECKIN_MANAGE",
    "WALK_IN_MANAGE",
    "SEATING_VIEW",
  ];

  const tree = createElement(
    I18nextProvider,
    { i18n },
    createElement(
      LanguageProvider as ComponentType<{
        language: Language;
        setLanguage: (language: Language) => void;
        children?: ReactNode;
      }>,
      {
        language,
        setLanguage: () => undefined,
      },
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
                weddingId: options.weddingId,
                isOwner: options.isOwner,
                permissions,
              },
            },
            createElement(
              ReceptionScopeContext.Provider,
              { value: options.scope ?? null },
              createElement(WorkspaceContextProvider, null, node),
            ),
          ),
        ),
      ),
    ),
  );

  return { tree, runtime, i18n };
}

class FakeNode {
  nodeType: number;
  nodeName: string;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  ownerDocument: FakeDocument | null;
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  attributes = new Map<string, string>();
  style: Record<string, string> = {};
  nodeValue: string | null = null;
  open = false;
  [key: string]: unknown;

  constructor(nodeType: number, nodeName: string, ownerDocument: FakeDocument | null) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  get tagName(): string {
    return this.nodeName;
  }

  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }

  get nextSibling(): FakeNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  appendChild(child: FakeNode): FakeNode {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  removeChild(child: FakeNode): FakeNode {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) this.childNodes.splice(idx, 1);
    child.parentNode = null;
    return child;
  }

  insertBefore(child: FakeNode, ref: FakeNode | null): FakeNode {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = this.childNodes.indexOf(ref);
    child.parentNode = this;
    if (idx >= 0) this.childNodes.splice(idx, 0, child);
    else this.childNodes.push(child);
    return child;
  }

  setAttribute(key: string, value: string): void {
    this.attributes.set(key, String(value));
  }

  getAttribute(key: string): string | null {
    return this.attributes.get(key) ?? null;
  }

  removeAttribute(key: string): void {
    this.attributes.delete(key);
  }

  addEventListener(): void {}
  removeEventListener(): void {}

  showModal(): void {
    this.open = true;
    this.setAttribute("open", "");
  }

  close(): void {
    this.open = false;
    this.removeAttribute("open");
  }

  set textContent(value: string) {
    this.childNodes = [];
    if (value) {
      const textNode = new FakeNode(3, "#text", this.ownerDocument);
      textNode.nodeValue = value;
      this.appendChild(textNode);
    }
  }

  get textContent(): string {
    if (this.nodeType === 3) return this.nodeValue ?? "";
    if (this.nodeType === 8) return "";
    return this.childNodes.map((child) => child.textContent).join("");
  }

  findAll(predicate: (node: FakeNode) => boolean): FakeNode[] {
    const matches: FakeNode[] = [];
    if (this.nodeType === 1 && predicate(this)) matches.push(this);
    for (const child of this.childNodes) {
      matches.push(...child.findAll(predicate));
    }
    return matches;
  }
}

type FakeDocument = FakeNode & {
  documentElement: FakeNode;
  body: FakeNode;
  activeElement: FakeNode;
  defaultView: Record<string, unknown>;
  createElement: (tag: string) => FakeNode;
  createElementNS: (ns: string, tag: string) => FakeNode;
  createTextNode: (text: string) => FakeNode;
  createComment: (text: string) => FakeNode;
};

function installFakeDom() {
  const doc = new FakeNode(9, "#document", null) as FakeDocument;
  doc.ownerDocument = doc;
  doc.documentElement = new FakeNode(1, "HTML", doc);
  doc.body = new FakeNode(1, "BODY", doc);
  doc.documentElement.appendChild(doc.body);
  doc.activeElement = doc.body;
  doc.defaultView = { HTMLIFrameElement: class {}, HTMLElement: FakeNode };
  doc.createElement = (tag: string) => new FakeNode(1, tag.toUpperCase(), doc);
  doc.createElementNS = (_ns: string, tag: string) => new FakeNode(1, tag.toUpperCase(), doc);
  doc.createTextNode = (text: string) => {
    const node = new FakeNode(3, "#text", doc);
    node.nodeValue = String(text);
    return node;
  };
  doc.createComment = (text: string) => {
    const node = new FakeNode(8, "#comment", doc);
    node.nodeValue = String(text);
    return node;
  };

  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.window = globalThis;
  g.self = globalThis;
  g.document = doc;
  return doc;
}

function getReactProps(node: FakeNode): Record<string, unknown> {
  const key = Object.keys(node).find((k) => k.startsWith("__reactProps"));
  return key ? (node[key] as Record<string, unknown>) : {};
}

async function settleAct() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mountInteractive(tree: ReactElement) {
  const doc = installFakeDom();
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  const root: Root = createRoot(container as unknown as Element);

  await act(async () => {
    root.render(tree);
  });
  await settleAct();

  return {
    container,
    click: async (node: FakeNode) => {
      const onClick = getReactProps(node).onClick;
      assert.equal(typeof onClick, "function", `Expected clickable node <${node.nodeName}>`);
      await act(async () => {
        (onClick as (event: unknown) => void)({ preventDefault() {}, stopPropagation() {} });
      });
      await settleAct();
    },
    change: async (node: FakeNode, value: string) => {
      const onChange = getReactProps(node).onChange;
      assert.equal(typeof onChange, "function", `Expected changeable input <${node.nodeName}>`);
      await act(async () => {
        (onChange as (event: { target: { value: string } }) => void)({ target: { value } });
      });
      await settleAct();
    },
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
    },
  };
}

test("non-owners render nothing across DemoRsvpPanel, DemoGiftPanel, and DemoCheckInPanel without making API calls", () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount += 1;
    assert.fail("Non-owner demo panels must not trigger any network requests");
  };

  assert.equal(typeof DemoRsvpPanel, "function", "Expected DemoRsvpPanel export");
  assert.equal(typeof DemoGiftPanel, "function", "Expected DemoGiftPanel export");
  assert.equal(typeof DemoCheckInPanel, "function", "Expected DemoCheckInPanel export");

  for (const [element, requireZeroQueries] of [
    [createElement(DemoRsvpPanel, { weddingId }), false],
    [createElement(DemoGiftPanel, { weddingId }), true],
    [createElement(DemoCheckInPanel, { weddingId }), true],
    [createElement(DemoGiftPanel, { weddingId, receptionId: "rec-1", compact: true }), true],
    [createElement(DemoCheckInPanel, { weddingId, receptionId: "rec-1", compact: true }), true],
  ] as const) {
    const { tree, runtime } = wrapWithProviders(element, {
      weddingId,
      isOwner: false,
    });
    try {
      const html = renderToStaticMarkup(tree);
      assert.equal(html, "");
      if (requireZeroQueries) {
        assert.equal(runtime.queryClient.getQueryCache().getAll().length, 0);
      }
    } finally {
      runtime.queryClient.clear();
    }
  }

  assert.equal(fetchCount, 0);
});

test("DemoRsvpPanel renders delay setting and Start + Reset buttons with zero gift checkboxes or VND inputs", () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const runtime = createAuthenticatedRuntime();

  try {
    runtime.queryClient.setQueryData(demoRsvpKey(weddingId, groomId), {
      weddingId,
      receptionId: groomId,
      status: "NOT_STARTED",
      total: 0,
      declinedTarget: 0,
      processed: 0,
      failed: 0,
      errorCode: null,
    });

    const { tree } = wrapWithProviders(createElement(DemoRsvpPanel, { weddingId }), {
      weddingId,
      isOwner: true,
      runtime,
      scope: { weddingId, receptionId: groomId, name: "Tiệc nhà trai" },
    });

    const html = renderToStaticMarkup(tree);
    assert.match(html, /Chạy demo RSVP/);
    assert.match(html, /Chạy demo<\/button>/);
    assert.match(html, /Xóa dữ liệu demo<\/button>/);
    assert.equal((html.match(/<input\b/g) ?? []).length, 1);
    assert.doesNotMatch(html, /type="checkbox"/);
    assert.doesNotMatch(html, /2000000|500000|10000/);
    assert.doesNotMatch(html, /tiền mừng/i);
  } finally {
    runtime.queryClient.clear();
  }
});

test("DemoGiftPanel renders unscoped reception selector pills, switches receptions, configures giftRate + group VND amounts, calls POST/DELETE /demo-gifts, and displays skipped count", async () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const brideId = "c0861487-8158-443b-b6e8-9f70a7809953";

  const seenCalls: Array<{ method: string; url: string; body?: unknown }> = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    seenCalls.push({ method, url, body });

    if (method === "GET" && url.endsWith(`/weddings/${weddingId}/receptions`)) {
      return Response.json([
        {
          id: groomId,
          name: "Tiệc nhà trai",
          venueName: null,
          startsAt: null,
          timezone: "Asia/Ho_Chi_Minh",
          status: "ACTIVE",
        },
        {
          id: brideId,
          name: "Tiệc nhà gái",
          venueName: null,
          startsAt: null,
          timezone: "Asia/Ho_Chi_Minh",
          status: "ACTIVE",
        },
      ]);
    }

    if (method === "GET" && url.endsWith(`/receptions/${groomId}/demo-gifts`)) {
      return Response.json({
        weddingId,
        receptionId: groomId,
        status: "NOT_STARTED",
        total: 0,
        giftTarget: 0,
        processed: 0,
        giftSucceeded: 0,
        failed: 0,
        skipped: 0,
        errorCode: null,
      });
    }

    if (method === "GET" && url.endsWith(`/receptions/${brideId}/demo-gifts`)) {
      return Response.json({
        weddingId,
        receptionId: brideId,
        status: "NOT_STARTED",
        total: 0,
        giftTarget: 0,
        processed: 0,
        giftSucceeded: 0,
        failed: 0,
        skipped: 0,
        errorCode: null,
      });
    }

    if (method === "POST" && url.endsWith(`/receptions/${brideId}/demo-gifts`)) {
      return Response.json(
        {
          weddingId,
          receptionId: brideId,
          status: "COMPLETED",
          total: 40,
          giftTarget: 32,
          processed: 40,
          giftSucceeded: 32,
          failed: 0,
          skipped: 5,
          errorCode: null,
          elapsedMilliseconds: 1400,
        },
        { status: 202 },
      );
    }

    if (method === "DELETE" && url.endsWith(`/receptions/${brideId}/demo-gifts`)) {
      return Response.json({
        weddingId,
        receptionId: brideId,
        status: "NOT_STARTED",
        total: 0,
        giftTarget: 0,
        processed: 0,
        giftSucceeded: 0,
        failed: 0,
        skipped: 0,
        errorCode: null,
      });
    }

    throw new Error(`Unexpected request: ${method} ${url}`);
  };

  assert.equal(typeof DemoGiftPanel, "function", "Expected DemoGiftPanel export");
  const runtime = createAuthenticatedRuntime();
  const { tree } = wrapWithProviders(createElement(DemoGiftPanel, { weddingId }), {
    weddingId,
    isOwner: true,
    runtime,
    scope: null,
  });

  const view = await mountInteractive(tree);
  try {
    const buttons = () => view.container.findAll((node) => node.nodeName === "BUTTON");
    const groomPill = buttons().find((btn) => btn.textContent === "Tiệc nhà trai");
    const bridePill = buttons().find((btn) => btn.textContent === "Tiệc nhà gái");
    assert.ok(groomPill, "Expected Tiệc nhà trai pill");
    assert.ok(bridePill, "Expected Tiệc nhà gái pill");
    assert.equal(getReactProps(groomPill)["aria-pressed"], true);
    assert.equal(getReactProps(bridePill)["aria-pressed"], false);

    // Switch active reception to Tiệc nhà gái
    await view.click(bridePill);
    const updatedBridePill = buttons().find((btn) => btn.textContent === "Tiệc nhà gái");
    assert.ok(updatedBridePill);
    assert.equal(getReactProps(updatedBridePill)["aria-pressed"], true);
    assert.ok(
      seenCalls.some(
        (c) => c.method === "GET" && c.url.endsWith(`/receptions/${brideId}/demo-gifts`),
      ),
    );

    // Configure giftRate (%) and per-group VND amounts
    const inputs = () => view.container.findAll((node) => node.nodeName === "INPUT");
    const rateInput = inputs().find((input) => getReactProps(input).name === "giftRatePercent");
    const familyInput = inputs().find((input) => getReactProps(input).name === "giftAmount-FAMILY");
    const friendsInput = inputs().find(
      (input) => getReactProps(input).name === "giftAmount-FRIENDS",
    );
    assert.ok(rateInput, "Expected giftRatePercent input");
    assert.ok(familyInput, "Expected giftAmount-FAMILY input");
    assert.ok(friendsInput, "Expected giftAmount-FRIENDS input");
    assert.equal(getReactProps(rateInput).value, "65");
    assert.equal(getReactProps(familyInput).value, "2000000");
    assert.equal(getReactProps(friendsInput).value, "500000");

    // Blank input disables Start button instead of coercing to 0
    await view.change(rateInput, "");
    const startButtonWhenBlank = buttons().find((btn) =>
      btn.textContent.includes("Chạy demo tiền mừng"),
    );
    assert.ok(startButtonWhenBlank);
    assert.equal(getReactProps(startButtonWhenBlank).disabled, true);

    // Set valid 80% giftRate and custom group VND amounts
    await view.change(rateInput, "80");
    await view.change(familyInput, "3000000");
    await view.change(friendsInput, "800000");

    const startButton = buttons().find((btn) => btn.textContent.includes("Chạy demo tiền mừng"));
    assert.ok(startButton);
    assert.equal(getReactProps(startButton).disabled, false);

    // Trigger POST .../demo-gifts
    await view.click(startButton);

    const postCall = seenCalls.find((c) => c.method === "POST");
    assert.ok(postCall);
    assert.equal(
      postCall.url,
      `https://api.example.test/api/weddings/${weddingId}/receptions/${brideId}/demo-gifts`,
    );
    assert.deepEqual(postCall.body, {
      delaySeconds: 0.02,
      giftRate: 0.8,
      defaultGiftAmount: 500_000,
      giftAmounts: {
        FAMILY: 3_000_000,
        RELATIVES: 1_000_000,
        FRIENDS: 800_000,
        COLLEAGUES: 500_000,
        PARTNERS: 1_000_000,
        NEIGHBORS: 500_000,
        VIP: 2_000_000,
        OTHER: 500_000,
      },
    });

    // Verify rendered giftSucceeded/giftTarget and skipped count for preserved real gifts
    assert.match(view.container.textContent, /32\/32/);
    assert.match(view.container.textContent, /5 khách/);

    // Trigger DELETE .../demo-gifts
    const resetButton = buttons().find((btn) => btn.textContent === "Xóa dữ liệu demo");
    assert.ok(resetButton);
    await view.click(resetButton);

    assert.ok(
      seenCalls.some(
        (c) =>
          c.method === "DELETE" &&
          c.url ===
            `https://api.example.test/api/weddings/${weddingId}/receptions/${brideId}/demo-gifts`,
      ),
    );
    assert.match(view.container.textContent, /Đã xóa dữ liệu tiền mừng demo/);
  } finally {
    await view.unmount();
    runtime.queryClient.clear();
  }
});

test("DemoCheckInPanel calls POST/DELETE /demo-check-in, shows checkedInPlaces & skipped, maps plan errors, and renders RSVP link on 409 DEMO_CHECKIN_REQUIRES_RSVP", async () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const receptionId = "c0861487-8158-443b-b6e8-9f70a7809952";

  let postOutcome: "requires_rsvp" | "plan_limit" | "success" = "requires_rsvp";
  const seenCalls: Array<{ method: string; url: string; body?: unknown }> = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    seenCalls.push({ method, url, body });

    if (method === "GET" && url.endsWith(`/receptions/${receptionId}/demo-check-in`)) {
      return Response.json({
        weddingId,
        receptionId,
        status: "NOT_STARTED",
        total: 0,
        checkedInPlaces: 0,
        processed: 0,
        failed: 0,
        skipped: 0,
        errorCode: null,
      });
    }

    if (method === "POST" && url.endsWith(`/receptions/${receptionId}/demo-check-in`)) {
      if (postOutcome === "requires_rsvp") {
        return Response.json(
          {
            code: "DEMO_CHECKIN_REQUIRES_RSVP",
            detail: "Reception requires RSVP confirmation first.",
          },
          { status: 409 },
        );
      }
      if (postOutcome === "plan_limit") {
        return Response.json(
          {
            code: "PLAN_LIMIT_REACHED",
            feature: "checkin",
            detail: "Plan does not include check-in.",
          },
          { status: 403 },
        );
      }
      return Response.json(
        {
          weddingId,
          receptionId,
          status: "COMPLETED",
          total: 80,
          checkedInPlaces: 152,
          processed: 80,
          failed: 0,
          skipped: 4,
          errorCode: null,
          elapsedMilliseconds: 1100,
        },
        { status: 202 },
      );
    }

    if (method === "DELETE" && url.endsWith(`/receptions/${receptionId}/demo-check-in`)) {
      return Response.json({
        weddingId,
        receptionId,
        status: "NOT_STARTED",
        total: 0,
        checkedInPlaces: 0,
        processed: 0,
        failed: 0,
        skipped: 0,
        errorCode: null,
      });
    }

    throw new Error(`Unexpected request: ${method} ${url}`);
  };

  assert.equal(typeof DemoCheckInPanel, "function", "Expected DemoCheckInPanel export");
  const runtime = createAuthenticatedRuntime();
  const { tree } = wrapWithProviders(createElement(DemoCheckInPanel, { weddingId, receptionId }), {
    weddingId,
    isOwner: true,
    runtime,
    scope: { weddingId, receptionId, name: "Tiệc nhà trai" },
  });

  const view = await mountInteractive(tree);
  try {
    const buttons = () => view.container.findAll((node) => node.nodeName === "BUTTON");
    const inputs = () => view.container.findAll((node) => node.nodeName === "INPUT");

    const arrivalInput = inputs().find(
      (input) => getReactProps(input).name === "arrivalRatePercent",
    );
    assert.ok(arrivalInput, "Expected arrivalRatePercent input");
    assert.equal(getReactProps(arrivalInput).value, "85");

    // 1. POST returns 409 DEMO_CHECKIN_REQUIRES_RSVP -> localized message + clickable Link to reception RSVP page
    const startBtn = buttons().find((btn) => btn.textContent.includes("Chạy demo check-in"));
    assert.ok(startBtn);
    await view.click(startBtn);

    const expectedRsvpHref = `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/rsvp`;
    const rsvpLinks = view.container.findAll(
      (node) => node.nodeName === "A" && getReactProps(node).href === expectedRsvpHref,
    );
    assert.equal(rsvpLinks.length, 1, "Expected clickable RSVP link on DEMO_CHECKIN_REQUIRES_RSVP");
    assert.match(rsvpLinks[0]?.textContent ?? "", /Mở trang RSVP/);
    assert.match(view.container.textContent, /chạy demo RSVP trước/i);

    // 2. POST returns 403 PLAN_LIMIT_REACHED -> localized plan error message (no RSVP link)
    postOutcome = "plan_limit";
    const retryPlanBtn = buttons().find((btn) => btn.textContent.includes("Chạy demo check-in"));
    assert.ok(retryPlanBtn);
    await view.click(retryPlanBtn);
    assert.match(view.container.textContent, /Gói dịch vụ hiện tại/);
    assert.equal(
      view.container.findAll(
        (node) => node.nodeName === "A" && getReactProps(node).href === expectedRsvpHref,
      ).length,
      0,
    );

    // 3. Configure 90% arrivalRate and succeed -> renders checkedInPlaces (152) and skipped (4)
    postOutcome = "success";
    await view.change(arrivalInput, "90");
    const runSuccessBtn = buttons().find((btn) => btn.textContent.includes("Chạy demo check-in"));
    assert.ok(runSuccessBtn);
    await view.click(runSuccessBtn);

    const lastPost = [...seenCalls].reverse().find((c) => c.method === "POST");
    assert.ok(lastPost);
    assert.deepEqual(lastPost.body, { delaySeconds: 0.02, arrivalRate: 0.9 });
    assert.match(view.container.textContent, /152 khách/);
    assert.match(view.container.textContent, /4 lời mời/);

    // 4. DELETE .../demo-check-in resets cleanly
    const resetBtn = buttons().find((btn) => btn.textContent === "Xóa dữ liệu demo");
    assert.ok(resetBtn);
    await view.click(resetBtn);
    assert.ok(
      seenCalls.some(
        (c) =>
          c.method === "DELETE" &&
          c.url ===
            `https://api.example.test/api/weddings/${weddingId}/receptions/${receptionId}/demo-check-in`,
      ),
    );
    assert.match(view.container.textContent, /Đã xóa dữ liệu check-in demo/);
  } finally {
    await view.unmount();
    runtime.queryClient.clear();
  }
});

test("CoupleGiftManager and GiftDesk mount DemoGiftPanel and mask [DEMO_GIFT_V1] / [DEMO_RSVP_V1] markers as friendly demo tags", () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const runtime = createAuthenticatedRuntime();

  try {
    runtime.queryClient.setQueryData(demoActiveReceptionsKey(weddingId), [
      {
        id: groomId,
        name: "Tiệc nhà trai",
        venueName: null,
        startsAt: null,
        timezone: "Asia/Ho_Chi_Minh",
        status: "ACTIVE",
      },
    ]);
    runtime.queryClient.setQueryData(demoGiftsKey(weddingId, groomId), {
      weddingId,
      receptionId: groomId,
      status: "NOT_STARTED",
      total: 0,
      giftTarget: 0,
      processed: 0,
      giftSucceeded: 0,
      failed: 0,
      skipped: 0,
      errorCode: null,
    });
    runtime.queryClient.setQueryData(["gift-accounts", weddingId], []);
    runtime.queryClient.setQueryData(["gift-banks", weddingId], []);
    runtime.queryClient.setQueryData(["gift-summary", weddingId], {
      totalReceived: 3_500_000,
      receivedCount: 3,
      qrTotal: 0,
      qrCount: 0,
      cashTotal: 3_500_000,
      cashCount: 3,
      transferTotal: 0,
      transferCount: 0,
      waiting: 0,
      claimed: 0,
      expired: 0,
      amountMismatches: 0,
      needsReview: 0,
      accounts: 0,
    });
    const ledgerItems = [
      {
        id: "g-demo-1",
        guestId: "inv-1",
        giverName: "Nguyễn Văn An",
        method: "CASH",
        status: "PAID",
        confirmation: null,
        code: null,
        amountExpected: 2_000_000,
        amountReceived: 2_000_000,
        amountMismatch: false,
        message: "[DEMO_GIFT_V1]",
        messagePublic: false,
        accountId: null,
        createdAt: "2026-12-09T07:00:00Z",
        claimedAt: null,
        paidAt: "2026-12-09T07:00:00Z",
      },
      {
        id: "g-demo-legacy",
        guestId: "inv-2",
        giverName: "Trần Thị Bình",
        method: "CASH",
        status: "PAID",
        confirmation: null,
        code: null,
        amountExpected: 500_000,
        amountReceived: 500_000,
        amountMismatch: false,
        message: "[DEMO_RSVP_V1]",
        messagePublic: false,
        accountId: null,
        createdAt: "2026-12-09T07:01:00Z",
        claimedAt: null,
        paidAt: "2026-12-09T07:01:00Z",
      },
      {
        id: "g-real",
        guestId: "inv-3",
        giverName: "Lê Hoàng Minh",
        method: "CASH",
        status: "PAID",
        confirmation: null,
        code: null,
        amountExpected: 1_000_000,
        amountReceived: 1_000_000,
        amountMismatch: false,
        message: "Chúc hai bạn trăm năm hạnh phúc!",
        messagePublic: true,
        accountId: null,
        createdAt: "2026-12-09T07:02:00Z",
        claimedAt: null,
        paidAt: "2026-12-09T07:02:00Z",
      },
    ];
    runtime.queryClient.setQueryData(["gift-ledger-overview", weddingId], {
      items: ledgerItems,
      page: 1,
      pageSize: 100,
      totalCount: 3,
    });
    runtime.queryClient.setQueryData(
      ["gift-desk", weddingId, groomId],
      [
        {
          id: "g-demo-1",
          guestId: "inv-1",
          giverName: "Nguyễn Văn An",
          method: "CASH",
          status: "PAID",
          amountExpected: 2_000_000,
          amountReceived: 2_000_000,
          message: "[DEMO_GIFT_V1]",
          createdAt: "2026-12-09T07:00:00Z",
          paidAt: "2026-12-09T07:00:00Z",
        },
      ],
    );

    const managerHtml = renderToStaticMarkup(
      wrapWithProviders(createElement(CoupleGiftManager, { weddingId }), {
        weddingId,
        isOwner: true,
        runtime,
      }).tree,
    );
    assert.match(managerHtml, /Chạy demo tiền mừng/);
    assert.match(managerHtml, /Dữ liệu demo/);
    assert.match(managerHtml, /Chúc hai bạn trăm năm hạnh phúc!/);
    assert.doesNotMatch(managerHtml, /\[DEMO_GIFT_V1\]/);
    assert.doesNotMatch(managerHtml, /\[DEMO_RSVP_V1\]/);

    const deskHtml = renderToStaticMarkup(
      wrapWithProviders(
        createElement(GiftDesk, { weddingId, receptionId: groomId, showHeader: false }),
        {
          weddingId,
          isOwner: true,
          runtime,
          scope: { weddingId, receptionId: groomId, name: "Tiệc nhà trai" },
        },
      ).tree,
    );
    assert.match(deskHtml, /Chạy demo tiền mừng/);
    assert.match(deskHtml, /Dữ liệu demo/);
    assert.doesNotMatch(deskHtml, /\[DEMO_GIFT_V1\]/);

    const englishManagerHtml = renderToStaticMarkup(
      wrapWithProviders(createElement(CoupleGiftManager, { weddingId }), {
        weddingId,
        isOwner: true,
        language: "en",
        runtime,
      }).tree,
    );
    assert.match(englishManagerHtml, /Run gift demo/);
    assert.match(englishManagerHtml, /Demo data/);
    assert.doesNotMatch(englishManagerHtml, /\[DEMO_GIFT_V1\]/);
    assert.doesNotMatch(englishManagerHtml, /\[DEMO_RSVP_V1\]/);
  } finally {
    runtime.queryClient.clear();
  }
});

test("CheckInWorkspaceClient renders full DemoCheckInPanel on overview tab and compact DemoCheckInPanel trigger on desk tab", async () => {
  const { AppRouterContext } =
    await import("next/dist/shared/lib/app-router-context.shared-runtime");
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const runtime = createAuthenticatedRuntime();

  const fakeRouter = {
    bfcacheId: "test-bfcache",
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
  };

  const { weddingPlanDtoSchema } = await import("@/features/plans");
  try {
    runtime.queryClient.setQueryData(
      ["wedding-plan", weddingId],
      weddingPlanDtoSchema.parse({
        weddingId,
        planCode: "PRO",
        planName: "Pro",
        legacy: false,
        limits: {
          guestPlaces: 500,
          checkin: true,
          giftQr: true,
          giftExport: true,
        },
        usage: {
          guestPlaces: 40,
        },
        publicLinkUntil: null,
      }),
    );
    runtime.queryClient.setQueryData(demoCheckInKey(weddingId, groomId), {
      weddingId,
      receptionId: groomId,
      status: "NOT_STARTED",
      total: 0,
      checkedInPlaces: 0,
      processed: 0,
      failed: 0,
      skipped: 0,
      errorCode: null,
    });
    runtime.queryClient.setQueryData(["check-in-summary", weddingId], {
      checkedIn: 0,
      confirmedGuestCount: 40,
      confirmedGuestsCheckedIn: 0,
      checkedInConfirmed: 0,
      checkedInWithoutRsvp: 0,
      checkedInExceptions: 0,
      checkedInWalkIns: 0,
      checkedInCounterVerified: 0,
      checkedInInvitedCompanions: 0,
      checkedInUnassigned: 0,
      bySide: [],
    });

    const scope: ReceptionScope = { weddingId, receptionId: groomId, name: "Tiệc nhà trai" };

    const overviewHtml = renderToStaticMarkup(
      createElement(
        AppRouterContext.Provider,
        { value: fakeRouter },
        wrapWithProviders(
          createElement(CheckInWorkspaceClient, {
            weddingId,
            initialView: "overview",
            showHeader: false,
          }),
          { weddingId, isOwner: true, runtime, scope },
        ).tree,
      ),
    );
    assert.match(overviewHtml, /<section aria-label="Chạy demo check-in"/);

    const deskHtml = renderToStaticMarkup(
      createElement(
        AppRouterContext.Provider,
        { value: fakeRouter },
        wrapWithProviders(
          createElement(CheckInWorkspaceClient, {
            weddingId,
            initialView: "desk",
            showHeader: false,
          }),
          { weddingId, isOwner: true, runtime, scope },
        ).tree,
      ),
    );
    // In compact mode, the top trigger button renders while the QR scanner lookup stays right below it
    assert.match(deskHtml, />Chạy demo check-in<\/button>/);
  } finally {
    runtime.queryClient.clear();
  }
});
