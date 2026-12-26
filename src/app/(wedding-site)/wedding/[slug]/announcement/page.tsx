import type { Metadata } from "next";
import {
  PublicAnnouncementView,
  fetchPublicAnnouncement,
  getWeddingAnnouncementMetadata,
} from "@/features/weddings";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return getWeddingAnnouncementMetadata(slug);
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const initial = await fetchPublicAnnouncement(slug);
  return <PublicAnnouncementView slug={slug} initial={initial} />;
}
