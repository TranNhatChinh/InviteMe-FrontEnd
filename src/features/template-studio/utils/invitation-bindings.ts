import { z } from "zod";

export const TEXT_BINDING_FIELDS = [
  "invitationWording",
  "wedding.brideName",
  "wedding.groomName",
  "wedding.coupleNames",
  "reception.invitationTitle",
  "reception.date",
  "reception.welcomeTime",
  "reception.startTime",
  "reception.dateTime",
  "reception.timezone",
  "reception.venueName",
  "reception.venueAddress",
  "reception.rsvpDeadline",
  "guest.honorific",
  "guest.recipientName",
  "guest.recipientLabel",
  "guest.rsvpUrl",
] as const;

export type TextBindingField = (typeof TEXT_BINDING_FIELDS)[number];

export const DATE_FORMAT_OPTIONS = ["dd/MM/yyyy", "dd.MM.yyyy", "long-vi", "iso"] as const;
export type DateFormatOption = (typeof DATE_FORMAT_OPTIONS)[number];

export const DATE_BINDING_FIELDS: ReadonlySet<TextBindingField> = new Set([
  "reception.date",
  "reception.dateTime",
  "reception.rsvpDeadline",
]);

export const BINDING_FIELD_OPTIONS: ReadonlyArray<{
  value: TextBindingField;
  label: string;
  group: string;
}> = [
  { value: "invitationWording", label: "Lời mời cá nhân theo xưng hô", group: "Khách mời" },
  { value: "guest.recipientLabel", label: "Danh xưng + Tên người nhận", group: "Khách mời" },
  { value: "guest.recipientName", label: "Tên người nhận", group: "Khách mời" },
  { value: "guest.honorific", label: "Danh xưng (Anh/Chị/Cô/Chú…)", group: "Khách mời" },
  { value: "guest.rsvpUrl", label: "Đường dẫn xác nhận tham dự (RSVP)", group: "Khách mời" },
  { value: "wedding.coupleNames", label: "Tên cặp đôi", group: "Không gian cưới" },
  { value: "wedding.groomName", label: "Tên chú rể", group: "Không gian cưới" },
  { value: "wedding.brideName", label: "Tên cô dâu", group: "Không gian cưới" },
  { value: "reception.invitationTitle", label: "Tiêu đề buổi tiệc trên thiệp", group: "Buổi tiệc" },
  { value: "reception.date", label: "Ngày tổ chức", group: "Buổi tiệc" },
  { value: "reception.welcomeTime", label: "Giờ đón khách", group: "Buổi tiệc" },
  { value: "reception.startTime", label: "Giờ khai tiệc", group: "Buổi tiệc" },
  { value: "reception.dateTime", label: "Giờ & ngày khai tiệc", group: "Buổi tiệc" },
  { value: "reception.venueName", label: "Tên địa điểm", group: "Buổi tiệc" },
  { value: "reception.venueAddress", label: "Địa chỉ địa điểm", group: "Buổi tiệc" },
  { value: "reception.rsvpDeadline", label: "Hạn xác nhận tham dự", group: "Buổi tiệc" },
  { value: "reception.timezone", label: "Múi giờ hiển thị", group: "Buổi tiệc" },
];

export const invitationBindingContextSchema = z.object({
  isIllustrativeSample: z.boolean().default(false),
  sampleNotice: z.string().nullish(),
  brideName: z.string().nullish(),
  groomName: z.string().nullish(),
  coupleNames: z.string().nullish(),
  receptionId: z.string().uuid().nullish(),
  receptionName: z.string().nullish(),
  invitationTitle: z.string().nullish(),
  startsAt: z.string().nullish(),
  welcomeAt: z.string().nullish(),
  timezone: z.string().default("Asia/Ho_Chi_Minh"),
  venueName: z.string().nullish(),
  venueAddress: z.string().nullish(),
  mapUrl: z.string().nullish(),
  rsvpDeadline: z.string().nullish(),
  honorific: z.string().nullish(),
  recipientName: z.string().nullish(),
  recipientLabel: z.string().nullish(),
  wordingContent: z.string().nullish(),
  rsvpUrl: z.string().nullish(),
  missingSetupFields: z.array(z.string()).nullish(),
});

export type InvitationBindingContext = z.infer<typeof invitationBindingContextSchema>;

function cleanText(value?: string | null): string {
  return value ? value.trim().replace(/\s+/g, " ") : "";
}

function datePartsInZone(iso: string | null | undefined, timezone?: string | null) {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  const tz = timezone?.trim() || "Asia/Ho_Chi_Minh";
  try {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const parts = Object.fromEntries(
      formatter.formatToParts(parsed).map((part) => [part.type, part.value]),
    );
    if (!parts.year || !parts.month || !parts.day) return null;
    return {
      year: parts.year,
      month: parts.month,
      day: parts.day,
      hour: parts.hour ?? "00",
      minute: parts.minute ?? "00",
    };
  } catch {
    return null;
  }
}

