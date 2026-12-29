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
  // One wrapper: the guest layout spaces its children, which would push the fixed layers off the screen edge.
  return (
    <div>
      <GuestInvitation token={token} forGuestId={forGuestId} />
      <GuestInvitationAccess token={token} />
      <GuestGiftOverlay token={token} />
      <GuestRsvpOverlay token={token} />
    </div>
  );
}
