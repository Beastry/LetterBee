"use client";

import { useState } from "react";

export const PUBLIC_ID_COPIED_MESSAGE = "已复制，捎给熟人吧。";
export const PUBLIC_ID_COPY_FAILED_MESSAGE = "未能复制，请长按或选中邮寄号复制。";

/** Writes the current public mailing id. Callers pass the id shown on the page, never a previous one. */
export async function copyCurrentPublicId(
  publicId: string,
  writeText: (value: string) => Promise<void>,
): Promise<string> {
  try {
    await writeText(publicId);
    return PUBLIC_ID_COPIED_MESSAGE;
  } catch {
    return PUBLIC_ID_COPY_FAILED_MESSAGE;
  }
}

export function PublicIdCard({
  publicId,
  minLength,
  maxLength,
  error,
  saved,
  attempt,
  action,
}: {
  publicId: string;
  minLength: number;
  maxLength: number;
  error?: string;
  saved?: boolean;
  attempt?: string;
  action: (formData: FormData) => void | Promise<void>;
}) {
  const [message, setMessage] = useState("");

  async function copy() {
    setMessage(
      await copyCurrentPublicId(publicId, (value) => navigator.clipboard.writeText(value)),
    );
  }

  return (
    <section className="mt-8 rounded-2xl border border-[#d7c3a4] bg-white/50 p-5">
      <h2 className="text-sm font-medium text-[#5d4329]">你的公开邮寄号</h2>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <span className="select-all font-mono text-xl tracking-widest">{publicId}</span>
        <button
          type="button"
          onClick={copy}
          className="rounded-full border border-[#d7c3a4] px-4 py-2 text-sm text-[#6f432a] transition hover:bg-[#f5efe3]"
        >
          复制
        </button>
      </div>
      <p className="mt-3 text-sm text-[#8a6a45]">熟人可以用这个号给你写信。</p>

      <form action={action} noValidate className="mt-5 space-y-3">
        <label className="block">
          <span className="text-sm font-medium text-[#5d4329]">换成自己的短码</span>
          <input
            name="publicId"
            key={attempt ?? publicId}
            defaultValue={attempt ?? publicId}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={64}
            aria-invalid={error ? true : undefined}
            className="mt-2 w-full rounded-2xl border border-[#d7c3a4] bg-white/80 px-4 py-3 font-mono tracking-widest outline-none transition focus:border-[#8a6a45]"
          />
        </label>
        <p className="text-sm text-[#8a6a45]">
          {minLength} 到 {maxLength} 位字母或数字，区分大小写，不能与别人重复。保存后只认新号，旧号不能再找到你。
        </p>
        {error ? (
          <p role="alert" className="text-sm text-[#9f3f2f]">
            {error}
          </p>
        ) : null}
        {saved && !error ? (
          <p role="status" className="text-sm text-[#8a6a45]">
            公开邮寄号已保存。
          </p>
        ) : null}
        <button
          type="submit"
          className="rounded-full border border-[#d7c3a4] px-4 py-2 text-sm text-[#6f432a] transition hover:bg-[#f5efe3]"
        >
          保存邮寄号
        </button>
      </form>

      {message ? (
        <p role="status" className="mt-2 text-sm text-[#8a6a45]">
          {message}
        </p>
      ) : null}
    </section>
  );
}
