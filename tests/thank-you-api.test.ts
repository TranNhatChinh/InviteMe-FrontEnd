import assert from "node:assert/strict";
import test from "node:test";
import type { ApiClient } from "@/core/api/api-client";
import {
  deleteThankYouTemplate,
  generateThankYouSms,
  generateThankYouTemplateOptions,
  listAllThankYouGuests,
  listThankYouBatches,
  queueThankYouTemplateMessages,
} from "@/features/ai-thank-you/api/thank-you.api";

test("thank-you AI generates exactly one shared option when tone and variantCount are omitted", async () => {
  let request: Record<string, unknown> = {};
  const api = {
    request: async (_path: string, options: Record<string, unknown>) => {
      request = options;
      return [];
    },
  } as unknown as ApiClient;
  const guestIds = Array.from({ length: 201 }, (_, index) => `guest-${index}`);
  await generateThankYouTemplateOptions(api, "wedding-1", { guestIds, includeGiftAmount: false });
  assert.deepEqual(request.body, { guestIds, includeGiftAmount: false, variantCount: 1 });
  assert.equal(Object.hasOwn(request.body as object, "tone"), false);
});

test("thank-you AI forwards explicit tone, variantCount, and trimmed instructions", async () => {
  let path = "";
  let request: Record<string, unknown> = {};
  const api = {
    request: async (reqPath: string, options: Record<string, unknown>) => {
      path = reqPath;
      request = options;
      return [];
    },
  } as unknown as ApiClient;
  await generateThankYouTemplateOptions(api, "wedding-1", {
    guestIds: ["g1"],
    includeGiftAmount: true,
    tone: "FORMAL",
    variantCount: 3,
    additionalInstructions: "  Cảm ơn khách ở xa  ",
  });
  assert.equal(path, "/weddings/wedding-1/ai/thank-you-templates/generate-options");
  assert.deepEqual(request.body, {
    guestIds: ["g1"],
    includeGiftAmount: true,
    tone: "FORMAL",
    additionalInstructions: "Cảm ơn khách ở xa",
    variantCount: 3,
  });
});

test("thank-you delete template, list batches, and SMS AI instructions call expected endpoints", async () => {
  const calls: Array<{ path: string; options?: Record<string, unknown> }> = [];
  const api = {
    request: async (path: string, options?: Record<string, unknown>) => {
      calls.push({ path, options });
      return path.endsWith("/sms/generate") ? { content: "Cảm ơn bạn!" } : [];
    },
  } as unknown as ApiClient;

  await deleteThankYouTemplate(api, "w-1", "tpl-1", 4);
  await listThankYouBatches(api, "w-1", 15);
  await generateThankYouSms(api, "w-1", ["g1"], "rec-1", "  Ngắn gọn, thân mật ");

  assert.equal(calls[0]?.path, "/weddings/w-1/ai/thank-you-templates/tpl-1?expectedVersion=4");
  assert.equal(calls[0]?.options?.method, "DELETE");
  assert.equal(calls[1]?.path, "/weddings/w-1/ai/thank-you-messages/batches?limit=15");
  assert.equal(calls[2]?.path, "/weddings/w-1/ai/thank-you-messages/sms/generate");
  assert.deepEqual(calls[2]?.options?.body, {
    guestIds: ["g1"],
    receptionId: "rec-1",
    additionalInstructions: "Ngắn gọn, thân mật",
  });
});

test("thank-you all-recipient list loads beyond the first page", async () => {
  const api = {
    request: async (path: string) => {
      const page = Number(new URL(path, "https://api.test").searchParams.get("page"));
      return {
        items: Array.from({ length: page === 3 ? 5 : 100 }, (_, index) => ({
          id: `guest-${(page - 1) * 100 + index}`,
        })),
        page,
        pageSize: 100,
        totalItems: 205,
      };
    },
  } as unknown as ApiClient;
  assert.equal((await listAllThankYouGuests(api, "wedding-1")).length, 205);
});

test("one thank-you send applies the same approved template to the entire explicit audience", async () => {
  let request: Record<string, unknown> = {};
  const api = {
    request: async (_path: string, options: Record<string, unknown>) => {
      request = options;
      return { id: "batch-1", replayed: false };
    },
  } as unknown as ApiClient;
  const guests = Array.from({ length: 201 }, (_, index) => `guest-${index}`);
  await queueThankYouTemplateMessages(
    api,
    "wedding-1",
    "one-approved-template",
    guests,
    ["EMAIL"],
    "stable-key",
  );
  assert.deepEqual(JSON.parse(JSON.stringify(request.body)), {
    templateId: "one-approved-template",
    guestIds: guests,
    channels: ["EMAIL"],
    confirmReceptionsEnded: false,
  });
  assert.deepEqual(request.headers, { "Idempotency-Key": "stable-key" });
});
