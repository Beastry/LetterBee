"use server";

import { appRedirect as redirect } from "@/lib/app-redirect";
import {
  archiveRelationshipForUser,
  blockRelationshipForUser,
  ContactNoteError,
  RelationshipArchiveError,
  RelationshipBlockError,
  RelationshipUnblockError,
  restoreRelationshipForUser,
  unblockRelationshipForUser,
  updateContactNoteForUser,
} from "@/lib/mail-store";
import { safeContactsReturnPath } from "@/lib/navigation";
import { ensurePublicId, getCurrentUser } from "@/lib/session";

function withError(path: string, message: string) {
  const join = path.includes("?") ? "&" : "?";
  return `${path}${join}error=${encodeURIComponent(message)}`;
}

async function requireUser(returnPath: string) {
  const rawUser = await getCurrentUser();
  if (!rawUser) {
    return redirect(`/login?next=${encodeURIComponent(returnPath)}`);
  }
  return ensurePublicId(rawUser);
}

export async function saveContactNoteAction(form: FormData) {
  const contactId = String(form.get("contactId") ?? "").trim();
  const next = safeContactsReturnPath(String(form.get("next") ?? ""));
  const user = await requireUser(next);
  if (!contactId) {
    return redirect(withError(next, "请选择要修改备注的联系人。"));
  }
  try {
    await updateContactNoteForUser(user.id, contactId, String(form.get("note") ?? ""));
  } catch (error) {
    if (!(error instanceof ContactNoteError)) throw error;
    return redirect(withError(next, error.message));
  }
  return redirect(next);
}

export async function archiveContactAction(form: FormData) {
  const contactId = String(form.get("contactId") ?? "").trim();
  const next = safeContactsReturnPath(String(form.get("next") ?? ""));
  const user = await requireUser(next);
  if (!contactId) {
    return redirect(withError(next, "请选择要归档的联系人。"));
  }
  try {
    await archiveRelationshipForUser(user.id, contactId);
  } catch (error) {
    if (!(error instanceof RelationshipArchiveError)) throw error;
    return redirect(withError(next, error.message));
  }
  return redirect(safeContactsReturnPath(String(form.get("success") ?? ""), "/app/contacts/archived"));
}

export async function restoreContactAction(form: FormData) {
  const contactId = String(form.get("contactId") ?? "").trim();
  const next = safeContactsReturnPath(String(form.get("next") ?? ""), "/app/contacts/archived");
  const user = await requireUser(next);
  if (!contactId) {
    return redirect(withError(next, "请选择要恢复的联系人。"));
  }
  try {
    await restoreRelationshipForUser(user.id, contactId);
  } catch (error) {
    if (!(error instanceof RelationshipArchiveError)) throw error;
    return redirect(withError(next, error.message));
  }
  return redirect(safeContactsReturnPath(String(form.get("success") ?? ""), "/app/contacts"));
}

export async function blockContactAction(form: FormData) {
  const contactId = String(form.get("contactId") ?? "").trim();
  const next = safeContactsReturnPath(String(form.get("next") ?? ""));
  const user = await requireUser(next);
  if (!contactId) {
    return redirect(withError(next, "请选择要屏蔽的联系人。"));
  }
  try {
    await blockRelationshipForUser(user.id, contactId);
  } catch (error) {
    if (!(error instanceof RelationshipBlockError)) throw error;
    return redirect(withError(next, error.message));
  }
  return redirect(safeContactsReturnPath(String(form.get("success") ?? ""), "/app/contacts/blocked"));
}

export async function unblockContactAction(form: FormData) {
  const contactId = String(form.get("contactId") ?? "").trim();
  const next = safeContactsReturnPath(String(form.get("next") ?? ""), "/app/contacts/blocked");
  const user = await requireUser(next);
  if (!contactId) {
    return redirect(withError(next, "请选择要解除屏蔽的联系人。"));
  }
  try {
    await unblockRelationshipForUser(user.id, contactId);
  } catch (error) {
    if (!(error instanceof RelationshipUnblockError)) throw error;
    return redirect(withError(next, error.message));
  }
  return redirect(safeContactsReturnPath(String(form.get("success") ?? ""), "/app/contacts"));
}
