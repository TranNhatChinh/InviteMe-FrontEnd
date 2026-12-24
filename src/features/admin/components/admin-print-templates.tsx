"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { adminPrintTemplates, type AdminPrintTemplateSummary } from "@/shared/api/print-templates";
import { PageHeader } from "@/shared/components/page-header";
import { EmptyState } from "@/shared/feedback/empty-state";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import { createDefaultCard } from "@/shared/print-card/default-layout";
import type { PrintCard } from "@/shared/print-card/document";
import { defaultFormat } from "@/shared/print-card/geometry";
import { sampleFacts, sampleGift } from "@/shared/print-card/sample";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { adminApi } from "../api/admin.api";

type Status = "visible" | "hidden" | "neverPublished";
const statuses: Status[] = ["visible", "hidden", "neverPublished"];
const statusOf = (item: AdminPrintTemplateSummary): Status =>
  item.isVisible ? "visible" : item.publishedVersion ? "hidden" : "neverPublished";
const plain = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
const selectClass = "h-10 rounded-lg border bg-background px-3 text-sm";
const BLANK = "blank";
const studioPath = (id: string) => `/admin/print-templates/${encodeURIComponent(id)}/studio`;

export function AdminPrintTemplates({
  renderCover,
}: {
  renderCover: (card: PrintCard, label: string) => ReactNode;
}) {
  const { t } = useTranslation("admin");
  const { api } = useRuntime();
  const client = useQueryClient();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [draft, setDraft] = useState<{ name: string; source: string } | null>(null);
  const templates = useQuery({
    queryKey: adminPrintTemplates.key,
    queryFn: ({ signal }) => adminPrintTemplates.list(api, signal),
  });
  const permissions = useQuery({
    queryKey: ["admin-my-permissions"],
    queryFn: ({ signal }) => adminApi.myPermissions(api, signal),
  });
  const canManage = permissions.data?.includes("ADMIN_TEMPLATES_MANAGE") ?? false;
  const create = useMutation({
    mutationFn: ({ name, source }: { name: string; source: string }) =>
      adminPrintTemplates.create(
        api,
        source === BLANK
          ? {
              name,
              layouts: [
                createDefaultCard(
                  defaultFormat,
                  { background: "#ffffff", text: "#2b2b2b", font: "EB Garamond" },
                  sampleFacts,
                  [sampleGift],
                ),
              ],
            }
          : { name, sourceId: source },
      ),
    onSuccess: (created) => {
      setDraft(null);
      void client.invalidateQueries({ queryKey: adminPrintTemplates.key });
      router.push(studioPath(created.id));
    },
  });
  const change = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "publish" | "hide" | "show" }) =>
      action === "publish"
        ? adminPrintTemplates.publish(api, id)
        : adminPrintTemplates.setVisible(api, id, action === "show"),
    onSuccess: (saved) => {
      client.setQueryData(adminPrintTemplates.detailKey(saved.id), saved);
      void client.invalidateQueries({ queryKey: ["print-templates"] });
      return client.invalidateQueries({ queryKey: adminPrintTemplates.key });
    },
  });
  const items = (templates.data ?? []).filter(
    (item) =>
      (!status || statusOf(item) === status) && plain(item.name).includes(plain(search.trim())),
  );
  function submit(event: FormEvent) {
    event.preventDefault();
    const name = draft?.name.trim();
    if (draft && name && !create.isPending) create.mutate({ name, source: draft.source });
  }
  function open(source: string, name = "") {
    create.reset();
    setDraft({ name, source });
  }
  return (
    <div className="space-y-6">
      <PageHeader
        title={t("printTemplates.title")}
        description={t("printTemplates.description")}
        action={
          canManage ? (
            <Button onClick={() => open(templates.data?.[0]?.id ?? BLANK)}>
              <Plus aria-hidden="true" />
              {t("printTemplates.create")}
            </Button>
          ) : undefined
        }
      />
      {permissions.data && !canManage && (
        <p className="rounded-xl bg-muted/60 p-4 text-sm text-muted-foreground">
          {t("templatesReadOnly")}
        </p>
      )}
      <div className="flex flex-wrap gap-3" role="search">
        <Input
          className="min-w-56 flex-1"
          type="search"
          aria-label={t("printTemplates.search")}
          placeholder={t("printTemplates.search")}
          value={search}
          maxLength={100}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          className={selectClass}
          aria-label={t("printTemplates.statusFilter")}
          value={status}
          onChange={(event) => setStatus(event.target.value as Status | "")}
        >
          <option value="">{t("allStatuses")}</option>
          {statuses.map((value) => (
            <option key={value} value={value}>
              {t(`printTemplates.status.${value}`)}
            </option>
          ))}
        </select>
      </div>
      {change.isError && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
        >
          {t("printTemplates.changeFailed")}
        </p>
      )}
      {templates.isPending && <LoadingState label={t("loadingTemplates")} />}
      {templates.isError && (
        <ErrorState error={templates.error} retry={() => void templates.refetch()} />
      )}
      {templates.data && items.length === 0 && (
        <EmptyState title={t("noTemplates")} description={t("addOrFilterTemplates")} />
      )}
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-[repeat(auto-fill,minmax(15.5rem,1fr))] sm:gap-x-6 sm:gap-y-10">
        {items.map((item) => (
          <li key={item.id} className="flex flex-col gap-3">
            <Cover href={canManage ? studioPath(item.id) : undefined} name={item.name}>
              {item.preview ? renderCover(item.preview, item.name) : null}
            </Cover>
            <div className="space-y-1">
              <h2 className="font-semibold break-words">{item.name}</h2>
              <p className="text-sm text-muted-foreground">
                {t(`printTemplates.status.${statusOf(item)}`)},{" "}
                {t("printTemplates.layouts", { count: item.layoutCount })}
              </p>
              {item.publishedVersion > 0 && item.hasUnpublishedChanges && (
                <p className="text-sm text-amber-800">{t("templateUnpublishedChanges")}</p>
              )}
            </div>
            {canManage && (
              <div className="mt-auto flex flex-wrap gap-2">
                <Button size="sm" variant="outline" asChild>
                  <Link href={studioPath(item.id)}>{t("edit")}</Link>
                </Button>
                {item.hasUnpublishedChanges && (
                  <Button
                    size="sm"
                    disabled={change.isPending}
                    onClick={() => change.mutate({ id: item.id, action: "publish" })}
                  >
                    {t("publish")}
                  </Button>
                )}
                {item.publishedVersion > 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={change.isPending}
                    onClick={() =>
                      change.mutate({ id: item.id, action: item.isVisible ? "hide" : "show" })
                    }
                  >
                    {t(item.isVisible ? "hide" : "templateShow")}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => open(item.id, t("printTemplates.copyName", { name: item.name }))}
                >
                  {t("printTemplates.duplicate")}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Modal
        open={draft !== null}
        onClose={() => {
          if (!create.isPending) setDraft(null);
        }}
        title={t("printTemplates.create")}
        description={t("printTemplates.createHelp")}
      >
        {draft && (
          <form onSubmit={submit} className="grid gap-4">
            <label className="grid gap-1 text-sm">
              {t("templateName")}
              <Input
                required
                maxLength={150}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              {t("templateStartingPoint")}
              <select
                className={selectClass}
                value={draft.source}
                onChange={(event) => setDraft({ ...draft, source: event.target.value })}
              >
                {templates.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
                <option value={BLANK}>{t("templateFromBlank")}</option>
              </select>
            </label>
            {create.isError && (
              <p role="alert" className="text-sm text-destructive">
                {t("saveTemplateFailed")}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={create.isPending}
                onClick={() => setDraft(null)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={create.isPending || !draft.name.trim()}>
                {t(create.isPending ? "saving" : "printTemplates.createAndOpen")}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

function Cover({
  href,
  name,
  children,
}: {
  href: string | undefined;
  name: string;
  children: ReactNode;
}) {
  if (!href) return <div>{children}</div>;
  return (
    <Link
      href={href}
      aria-label={name}
      className="block rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4"
    >
      {children}
    </Link>
  );
}
