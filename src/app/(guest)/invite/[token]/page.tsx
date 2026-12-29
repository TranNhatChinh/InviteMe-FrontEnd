import { GuestInvitation } from "@/features/template-studio";
import { GuestInvitationAccess } from "./guest-invitation-access";
import { GuestGiftOverlay } from "./guest-gift-overlay";
import { GuestRsvpOverlay } from "./guest-rsvp-overlay";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ for?: string | string[] }>;
}) {
  const { token } = await params;
  const query = await searchParams;
  const forGuestId = typeof query.for === "string" && query.for.trim() ? query.for.trim() : undefined;
  return (
    <>
      <GuestInvitation token={token} forGuestId={forGuestId} />
      <GuestInvitationAccess token={token} />
      <GuestGiftOverlay token={token} />
      <GuestRsvpOverlay token={token} />
    </>
  );
}
