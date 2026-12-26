import assert from "node:assert/strict";
import test from "node:test";
import {
  forFriend,
  fromFixedWords,
  fromMarks,
  guestDisplayName,
  hasBrokenMark,
  isNotFriend,
  renderForGuest,
  resolveGuestVoice,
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
  assert.deepEqual(
    [" Bác ", "Bạn", "", null].map((h) => isNotFriend(h)),
    [true, false, false, false],
  );
  assert.equal(isNotFriend(null, "Anh Thư"), false);
  assert.equal(isNotFriend("", "Anh Đào"), false);
  assert.equal(isNotFriend(null, "Chị Hoa"), false);
  assert.equal(isNotFriend("Chị", "Anh Thư"), true);
});

test("renderForGuest adapts explicit Chị/Anh/Bác/Em pronouns and never guesses honorific from name", () => {
  assert.deepEqual(resolveGuestVoice("Hoa", "Chị"), {
    name: "Chị Hoa",
    guestPronoun: "chị",
    couplePronoun: "chúng em",
  });
  assert.deepEqual(resolveGuestVoice("Anh Thư", null), {
    name: "Anh Thư",
    guestPronoun: "bạn",
    couplePronoun: "chúng mình",
  });
  assert.deepEqual(resolveGuestVoice("Anh Đào", ""), {
    name: "Anh Đào",
    guestPronoun: "bạn",
    couplePronoun: "chúng mình",
  });
  assert.deepEqual(resolveGuestVoice("Huy", "Em"), {
    name: "Em Huy",
    guestPronoun: "em",
    couplePronoun: "anh chị",
  });

  const fixedLetter =
    "Gửi {{GuestName}} thân thương,\nChúng mình xin gửi lời cảm ơn bạn đã dành tình cảm cho chúng mình.";
  assert.equal(
    renderForGuest(fixedLetter, "Hoa", "Chị"),
    "Gửi Chị Hoa thân thương,\nChúng em xin gửi lời cảm ơn chị đã dành tình cảm cho chúng em.",
  );
  assert.equal(
    renderForGuest(letter, "Hùng", "Bác"),
    "Gửi Bác Hùng,\nChúng cháu cảm ơn bác. Bác nhớ giữ sức khỏe!",
  );
  assert.equal(
    renderForGuest(letter, "Anh Thư", null),
    "Gửi Anh Thư,\nChúng mình cảm ơn bạn. Bạn nhớ giữ sức khỏe!",
  );
});
