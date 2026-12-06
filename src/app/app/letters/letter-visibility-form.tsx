import Link from "next/link";
import { archiveMailLetterAction, restoreMailLetterAction } from "./actions";

export function LetterVisibilityForm({
  letterId,
  archived,
  next,
  success,
}: {
  letterId: string;
  archived: boolean;
  next: string;
  success: string;
}) {
  return (
    <form
      action={archived ? restoreMailLetterAction : archiveMailLetterAction}
      className="inline"
    >
      <input type="hidden" name="letterId" value={letterId} />
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="success" value={success} />
      <button
        type="submit"
        className="underline"
        data-testid={archived ? "restore-letter" : "archive-letter"}
        data-letter-id={letterId}
      >
        {archived ? "恢复这封信" : "归档这封信"}
      </button>
    </form>
  );
}

export function LetterVisibilityBar({
  letterId,
  archived,
  error,
  embedded = false,
}: {
  letterId: string;
  archived: boolean;
  error?: string;
  embedded?: boolean;
}) {
  const here = `/app/letters/${letterId}`;
  return (
    <div
      className={
        embedded
          ? "text-sm text-[#2f241b]"
          : "rounded-3xl border border-[#d7c3a4] bg-[#fffaf0] p-4 text-sm text-[#2f241b]"
      }
      data-testid="letter-visibility"
      data-archived={archived ? "true" : "false"}
    >
      {error ? (
        <p className="mb-2 text-[#9f3f2f]" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-[#6f5a43]">
          {archived
            ? "这封信已从你的来往列表收起，对方仍看得到。"
            : "归档这封信只从你的来往列表收起，不改变寄送状态。"}
        </span>
        <LetterVisibilityForm
          letterId={letterId}
          archived={archived}
          next={here}
          success={here}
        />
        <Link className="underline" href="/app/letters/archived">
          已归档信件
        </Link>
      </div>
    </div>
  );
}
