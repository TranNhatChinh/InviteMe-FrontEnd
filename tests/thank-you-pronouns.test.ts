import assert from "node:assert/strict";
import test from "node:test";
import {
  forFriend,
  fromFixedWords,
  fromMarks,
  guestDisplayName,
  hasBrokenMark,
  isNotFriend,
  toMarks,
} from "@/features/ai-thank-you/lib/thank-you-pronouns";

const letter =
  "Gửi {{GuestName}},\n{{CouplePronoun}} cảm ơn {{GuestPronoun}}. {{GuestPronoun}} nhớ giữ sức khỏe!";

test("thank-you blanks survive a round trip through the editor", () => {
  const shown = toMarks(letter);
  assert.equal(
    shown,
    "Gửi {{GuestName}},\n[tự xưng] cảm ơn [gọi khách]. [gọi khách] nhớ giữ sức khỏe!",
  );
  assert.equal(fromMarks(shown), letter);
  assert.equal(fromMarks("[Gọi khách] ơi, [ TỰ XƯNG ]"), "{{GuestPronoun}} ơi, {{CouplePronoun}}");
});

test("half-deleted blanks are caught, ordinary brackets are not", () => {
  assert.equal(hasBrokenMark(letter), false);
  assert.equal(hasBrokenMark("Cảm ơn (rất nhiều) [Minh & Lan]"), false);
  for (const broken of ["Cảm ơn [gọi khác", "Cảm ơn gọi khách]", "[tự ] cảm ơn", "{{Guest"])
    assert.equal(hasBrokenMark(fromMarks(broken)), true, broken);
});

test("fixed forms of address become blanks, words about friends do not", () => {
  assert.equal(
    fromFixedWords("Chúng mình cảm ơn bạn. Chúc anh/chị vui"),
    "{{CouplePronoun}} cảm ơn {{GuestPronoun}}. Chúc {{GuestPronoun}} vui",
  );
  const untouched = "Cảm ơn bạn bè, các bạn, tình bạn và anh chị em";
  assert.equal(fromFixedWords(untouched), untouched);
});

test("the illustration reads as a letter to a friend", () => {
  assert.equal(
    forFriend(letter),
    "Gửi {{GuestName}},\nChúng mình cảm ơn bạn. Bạn nhớ giữ sức khỏe!",
  );
});

test("guest names carry the honorific once", () => {
  assert.equal(guestDisplayName("bác", "Hùng"), "Bác Hùng");
  assert.equal(guestDisplayName("Bác", "Bác Hùng"), "Bác Hùng");
  assert.equal(guestDisplayName(null, "Lan"), "Lan");
  assert.deepEqual([" Bác ", "Bạn", "", null].map(isNotFriend), [true, false, false, false]);
});
