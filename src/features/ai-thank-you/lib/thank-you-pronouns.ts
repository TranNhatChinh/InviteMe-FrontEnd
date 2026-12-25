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

const KNOWN_LEADING_HONORIFICS = [
  "Cô giáo",
  "Thầy giáo",
  "Cô chú",
  "Anh/Chị",
  "Anh chị",
  "Ông bà",
  "Ông",
  "Bà",
  "Bác",
  "Cô",
  "Chú",
  "Dì",
  "Cậu",
  "Mợ",
  "Dượng",
  "Thầy",
  "Anh",
  "Chị",
  "Em",
  "Bạn",
] as const;

const ELDER_KEYS = new Set([
  "ông",
  "bà",
  "bác",
  "cô",
  "chú",
  "dì",
  "cậu",
  "mợ",
  "dượng",
  "thầy",
  "cô giáo",
  "thầy giáo",
]);

function inferHonorificFromName(name: string): string {
  const clean = name.normalize("NFC").trim().replace(/\s+/g, " ");
  if (!clean) return "";
  const lower = clean.toLocaleLowerCase("vi");
  for (const candidate of KNOWN_LEADING_HONORIFICS) {
    const prefix = `${candidate.toLocaleLowerCase("vi")} `;
    if (lower.startsWith(prefix) && clean.length > candidate.length + 1) {
      return candidate;
    }
  }
  return "";
}

function couplePronounFor(honorific: string): string {
  if (!honorific) return "chúng mình";
  const lower = honorific.toLocaleLowerCase("vi");
  const candidates = [lower, ...lower.split(/[^\p{L}\p{M}]+/u).filter(Boolean)];
  for (const token of candidates) {
    if (ELDER_KEYS.has(token)) return "chúng cháu";
    if (token === "anh" || token === "chị") return "chúng em";
    if (token === "em") return "anh chị";
    if (token === "bạn") return "chúng mình";
  }
  return "chúng mình";
}

export type ResolvedGuestVoice = {
  name: string;
  guestPronoun: string;
  couplePronoun: string;
};

/** Resolves display name, guest pronoun, and couple self-pronoun matching server ThankYouVoices. */
export function resolveGuestVoice(
  recipientName: string,
  honorific?: string | null,
): ResolvedGuestVoice {
  const cleanName = recipientName.normalize("NFC").trim().replace(/\s+/g, " ");
  const explicit = (honorific ?? "").normalize("NFC").trim().replace(/\s+/g, " ");
  const effectiveHonorific =
    explicit && !/[{}<>]/.test(explicit) ? explicit : inferHonorificFromName(cleanName);
  const couplePronoun = couplePronounFor(effectiveHonorific);
  if (!effectiveHonorific) {
    return { name: cleanName, guestPronoun: "bạn", couplePronoun };
  }
  return {
    name: guestDisplayName(effectiveHonorific, cleanName),
    guestPronoun: effectiveHonorific.toLocaleLowerCase("vi"),
    couplePronoun,
  };
}

function fillPronouns(text: string, guestPronoun: string, couplePronoun: string): string {
  return text.replace(
    /\{\{(GuestPronoun|CouplePronoun)\}\}/g,
    (_match, key: string, index: number, all: string) => {
      const word = key === "GuestPronoun" ? guestPronoun : couplePronoun;
      return /(?:^|[.!?…\n])\s*$/.test(all.slice(0, index)) ? capitalize(word) : word;
    },
  );
}

/** Illustration without a chosen guest: the wording a friend would read. */
export const forFriend = (text: string) => fillPronouns(text, "bạn", "chúng mình");

/** Live client preview rendered with the chosen guest's honorific & pronouns (matching server Render). */
export function renderForGuest(
  text: string,
  recipientName: string,
  honorific?: string | null,
  giftReplacement = "",
): string {
  const voice = resolveGuestVoice(recipientName, honorific);
  const normalized =
    voice.guestPronoun === "bạn" && voice.couplePronoun === "chúng mình"
      ? text
      : fromFixedWords(text);
  return fillPronouns(normalized, voice.guestPronoun, voice.couplePronoun)
    .replaceAll("{{GuestName}}", voice.name)
    .replaceAll("{{GiftThanks}}", giftReplacement);
}

/** Name shown to the couple, as the letter will greet the guest. */
export function guestDisplayName(honorific: string | null | undefined, name: string) {
  const title = honorific?.trim() ?? "";
  if (!title || name.toLocaleLowerCase("vi").startsWith(`${title.toLocaleLowerCase("vi")} `))
    return name;
  return `${capitalize(title)} ${name}`;
}

/** Guests a fixed "bạn" does not suit. */
export const isNotFriend = (honorific: string | null | undefined, name?: string | null) => {
  const explicit = honorific?.trim().toLocaleLowerCase("vi") ?? "";
  const effective = explicit || (name ? inferHonorificFromName(name).toLocaleLowerCase("vi") : "");
  return effective !== "" && effective !== "bạn";
};
