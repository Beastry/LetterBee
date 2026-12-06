import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { listCorrespondenceWith } from "@/lib/correspondence";
import { listRelationshipsForUser } from "@/lib/mail-store";
import { ensurePublicId, getCurrentUser } from "@/lib/session";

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
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const rawUser = await getCurrentUser();
  if (!rawUser) {
    redirect(`/login?next=${encodeURIComponent(`/app/contacts/${id}`)}`);
  }
  const user = await ensurePublicId(rawUser);
  const relationships = await listRelationshipsForUser(user.id);
  const relationship = relationships.find((item) => item.contact?.id === id);
  if (!relationship?.contact) notFound();
  const contact = relationship.contact;
  const entries = await listCorrespondenceWith(user.id, contact.id);

  return (
    <main className="min-h-screen bg-[#f5efe3] px-6 py-12 text-[#2f241b]">
      <div className="mx-auto max-w-2xl">
        <Link href="/app/contacts">← 回到通信簿</Link>
        <section className="mt-8 rounded-[2rem] border border-[#d7c3a4] bg-[#fffaf0] p-8">
          <h1 className="text-3xl font-semibold">与{contact.name}的往来书信</h1>
          <p className="mt-4 leading-7 text-[#6f5a43]">
            只列出你们两人之间已经寄出的信，按寄出时间从新到旧排列。运输中的信只显示状态和预计到达。
          </p>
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
                还没有与{contact.name}的往来信件。
              </p>
              <Link
                className="mt-4 inline-block underline"
                href={`/app/write?to=${encodeURIComponent(contact.publicId)}`}
              >
                给{contact.name}写一封信 →
              </Link>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
