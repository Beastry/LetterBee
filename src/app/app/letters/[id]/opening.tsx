"use client";

import { useState, type ReactNode } from "react";
import { LetterCeremony } from "@/modules/letter-kit/ceremony/Ceremony";
import "@/modules/letter-kit/ceremony/skin.css";

export function PlainLetterOpening({
  ceremony,
  replay,
  envelope,
  adornment,
  route,
  children,
}: {
  ceremony: boolean;
  replay: boolean;
  envelope: { title: string; to: string; from: string; postmark: string };
  adornment?: ReactNode;
  route?: ReactNode;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(!ceremony);
  const [brief, setBrief] = useState(false);

  if (!open) {
    return (
      <div className="lb-skin min-h-screen" data-testid="mail-opening">
        <canvas className="lb-fx" aria-hidden="true" />
        {route ? (
          <div className="relative z-40 mx-auto max-w-2xl px-4 pt-4">{route}</div>
        ) : null}
        <LetterCeremony
          title={envelope.title}
          to={envelope.to}
          from={envelope.from}
          postmark={envelope.postmark}
          adornment={adornment}
          brief={brief}
          onMusic={() => {}}
          onOpen={() => setOpen(true)}
        />
      </div>
    );
  }

  if (!replay) return children;

  return (
    <div className="bg-[#f5efe3] text-[#2f241b]">
      {children}
      <div className="mx-auto max-w-2xl px-6 pb-12">
        <button
          type="button"
          className="text-sm text-[#8a6a45] underline"
          data-testid="replay-opening"
          onClick={() => {
            setBrief(true);
            setOpen(false);
          }}
        >
          再看一次开封
        </button>
      </div>
    </div>
  );
}
