import Link from "next/link";
import { redirect } from "next/navigation";
import { ensurePublicId, getCurrentUser } from "@/lib/session";
import {
  listArchivedRelationshipsForUser,
  listBlockedRelationshipsForUser,
  listRelationshipsForUser,
} from "@/lib/mail-store";
import { readViewerNote } from "@/lib/relationship";
import { archiveContactAction, blockContactAction } from "./actions";
import { ContactName, ContactNoteForm } from "./contact-note";

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [rawUser, params] = await Promise.all([getCurrentUser(), searchParams]);
  if (!rawUser) redirect("/login?next=/app/contacts");
  const user = await ensurePublicId(rawUser);
  const [relationships, archived, blocked] = await Promise.all([
    listRelationshipsForUser(user.id),
    listArchivedRelationshipsForUser(user.id),
    listBlockedRelationshipsForUser(user.id),
  ]);

  return (
    <main className="min-h-screen bg-[#f5efe3] px-6 py-12 text-[#2f241b]">
      <div className="mx-auto max-w-2xl">
        <Link href="/app">← 回到邮局</Link>
        <section className="mt-8 rounded-[2rem] border border-[#d7c3a4] bg-[#fffaf0] p-8">
          <h1 className="text-3xl font-semibold">通信簿</h1>
          <p className="mt-4">每一次认领，都是一段通信的开始。</p>
          <p className="mt-3 leading-7 text-[#6f5a43]">
            归档会把这段通信从双方的通信簿收起，新信暂时不能寄出。已经往来的信仍留在信匣里，也可以从已归档里恢复通邮。屏蔽会把这段通信从双方的通信簿和已归档里收起，之后都不能再寄新信。已经往来的信仍可打开。曾经通邮后被屏蔽的人，可以在已屏蔽里解除屏蔽。
          </p>
          <p className="mt-3 leading-7 text-[#6f5a43]">
            本侧备注是你对这位联系人的称呼。留空就显示对方的账号名。它不会改对方的账号名，对方也不会自动看到这条备注。
          </p>
          {params.error ? (
            <p className="mt-4 text-sm text-[#9f3f2f]" role="alert">
              {params.error}
            </p>
          ) : null}
          {relationships.length ? (
            <ul className="mt-6 space-y-4">
              {relationships.map((relationship) => {
                const { id, contact, displayName } = relationship;
                return (
                  <li
                    key={id}
                    className="rounded-xl border border-[#d7c3a4] p-4"
                    data-testid="connected-contact"
                    data-contact-id={contact.id}
                  >
                    <ContactName displayName={displayName} accountName={contact.name} />
                    <p className="mt-2 select-all font-mono">公开邮寄号：{contact.publicId}</p>
                    <ContactNoteForm
                      contactId={contact.id}
                      accountName={contact.name}
                      note={readViewerNote(relationship.viewerNotes, user.id)}
                      next="/app/contacts"
                    />
                    <div className="mt-3 flex flex-wrap items-center gap-4">
                      <Link className="underline" href={`/app/contacts/${contact.id}`}>
                        往来书信
                      </Link>
                      <Link
                        className="underline"
                        href={`/app/write?to=${encodeURIComponent(contact.publicId)}`}
                      >
                        写信 →
                      </Link>
                      <form action={archiveContactAction} className="inline">
                        <input type="hidden" name="contactId" value={contact.id} />
                        <input type="hidden" name="next" value="/app/contacts" />
                        <input type="hidden" name="success" value="/app/contacts/archived" />
                        <button
                          type="submit"
                          className="underline"
                          data-testid="archive-contact"
                        >
                          归档
                        </button>
                      </form>
                      <form action={blockContactAction} className="inline">
                        <input type="hidden" name="contactId" value={contact.id} />
                        <input type="hidden" name="next" value="/app/contacts" />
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
                );
              })}
            </ul>
          ) : (
            <p className="mt-6 text-[#8a6a45]">
              {archived.length && blocked.length
                ? "正在通邮的人已经收进已归档或已屏蔽。"
                : archived.length
                  ? "正在通邮的人已经收进已归档。恢复通邮后，会重新出现在这里。"
                  : blocked.length
                    ? "正在通邮的人已经收进已屏蔽。曾经通邮后被屏蔽的，可以到已屏蔽里解除。"
                    : "还没有通邮的人。先给一个新的人写封信吧。"}
            </p>
          )}
          <p className="mt-8 flex flex-col gap-3">
            <Link
              href="/app/contacts/archived"
              className="underline"
              data-testid="archived-entry"
            >
              已归档{archived.length ? `（${archived.length}）` : ""} →
            </Link>
            <Link
              href="/app/contacts/blocked"
              className="underline"
              data-testid="blocked-entry"
            >
              已屏蔽{blocked.length ? `（${blocked.length}）` : ""} →
            </Link>
            <Link href="/app/write?mode=new" className="underline">
              写给一个新的人 →
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
