import Link from "next/link";
import { redirect } from "next/navigation";
import { listArchivedMailboxLetters } from "@/lib/mail-store";
import { ensurePublicId, getCurrentUser } from "@/lib/session";
import { LetterVisibilityForm } from "../letter-visibility-form";
import { mailboxLetterLabel, mailboxLetterWhen } from "../mailbox-label";

export default async function ArchivedLettersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [rawUser, params] = await Promise.all([getCurrentUser(), searchParams]);
  if (!rawUser) redirect("/login?next=/app/letters/archived");
  const user = await ensurePublicId(rawUser);
  const letters = await listArchivedMailboxLetters(user.id);

  return (
    <main className="min-h-screen bg-[#f5efe3] px-6 py-12 text-[#2f241b]">
      <div className="mx-auto max-w-2xl">
        <Link href="/app">← 回到来往信件</Link>
        <section className="mt-8 rounded-[2rem] border border-[#d7c3a4] bg-[#fffaf0] p-8">
          <h1 className="text-3xl font-semibold">已归档信件</h1>
          <p className="mt-4 leading-7 text-[#6f5a43]">
            这些信只从你自己的「我的来往信件」里收起。对方的列表不会变，信也没有删除，运输、送达和拆阅状态保持原样。这不是通信簿里的关系归档。恢复这封信之后，它会回到你的来往列表。
          </p>
          {params.error ? (
            <p className="mt-4 text-sm text-[#9f3f2f]" role="alert">
              {params.error}
            </p>
          ) : null}
          {letters.length ? (
            <ul className="mt-6 space-y-4">
              {letters.map((letter) => (
                <li
                  key={letter.id}
                  className="rounded-xl border border-[#d7c3a4] p-4"
                  data-testid="archived-letter"
                  data-letter-id={letter.id}
                  data-status={letter.status}
                >
                  <p>
                    {mailboxLetterLabel(letter, user.id)} ·{" "}
                    {letter.document?.title || "一封信"}
                  </p>
                  <p className="mt-2 text-[#6f5a43]">{mailboxLetterWhen(letter)}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-4">
                    <Link
                      className="underline"
                      href={`/app/letters/${letter.id}`}
                      data-testid="open-archived-letter"
                    >
                      打开这封信
                    </Link>
                    <LetterVisibilityForm
                      letterId={letter.id}
                      archived
                      next="/app/letters/archived"
                      success="/app"
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-6 text-[#8a6a45]">还没有归档的信。</p>
          )}
        </section>
      </div>
    </main>
  );
}
