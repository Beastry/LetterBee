"use client";
import type { ReactNode } from "react";
import "../ui/letter-kit.css";
import type { RichDocument } from "./model";
import { LetterExperience } from "../ui/LetterExperience";
import { RichPaper } from "./RichPaper";
import type { LetterView } from "../types";
export function RichReader({
  document,
  preview = false,
  initiallyOpen = false,
  briefReplay = false,
  adornment,
}: {
  document: RichDocument;
  preview?: boolean;
  initiallyOpen?: boolean;
  briefReplay?: boolean;
  adornment?: ReactNode;
}) {
  const view: LetterView = {
    slug: "mail",
    title: document.title,
    timezone: "Asia/Shanghai",
    envelope: {
      to: document.to,
      from: document.from,
      postmark: document.postmark,
    },
    bgm: {
      mode: document.music.order === "shuffle" ? "shuffle" : "sequence",
      crossfadeMs: document.music.xf * 1000,
      tracks: [],
    },
    blocks: [],
  };
  return (
    <LetterExperience
      view={view}
      preview={preview}
      initiallyOpen={initiallyOpen}
      briefReplay={briefReplay}
      music={document.music}
      style={document.style}
      lockedUntil={document.lockedUntil}
      adornment={adornment}
      reading={(duck) => <RichPaper doc={document} duck={duck} />}
    />
  );
}
