import { cache } from "react";
import type { Metadata } from "next";
import { env } from "@/core/config/env";
import { publicAnnouncementSchema } from "../api/announcement.api";

export const fetchPublicAnnouncement = cache(async (slug: string) => {
  if (!env.apiUrl) return undefined;
  try {
    const response = await fetch(
      `${env.apiUrl.replace(/\/$/, "")}/public/weddings/${encodeURIComponent(slug)}/announcement`,
      { cache: "no-store" },
    );
    if (!response.ok) return undefined;
    return publicAnnouncementSchema.parse(await response.json());
  } catch {
    return undefined;
  }
});

function absoluteImage(source: string | null | undefined) {
  if (!source) return undefined;
  try {
    if (source.startsWith("/media/")) {
      return env.apiUrl ? new URL(source, env.apiUrl).toString() : undefined;
    }
    return new URL(source, env.appUrl ?? "https://www.inviteme.asia").toString();
  } catch {
    return undefined;
  }
}

export async function getWeddingAnnouncementMetadata(slug: string): Promise<Metadata> {
  const announcement = await fetchPublicAnnouncement(slug);
  const title = announcement
    ? `${announcement.content.headline} · ${announcement.content.coupleNames} | InviteMe`
    : "Thông báo hỷ · InviteMe";
  const description =
    announcement?.content.message.slice(0, 160) ||
    "Trân trọng chia sẻ tin vui ngày thành hôn và đón nhận những lời chúc phúc từ người thân, bạn bè.";
  const image = absoluteImage(announcement?.content.coverImageUrl);
  const canonicalPath = `/wedding/${encodeURIComponent(slug)}/announcement`;

  return {
    title,
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      type: "website",
      locale: "vi_VN",
      url: canonicalPath,
      title,
      description,
      ...(image ? { images: [{ url: image, alt: title }] } : {}),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
  };
}
