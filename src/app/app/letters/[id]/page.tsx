import { ArrivedPostmark } from "@/modules/mail-postmark/Postmark";
import { buildArrivedPostmark } from "@/modules/mail-postmark/postmark";
import { RichReader } from "@/modules/letter-kit/rich/RichReader";
import "@/modules/letter-kit/ceremony/skin.css";
import { formatISODate } from "@/modules/letter-kit/today";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ensurePublicId, getCurrentUser } from "@/lib/session";
import { getReadableMailLetter, markMailLetterOpened } from "@/lib/mail-store";
import { MailRoute } from "./mail-route";

function shanghaiTime(value: string) {
  return new Date(value).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });
}

export default async function MailLetterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const rawUser = await getCurrentUser();
  if (!rawUser)
    redirect(`/login?next=${encodeURIComponent(`/app/letters/${id}`)}`);
  const user = await ensurePublicId(rawUser);
  const today = formatISODate(new Date(), "Asia/Shanghai");
  const record = await getReadableMailLetter(user.id, id, today);
  if (!record) notFound();
  const { letter, sender, inTransit } = record;

  if (inTransit) {
    return (
      <main className="min-h-screen bg-[#f5efe3] px-6 py-12 text-[#2f241b]">
        <section className="mx-auto max-w-2xl rounded-[2rem] border border-[#d7c3a4] bg-[#fffaf0] p-8">
          <p className="text-sm text-[#8a6a45]">信在路上 · 来自 {sender.name}</p>
          <h1 className="mt-4 text-3xl">这封信还在运输中</h1>
          <p className="mt-6 leading-8 text-[#6f5a43]">
            到达之前不能拆阅。预计到达：
            {letter.deliveredAt
              ? `${shanghaiTime(letter.deliveredAt)}（上海时区）`
              : "正在计算"}
          </p>
          <MailRoute className="mt-6" letter={letter} />
          <Link className="mt-8 block underline" href="/app">
            返回邮局 →
          </Link>
        </section>
      </main>
    );
  }

  if (letter.recipientId === user.id && letter.status === "DELIVERED") {
    await markMailLetterOpened(user.id, id);
  }

  const postmark = buildArrivedPostmark(letter);
  const heading =
    letter.senderId === user.id
      ? letter.status === "IN_TRANSIT"
        ? "已寄出 · 运输中"
        : "已寄出 · 不可修改"
      : letter.status === "OPENED"
        ? "已拆阅"
        : "已送达";

  if (letter.document)
    return (
      <main className="lb-skin rich-reader-shell">
        <div className="relative z-40 mx-auto max-w-2xl px-4 pt-4">
          <MailRoute letter={letter} />
        </div>
        <nav className="dock glass">
          <Link href="/app">邮局</Link>
          <span>
            {heading} · {sender.name}
          </span>
          <Link href="/app/write">再写一封</Link>
        </nav>
        <RichReader
          document={letter.document}
          adornment={postmark ? <ArrivedPostmark mark={postmark} /> : undefined}
        />
      </main>
    );
  return (
    <main className="min-h-screen bg-[#f5efe3] px-6 py-12 text-[#2f241b]">
      <section className="mx-auto max-w-2xl rounded-[2rem] border border-[#d7c3a4] bg-[#fffaf0] p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm text-[#8a6a45]">
              {heading} · 来自 {sender.name}
            </p>
            <h1 className="mt-4 text-3xl">见字如面，{user.name}</h1>
          </div>
          {postmark ? (
            <ArrivedPostmark mark={postmark} className="self-end sm:self-start" />
          ) : null}
        </div>
        <MailRoute className="mt-6" letter={letter} />
        <article className="mt-8 whitespace-pre-wrap break-words leading-8">
          {letter.content}
        </article>
        <p className="mt-8">
          你的公开邮寄号：
          <span className="select-all font-mono">{user.publicId}</span>
        </p>
        <Link className="mt-6 block underline" href="/app/contacts">
          翻开通信簿 →
        </Link>
        <Link className="mt-4 block" href="/app/settings">
          设置收信邮局 →
        </Link>
      </section>
    </main>
  );
}
