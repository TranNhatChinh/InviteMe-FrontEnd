import assert from "node:assert/strict";
import test from "node:test";
import {
  receptionApiPath,
  receptionQueryClient,
} from "../src/features/weddings/lib/reception-workspace";
import {
  receptionSelectionHref,
  receptionToolAccess,
  receptionToolHref,
  receptionToolSection,
} from "../src/features/weddings/lib/reception-navigation";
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
  assert.equal(receptionToolSection("/weddings/wedding-a/guests", "wedding-a"), "guests");
  assert.equal(
    receptionToolSection("/weddings/wedding-a/receptions/groom/guests", "wedding-a"),
    "guests",
  );
  assert.deepEqual(receptionToolAccess.guests, { permissions: ["GUEST_VIEW"], wideOnly: false });
  assert.equal(
    receptionToolHref("wedding-a", "guests", "bride"),
    "/weddings/wedding-a/receptions/bride/guests",
  );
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
  assert.match(message, /2 khách/);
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

test("seating navigation, query keys, and API paths stay reception-scoped", async () => {
  const {
    seatingKey,
    seatingPublicationKey,
    getSeatingPlan,
    getSeatingPublication,
    setSeatingPublication,
    changeSeatingPlan,
    generateSeatingPreview,
    applySeatingGeneration,
    previewSeatingArrangement,
    applySeatingArrangement,
  } = await import("../src/features/guests/api/planning-seating.api");

  assert.equal(
    receptionSelectionHref("/weddings/wedding-a/receptions/groom/seating", "wedding-a", "bride"),
    "/weddings/wedding-a/receptions/bride/seating",
  );
  assert.equal(
    receptionSelectionHref("/weddings/wedding-a/seating", "wedding-a", "groom"),
    "/weddings/wedding-a/receptions/groom/seating",
  );
  assert.equal(
    receptionSelectionHref("/weddings/wedding-a/receptions/groom/seating", "wedding-a", null),
    "/weddings/wedding-a/seating",
  );

  assert.equal(receptionToolSection("/weddings/wedding-a/seating", "wedding-a"), "seating");
  assert.equal(
    receptionToolSection("/weddings/wedding-a/receptions/groom/seating", "wedding-a"),
    "seating",
  );
  assert.equal(
    receptionToolHref("wedding-a", "seating", "bride", "list"),
    "/weddings/wedding-a/receptions/bride/seating?view=list",
  );
  assert.equal(
    receptionToolHref("wedding-a", "seating", undefined, "floor"),
    "/weddings/wedding-a/seating?view=floor",
  );
  assert.equal(
    receptionToolHref("wedding-a", "seating", "bride", "overview"),
    "/weddings/wedding-a/receptions/bride/seating",
  );
  assert.equal(
    receptionToolHref("wedding-a", "check-in", "bride", "overview"),
    "/weddings/wedding-a/receptions/bride/check-in?view=overview",
  );

  assert.deepEqual(seatingKey("wedding-a", "groom"), ["planning-seating", "wedding-a", "groom"]);
  assert.deepEqual(seatingKey("wedding-a", "bride"), ["planning-seating", "wedding-a", "bride"]);
  assert.deepEqual(seatingPublicationKey("wedding-a", "groom"), [
    "seating-publication",
    "wedding-a",
    "groom",
  ]);

  const seen: string[] = [];
  const fakeApi = {
    request: async (path: string) => {
      seen.push(path);
      if (path.endsWith("/publication") || path.endsWith("/publish")) {
        return { published: false, publishedAt: null, publishedBy: null };
      }
      if (path.endsWith("/generate-preview")) {
        return {
          sourceVersion: 1,
          sourceFingerprint: "fp",
          algorithmVersion: "1",
          tables: [],
          assignments: [],
          unassigned: [],
          warnings: [],
        };
      }
      if (path.endsWith("/arrange-preview")) {
        return {
          sourceVersion: 1,
          sourceFingerprint: "fp",
          algorithmVersion: "1",
          assignments: [],
          newlyAssignedCount: 0,
          preservedCount: 0,
          unassigned: [],
          warnings: [],
        };
      }
      return {
        weddingId: "wedding-a",
        version: 1,
        tables: [],
        guests: [],
        places: [],
        assignments: [],
      };
    },
  } as unknown as Parameters<typeof getSeatingPlan>[0];

  await getSeatingPlan(fakeApi, "wedding-a", undefined, "groom");
  await getSeatingPublication(fakeApi, "wedding-a", undefined, "groom");
  await setSeatingPublication(fakeApi, "wedding-a", true, "groom");
  await changeSeatingPlan(
    fakeApi,
    "wedding-a",
    1,
    { action: "DELETE_TABLE", tableId: "t1" },
    undefined,
    "groom",
  );
  await generateSeatingPreview(
    fakeApi,
    "wedding-a",
    { expectedVersion: 1, tableCapacity: 10, tablesPerRow: { bride: 2, groom: 2 } },
    undefined,
    "groom",
  );
  await applySeatingGeneration(
    fakeApi,
    "wedding-a",
    {
      expectedVersion: 1,
      tableCapacity: 10,
      tablesPerRow: { bride: 2, groom: 2 },
      sourceFingerprint: "fp",
      algorithmVersion: "1",
      draft: { tables: [], assignments: [] },
    },
    "groom",
  );
  await previewSeatingArrangement(fakeApi, "wedding-a", { expectedVersion: 1 }, undefined, "groom");
  await applySeatingArrangement(fakeApi, "wedding-a", { expectedVersion: 1 }, "groom");

  assert.deepEqual(seen, [
    "/weddings/wedding-a/receptions/groom/guest-planning/seating-plan",
    "/weddings/wedding-a/receptions/groom/guest-planning/seating-plan/publication",
    "/weddings/wedding-a/receptions/groom/guest-planning/seating-plan/publish",
    "/weddings/wedding-a/receptions/groom/guest-planning/seating-plan",
    "/weddings/wedding-a/receptions/groom/guest-planning/seating-plan/generate-preview",
    "/weddings/wedding-a/receptions/groom/guest-planning/seating-plan/generate-apply",
    "/weddings/wedding-a/receptions/groom/guest-planning/seating-plan/arrange-preview",
    "/weddings/wedding-a/receptions/groom/guest-planning/seating-plan/arrange-apply",
  ]);
});
