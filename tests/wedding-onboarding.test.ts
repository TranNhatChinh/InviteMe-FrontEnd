import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOnboardingReceptionsPayload,
  createStarterReceptionDrafts,
  shouldRequireWeddingOnboarding,
  suggestedWeddingName,
  suggestedWeddingSlug,
} from "../src/features/weddings/lib/wedding-onboarding";
import { isTemporaryWeddingSlug } from "../src/features/weddings/schemas/wedding.schema";

test("shouldRequireWeddingOnboarding gates only owners with incomplete setup", () => {
  assert.equal(
    shouldRequireWeddingOnboarding({
      isOwner: true,
      setupCompleted: false,
      slug: "khong-gian-cuoi-a1b2c3d4e5f6",
    }),
    true,
  );
  assert.equal(
    shouldRequireWeddingOnboarding({
      isOwner: true,
      setupCompleted: true,
      slug: "minh-khoi-bao-ngoc",
    }),
    false,
  );
  assert.equal(
    shouldRequireWeddingOnboarding({
      isOwner: false,
      setupCompleted: false,
      slug: "khong-gian-cuoi-a1b2c3d4e5f6",
    }),
    false,
  );
  assert.equal(isTemporaryWeddingSlug("khong-gian-cuoi-0123456789ab"), true);
  assert.equal(isTemporaryWeddingSlug("minh-khoi-bao-ngoc"), false);
});

test("suggestedWeddingName and suggestedWeddingSlug generate clean defaults", () => {
  assert.equal(suggestedWeddingName("Minh Khôi", "Bảo Ngọc", "vi"), "Lễ cưới Minh Khôi & Bảo Ngọc");
  assert.equal(suggestedWeddingName("Minh", "Lan", "en"), "Minh & Lan's Wedding");
  assert.equal(suggestedWeddingSlug("Minh Khôi", "Bảo Ngọc", ""), "minh-khoi-bao-ngoc");
});

test("createStarterReceptionDrafts and buildOnboardingReceptionsPayload build valid starter payloads", () => {
  const dual = createStarterReceptionDrafts("dual", "2027-06-15", "vi");
  assert.equal(dual.length, 2);
  const [firstDraft, secondDraft] = dual;
  assert.ok(firstDraft && secondDraft);
  firstDraft.venueName = "White Palace";
  firstDraft.maxCapacity = "200";
  secondDraft.maxCapacity = "150";

  const payload = buildOnboardingReceptionsPayload("dual", dual);
  assert.equal(payload.length, 2);
  const [firstPayload] = payload;
  assert.ok(firstPayload);
  assert.equal(firstPayload.name, "Tiệc nhà trai");
  assert.equal(firstPayload.venueName, "White Palace");
  assert.equal(firstPayload.maxCapacity, 200);
  assert.ok(firstPayload.startsAt);
  assert.ok(firstPayload.welcomeAt);

  assert.deepEqual(buildOnboardingReceptionsPayload("skip", dual), []);
});
