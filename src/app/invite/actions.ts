"use server";
import { appPath } from "@/lib/app-path";
import { cookies } from "next/headers";
import { appRedirect as redirect } from "@/lib/app-redirect";
import { ensurePublicId, getCurrentUser } from "@/lib/session";
import { claimInvitation, getInvitationByToken } from "@/lib/mail-store";
import { evaluateInviteAccess } from "@/lib/invite";
import { validateContactNote } from "@/lib/relationship";

async function tokenFrom(form: FormData) {
  const token = String(form.get("token") ?? "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return redirect("/invite/invalid");
  return token;
}
export async function verifyInvitePassphraseAction(form: FormData) {
  const token = await tokenFrom(form);
  const record = await getInvitationByToken(token);
  const attempt = String(form.get("passphrase") ?? "");
  if (
    !record ||
    attempt.length > 128 ||
    !evaluateInviteAccess({
      invitation: record.invitation,
      passphraseAttempt: attempt,
    }).ok
  ) {
    return redirect(`/invite/${token}?error=bad_passphrase`);
  }
  // Store the salted verifier, never the plaintext. It is HttpOnly and token-scoped.
  const jar = await cookies();
  jar.set(`invite_${token}`, record.invitation.passphraseHash || "", {
    httpOnly: true,
    sameSite: "lax",
    path: appPath(`/invite/${token}`),
    maxAge: 3600,
    secure: process.env.NODE_ENV === "production",
  });
  return redirect(`/invite/${token}`);
}
export async function claimInviteAction(form: FormData) {
  const token = await tokenFrom(form);
  const rawUser = await getCurrentUser();
  if (!rawUser)
    return redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);
  const user = await ensurePublicId(rawUser);
  const choice = String(form.get("choice") ?? "");
  if (choice !== "accept" && choice !== "block")
    return redirect(`/invite/${token}?error=invalid`);
  const note = String(form.get("note") ?? "");
  // The note is optional and only stored when the claimer accepts.
  // A blank note still completes the claim. Refusal ignores the field.
  if (choice === "accept" && !validateContactNote(note).ok) {
    return redirect(`/invite/${token}?error=note`);
  }
  const result = await claimInvitation(
    token,
    user,
    String(form.get("passphrase") ?? ""),
    choice,
    new Date(),
    choice === "accept" ? note : undefined,
  );
  if (!result.ok) return redirect(`/invite/${token}?error=${result.reason}`);
  return redirect(
    choice === "accept"
      ? `/app/letters/${result.letterId}`
      : `/invite/${token}`,
  );
}
