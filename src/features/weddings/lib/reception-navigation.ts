import type { WeddingPermission } from "@/core/auth/auth.types";

export const receptionToolAccess = {
  guests: { permissions: ["GUEST_VIEW"], wideOnly: false },
  invitations: { permissions: ["INVITATION_SEND"], wideOnly: false },
  rsvp: { permissions: ["RSVP_VIEW"], wideOnly: false },
  "rsvp/reminders": { permissions: ["RSVP_VIEW"], wideOnly: true },
  waitlist: { permissions: ["RSVP_VIEW"], wideOnly: true },
  "check-in": {
    permissions: ["CHECKIN_MANAGE", "WALK_IN_MANAGE", "RSVP_VIEW"],
    wideOnly: false,
  },
  "gift-desk": { permissions: ["GIFT_RECORD"], wideOnly: true },
  seating: { permissions: ["SEATING_VIEW"], wideOnly: false },
} satisfies Record<string, { permissions: WeddingPermission[]; wideOnly: boolean }>;

export type ReceptionToolSection = keyof typeof receptionToolAccess;

export const receptionSections = [
  "guests",
  "invitations",
  "rsvp",
  "waitlist",
  "studio",
  "invitation-templates",
  "seating",
  "check-in",
  "gift-desk",
  "rsvp/reminders",
] as const;
export function isReceptionSection(section: string) {
  return (receptionSections as readonly string[]).includes(section);
}
export function receptionPath(weddingId: string, receptionId?: string) {
  const base = `/weddings/${encodeURIComponent(weddingId)}/receptions`;
  return receptionId ? `${base}/${encodeURIComponent(receptionId)}` : base;
}
export function receptionToolSection(pathname: string, weddingId: string) {
  const root = receptionPath(weddingId);
  const wedding = `/weddings/${encodeURIComponent(weddingId)}`;
  const section = pathname.startsWith(`${root}/`)
    ? pathname
        .slice(root.length + 1)
        .split("/")
        .slice(1)
        .join("/")
    : pathname.startsWith(`${wedding}/`)
      ? pathname.slice(wedding.length + 1)
      : "";
  return Object.hasOwn(receptionToolAccess, section) ? (section as ReceptionToolSection) : null;
}

export function receptionToolHref(
  weddingId: string,
  section: ReceptionToolSection,
  receptionId?: string,
  view?: string | null,
) {
  const root = receptionId
    ? receptionPath(weddingId, receptionId)
    : `/weddings/${encodeURIComponent(weddingId)}`;
  const keepView =
    (section === "check-in" && view === "overview") ||
    (section === "seating" && (view === "floor" || view === "list"));
  return `${root}/${section}${keepView ? `?view=${view}` : ""}`;
}

export function receptionSelectionHref(
  pathname: string,
  weddingId: string,
  receptionId: string | null,
) {
  const wedding = `/weddings/${encodeURIComponent(weddingId)}`;
  const root = receptionPath(weddingId);
  const inReception = pathname.startsWith(`${root}/`);
  const section = inReception
    ? pathname
        .slice(root.length + 1)
        .split("/")
        .slice(1)
        .join("/")
    : pathname.slice(wedding.length + 1);
  if (!inReception && pathname !== root && !isReceptionSection(section)) return null; // Shared Setup/Story stays on the same screen.
  const suffix = isReceptionSection(section) ? section : "";
  return receptionId
    ? `${receptionPath(weddingId, receptionId)}${suffix ? `/${suffix}` : ""}`
    : `${wedding}/${suffix || "overview"}`;
}
