import assert from "node:assert/strict";
import Module from "node:module";
import test, { before } from "node:test";
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { createRuntime, RuntimeContext } from "@/core/config/runtime";
import { createI18nInstance } from "@/i18n/client";
import type { Language } from "@/i18n/config";
import { LanguageProvider } from "@/i18n/language-context";
import { WeddingAccessContext } from "@/shared/components/permission-guard";
import {
  buildPaperStudioHref,
  buildTemplatePickerHref,
  formatCardSizeCm,
  parseTemplateChannelFilter,
  parseTemplatePickerMode,
  resolvePrintDesignState,
} from "@/features/invitations/lib/template-hub";
import { printDesignKey } from "@/shared/api/print-design";
import { printTemplatesKey } from "@/shared/api/print-templates";
import { defaultFormat } from "@/shared/print-card/geometry";
import type { Reception } from "@/shared/api/receptions";

let WeddingPrintCardsSection: ComponentType<{
  weddingId: string;
  receptions: readonly Reception[];
}>;

before(async () => {
  (
    Module as unknown as {
      _extensions: Record<string, (mod: { exports: unknown }) => void>;
    }
  )._extensions[".css"] = (mod) => {
    mod.exports = {};
  };
  const mod = await import("@/app/_components/wedding-print-cards-section");
  WeddingPrintCardsSection = mod.WeddingPrintCardsSection;
});

const fakeRouter = {
  bfcacheId: "test-bfcache",
  back() {},
  forward() {},
  refresh() {},
  push() {},
  replace() {},
  prefetch() {},
};

test("parseTemplateChannelFilter and parseTemplatePickerMode normalize query params safely", () => {
  assert.equal(parseTemplateChannelFilter("online"), "online");
  assert.equal(parseTemplateChannelFilter("print"), "print");
  assert.equal(parseTemplateChannelFilter("all"), "all");
  assert.equal(parseTemplateChannelFilter("unknown"), "all");
  assert.equal(parseTemplateChannelFilter(null), "all");

  assert.equal(parseTemplatePickerMode("print"), "print");
  assert.equal(parseTemplatePickerMode("online"), "online");
  assert.equal(parseTemplatePickerMode(undefined), "online");
  assert.equal(parseTemplatePickerMode("anything"), "online");
});

test("resolvePrintDesignState classifies none, draft, outdated, changed and ready accurately", () => {
  assert.equal(resolvePrintDesignState(null), "none");
  assert.equal(
    resolvePrintDesignState({ isActive: false, outdated: false, hasUnfinalizedChanges: false }),
    "draft",
  );
  assert.equal(
    resolvePrintDesignState({ isActive: true, outdated: true, hasUnfinalizedChanges: true }),
    "outdated",
  );
  assert.equal(
    resolvePrintDesignState({ isActive: true, outdated: false, hasUnfinalizedChanges: true }),
    "changed",
  );
  assert.equal(
    resolvePrintDesignState({ isActive: true, outdated: false, hasUnfinalizedChanges: false }),
    "ready",
  );
});

test("formatCardSizeCm and URL builders produce valid Studio and Picker routes", () => {
  assert.equal(formatCardSizeCm("120x170"), "12 × 17 cm");
  assert.equal(formatCardSizeCm("150x150"), "15 × 15 cm");
  assert.equal(formatCardSizeCm("custom"), "custom");

  assert.equal(buildPaperStudioHref({ weddingId: "w-1" }), "/weddings/w-1/studio?mode=print");
  assert.equal(
    buildPaperStudioHref({
      weddingId: "w-1",
      receptionId: "r-2",
      paperTemplate: "hoa-dao-hong",
    }),
    "/weddings/w-1/receptions/r-2/studio?mode=print&paperTemplate=hoa-dao-hong",
  );
  assert.equal(
    buildTemplatePickerHref("/weddings/w-1", "online"),
    "/weddings/w-1/invitation-templates",
  );
  assert.equal(
    buildTemplatePickerHref("/weddings/w-1", "print"),
    "/weddings/w-1/invitation-templates?mode=print",
  );
});

test("WeddingPrintCardsSection renders empty-reception guidance and per-reception paper card actions", () => {
  const weddingId = "11111111-1111-4111-8111-111111111111";
  const receptionId = "22222222-2222-4222-8222-222222222222";

  const renderSection = (receptions: readonly Reception[], language: Language = "vi") => {
    const runtime = createRuntime();
    const i18n = createI18nInstance(language);
    runtime.queryClient.setQueryData(printTemplatesKey(defaultFormat), []);
    if (receptions.length > 0) {
      runtime.queryClient.setQueryData(printDesignKey(weddingId, receptionId), {
        designs: [],
        onlinePublished: true,
        coupleNames: "Minh & Hoa",
        invitationTitle: "Thiệp cưới",
        startsAt: null,
        timezone: "Asia/Ho_Chi_Minh",
        venueName: "Gem Center",
        venueAddress: null,
        sampleQrSvg: "",
        giftOptions: [],
        guests: [],
        reprintGuestIds: [],
      });
    }
    try {
      return renderToStaticMarkup(
        createElement(
          AppRouterContext.Provider,
          { value: fakeRouter as never },
          createElement(
            I18nextProvider,
            { i18n },
            createElement(
              LanguageProvider as ComponentType<{
                language: Language;
                setLanguage: (next: Language) => void;
                children?: ReactNode;
              }>,
              { language, setLanguage: () => {} },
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
                        permissions: ["WEDDING_EDIT", "WEDDING_VIEW", "INVITATION_SEND"],
                      },
                    },
                    createElement(WeddingPrintCardsSection, { weddingId, receptions }),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    } finally {
      runtime.queryClient.clear();
    }
  };

  const emptyHtml = renderSection([], "vi");
  assert.match(emptyHtml, /Thiết kế thiệp giấy theo từng buổi tiệc/);
  assert.match(emptyHtml, /Chưa có buổi tiệc nào để gắn thiệp giấy/);
  assert.match(emptyHtml, /invitation-templates\?mode=print/);

  const activeReception = {
    id: receptionId,
    name: "Tiệc nhà trai",
    status: "ACTIVE",
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "Gem Center",
    venueAddress: null,
  } as unknown as Reception;

  const withReceptionVi = renderSection([activeReception], "vi");
  assert.match(withReceptionVi, /Tiệc nhà trai/);
  assert.match(
    withReceptionVi,
    /receptions\/22222222-2222-4222-8222-222222222222\/studio\?mode=print/,
  );
  assert.match(
    withReceptionVi,
    /receptions\/22222222-2222-4222-8222-222222222222\/invitations\?tab=print/,
  );

  const withReceptionEn = renderSection([activeReception], "en");
  assert.match(withReceptionEn, /Paper card designs by reception/);
  assert.match(withReceptionEn, /Export PDF &amp; handover/);
});
