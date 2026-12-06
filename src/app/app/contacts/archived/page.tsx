import Link from "next/link";
import { redirect } from "next/navigation";
import { listArchivedRelationshipsForUser } from "@/lib/mail-store";
import { ensurePublicId, getCurrentUser } from "@/lib/session";
import { blockContactAction, restoreContactAction } from "../actions";
import { ContactName } from "../contact-note";

export default async function ArchivedContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [rawUser, params] = await Promise.all([getCurrentUser(), searchParams]);
  if (!rawUser) redirect("/login?next=/app/contacts/archived");
  const user = await ensurePublicId(rawUser);
  const archived = await listArchivedRelationshipsForUser(user.id);

  return (
    <main className="min-h-screen bg-[#f5efe3] px-6 py-12 text-[#2f241b]">
      <div className="mx-auto max-w-2xl">
        <Link href="/app/contacts">← 回到通信簿</Link>
        <section className="mt-8 rounded-[2rem] border border-[#d7c3a4] bg-[#fffaf0] p-8">
          <h1 className="text-3xl font-semibold">已归档</h1>
          <p className="mt-4 leading-7 text-[#6f5a43]">
            这些通信暂时收起。往来信件还在，恢复通邮后会重新出现在通信簿里，也可以再写信。屏蔽不是归档：屏蔽后会离开这里，双方都不能再寄新信。这里的「恢复通邮」不能用来解除屏蔽；解除后会回到通邮，而不是回到已归档。
          </p>
          {params.error ? (
            <p className="mt-4 text-sm text-[#9f3f2f]" role="alert">
              {params.error}
            </p>
          ) : null}
          {archived.length ? (
            <ul className="mt-6 space-y-4">
              {archived.map(({ id, contact, displayName }) => (
                <li
                  key={id}
                  className="rounded-xl border border-[#d7c3a4] p-4"
                  data-testid="archived-contact"
                  data-contact-id={contact.id}
                >
                  <ContactName displayName={displayName} accountName={contact.name} />
                  <p className="mt-2 select-all font-mono">公开邮寄号：{contact.publicId}</p>
                  <p className="mt-2 text-[#6f5a43]">已归档，暂不能寄新信。</p>
                  <div className="mt-3 flex flex-wrap items-center gap-4">
                    <Link className="underline" href={`/app/contacts/${contact.id}`}>
                      往来书信
                    </Link>
                    <form action={restoreContactAction} className="inline">
                      <input type="hidden" name="contactId" value={contact.id} />
                      <input type="hidden" name="next" value="/app/contacts/archived" />
                      <input type="hidden" name="success" value="/app/contacts" />
                      <button
                        type="submit"
                        className="underline"
                        data-testid="restore-contact"
                      >
                        恢复通邮
                      </button>
                    </form>
                    <form action={blockContactAction} className="inline">
                      <input type="hidden" name="contactId" value={contact.id} />
                      <input type="hidden" name="next" value="/app/contacts/archived" />
                      <input type="hidden" name="success" value="/app/contacts/blocked" />
                      <button
                        type="submit"
                        className="underline"
                        data-testid="block-contact"
                      >
                        屏蔽
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-6 text-[#8a6a45]">还没有归档的通信。</p>
          )}
        </section>
      </div>
    </main>
  );
}