export function formatBoundDate(
  iso: string | null | undefined,
  timezone?: string | null,
  dateFormat?: DateFormatOption,
): string {
  const parts = datePartsInZone(iso, timezone);
  if (!parts) return "";
  switch (dateFormat) {
    case "dd.MM.yyyy":
      return `${parts.day}.${parts.month}.${parts.year}`;
    case "long-vi":
      return `Ngày ${parts.day} tháng ${parts.month} năm ${parts.year}`;
    case "iso":
      return `${parts.year}-${parts.month}-${parts.day}`;
    default:
      return `${parts.day}/${parts.month}/${parts.year}`;
  }
}

export function formatBoundTime(iso: string | null | undefined, timezone?: string | null): string {
  const parts = datePartsInZone(iso, timezone);
  if (!parts) return "";
  return `${parts.hour}:${parts.minute}`;
}

export function formatBoundTimezoneLabel(timezone?: string | null): string {
  const tz = (timezone ?? "Asia/Ho_Chi_Minh").trim();
  if (tz.toUpperCase() === "UTC") return "UTC (GMT+0)";
  if (tz === "Asia/Ho_Chi_Minh") return "Giờ Việt Nam (GMT+7)";
  return tz;
}

export function resolveTextBindingValue(
  binding: TextBindingField,
  dateFormat: DateFormatOption | undefined,
  context: InvitationBindingContext | null,
  wordingFallback: string | null = null,
): string | null {
  if (binding === "invitationWording") {
    return wordingFallback ?? context?.wordingContent ?? null;
  }
  if (!context) return null;
  const tz = context.timezone || "Asia/Ho_Chi_Minh";
  switch (binding) {
    case "wedding.brideName":
      return cleanText(context.brideName);
    case "wedding.groomName":
      return cleanText(context.groomName);
    case "wedding.coupleNames":
      return cleanText(context.coupleNames);
    case "reception.invitationTitle":
      return cleanText(context.invitationTitle) || cleanText(context.receptionName);
    case "reception.date":
      return formatBoundDate(context.startsAt, tz, dateFormat);
    case "reception.welcomeTime":
      return formatBoundTime(context.welcomeAt, tz);
    case "reception.startTime":
      return formatBoundTime(context.startsAt, tz);
    case "reception.dateTime": {
      const time = formatBoundTime(context.startsAt, tz);
      const date = formatBoundDate(context.startsAt, tz, dateFormat);
      return time && date ? `${time} · ${date}` : date;
    }
    case "reception.timezone":
      return formatBoundTimezoneLabel(tz);
    case "reception.venueName":
      return cleanText(context.venueName);
    case "reception.venueAddress":
      return cleanText(context.venueAddress);
    case "reception.rsvpDeadline":
      return formatBoundDate(context.rsvpDeadline, tz, dateFormat);
    case "guest.honorific":
      return cleanText(context.honorific);
    case "guest.recipientName":
      return cleanText(context.recipientName);
    case "guest.recipientLabel":
      return cleanText(context.recipientLabel) || cleanText(context.recipientName);
    case "guest.rsvpUrl": {
      const raw = cleanText(context.rsvpUrl);
      return /^https?:\/\//i.test(raw) ? raw : "";
    }
    default:
      return "";
  }
}

export function resolveBoundEventDateTime(context: InvitationBindingContext | null): {
  eventDate: string | null;
  eventTime: string | null;
  timezone: "Asia/Ho_Chi_Minh" | "UTC";
} | null {
  if (!context) return null;
  const tz: "Asia/Ho_Chi_Minh" | "UTC" =
    context.timezone?.toUpperCase() === "UTC" ? "UTC" : "Asia/Ho_Chi_Minh";
  const parts = datePartsInZone(context.startsAt, context.timezone);
  if (!parts) return { eventDate: null, eventTime: null, timezone: tz };
  return {
    eventDate: `${parts.year}-${parts.month}-${parts.day}`,
    eventTime: `${parts.hour}:${parts.minute}`,
    timezone: tz,
  };
}

export function resolveBoundMapData(context: InvitationBindingContext | null): {
  address: string;
  directionsUrl?: string;
} | null {
  if (!context) return null;
  const address = [cleanText(context.venueName), cleanText(context.venueAddress)]
    .filter(Boolean)
    .join(" · ");
  const rawMapUrl = cleanText(context.mapUrl);
  const directionsUrl = /^https?:\/\//i.test(rawMapUrl) ? rawMapUrl : undefined;
  return { address, directionsUrl };
}
