import { WeddingNewEntry } from "@/features/weddings";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ invitationTemplate?: string; paperTemplate?: string }>;
}) {
  const { invitationTemplate, paperTemplate } = await searchParams;
  return <WeddingNewEntry invitationTemplate={invitationTemplate} paperTemplate={paperTemplate} />;
}
