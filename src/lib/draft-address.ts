import { RichLetterError } from "@/modules/letter-kit/rich/model";

/** Recipient choice stored with an unsent draft. Passphrase and expiry stay on send. */
export type MailDraftAddress = {
  mode: "new" | "contact" | "public";
  recipientHintName: string;
  contactUserId: string;
  recipientPublicId: string;
};

function draftText(value: unknown, max: number, tooLong: string): string {
  if (value == null) return "";
  if (typeof value !== "string" || /[\u0000-\u001f]/.test(value))
    throw new RichLetterError("收件人选择无效");
  const trimmed = value.trim();
  if (Array.from(trimmed).length > max) throw new RichLetterError(tooLong);
  return trimmed;
}

export function parseDraftAddress(value: unknown): MailDraftAddress {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new RichLetterError("收件人选择无效");
  const raw = value as Record<string, unknown>;
  if (raw.mode !== "new" && raw.mode !== "contact" && raw.mode !== "public")
    throw new RichLetterError("收件人选择无效");
  const contactUserId = draftText(raw.contactUserId, 80, "收件人选择无效");
  const recipientPublicId = draftText(
    raw.recipientPublicId,
    64,
    "收件人选择无效",
  );
  if (contactUserId && !/^[a-zA-Z0-9_-]{1,80}$/.test(contactUserId))
    throw new RichLetterError("收件人选择无效");
  if (recipientPublicId && !/^[A-Za-z0-9_-]{1,64}$/.test(recipientPublicId))
    throw new RichLetterError("收件人选择无效");
  return {
    mode: raw.mode,
    recipientHintName: draftText(raw.recipientHintName, 40, "对方称呼最多40字"),
    contactUserId,
    recipientPublicId,
  };
}

export function describeDraftRecipient(
  draft: { address?: MailDraftAddress },
  contacts: { id: string; name: string }[] = [],
): string {
  const address = draft.address;
  if (!address || address.mode === "new") {
    const hint = address?.recipientHintName.trim();
    return hint ? `写给新人 · ${hint}` : "写给新人";
  }
  if (address.mode === "contact") {
    const contact = contacts.find((item) => item.id === address.contactUserId);
    return contact ? `通信簿 · ${contact.name}` : "通信簿";
  }
  const publicId = address.recipientPublicId.trim();
  return publicId ? `公开邮寄号 · ${publicId}` : "公开邮寄号";
}
