"use client";

import { use } from "react";
import { ReceptionToolOverview } from "@/app/_components/reception-tool-workspace";

export default function GiftDeskPage({ params }: { params: Promise<{ weddingId: string }> }) {
  const { weddingId } = use(params);
  return <ReceptionToolOverview weddingId={weddingId} tool="gift-desk" />;
}
