import {
  resolveTextBindingValue,
  type DateFormatOption,
  type InvitationBindingContext,
  type TextBindingField,
} from "../utils/invitation-bindings";

export const defaultWordingText = "Trân trọng mời Quý khách đến chung vui trong ngày cưới.";

/** Cover greetings use the recipient independently of configurable body wording. */
export function resolveCoverGreeting(recipientLabel: string | null = null) {
  return `Trân trọng kính mời ${recipientLabel?.trim() || "Quý khách"}`;
}

/** Bind the block at render time; the document never stores the selected guest's identity. */
export function resolveStudioText(
  props: {
    text?: string;
    textBinding?: TextBindingField;
    dateFormat?: DateFormatOption;
  },
  previewContent: string | null = null,
  bindingContext: InvitationBindingContext | null = null,
) {
  if (!props.textBinding) {
    return props.text ?? "Viết lời của bạn";
  }
  if (props.textBinding === "invitationWording") {
    return previewContent ?? bindingContext?.wordingContent ?? defaultWordingText;
  }
  const bound = resolveTextBindingValue(
    props.textBinding,
    props.dateFormat,
    bindingContext,
    previewContent,
  );
  if (bound !== null) return bound;
  return props.text ?? "";
}
