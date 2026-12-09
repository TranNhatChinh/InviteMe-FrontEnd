export const SMS_TEMPLATE_FIELDS = [
  "GuestName",
  "CoupleNames",
  "WeddingTitle",
  "ReceptionName",
  "EventDateTime",
  "VenueName",
  "VenueAddress",
] as const;

export type SmsTemplateField = (typeof SMS_TEMPLATE_FIELDS)[number];
export type SmsTemplateToken = SmsTemplateField | "RsvpButton";
export type SmsTemplatePart =
  { type: "text"; value: string } | { type: "token"; name: SmsTemplateToken; label?: string };
export type SmsTemplateValues = Partial<Record<SmsTemplateField, string | null>>;

const TOKEN_REGEX =
  /\{\{(GuestName|CoupleNames|WeddingTitle|ReceptionName|EventDateTime|VenueName|VenueAddress|RsvpButton)(?::([^{}\r\n]{1,40}))?\}\}/g;
const INVALID_SMS_COPY = /https?:\/\/|<[^>]*>|\bQR\b|mã QR/i;

export function hasSmsTemplateTokens(value: string): boolean {
  TOKEN_REGEX.lastIndex = 0;
  return TOKEN_REGEX.test(value);
}

export function parseSmsTemplate(value: string): SmsTemplatePart[] {
  TOKEN_REGEX.lastIndex = 0;
  const parts: SmsTemplatePart[] = [];
  let cursor = 0;
  for (const match of value.matchAll(TOKEN_REGEX)) {
    const index = match.index ?? 0;
    if (index > cursor) parts.push({ type: "text", value: value.slice(cursor, index) });
    parts.push({
      type: "token",
      name: match[1] as SmsTemplateToken,
      ...(match[2] ? { label: match[2].trim() } : {}),
    });
    cursor = index + match[0].length;
  }
  if (cursor < value.length || parts.length === 0)
    parts.push({ type: "text", value: value.slice(cursor) });
  return parts;
}

export function isValidSmsTemplate(value: string): boolean {
  if (!value.trim() || value.length > 10000 || INVALID_SMS_COPY.test(value)) return false;
  TOKEN_REGEX.lastIndex = 0;
  const tokens = [...value.matchAll(TOKEN_REGEX)];
  const remaining = value.replace(TOKEN_REGEX, "");
  if (remaining.includes("{{") || remaining.includes("}}")) return false;
  if (tokens.length === 0) return true;
  const buttonTokens = tokens.filter((match) => match[1] === "RsvpButton");
  if (buttonTokens.length !== 1) return false;
  if (tokens.some((match) => match[1] !== "RsvpButton" && match[2])) return false;
  const buttonLabel = buttonTokens[0]?.[2]?.trim();
  return !buttonLabel || (buttonLabel.length <= 40 && !INVALID_SMS_COPY.test(buttonLabel));
}

export function smsTemplatePartsFromValue(value: string): SmsTemplatePart[] {
  if (!hasSmsTemplateTokens(value)) return [{ type: "text", value }];
  return parseSmsTemplate(value);
}

export function createSmsToken(name: SmsTemplateToken, buttonLabel: string): string {
  return name === "RsvpButton"
    ? `{{RsvpButton:${buttonLabel.trim().slice(0, 40)}}}`
    : `{{${name}}}`;
}

export function toPersonalizedSmsTemplate(value: string, buttonLabel: string): string {
  const body = value.trim();
  const intro = "Thân mời {{GuestName}} đến chung vui cùng {{CoupleNames}}.";
  return [intro, body, createSmsToken("RsvpButton", buttonLabel)].filter(Boolean).join("\n");
}

export function smsTemplateTokenLabel(
  token: SmsTemplateToken,
  labels: Record<SmsTemplateToken, string>,
  values?: SmsTemplateValues,
): string {
  if (token === "RsvpButton") return labels.RsvpButton;
  const actualValue = values?.[token]?.trim();
  return actualValue || labels[token];
}
