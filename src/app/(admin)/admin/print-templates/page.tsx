"use client";

import { AdminPrintTemplates } from "@/features/admin";
import { PrintCardThumbnail } from "@/features/template-studio";
import { sampleFacts, sampleGift } from "@/shared/print-card/sample";

const gifts = [sampleGift];

export default function Page() {
  return (
    <AdminPrintTemplates
      renderCover={(card, label) => (
        <PrintCardThumbnail card={card} facts={sampleFacts} gifts={gifts} label={label} />
      )}
    />
  );
}
