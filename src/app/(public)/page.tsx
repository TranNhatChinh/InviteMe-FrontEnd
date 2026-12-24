import { PublicLandingHero, LandingContent } from "@/features/public";
import { PricingSection } from "@/app/_components/pricing-section";
import { PaperCategoryPreview } from "@/app/_components/paper-template-gallery";
import { InvitationCategoryPreview } from "@/app/_components/invitation-category-preview";

export default function HomePage() {
  return (
    <>
      <PublicLandingHero />
      <LandingContent
        pricingSection={<PricingSection embedded />}
        invitationPreview={<InvitationCategoryPreview />}
        paperPreview={<PaperCategoryPreview />}
      />
    </>
  );
}
