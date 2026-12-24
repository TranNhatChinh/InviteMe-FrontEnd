import {
  isTemporaryWeddingSlug,
  localDateTimeToIso,
  slugFromWeddingName,
  WEDDING_TIME_ZONE,
  type OnboardingReceptionInput,
} from "../schemas/wedding.schema";

export type StarterReceptionModel = "skip" | "single" | "dual";

export type OnboardingReceptionDraft = {
  id: string;
  name: string;
  date: string;
  startTime: string;
  welcomeTime: string;
  venueName: string;
  venueAddress: string;
  maxCapacity: string;
};

export const WELCOME_MESSAGE_PRESETS: Record<"vi" | "en", readonly string[]> = {
  vi: [
    "Sự hiện diện của bạn là niềm hạnh phúc lớn nhất của gia đình chúng mình trong ngày trọng đại.",
    "Trân trọng kính mời bạn cùng người thương đến chung vui và chúc phúc cho hành trình mới của chúng mình.",
    "Một chặng đường mới sắp bắt đầu — rất mong được đón tiếp bạn tại buổi tiệc ấm cúng của hai đứa.",
  ],
  en: [
    "Your presence is the greatest gift as we celebrate the beginning of our forever.",
    "We warmly invite you to join us and share in the joy of our wedding celebration.",
    "A new chapter begins — we can't wait to celebrate this special day with you.",
  ],
};

export function suggestedWeddingName(
  groomName: string,
  brideName: string,
  language: "vi" | "en",
): string {
  const g = groomName.trim();
  const b = brideName.trim();
  if (!g && !b) return "";
  if (g && b) {
    return language === "en" ? `${g} & ${b}'s Wedding` : `Lễ cưới ${g} & ${b}`;
  }
  const single = g || b;
  return language === "en" ? `${single}'s Wedding` : `Lễ cưới ${single}`;
}

export function suggestedWeddingSlug(
  groomName: string,
  brideName: string,
  weddingName: string,
): string {
  const g = groomName.trim();
  const b = brideName.trim();
  const raw = g && b ? `${g} ${b}` : weddingName.trim();
  return slugFromWeddingName(raw);
}

export function createStarterReceptionDrafts(
  model: StarterReceptionModel,
  defaultDate: string,
  language: "vi" | "en",
): OnboardingReceptionDraft[] {
  if (model === "skip") return [];
  if (model === "single") {
    return [
      {
        id: "starter-main",
        name: language === "en" ? "Main Wedding Reception" : "Tiệc cưới chính",
        date: defaultDate,
        startTime: "18:00",
        welcomeTime: "17:30",
        venueName: "",
        venueAddress: "",
        maxCapacity: "",
      },
    ];
  }
  return [
    {
      id: "starter-groom",
      name: language === "en" ? "Groom's Family Reception" : "Tiệc nhà trai",
      date: defaultDate,
      startTime: "11:00",
      welcomeTime: "10:30",
      venueName: "",
      venueAddress: "",
      maxCapacity: "",
    },
    {
      id: "starter-bride",
      name: language === "en" ? "Bride's Family Reception" : "Tiệc nhà gái",
      date: defaultDate,
      startTime: "18:00",
      welcomeTime: "17:30",
      venueName: "",
      venueAddress: "",
      maxCapacity: "",
    },
  ];
}

export function buildOnboardingReceptionsPayload(
  model: StarterReceptionModel,
  drafts: readonly OnboardingReceptionDraft[],
  timezone = WEDDING_TIME_ZONE,
): OnboardingReceptionInput[] {
  if (model === "skip") return [];
  const results: OnboardingReceptionInput[] = [];
  for (const draft of drafts) {
    const name = draft.name.trim();
    if (!name) continue;
    const startsAt =
      draft.date && draft.startTime
        ? localDateTimeToIso(`${draft.date}T${draft.startTime}`, timezone)
        : null;
    const welcomeAt =
      draft.date && draft.welcomeTime
        ? localDateTimeToIso(`${draft.date}T${draft.welcomeTime}`, timezone)
        : null;
    const parsedCap = draft.maxCapacity.trim() ? Number(draft.maxCapacity.trim()) : null;
    const maxCapacity =
      parsedCap !== null && Number.isInteger(parsedCap) && parsedCap > 0 ? parsedCap : null;
    results.push({
      name,
      startsAt,
      welcomeAt:
        startsAt && welcomeAt && Date.parse(welcomeAt) <= Date.parse(startsAt) ? welcomeAt : null,
      venueName: draft.venueName.trim() || null,
      venueAddress: draft.venueAddress.trim() || null,
      maxCapacity,
    });
  }
  return results;
}

export function shouldRequireWeddingOnboarding(input: {
  isOwner?: boolean | null;
  setupCompleted?: boolean | null;
  slug?: string | null;
}): boolean {
  if (!input.isOwner) return false;
  if (input.setupCompleted === false) return true;
  if (input.setupCompleted === true) return false;
  return isTemporaryWeddingSlug(input.slug);
}
