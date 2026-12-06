"use server";

import { appRedirect as redirect } from "@/lib/app-redirect";
import {
  archiveMailLetterForUser,
  LetterArchiveError,
  restoreMailLetterForUser,
} from "@/lib/mail-store";
import { safeLettersReturnPath } from "@/lib/navigation";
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

export async function archiveMailLetterAction(form: FormData) {
  const letterId = String(form.get("letterId") ?? "").trim();
  const next = safeLettersReturnPath(String(form.get("next") ?? ""));
  const user = await requireUser(next);
  if (!letterId) {
    return redirect(withError(next, "请选择要归档的信。"));
  }
  try {
    await archiveMailLetterForUser(user.id, letterId);
  } catch (error) {
    if (!(error instanceof LetterArchiveError)) throw error;
    return redirect(withError(next, error.message));
  }
  return redirect(
    safeLettersReturnPath(String(form.get("success") ?? ""), "/app/letters/archived"),
  );
}

export async function restoreMailLetterAction(form: FormData) {
  const letterId = String(form.get("letterId") ?? "").trim();
  const next = safeLettersReturnPath(
    String(form.get("next") ?? ""),
    "/app/letters/archived",
  );
  const user = await requireUser(next);
  if (!letterId) {
    return redirect(withError(next, "请选择要恢复的信。"));
  }
  try {
    await restoreMailLetterForUser(user.id, letterId);
  } catch (error) {
    if (!(error instanceof LetterArchiveError)) throw error;
    return redirect(withError(next, error.message));
  }
  return redirect(safeLettersReturnPath(String(form.get("success") ?? ""), "/app"));
}
