/** Blanks the server fills per guest: what the letter calls the guest and what the couple call themselves. */
const GUEST = "{{GuestPronoun}}";
const COUPLE = "{{CouplePronoun}}";
/** How the blanks look while editing. The letter itself is always Vietnamese, so these are too. */
export const GUEST_MARK = "[gọi khách]";
export const COUPLE_MARK = "[tự xưng]";

export const DEFAULT_THANK_YOU_SMS = `Cảm ơn ${GUEST} đã dành tình cảm cho ${COUPLE}!`;

export const toMarks = (text: string) =>
  text.replaceAll(GUEST, GUEST_MARK).replaceAll(COUPLE, COUPLE_MARK);

export const fromMarks = (text: string) =>
  text
    .normalize("NFC")
    .replace(/\[\s*gọi khách\s*\]/giu, GUEST)
    .replace(/\[\s*tự xưng\s*\]/giu, COUPLE);

/** A half-deleted "[gọi khá" would otherwise reach the guest as typed. */
export const hasBrokenMark = (text: string) => {
  const rest = text.replaceAll(GUEST, "").replaceAll(COUPLE, "");
  return /\[\s*(?:gọi|tự)|(?:khách|xưng)\s*\]|[{}]/iu.test(
    rest.replaceAll("{{GuestName}}", "").replaceAll("{{GiftThanks}}", ""),
  );
};

// Same rules as ThankYouPronouns.FromFixedWords on the server.
const COUPLE_WORDS =
  /(?<!\p{L})(?:chúng mình|chúng tôi|chúng em|chúng cháu|chúng con|tụi mình)(?!\p{L})/giu;
const GUEST_WORDS =
  /(?<!\p{L})(?:anh\/chị|anh chị(?!\s+em(?!\p{L}))|(?<!(?:các|những|người|tình|đôi|cô)\s)bạn(?!\s+(?:bè|đời|thân|học|hữu|gái|trai)(?!\p{L})))(?!\p{L})/giu;

/** Turns fixed "bạn" / "chúng mình" into blanks. */
export const fromFixedWords = (text: string) =>
  text.replace(COUPLE_WORDS, COUPLE).replace(GUEST_WORDS, GUEST);

const capitalize = (word: string) => word.charAt(0).toLocaleUpperCase("vi") + word.slice(1);

/** Illustration without a chosen guest: the wording a friend would read. */
export const forFriend = (text: string) =>
  text.replace(
    /\{\{(GuestPronoun|CouplePronoun)\}\}/g,
    (_match, key: string, index: number, all: string) => {
      const word = key === "GuestPronoun" ? "bạn" : "chúng mình";
      return /(?:^|[.!?…\n])\s*$/.test(all.slice(0, index)) ? capitalize(word) : word;
    },
  );

/** Name shown to the couple, as the letter will greet the guest. */
export function guestDisplayName(honorific: string | null | undefined, name: string) {
  const title = honorific?.trim() ?? "";
  if (!title || name.toLocaleLowerCase("vi").startsWith(`${title.toLocaleLowerCase("vi")} `))
    return name;
  return `${capitalize(title)} ${name}`;
}

/** Guests a fixed "bạn" does not suit. */
export const isNotFriend = (honorific: string | null | undefined) => {
  const title = honorific?.trim().toLocaleLowerCase("vi") ?? "";
  return title !== "" && title !== "bạn";
};
