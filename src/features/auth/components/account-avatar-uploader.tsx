"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Camera, Loader2, Trash2, Undo2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/core/api/api-error";
import { cn } from "@/shared/lib/utils";
import { Button, buttonVariants } from "@/shared/ui/button";
import type { AccountDto } from "../api/auth.api";
import { AccountAvatar } from "./account-avatar";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

type AvatarValidationMessages = {
  unsupported: string;
  tooLarge: string;
  empty: string;
};

function validateAvatarFile(file: File, messages: AvatarValidationMessages): string | undefined {
  if (!ACCEPTED_TYPES.has(file.type)) return messages.unsupported;
  if (file.size === 0) return messages.empty;
  if (file.size > MAX_AVATAR_BYTES) return messages.tooLarge;
  return undefined;
}

export function mapAvatarError(
  error: unknown,
  fallback: string,
  t: (key: string) => string,
): string {
  if (!(error instanceof ApiError)) return fallback;
  if (error.code === "network") return t("networkError");
  if (error.status === 429) return t("rateLimitError");
  if (error.status === 413 || error.backendCode === "AVATAR_IMAGE_TOO_LARGE") {
    return t("avatar.validation.tooLarge");
  }
  if (error.backendCode === "AVATAR_IMAGE_EMPTY") {
    return t("avatar.validation.empty");
  }
  if (
    error.backendCode === "AVATAR_IMAGE_INVALID" ||
    error.backendCode === "AVATAR_IMAGE_UNSUPPORTED"
  ) {
    return t("avatar.validation.unsupported");
  }
  return fallback;
}

export function AccountAvatarUploader({
  user,
  pendingFile,
  pendingRemove,
  busy = false,
  disabled = false,
  serverError = "",
  onSelectFile,
  onStageRemove,
  onCancelChange,
}: {
  user: AccountDto;
  pendingFile: File | null;
  pendingRemove: boolean;
  busy?: boolean;
  disabled?: boolean;
  serverError?: string;
  onSelectFile: (file: File) => void;
  onStageRemove: () => void;
  onCancelChange: () => void;
}) {
  const { t } = useTranslation("settings");
  const inputId = useId();
  const objectUrlRef = useRef<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [localError, setLocalError] = useState("");

  function revokeObjectUrl() {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setPreviewUrl(null);
  }

  useEffect(
    () => () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    },
    [],
  );

  function handleFileChange(file: File | null) {
    if (!file) return;
    const validation = validateAvatarFile(file, {
      unsupported: t("avatar.validation.unsupported"),
      tooLarge: t("avatar.validation.tooLarge"),
      empty: t("avatar.validation.empty"),
    });
    if (validation) {
      setLocalError(validation);
      return;
    }

    setLocalError("");
    revokeObjectUrl();
    const nextUrl = URL.createObjectURL(file);
    objectUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
    onSelectFile(file);
  }

  function handleStageRemove() {
    setLocalError("");
    revokeObjectUrl();
    onStageRemove();
  }

  function handleCancel() {
    setLocalError("");
    revokeObjectUrl();
    onCancelChange();
  }

  const displayedImageUrl = pendingFile ? previewUrl : pendingRemove ? null : user.avatarUrl;
  const hasChanges = Boolean(pendingFile) || pendingRemove;
  const controlsDisabled = disabled || busy;
  const errorMessage = localError || serverError;

  return (
    <div className="space-y-3 border-b border-border/70 pb-5">
      <input
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        aria-label={t("avatar.uploadAria")}
        disabled={controlsDisabled}
        onChange={(event) => {
          const next = event.currentTarget.files?.[0] ?? null;
          event.currentTarget.value = "";
          handleFileChange(next);
        }}
      />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <label
          htmlFor={inputId}
          className={cn(
            "group relative inline-flex size-20 shrink-0 items-center justify-center rounded-full focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
            controlsDisabled ? "pointer-events-none opacity-60" : "cursor-pointer",
          )}
        >
          <AccountAvatar name={user.displayName} imageUrl={displayedImageUrl} size="large" />
          <span
            aria-hidden="true"
            className={cn(
              "absolute inset-0 flex items-center justify-center rounded-full bg-black/40 text-white transition-opacity",
              busy ? "opacity-100" : "opacity-0 group-hover:opacity-100",
            )}
          >
            {busy ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />}
          </span>
          <span
            aria-hidden="true"
            className="absolute -bottom-0.5 -right-0.5 flex size-7 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm transition-colors group-hover:border-primary/40 group-hover:text-primary"
          >
            <Camera className="size-3.5" />
          </span>
        </label>

        <div className="min-w-0 flex-1 space-y-2.5">
          <div>
            <p className="text-sm font-medium text-foreground">{t("avatar.title")}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{t("avatar.hint")}</p>
            {pendingFile && (
              <p className="mt-1 text-xs font-medium text-primary">{t("avatar.pendingUpload")}</p>
            )}
            {pendingRemove && (
              <p className="mt-1 text-xs font-medium text-destructive">
                {t("avatar.pendingRemove")}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor={inputId}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-9 shadow-xs",
                controlsDisabled ? "pointer-events-none opacity-50" : "cursor-pointer",
              )}
            >
              {busy ? (
                <Loader2 aria-hidden="true" className="animate-spin" />
              ) : (
                <Camera aria-hidden="true" />
              )}
              {busy
                ? t("avatar.uploading")
                : displayedImageUrl
                  ? t("avatar.change")
                  : t("avatar.upload")}
            </label>
            {!hasChanges && user.avatarUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                disabled={controlsDisabled}
                onClick={handleStageRemove}
              >
                <Trash2 aria-hidden="true" />
                {t("avatar.remove")}
              </Button>
            )}
            {hasChanges && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 text-muted-foreground"
                disabled={controlsDisabled}
                onClick={handleCancel}
              >
                <Undo2 aria-hidden="true" />
                {t("avatar.cancelChange")}
              </Button>
            )}
          </div>
        </div>
      </div>

      {errorMessage && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
