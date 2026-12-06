import Link from "next/link";
import type { ReactNode } from "react";

export function InTransitLetter({
  senderName,
  eta,
  route,
  actions,
}: {
  senderName: string;
  eta: string;
  route?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-[#f5efe3] px-6 py-12 text-[#2f241b]">
      <section
        className="mx-auto max-w-2xl rounded-[2rem] border border-[#d7c3a4] bg-[#fffaf0] p-8"
        data-testid="in-transit-letter"
      >
        <p className="text-sm text-[#8a6a45]">信在路上 · 来自 {senderName}</p>
        <h1 className="mt-4 text-3xl">这封信还在运输中</h1>
        <p className="mt-6 leading-8 text-[#6f5a43]">
          到达之前不能拆阅。预计到达：
          {eta}
        </p>
        {route}
        {actions ? <div className="mt-6">{actions}</div> : null}
        <Link className="mt-8 block underline" href="/app">
          返回邮局 →
        </Link>
      </section>
    </main>
  );
}
