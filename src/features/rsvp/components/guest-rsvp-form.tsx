"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Check, Minus, Pencil, Plus, Users } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { Button } from "@/shared/ui/button";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import {
  createMyRsvp,
  replaceMyRsvp,
  RSVP_MAX_PARTY_SIZE,
  RSVP_NOTE_MAX,
  RSVP_DIETARY_NOTE_MAX,
  type Rsvp,
  type RsvpDecision,
} from "../api/rsvp.api";
import {
  draftCounts,
  draftInput,
  responsePeople,
  type DraftPerson,
} from "../utils/guest-rsvp-draft";

const DECISIONS: RsvpDecision[] = ["ATTENDING", "MAYBE", "DECLINED"];
type Translate = (key: string, options?: Record<string, unknown>) => string;

export function RsvpForm({
  token,
  rsvp,
  refresh,
  notice,
  setNotice,
  t,
  embedded,
}: {
  token: string;
  rsvp: Rsvp;
  refresh: () => void;
  notice: string;
  setNotice: (message: string) => void;
  t: Translate;
  embedded: boolean;
}) {
  const { api } = useRuntime();
  const { language } = useLocale();
  const cache = useQueryClient();
  const received = Boolean(rsvp.responseReceivedAt || rsvp.rsvpId);
  const initial = responsePeople(rsvp);
  const [people, setPeople] = useState(initial);
  const [editing, setEditing] = useState(!received);
  const [mode, setMode] = useState<"quick" | "detail">(
    new Set(initial.map((p) => p.decision)).size > 1 ? "detail" : "quick",
  );
  const [chosen, setChosen] = useState(received);
  const [note, setNote] = useState(rsvp.response?.note ?? rsvp.note ?? "");
  const [dietary, setDietary] = useState(rsvp.response?.dietaryNote ?? rsvp.dietaryNote ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const counts = draftCounts(people);
  const uniform =
    new Set(people.map((p) => p.decision)).size === 1 ? (people[0]?.decision ?? null) : null;
  const selected = chosen ? uniform : null;
  const limit = Math.min(rsvp.maxPeople, RSVP_MAX_PARTY_SIZE);
  const [loadedAt] = useState(() => Date.now());
  const late =
    rsvp.locked && Boolean(rsvp.rsvpDeadline && Date.parse(rsvp.rsvpDeadline) <= loadedAt);
  const displayName = (person: DraftPerson, index: number) =>
    person.fullName.trim() ||
    (index === 0 ? rsvp.recipientName : t("rsvp.ux.personNumber", { number: index }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!chosen || (mode === "quick" && !uniform)) {
      setError(t("rsvp.errors.chooseDecision"));
      return;
    }
    setSaving(true);
    try {
      const input = draftInput(rsvp.version, people, note, dietary);
      const result = rsvp.rsvpId
        ? await replaceMyRsvp(api, token, input)
        : await createMyRsvp(api, token, input);
      cache.setQueryData(["guest-rsvp", token], result.rsvp);
      void cache.invalidateQueries({ queryKey: ["guest-seats", token] });
      setNotice(t("rsvp.ux.received"));
      setEditing(false);
      refresh();
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.backendCode === "RSVP_ALREADY_CHECKED_IN"
          ? t("rsvp.ux.checkedInError")
          : cause instanceof ApiError && cause.status === 409
            ? t("rsvp.errors.conflict")
            : t("rsvp.errors.generic"),
      );
    } finally {
      setSaving(false);
    }
  }
  const statusLabel = (decision: RsvpDecision) => t(`rsvp.ux.choice.${decision}`);
  const row = (person: DraftPerson, index: number, editable: boolean) =>
    editable ? (
      <li
        key={person.participantId ?? `new-${index}`}
        className="space-y-3 rounded-xl border bg-background p-4"
      >
        <div className="space-y-2">
          <label htmlFor={`rsvp-name-${index}`} className="block text-sm font-medium">
            {index === 0 ? t("rsvp.primaryName") : t("rsvp.companionName", { number: index })}
            <span className="ml-2 font-normal text-muted-foreground">{t("rsvp.ux.optional")}</span>
          </label>
          <input
            id={`rsvp-name-${index}`}
            maxLength={150}
            autoComplete={index === 0 ? "name" : "off"}
            value={person.fullName}
            placeholder={t("rsvp.namePlaceholder")}
            onChange={(event) =>
              setPeople((current) =>
                current.map((p, i) => (i === index ? { ...p, fullName: event.target.value } : p)),
              )
            }
            className="h-11 w-full rounded-lg border bg-card px-3 text-sm"
          />
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm">{t("rsvp.ux.personDecision")}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {DECISIONS.map((decision) => (
              <label
                key={decision}
                className="flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
              >
                <input
                  type="radio"
                  name={`rsvp-decision-${index}`}
                  checked={person.decision === decision}
                  onChange={() => {
                    setChosen(true);
                    setMode("detail");
                    setPeople((current) =>
                      current.map((p, i) => (i === index ? { ...p, decision } : p)),
                    );
                  }}
                />
                {statusLabel(decision)}
              </label>
            ))}
          </div>
        </fieldset>
        {index > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`${t("rsvp.ux.removePerson")} ${displayName(person, index)}`}
            onClick={() => setPeople((current) => current.filter((_, i) => i !== index))}
          >
            <Minus aria-hidden="true" />
            {t("rsvp.ux.removePerson")}
          </Button>
        )}
      </li>
    ) : (
      <li
        key={person.participantId ?? `new-${index}`}
        className="flex items-center justify-between gap-3 rounded-xl border bg-background p-3"
      >
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-medium">{displayName(person, index)}</p>
          {index === 0 && (
            <p className="mt-1 text-xs text-muted-foreground">{t("rsvp.ux.recipient")}</p>
          )}
        </div>
        <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs">
          {statusLabel(person.decision)}
        </span>
      </li>
    );

  return (
    <div className="space-y-5">
      {!embedded && (
        <Link
          href={`/invite/${encodeURIComponent(token)}`}
          className="text-sm underline underline-offset-4"
        >
          {t("rsvp.backToInvitation")}
        </Link>
      )}
      <header className="text-center">
        {!embedded && (
          <h1 className="text-3xl">{t(editing ? "rsvp.title" : "rsvp.ux.summaryTitle")}</h1>
        )}
        <p className="mt-2 text-sm text-muted-foreground">
          {t("rsvp.invitationFor", { name: rsvp.recipientName })}
        </p>
      </header>
      <section
        className={embedded ? "space-y-5" : "space-y-5 rounded-2xl bg-card p-5 shadow-sm sm:p-7"}
      >
        {rsvp.rsvpDeadline && (
          <p className="text-sm text-muted-foreground">
            {t("rsvp.deadline", {
              date: formatDate(rsvp.rsvpDeadline, language, {
                dateStyle: "medium",
                timeStyle: "short",
              }),
            })}
          </p>
        )}
        {!editing && (
          <p
            role="status"
            className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900"
          >
            <Check className="size-4 shrink-0" aria-hidden="true" />
            {notice || t("rsvp.ux.received")}
          </p>
        )}
        {rsvp.receiptNotice && (people.length <= rsvp.maxPeople || rsvp.locked) && (
          <p className="rounded-xl border bg-muted/40 p-3 text-sm">{rsvp.receiptNotice}</p>
        )}
        {editing && rsvp.locked && (
          <p className="rounded-xl border bg-muted/40 p-3 text-sm">
            {t(late ? "rsvp.ux.lateHint" : "rsvp.ux.closedHint")}
          </p>
        )}
        <div className="flex items-center gap-2 text-sm">
          <Users className="size-4" aria-hidden="true" />
          {t("rsvp.ux.invited", { count: rsvp.maxPeople })}
        </div>
        {!editing ? (
          <>
            <h2 className="text-lg font-semibold">{t("rsvp.ux.sentTitle")}</h2>
            <p className="text-sm" aria-live="polite">
              {t("rsvp.ux.totals", draftCounts(people.slice(0, rsvp.maxPeople)))}
            </p>
            <ul className="space-y-2">
              {people.slice(0, rsvp.maxPeople).map((p, i) => row(p, i, false))}
            </ul>
            {people.length > rsvp.maxPeople && (
              <div className="space-y-3 border-t pt-4">
                <h3 className="text-sm font-semibold">{t("rsvp.ux.extraSent")}</h3>
                <ul className="space-y-2">
                  {people.slice(rsvp.maxPeople).map((p, i) => row(p, i + rsvp.maxPeople, false))}
                </ul>
                <p className="text-sm text-muted-foreground">{t("rsvp.ux.extraReceipt")}</p>
              </div>
            )}
            {(note || dietary) && (
              <div className="space-y-2 border-t pt-4 text-sm">
                {dietary && (
                  <p>
                    <span className="font-medium">{t("rsvp.dietaryLabel")}: </span>
                    {dietary}
                  </p>
                )}
                {note && (
                  <p className="whitespace-pre-wrap">
                    <span className="font-medium">{t("rsvp.noteLabel")}: </span>
                    {note}
                  </p>
                )}
              </div>
            )}
            <Button
              type="button"
              className="w-full"
              onClick={() => {
                setEditing(true);
                setError("");
              }}
            >
              <Pencil aria-hidden="true" />
              {t("rsvp.ux.editResponse")}
            </Button>
          </>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="space-y-5">
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("rsvp.ux.modeLabel")}>
              <Button
                type="button"
                variant={mode === "quick" ? "default" : "outline"}
                aria-pressed={mode === "quick"}
                onClick={() => setMode("quick")}
              >
                {t("rsvp.ux.quick")}
              </Button>
              <Button
                type="button"
                variant={mode === "detail" ? "default" : "outline"}
                aria-pressed={mode === "detail"}
                onClick={() => {
                  setMode("detail");
                  setChosen(true);
                }}
              >
                {t("rsvp.ux.detail")}
              </Button>
            </div>
            {mode === "quick" ? (
              <>
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">{t("rsvp.decisionLabel")}</legend>
                  <p className="text-xs text-muted-foreground">{t("rsvp.ux.sharedHint")}</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {DECISIONS.map((decision) => (
                      <label
                        key={decision}
                        className="flex cursor-pointer items-center gap-2 rounded-xl border bg-background p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                      >
                        <input
                          type="radio"
                          name="group-decision"
                          checked={selected === decision}
                          onChange={() => {
                            setChosen(true);
                            setPeople((current) => current.map((p) => ({ ...p, decision })));
                          }}
                        />
                        {statusLabel(decision)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="space-y-2">
                  <p className="text-sm font-medium">{t("rsvp.ux.respondingCount")}</p>
                  <div className="flex items-center gap-4">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={t("rsvp.ux.removePerson")}
                      disabled={people.length <= 1}
                      onClick={() => setPeople((current) => current.slice(0, -1))}
                    >
                      <Minus aria-hidden="true" />
                    </Button>
                    <output
                      className="min-w-8 text-center text-xl tabular-nums"
                      aria-label={t("rsvp.ux.respondingCount")}
                    >
                      {people.length}
                    </output>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={t("rsvp.ux.addWithin")}
                      disabled={people.length >= limit}
                      onClick={() =>
                        setPeople((current) => [
                          ...current,
                          { participantId: null, fullName: "", decision: uniform ?? "ATTENDING" },
                        ])
                      }
                    >
                      <Plus aria-hidden="true" />
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">{t("rsvp.ux.quickHint")}</p>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold">{t("rsvp.namesTitle")}</h2>
                  <p className="text-sm text-muted-foreground">{t("rsvp.ux.optionalNames")}</p>
                </div>
                <ul className="space-y-2">
                  {people.slice(0, rsvp.maxPeople).map((p, i) => row(p, i, true))}
                </ul>
              </>
            )}
            {people.length > rsvp.maxPeople && (
              <div className="space-y-3 border-t pt-4">
                <h3 className="text-sm font-semibold">{t("rsvp.ux.extraTitle")}</h3>
                <ul className="space-y-2">
                  {people.slice(rsvp.maxPeople).map((p, i) => row(p, i + rsvp.maxPeople, true))}
                </ul>
                <p className="text-sm text-muted-foreground">{t("rsvp.ux.extraHint")}</p>
              </div>
            )}
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={people.length >= RSVP_MAX_PARTY_SIZE}
              onClick={() => {
                setPeople((current) => [
                  ...current,
                  { participantId: null, fullName: "", decision: uniform ?? "ATTENDING" },
                ]);
                setMode("detail");
                setChosen(true);
              }}
            >
              <Plus aria-hidden="true" />
              {t(people.length < rsvp.maxPeople ? "rsvp.ux.addWithin" : "rsvp.ux.requestExtra")}
            </Button>
            {chosen && (
              <p className="rounded-xl bg-muted/40 p-3 text-sm" aria-live="polite">
                {t("rsvp.ux.totals", counts)}
              </p>
            )}
            <div className="space-y-1">
              <label htmlFor="rsvp-dietary" className="block text-sm font-medium">
                {t("rsvp.dietaryLabel")}
              </label>
              <input
                id="rsvp-dietary"
                value={dietary}
                maxLength={RSVP_DIETARY_NOTE_MAX}
                onChange={(e) => setDietary(e.target.value)}
                placeholder={t("rsvp.dietaryPlaceholder")}
                className="h-11 w-full rounded-lg border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="rsvp-note" className="block text-sm font-medium">
                {t("rsvp.noteLabel")}
              </label>
              <textarea
                id="rsvp-note"
                value={note}
                maxLength={RSVP_NOTE_MAX}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                placeholder={t("rsvp.notePlaceholder")}
                className="w-full rounded-lg border bg-background p-3 text-sm"
              />
            </div>
            {error && (
              <div role="alert" className="space-y-2 rounded-lg bg-red-50 p-3 text-sm text-red-900">
                <p>{error}</p>
                <button type="button" onClick={refresh} className="underline">
                  {t("rsvp.reloadLatest")}
                </button>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {received && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => {
                    setPeople(initial);
                    setNote(rsvp.response?.note ?? rsvp.note ?? "");
                    setDietary(rsvp.response?.dietaryNote ?? rsvp.dietaryNote ?? "");
                    setEditing(false);
                  }}
                >
                  {t("rsvp.ux.cancel")}
                </Button>
              )}
              <Button type="submit" disabled={saving} className="flex-1">
                {t(
                  saving
                    ? "rsvp.sending"
                    : rsvp.locked
                      ? "rsvp.ux.sendChange"
                      : received
                        ? "rsvp.ux.saveUpdate"
                        : "rsvp.ux.sendResponse",
                )}
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
