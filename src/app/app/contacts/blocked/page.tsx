import Link from "next/link";
import { redirect } from "next/navigation";
import { listBlockedRelationshipsForUser } from "@/lib/mail-store";
import { ensurePublicId, getCurrentUser } from "@/lib/session";

export default async function BlockedContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [rawUser, params] = await Promise.all([getCurrentUser(), searchParams]);
  if (!rawUser) redirect("/login?next=/app/contacts/blocked");
  const user = await ensurePublicId(rawUser);
  const blocked = await listBlockedRelationshipsForUser(user.id);

  return (
    <main className="min-h-screen bg-[#f5efe3] px-6 py-12 text-[#2f241b]">
      <div className="mx-auto max-w-2xl">
        <Link href="/app/contacts">← 回到通信簿</Link>
        <section className="mt-8 rounded-[2rem] border border-[#d7c3a4] bg-[#fffaf0] p-8">
          <h1 className="text-3xl font-semibold">已屏蔽</h1>
          <p className="mt-4 leading-7 text-[#6f5a43]">
            这些通信已经拒收或屏蔽，包括邀请认领时拒收的人，以及后来在通信簿里屏蔽的人。双方的通信簿和已归档里都不再列出彼此，也不能再寄新信。往来信件还在，已经拆阅的信也可以打开。这里不提供解除屏蔽。
          </p>
          {params.error ? (
            <p className="mt-4 text-sm text-[#9f3f2f]" role="alert">
              {params.error}
            </p>
          ) : null}
          {blocked.length ? (
            <ul className="mt-6 space-y-4">
              {blocked.map(({ id, contact }) => (
                <li
                  key={id}
                  className="rounded-xl border border-[#d7c3a4] p-4"
                  data-testid="blocked-contact"
                  data-contact-id={contact.id}
                >
                  <p>{contact.name}</p>
                  <p className="mt-2 select-all font-mono">公开邮寄号：{contact.publicId}</p>
                  <p className="mt-2 text-[#6f5a43]">已屏蔽，双方都不能再寄新信。</p>
                  <div className="mt-3 flex flex-wrap items-center gap-4">
                    <Link className="underline" href={`/app/contacts/${contact.id}`}>
                      往来书信
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-6 text-[#8a6a45]">还没有屏蔽的通信。</p>
          )}
        </section>
      </div>
    </main>
  );
}
