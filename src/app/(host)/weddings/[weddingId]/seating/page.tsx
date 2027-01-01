import { ReceptionToolOverview } from "@/app/_components/reception-tool-workspace";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ weddingId: string }>;
  searchParams: Promise<{ view?: string | string[]; filter?: string | string[] }>;
}) {
  const [{ weddingId }, { view }] = await Promise.all([params, searchParams]);
  const initialView = view === "floor" || view === "list" ? view : undefined;
  return <ReceptionToolOverview weddingId={weddingId} tool="seating" view={initialView} />;
}
