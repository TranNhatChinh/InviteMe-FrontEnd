import { AdminPrintCardStudio } from "@/app/_components/admin-print-card-studio";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminPrintCardStudio id={id} />;
}
