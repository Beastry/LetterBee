"use server";

import { appRedirect as redirect } from "@/lib/app-redirect";
import { safeNextPath } from "@/lib/navigation";
import { cityOptions } from "@/lib/cities";
import { validateDisplayName, validateProfileSelection } from "@/lib/profile";
import { validateCustomPublicId } from "@/lib/public-id";
import {
  PublicIdChangeError,
  updateUserPublicId,
} from "@/lib/mail-store";
import {
  clearCurrentUser,
  ensurePublicId,
  getCurrentUser,
  setCurrentUser,
} from "@/lib/session";

export async function loginAction(formData: FormData) {
  const next = safeNextPath(String(formData.get("next") ?? ""));
  const nameResult = validateDisplayName(String(formData.get("name") ?? ""));

  if (!nameResult.ok) {
    return redirect(`/login?error=missing-name&next=${encodeURIComponent(next)}`);
  }
  const existing = await getCurrentUser();
  await setCurrentUser({ ...(existing ?? {}), name: nameResult.name });
  return redirect(next);
}

export async function saveProfileAction(formData: FormData) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    return redirect("/login");
  }

  const nameResult = validateDisplayName(String(formData.get("name") ?? ""));

  if (!nameResult.ok) {
    return redirect(`/app/settings?error=${encodeURIComponent(nameResult.error)}`);
  }

  const cityId = String(formData.get("cityId") ?? "");
  const postOfficeId = String(formData.get("postOfficeId") ?? "");
  const result = validateProfileSelection({
    cityId,
    postOfficeId,
    cities: cityOptions,
  });

  if (!result.ok) {
    return redirect(`/app/settings?error=${encodeURIComponent(result.error)}`);
  }

  const userWithId = await ensurePublicId(currentUser);
  await setCurrentUser({
    ...userWithId,
    name: nameResult.name,
    cityId,
    postOfficeId,
  });

  return redirect("/app");
}

function publicIdErrorRedirect(error: string, attempt: string) {
  const errorParam = encodeURIComponent(error);
  if (attempt.length > 64) return `/app/settings?publicIdError=${errorParam}`;
  return `/app/settings?publicIdError=${errorParam}&publicIdAttempt=${encodeURIComponent(attempt)}`;
}

export async function savePublicIdAction(formData: FormData) {
  const currentUser = await getCurrentUser();

  if (!currentUser?.id) {
    return redirect("/login?next=/app/settings");
  }

  const raw = String(formData.get("publicId") ?? "");
  const validation = validateCustomPublicId(raw);
  if (!validation.ok) {
    return redirect(publicIdErrorRedirect(validation.error, raw));
  }

  try {
    // registerMailUser keeps the id already stored. setCurrentUser then writes
    // that latest id into the session cookie, the same path a display-name save uses.
    const updated = await updateUserPublicId(currentUser.id, validation.publicId);
    await setCurrentUser(updated);
  } catch (error) {
    if (error instanceof PublicIdChangeError) {
      return redirect(publicIdErrorRedirect(error.message, raw));
    }
    throw error;
  }

  return redirect("/app/settings?publicIdSaved=1");
}

export async function logoutAction() {
  await clearCurrentUser();
  return redirect("/");
}
