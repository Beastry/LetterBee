import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { listCorrespondenceWith } from "@/lib/correspondence";
import { getAddressBookRelationship } from "@/lib/mail-store";
import { ensurePublicId, getCurrentUser } from "@/lib/session";
import {
  ADDRESS_BOOK_BLOCK_SOURCE,
  INVITATION_REFUSAL_BLOCK_SOURCE,
} from "@/lib/relationship";
import { readViewerNote } from "@/lib/relationship";
import { archiveContactAction, blockContactAction, restoreContactAction, unblockContactAction } from "../actions";
import { ContactNoteForm } from "../contact-note";

const statusLabel = {
  POSTED: "已寄出",
  IN_TRANSIT: "运输中",
  DELIVERED: "已送达",
  OPENED: "已拆阅",
} as const;

function shanghaiTime(value: string) {
  return new Date(value).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });
}

export default async function ContactCorrespondencePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const rawUser = await getCurrentUser();
  if (!rawUser) {
    redirect(`/login?next=${encodeURIComponent(`/app/contacts/${id}`)}`);
  }
  const user = await ensurePublicId(rawUser);
  const relationship = await getAddressBookRelationship(user.id, id);
  if (!relationship?.contact) notFound();
  const contact = relationship.contact;
  const displayName = relationship.displayName;
  const archived = relationship.status === "ARCHIVED";
  const blocked = relationship.status === "BLOCKED";
  const entries = await listCorrespondenceWith(user.id, contact.id);
  const here = `/app/contacts/${contact.id}`;

  return (
    <main className="min-h-screen bg-[#f5efe3] px-6 py-12 text-[#2f241b]">
      <div className="mx-auto max-w-2xl">
        <p>
          <Link href="/app/contacts">← 回到通信簿</Link>
          {archived ? (
            <>
              {" · "}
              <Link href="/app/contacts/archived">已归档</Link>
            </>
          ) : null}
          {blocked ? (
            <>
              {" · "}
              <Link href="/app/contacts/blocked">已屏蔽</Link>
            </>
          ) : null}
        </p>
        <section className="mt-8 rounded-[2rem] border border-[#d7c3a4] bg-[#fffaf0] p-8">
          <h1 className="text-3xl font-semibold" data-testid="correspondence-title">
            与{displayName}的往来书信
          </h1>
          {displayName !== contact.name ? (
            <p className="mt-2 text-sm text-[#6f5a43]" data-testid="contact-account-name">
              账号名：{contact.name}
            </p>
          ) : null}
          <p
            className="mt-4 leading-7 text-[#6f5a43]"
            data-relationship-status={relationship.status}
          >
            {blocked
              ? "这段通信已屏蔽。往来信件仍留在这里，已经拆阅的信也可以打开。双方都不能再寄新信。"
              : archived
                ? "这段通信已归档。往来信件仍留在这里，已经拆阅的信也可以打开。恢复通邮之后，才能再寄新信。"
                : "只列出你们两人之间已经寄出的信，按寄出时间从新到旧排列。运输中的信只显示状态和预计到达。"}
          </p>
          <p className="mt-3 text-sm leading-7 text-[#8a6a45]">
            若你在邮局对某一封信选择「归档这封信」，它会离开这条时间线，对方的时间线不变。打开「已归档信件」仍能阅读。这与通信簿里的关系归档不是同一件事。
          </p>
          {error ? (
            <p className="mt-4 text-sm text-[#9f3f2f]" role="alert">
              {error}
            </p>
          ) : null}
          {entries.length ? (
            <ol className="mt-6 space-y-4" data-testid="correspondence-timeline">
              {entries.map((entry) => (
                <li
                  key={entry.id}
                  className="rounded-xl border border-[#d7c3a4] p-4"
                  data-testid="correspondence-item"
                  data-direction={entry.direction}
                  data-status={entry.status}
                  data-can-open={entry.canOpen ? "true" : "false"}
                >
                  <p>
                    {entry.direction} · {statusLabel[entry.status]}
                    {entry.canOpen && entry.title ? ` · ${entry.title}` : ""}
                  </p>
                  <p className="mt-2 text-[#6f5a43]">
                    <time dateTime={entry.at}>
                      寄出于 {shanghaiTime(entry.at)}（上海时区）
                    </time>
                  </p>
                  {entry.canOpen ? (
                    <Link
                      className="mt-3 inline-block underline"
                      href={`/app/letters/${entry.id}`}
                    >
                      打开这封信 →
                    </Link>
                  ) : (
                    <p className="mt-3 text-[#6f5a43]" data-testid="in-transit-summary">
                      {entry.expectedArrival
                        ? `预计 ${shanghaiTime(entry.expectedArrival)} 到达（上海时区）`
                        : "预计到达时间尚未确定"}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <div className="mt-6" data-testid="correspondence-empty">
              <p className="text-[#8a6a45]">
                {blocked
                  ? `还没有与${displayName}的往来信件。这段通信已屏蔽，不能再寄新信。`
                  : archived
                    ? `还没有与${displayName}的往来信件。恢复通邮后可以再写信。`
                    : `还没有与${displayName}的往来信件。`}
              </p>
              {archived || blocked ? null : (
                <Link
                  className="mt-4 inline-block underline"
                  href={`/app/write?to=${encodeURIComponent(contact.publicId)}`}
                >
                  给{displayName}写一封信 →
                </Link>
              )}
            </div>
          )}
          {archived || blocked ? null : (
            <ContactNoteForm
              contactId={contact.id}
              accountName={contact.name}
              note={readViewerNote(relationship.viewerNotes, user.id)}
              next={here}
            />
          )}
          <div className="mt-8 border-t border-[#d7c3a4] pt-6">
            {blocked ? (
              <form action={unblockContactAction}>
                <p
                  className="leading-7 text-[#6f5a43]"
                  data-testid="blocked-notice"
                  data-block-source={relationship.blockSource ?? "unproven"}
                >
                  {relationship.blockSource === INVITATION_REFUSAL_BLOCK_SOURCE
                    ? "这是邀请认领时的拒收，双方都不能再寄新信。已经拆阅的信仍可打开。这段关系不能解除屏蔽。"
                    : relationship.blockSource === ADDRESS_BOOK_BLOCK_SOURCE
                      ? "这段通信是在通信簿里屏蔽的。解除屏蔽后，双方重新通邮，也可以再寄信。即使屏蔽前曾经归档，也会回到通邮，而不是回到已归档。已经拆阅的信仍可打开。"
                      : "这段屏蔽没有留下曾经通邮的记录，不能解除屏蔽。已经拆阅的信仍可打开。"}
                </p>
                <input type="hidden" name="contactId" value={contact.id} />
                <input type="hidden" name="next" value={here} />
                <input type="hidden" name="success" value={here} />
                <button
                  type="submit"
                  className="mt-4 rounded-full bg-[#6f432a] px-5 py-2 text-sm font-medium text-[#fff8ec]"
                  data-testid="unblock-contact"
                >
                  解除屏蔽
                </button>
              </form>
            ) : archived ? (
              <>
                <form action={restoreContactAction}>
                  <p className="leading-7 text-[#6f5a43]">
                    恢复后，你们会重新出现在彼此的通信簿里，也可以再寄信。
                  </p>
                  <input type="hidden" name="contactId" value={contact.id} />
                  <input type="hidden" name="next" value={here} />
                  <input type="hidden" name="success" value={here} />
                  <button
                    type="submit"
                    className="mt-4 rounded-full bg-[#6f432a] px-5 py-2 text-sm font-medium text-[#fff8ec]"
                    data-testid="restore-contact"
                  >
                    恢复通邮
                  </button>
                </form>
                <form action={blockContactAction} className="mt-6">
                  <p className="leading-7 text-[#6f5a43]">
                    屏蔽不是恢复，也不是继续归档。屏蔽后会离开已归档，双方都不能再寄新信。已经往来的信仍可打开。解除屏蔽后会回到通邮，而不是回到已归档。
                  </p>
                  <input type="hidden" name="contactId" value={contact.id} />
                  <input type="hidden" name="next" value={here} />
                  <input type="hidden" name="success" value={here} />
                  <button
                    type="submit"
                    className="mt-4 rounded-full border border-[#9b7a52] px-5 py-2 text-sm text-[#5d4329]"
                    data-testid="block-contact"
                  >
                    屏蔽这段通信
                  </button>
                </form>
              </>
            ) : (
              <>
                <form action={archiveContactAction}>
                  <p className="leading-7 text-[#6f5a43]">
                    归档后，双方的通信簿都会把彼此收起，新信暂不能寄出。已经往来的信仍可打开，也可以日后再恢复通邮。
                  </p>
                  <input type="hidden" name="contactId" value={contact.id} />
                  <input type="hidden" name="next" value={here} />
                  <input type="hidden" name="success" value={here} />
                  <button
                    type="submit"
                    className="mt-4 rounded-full border border-[#9b7a52] px-5 py-2 text-sm text-[#5d4329]"
                    data-testid="archive-contact"
                  >
                    归档这段通信
                  </button>
                </form>
                <form action={blockContactAction} className="mt-6">
                  <p className="leading-7 text-[#6f5a43]">
                    屏蔽后，双方都会从通信簿和已归档里消失，都不能再寄新信。已经往来的信仍可打开。之后可以在已屏蔽里解除屏蔽，双方会重新通邮。
                  </p>
                  <input type="hidden" name="contactId" value={contact.id} />
                  <input type="hidden" name="next" value={here} />
                  <input type="hidden" name="success" value={here} />
                  <button
                    type="submit"
                    className="mt-4 rounded-full border border-[#9b7a52] px-5 py-2 text-sm text-[#5d4329]"
                    data-testid="block-contact"
                  >
                    屏蔽这段通信
                  </button>
                </form>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
