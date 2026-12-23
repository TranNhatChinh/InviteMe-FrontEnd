import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseStudioDocument,
  prepareInvitationWidgets,
  studioDocumentSchema,
} from "../src/features/template-studio/schemas/document";
import {
  resolveBoundEventDateTime,
  resolveBoundMapData,
  resolveTextBindingValue,
  type InvitationBindingContext,
} from "../src/features/template-studio/utils/invitation-bindings";

const sampleContext: InvitationBindingContext = {
  isIllustrativeSample: false,
  brideName: "Đặng Hoàng Phương Thảo",
  groomName: "Nguyễn Phúc Trường Giang",
  coupleNames: "Nguyễn Phúc Trường Giang & Đặng Hoàng Phương Thảo",
  receptionId: "11111111-1111-4111-8111-111111111111",
  receptionName: "Tiệc ở quê",
  invitationTitle: "Lễ Vu Quy",
  // Cross-midnight UTC -> 2028-02-29 01:00 in Asia/Ho_Chi_Minh (leap year!)
  startsAt: "2028-02-28T18:00:00Z",
  welcomeAt: null,
  timezone: "Asia/Ho_Chi_Minh",
  venueName: "Nhà hàng Phố Cổ Đà Nẵng",
  venueAddress: null,
  mapUrl: "https://maps.google.com/?q=Da+Nang",
  rsvpDeadline: "2028-02-20T16:59:00Z",
  honorific: "Anh",
  recipientName: "Nguyễn Văn Minh",
  recipientLabel: "anh Nguyễn Văn Minh",
  wordingContent: "Trân trọng mời anh Nguyễn Văn Minh đến dự Lễ Vu Quy.",
  rsvpUrl: "https://inviteme.vn/invite/abc/rsvp",
  missingSetupFields: ["venueAddress"],
};

test("Sprint 6 — resolves leap-year cross-midnight timezone dates, diacritics, and omits blank optional fields cleanly", () => {
  assert.equal(
    resolveTextBindingValue("wedding.coupleNames", undefined, sampleContext),
    "Nguyễn Phúc Trường Giang & Đặng Hoàng Phương Thảo",
  );
  assert.equal(
    resolveTextBindingValue("reception.invitationTitle", undefined, sampleContext),
    "Lễ Vu Quy",
  );
  assert.equal(
    resolveTextBindingValue("reception.date", "dd/MM/yyyy", sampleContext),
    "29/02/2028",
  );
  assert.equal(
    resolveTextBindingValue("reception.date", "long-vi", sampleContext),
    "Ngày 29 tháng 02 năm 2028",
  );
  assert.equal(resolveTextBindingValue("reception.startTime", undefined, sampleContext), "01:00");
  // Blank optional fields return "" — never "null", "undefined", or fake placeholder
  assert.equal(resolveTextBindingValue("reception.welcomeTime", undefined, sampleContext), "");
  assert.equal(resolveTextBindingValue("reception.venueAddress", undefined, sampleContext), "");

  const boundDt = resolveBoundEventDateTime(sampleContext);
  assert.deepEqual(boundDt, {
    eventDate: "2028-02-29",
    eventTime: "01:00",
    timezone: "Asia/Ho_Chi_Minh",
  });

  const boundMap = resolveBoundMapData(sampleContext);
  assert.deepEqual(boundMap, {
    address: "Nhà hàng Phố Cổ Đà Nẵng",
    directionsUrl: "https://maps.google.com/?q=Da+Nang",
  });
});

test("Sprint 6 — accepts whitelisted structured bindings and rejects arbitrary expressions or bindReceptionData on invalid node types", () => {
  const validDoc = {
    schemaVersion: 1,
    templateId: "minimalism-burgundy",
    nodes: {
      ROOT: {
        type: { resolvedName: "StudioFrame" },
        isCanvas: true,
        props: {
          background: "#fffaf1",
          cover: {
            enabled: true,
            names: "Minh & Lan",
            date: "29.02.2028",
            background: "#681f30",
            bindReceptionData: true,
          },
        },
        displayName: "Khung",
        custom: {},
        hidden: false,
        nodes: ["t1", "c1"],
        linkedNodes: {},
      },
      t1: {
        type: { resolvedName: "StudioText" },
        isCanvas: false,
        props: {
          text: "",
          textBinding: "reception.date",
          dateFormat: "dd/MM/yyyy",
        },
        displayName: "Ngày",
        custom: {},
        hidden: false,
        nodes: [],
        linkedNodes: {},
        parent: "ROOT",
      },
      c1: {
        type: { resolvedName: "StudioCalendar" },
        isCanvas: false,
        props: {
          bindReceptionData: true,
        },
        displayName: "Lịch",
        custom: {},
        hidden: false,
        nodes: [],
        linkedNodes: {},
        parent: "ROOT",
      },
    },
  };

  const saved = studioDocumentSchema.parse(validDoc);
  const applied = prepareInvitationWidgets(saved, sampleContext);
  assert.equal(applied.nodes.t1?.props.textBinding, undefined);
  assert.equal(applied.nodes.ROOT?.props.cover?.names, "Minh & Lan");
  assert.equal(applied.nodes.ROOT?.props.cover?.bindReceptionData, undefined);
  assert.equal(applied.nodes.c1?.props.eventDate, "2028-02-29");
  assert.equal(applied.nodes.c1?.props.eventTime, "01:00");
  assert.equal(applied.nodes.c1?.props.bindReceptionData, undefined);
  if (applied.nodes.c1) applied.nodes.c1.props.eventTime = "17:45";
  assert.equal(parseStudioDocument(JSON.stringify(applied)).nodes.c1?.props.eventTime, "17:45");

  const invalidExpression = structuredClone(validDoc);
  (invalidExpression.nodes.t1.props as Record<string, unknown>).textBinding =
    "{{process.env.SECRET}}";
  assert.equal(studioDocumentSchema.safeParse(invalidExpression).success, false);

  const invalidWidgetBind = structuredClone(validDoc);
  (invalidWidgetBind.nodes.t1.props as Record<string, unknown>).bindReceptionData = true;
  assert.equal(studioDocumentSchema.safeParse(invalidWidgetBind).success, false);
});
