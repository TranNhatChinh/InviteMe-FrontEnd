"use client";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { listReceptions, receptionDisplayName } from "@/features/weddings";
import { getInvitationDesign, copyInvitationDesign } from "@/features/template-studio";

export function ReceptionDesignCopy({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("invitations", { keyPrefix: "copyReception" });
  const scope = useReceptionScope();
  const { api } = useRuntime();
  const cache = useQueryClient();
  const { can } = usePermission();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const receptions = useQuery({
    queryKey: ["copy-receptions", weddingId],
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: open,
  });
  const design = useQuery({
    queryKey: ["invitation-design", weddingId],
    queryFn: ({ signal }) => getInvitationDesign(api, weddingId, signal),
    enabled: !!scope,
  });
  if (!scope || !can("WEDDING_EDIT") || !can("INVITATION_SEND")) return null;
  async function copy() {
    if (!source || busy) return;
    setBusy(true);
    setError("");
    try {
      const current = design.data;
      if (!current) throw new Error("Design not loaded");
      const result = await copyInvitationDesign(api, weddingId, source, current.version);
      cache.setQueryData(["invitation-design", weddingId], result);
      setOpen(false);
    } catch {
      setError(t("error"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        Sao chép thiết kế từ tiệc khác
      </Button>
      <Modal
        open={open}
        onClose={() => {
          if (!busy) setOpen(false);
        }}
        title={t("title")}
      >
        <p className="mb-4 text-sm">{t("help")}</p>
        <label className="block text-sm" htmlFor="copy-reception">
          {t("source")}
        </label>
        <select
          id="copy-reception"
          className="my-2 w-full rounded-lg border bg-background p-2"
          value={source}
          disabled={busy}
          onChange={(event) => setSource(event.target.value)}
        >
          <option value="">{t("choose")}</option>
          {receptions.data
            ?.filter((row) => row.id !== scope.receptionId && row.status === "ACTIVE")
            .map((row) => (
              <option key={row.id} value={row.id}>
                {receptionDisplayName(row)}
              </option>
            ))}
        </select>
        {receptions.isPending && <p role="status">{t("loading")}</p>}
        {receptions.isError && (
          <p role="alert">
            {t("listError")}
            <button onClick={() => void receptions.refetch()}>{t("retry")}</button>
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <Button
          disabled={
            busy ||
            !source ||
            !receptions.data?.some((row) => row.id === source && row.status === "ACTIVE")
          }
          onClick={() => void copy()}
        >
          {busy ? t("busy") : t("confirm")}
        </Button>
      </Modal>
    </>
  );
}
