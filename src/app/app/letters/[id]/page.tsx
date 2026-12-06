import { ArrivedPostmark } from "@/modules/mail-postmark/Postmark";
import { buildArrivedPostmark } from "@/modules/mail-postmark/postmark";
import { RichReader } from "@/modules/letter-kit/rich/RichReader";
import "@/modules/letter-kit/ceremony/skin.css";
import { formatISODate } from "@/modules/letter-kit/today";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ensurePublicId, getCurrentUser } from "@/lib/session";
import {
  getReadableMailLetter,
  isMailLetterArchivedForUser,
  markMailLetterOpened,
} from "@/lib/mail-store";
import { InTransitLetter } from "./in-transit";
import { LetterVisibilityBar } from "../letter-visibility-form";
import { MailRoute } from "./mail-route";
import { PlainLetterOpening } from "./opening";
import { arrivedReading, letterKitOpenProps } from "./reading";

function shanghaiTime(value: string) {
  return new Date(value).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });
}

export default async function MailLetterPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const rawUser = await getCurrentUser();
  if (!rawUser)
    redirect(`/login?next=${encodeURIComponent(`/app/letters/${id}`)}`);
  const user = await ensurePublicId(rawUser);
  const today = formatISODate(new Date(), "Asia/Shanghai");
  const record = await getReadableMailLetter(user.id, id, today);
  if (!record) notFound();
  const { letter, sender, inTransit } = record;
  const archived = await isMailLetterArchivedForUser(user.id, id);
  const visibility = (
    <LetterVisibilityBar
      letterId={id}
      archived={archived}
      error={query.error}
      embedded={inTransit || !letter.document}
    />
  );

  if (inTransit) {
    return (
      <InTransitLetter
        senderName={sender.name}
        eta={
          letter.deliveredAt
            ? `${shanghaiTime(letter.deliveredAt)}（上海时区）`
            : "正在计算"
        }
        route={<MailRoute className="mt-6" letter={letter} />}
        actions={visibility}
      />
    );
  }

  const reading = arrivedReading({
    viewerId: user.id,
    senderId: letter.senderId,
    recipientId: letter.recipientId,
    status: letter.status,
  });
  if (reading.ceremony) await markMailLetterOpened(user.id, id);
  const kit = letterKitOpenProps(reading);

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
        <div className="relative z-40 mx-auto max-w-2xl space-y-4 px-4 pt-4">
          <LetterVisibilityBar
            letterId={id}
            archived={archived}
            error={query.error}
          />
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
          preview={kit.preview}
          initiallyOpen={kit.initiallyOpen}
          briefReplay={kit.briefReplay}
          adornment={postmark ? <ArrivedPostmark mark={postmark} /> : undefined}
        />
      </main>
    );
  return (
    <PlainLetterOpening
      ceremony={reading.ceremony}
      replay={reading.replay}
      envelope={{
        title: "见字如面",
        to: user.name,
        from: sender.name,
        postmark: "",
      }}
      adornment={postmark ? <ArrivedPostmark mark={postmark} /> : undefined}
      route={<MailRoute letter={letter} />}
    >
      <main className="min-h-screen bg-[#f5efe3] px-6 py-12 text-[#2f241b]">
        <section className="mx-auto max-w-2xl rounded-[2rem] border border-[#d7c3a4] bg-[#fffaf0] p-8">
          {visibility}
          <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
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
          <article
            className="mt-8 whitespace-pre-wrap break-words leading-8"
            data-testid="letter-body"
          >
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
    </PlainLetterOpening>
  );
}
