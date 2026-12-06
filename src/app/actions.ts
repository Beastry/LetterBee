"use server";

import { appRedirect as redirect } from "@/lib/app-redirect";
import { safeNextPath } from "@/lib/navigation";
import { cityOptions } from "@/lib/cities";
import { validateDisplayName, validateProfileSelection } from "@/lib/profile";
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

export async function logoutAction() {
  await clearCurrentUser();
  return redirect("/");
}
