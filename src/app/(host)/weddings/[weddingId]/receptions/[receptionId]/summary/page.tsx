"use client";

import { use } from "react";
import { exportGiftsExcel } from "@/features/gifts";
import { exportCheckInsExcel } from "@/features/guests";
import { PostReceptionDashboard } from "@/features/weddings";

export default function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = use(params);
  return (
    <PostReceptionDashboard
      key={`${weddingId}:${receptionId}:summary`}
      weddingId={weddingId}
      receptionId={receptionId}
      exportCheckInsExcel={exportCheckInsExcel}
      exportGiftsExcel={exportGiftsExcel}
    />
  );
}
