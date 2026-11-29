import assert from "node:assert/strict";
import test from "node:test";
import type { ApiClient } from "@/core/api/api-client";
import {
  receptionDeletionOperation,
  requestReceptionDeletion,
  retryReceptionDeletion,
} from "@/features/weddings/api/reception.api";
import { receptionApiPath } from "@/features/weddings/lib/reception-workspace";
import { listAllThankYouGuests } from "@/features/ai-thank-you/api/thank-you.api";

const weddingId = "11111111-1111-4111-8111-111111111111";
const receptionId = "22222222-2222-4222-8222-222222222222";
const operationId = "33333333-3333-4333-8333-333333333333";
const operation = {
  id: operationId,
  weddingId,
  receptionId,
  stage: "NEEDS_REVIEW",
  version: 2,
  attemptCount: 1,
  errorCode: "PROVIDER_RECONCILIATION_REQUIRED",
  nextAttemptAt: null,
  completedAt: null,
};

test("deletion admission submits the reviewed impact and the stable idempotency key without inventing acknowledgement", async () => {
  let captured: unknown;
  const api = {
    request: async (path: string, options: Record<string, unknown>) => {
      captured = { path, ...options };
      return operation;
    },
  } as unknown as ApiClient;
  const input = {
    expectedVersion: 4,
    previewHash: "reviewed-hash",
    confirmationType: "BRIDE",
    acknowledged: false,
  };
  await requestReceptionDeletion(api, weddingId, receptionId, "stable-key", input);
  assert.equal(
    (captured as { path: string }).path,
    `/weddings/${weddingId}/receptions/${receptionId}/deletions`,
  );
  assert.deepEqual((captured as { body: unknown }).body, input);
  assert.deepEqual((captured as { headers: unknown }).headers, { "Idempotency-Key": "stable-key" });
});

test("recovery remains pinned to the deleted reception and rejects another reception's successful response", async () => {
  const paths: string[] = [];
  const api = {
    request: async (path: string, options: { schema: { parse: (value: unknown) => unknown } }) => {
      paths.push(receptionApiPath(path, { weddingId, receptionId }));
      return options.schema.parse(operation);
    },
  } as unknown as ApiClient;
  await receptionDeletionOperation(api, weddingId, receptionId);
  await retryReceptionDeletion(api, weddingId, receptionId, operationId);
  assert.deepEqual(paths, [
    `/weddings/${weddingId}/receptions/${receptionId}/deletion-operation`,
    `/weddings/${weddingId}/receptions/${receptionId}/deletion-operations/${operationId}/retry`,
  ]);
  const wrong = {
    request: async (_path: string, options: { schema: { parse: (value: unknown) => unknown } }) =>
      options.schema.parse({ ...operation, receptionId: operationId }),
  } as unknown as ApiClient;
  await assert.rejects(receptionDeletionOperation(wrong, weddingId, receptionId));
  await assert.rejects(retryReceptionDeletion(wrong, weddingId, receptionId, operationId));
});

test("shared thank-you recipient pagination keeps its explicit reception filter on every page", async () => {
  const paths: string[] = [];
  const api = {
    request: async (path: string) => {
      paths.push(path);
      const page = Number(new URL(path, "https://api.test").searchParams.get("page"));
      return {
        items: Array.from({ length: page === 1 ? 100 : 1 }, (_, i) => ({
          id: `guest-${(page - 1) * 100 + i}`,
        })),
        page,
        pageSize: 100,
        totalItems: 101,
      };
    },
  } as unknown as ApiClient;
  assert.equal((await listAllThankYouGuests(api, weddingId, undefined, receptionId)).length, 101);
  assert.equal(paths.length, 2);
  for (const path of paths) {
    const url = new URL(path, "https://api.test");
    assert.equal(url.pathname, `/weddings/${weddingId}/ai/thank-you-messages/recipients`);
    assert.equal(url.searchParams.get("receptionId"), receptionId);
    assert.equal(receptionApiPath(path, { weddingId, receptionId }), path);
  }
});
