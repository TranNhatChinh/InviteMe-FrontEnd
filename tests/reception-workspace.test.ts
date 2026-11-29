import assert from "node:assert/strict";
import test from "node:test";
import {
  receptionApiPath,
  receptionQueryClient,
} from "../src/features/weddings/lib/reception-workspace";
import { receptionSelectionHref } from "../src/features/weddings/lib/reception-navigation";
import { normalizeHttpError } from "../src/core/api/api-error";
import { sharedGuestQuotaError } from "../src/shared/lib/guest-quota-error";

const scope = { weddingId: "wedding-a", receptionId: "groom" };

test("operational API paths are pinned to one reception while shared Wedding resources remain shared", () => {
  assert.equal(
    receptionApiPath("/weddings/wedding-a/guest-planning/guests?page=2", scope),
    "/weddings/wedding-a/receptions/groom/guest-planning/guests?page=2",
  );
  assert.equal(
    receptionApiPath("/weddings/wedding-a/rsvps/dashboard", scope),
    "/weddings/wedding-a/receptions/groom/rsvps/dashboard",
  );
  for (const shared of ["plan", "gifts/accounts", "media", "website", "thank-you"])
    assert.equal(
      receptionApiPath(`/weddings/wedding-a/${shared}`, scope),
      `/weddings/wedding-a/${shared}`,
    );
  assert.throws(() => receptionApiPath("/weddings/wedding-b/guest-planning/guests", scope));
  assert.throws(() =>
    receptionApiPath("/weddings/wedding-a/receptions/bride/guest-planning/guests", scope),
  );
});

test("late Groom results cannot overwrite Bride or another authenticated session's cache", async () => {
  const groom = receptionQueryClient(scope, 1);
  const bride = receptionQueryClient({ ...scope, receptionId: "bride" }, 1);
  const laterSession = receptionQueryClient(scope, 2);
  const key = ["guest-planning", scope.weddingId];
  let complete: (data: string[]) => void = () => {
    throw new Error("Query did not start");
  };
  const pending = groom.fetchQuery({
    queryKey: key,
    queryFn: () =>
      new Promise<string[]>((resolve) => {
        complete = resolve;
      }),
  });
  bride.setQueryData(key, ["Bride guest"]);
  laterSession.setQueryData(key, ["Later session"]);
  complete(["Groom guest"]);
  await pending;
  assert.deepEqual(bride.getQueryData(key), ["Bride guest"]);
  assert.deepEqual(laterSession.getQueryData(key), ["Later session"]);
  assert.notEqual(
    groom.getQueryCache().getAll()[0]?.queryHash,
    bride.getQueryCache().getAll()[0]?.queryHash,
  );
  groom.clear();
  bride.clear();
  laterSession.clear();
});

test("selector preserves operational screen and leaves shared Story on the same URL", () => {
  assert.equal(
    receptionSelectionHref("/weddings/wedding-a/receptions/groom/guests", "wedding-a", "bride"),
    "/weddings/wedding-a/receptions/bride/guests",
  );
  assert.equal(
    receptionSelectionHref("/weddings/wedding-a/receptions/groom/rsvp", "wedding-a", null),
    "/weddings/wedding-a/rsvp",
  );
  assert.equal(receptionSelectionHref("/weddings/wedding-a/website", "wedding-a", "bride"), null);
});

test("shared quota failures explain trusted usage and never echo backend exception detail", () => {
  const error = normalizeHttpError(403, {
    code: "PLAN_LIMIT_REACHED",
    feature: "guestPlaces",
    limit: 500,
    used: 499,
    requested: 2,
    detail: "private provider evidence",
  });
  const message = sharedGuestQuotaError(error)!;
  assert.match(message, /499\/500/);
  assert.match(message, /2 suất/);
  assert.doesNotMatch(message, /private provider/);
  const malformed = normalizeHttpError(403, {
    code: "PLAN_LIMIT_REACHED",
    feature: "guestPlaces",
    limit: "secret",
    used: -1,
    requested: 2,
  });
  assert.equal(malformed.entitlement, undefined);
  assert.doesNotMatch(sharedGuestQuotaError(malformed)!, /secret/);
  assert.equal(
    sharedGuestQuotaError(normalizeHttpError(403, { code: "WEDDING_ACCESS_DENIED" })),
    null,
  );
});

test("invitation routes, Studio links and durable history/backup identities stay reception-scoped", async () => {
  const { invitationWorkspaceBase, invitationStorageScope } =
    await import("../src/shared/lib/invitation-scope");
  for (const tail of [
    "invitation-design",
    "invitation-design/publish",
    "invitation-design/copy",
    "invitation-wording/preview",
    "invitation-messages/send",
    "invitation-messages/batches/batch/retry",
  ])
    assert.equal(
      receptionApiPath(`/weddings/wedding-a/${tail}`, scope),
      `/weddings/wedding-a/receptions/groom/${tail}`,
    );
  assert.equal(invitationWorkspaceBase("wedding-a", scope), "/weddings/wedding-a/receptions/groom");
  assert.equal(invitationWorkspaceBase("wedding-a", null), "/weddings/wedding-a");
  assert.equal(invitationStorageScope("owner", "wedding-a", null), "wedding:owner:wedding-a");
  assert.notEqual(
    invitationStorageScope("owner", "wedding-a", scope),
    invitationStorageScope("owner", "wedding-a", { ...scope, receptionId: "bride" }),
  );
  assert.notEqual(
    invitationStorageScope("owner", "wedding-a", scope),
    invitationStorageScope("cohost", "wedding-a", scope),
  );
  assert.equal(
    receptionSelectionHref("/weddings/wedding-a/receptions/groom/studio", "wedding-a", "bride"),
    "/weddings/wedding-a/receptions/bride/studio",
  );
});
