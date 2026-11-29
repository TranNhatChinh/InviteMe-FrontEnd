export const receptionSections = [
  "guests",
  "rsvp",
  "waitlist",
  "invitations",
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
