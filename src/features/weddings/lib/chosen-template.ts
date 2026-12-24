/** A template picked before there was a wedding or reception to use it in, carried along in the address. */
export type ChosenTemplate = {
  invitationTemplate?: string | undefined;
  paperTemplate?: string | undefined;
};

/** Adds the choice to the address of a step on the way to the studio. */
export function withChosenTemplate(path: string, chosen: ChosenTemplate): string {
  const query = new URLSearchParams();
  if (chosen.paperTemplate) query.set("paperTemplate", chosen.paperTemplate);
  else if (chosen.invitationTemplate) query.set("invitationTemplate", chosen.invitationTemplate);
  if (!query.size) return path;
  return `${path}${path.includes("?") ? "&" : "?"}${query}`;
}

/** The studio that opens the chosen template, or null when nothing was chosen. */
export function chosenTemplateStudio(base: string, chosen: ChosenTemplate): string | null {
  if (chosen.paperTemplate)
    return `${base}/studio?mode=print&paper=${encodeURIComponent(chosen.paperTemplate)}`;
  if (chosen.invitationTemplate)
    return `${base}/studio?template=${encodeURIComponent(chosen.invitationTemplate)}`;
  return null;
}
