"use client";

import { PaperTemplateGallery, usePaperTemplates } from "./paper-template-gallery";
import { TemplateCatalog } from "@/features/public";
import { useCurrentUser } from "@/features/auth";
import {
  chosenTemplateStudio,
  getWeddings,
  getWeddingAccess,
  shouldRequireWeddingOnboarding,
  withChosenTemplate,
} from "@/features/weddings";
import { useRuntime } from "@/core/config/runtime";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import Link from "next/link";
import { Modal } from "@/shared/ui/modal";
import { Button } from "@/shared/ui/button";
import {
  parseStudioDocument,
  resolveInvitationDocument,
  TemplateThumbnail,
} from "@/features/template-studio";

export function PublicTemplateCatalog({
  category,
  initialTemplate,
}: {
  category?: "invite" | "print" | "story";
  initialTemplate?: string;
}) {
  const { t } = useTranslation("ui", { keyPrefix: "catalog" });
  const { api } = useRuntime();
  const auth = useCurrentUser();
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(initialTemplate ?? null);
  // Paper cards open the paper studio, everything else the online one.
  const [paper, setPaper] = useState(category === "print");
  const showPaper = !category || category === "print";
  const paperTemplates = usePaperTemplates(undefined, showPaper);
  const chosen = paper
    ? { paperTemplate: selected ?? undefined }
    : { invitationTemplate: selected ?? undefined };
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const catalogPath = paper
    ? "/templates/print"
    : category
      ? `/templates/${category}`
      : "/templates";
  useEffect(() => {
    if (selected && auth.isRestored && !auth.isAuthenticated) {
      const target = `${catalogPath}?useTemplate=${encodeURIComponent(selected)}`;
      router.replace(`/login?returnTo=${encodeURIComponent(target)}`);
    }
  }, [selected, auth.isRestored, auth.isAuthenticated, catalogPath, router]);
  const weddings = useQuery({
    queryKey: ["template-weddings", auth.user?.id, page],
    queryFn: ({ signal }) => getWeddings(api, { page, pageSize: 10 }, signal),
    enabled: Boolean(selected) && auth.isAuthenticated,
  });
  /** Visitors are sent to sign in by the effect above and come back to the same template. */
  function choose(id: string, onPaper: boolean) {
    setPage(1);
    setError("");
    setPaper(onPaper);
    setSelected(id);
  }
  async function chooseWedding(
    wedding: Parameters<typeof shouldRequireWeddingOnboarding>[0] & { id: string },
  ) {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      const access = await getWeddingAccess(api, wedding.id);
      if (
        !access.permissions.includes("WEDDING_EDIT") ||
        (!paper && !access.permissions.includes("INVITATION_SEND"))
      ) {
        setError(t(paper ? "paperPermissionRequired" : "invitationPermissionRequired"));
        return;
      }
      const base = `/weddings/${encodeURIComponent(wedding.id)}`;
      // A paper card needs a reception, which a wedding that was never set up does not have yet.
      router.push(
        paper && shouldRequireWeddingOnboarding(wedding)
          ? withChosenTemplate(`${base}/onboarding`, chosen)
          : (chosenTemplateStudio(base, chosen) ?? base),
      );
    } catch {
      setError(t("weddingSelectionFailed"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <TemplateCatalog
        category={category}
        onUseTemplate={(template) => choose(template.id, false)}
        paperTemplates={
          showPaper
            ? {
                count: paperTemplates.data?.length,
                gallery: (
                  <PaperTemplateGallery hideHeading={!category} onUse={(id) => choose(id, true)} />
                ),
              }
            : undefined
        }
        renderPreview={(configurationJson) => {
          try {
            return (
              <TemplateThumbnail
                document={resolveInvitationDocument(parseStudioDocument(configurationJson))}
                fluid
              />
            );
          } catch {
            return <div className="size-full bg-primary/10" />;
          }
        }}
      />
      <Modal
        open={Boolean(selected) && auth.isAuthenticated}
        onClose={() => {
          if (!busy) setSelected(null);
        }}
        title={t("chooseWedding")}
        description={t(paper ? "paperWeddingHelp" : "invitationWeddingHelp")}
        size="small"
      >
        <div className="space-y-4">
          {weddings.isPending && <p role="status">{t("loadingWeddings")}</p>}
          {weddings.isError && (
            <p role="alert">
              {t("weddingSelectionFailed")}{" "}
              <button className="underline" onClick={() => void weddings.refetch()}>
                {t("retry")}
              </button>
            </p>
          )}
          {weddings.isSuccess && weddings.data.totalCount === 0 && <p>{t("noWeddings")}</p>}
          <div className="grid gap-2">
            {weddings.data?.items.map((wedding) => (
              <Button
                key={wedding.id}
                variant="outline"
                className="h-auto justify-start whitespace-normal px-4 py-3 text-left"
                disabled={busy}
                onClick={() => void chooseWedding(wedding)}
              >
                {wedding.title}
              </Button>
            ))}
          </div>
          {Boolean(weddings.data && weddings.data.totalPages > 1) && (
            <div className="flex items-center justify-between gap-3">
              <Button
                variant="ghost"
                disabled={busy || page <= 1 || weddings.isFetching}
                onClick={() => setPage(page - 1)}
              >
                {t("previousWeddings")}
              </Button>
              <span>
                {page} / {weddings.data?.totalPages}
              </span>
              <Button
                variant="ghost"
                disabled={
                  busy || !weddings.data || page >= weddings.data.totalPages || weddings.isFetching
                }
                onClick={() => setPage(page + 1)}
              >
                {t("nextWeddings")}
              </Button>
            </div>
          )}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <Button asChild className="w-full" disabled={busy}>
            <Link
              aria-disabled={busy}
              onClick={(event) => {
                if (busy) event.preventDefault();
              }}
              href={withChosenTemplate("/weddings/new", chosen)}
            >
              {t("createWeddingForTemplate")}
            </Link>
          </Button>
        </div>
      </Modal>
    </>
  );
}
