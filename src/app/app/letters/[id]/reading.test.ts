import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LetterCeremony } from "@/modules/letter-kit/ceremony/Ceremony";
import { blankDocument } from "@/modules/letter-kit/rich/model";
import { RichReader } from "@/modules/letter-kit/rich/RichReader";
import type { LetterView } from "@/modules/letter-kit/types";
import { LetterExperience } from "@/modules/letter-kit/ui/LetterExperience";
import { InTransitLetter } from "./in-transit";
import { PlainLetterOpening } from "./opening";
import { arrivedReading, letterKitOpenProps, mailLetterSurface } from "./reading";

const recipient = {
  viewerId: "recipient",
  senderId: "sender",
  recipientId: "recipient",
} as const;

const sender = {
  viewerId: "sender",
  senderId: "sender",
  recipientId: "recipient",
} as const;

const view: LetterView = {
  slug: "fixture",
  title: "信",
  timezone: "Asia/Shanghai",
  envelope: { to: "收", from: "寄", postmark: "" },
  bgm: { mode: "sequence", crossfadeMs: 800, tracks: [] },
  blocks: [],
};

function experience(props: {
  preview?: boolean;
  initiallyOpen?: boolean;
  briefReplay?: boolean;
}) {
  return renderToStaticMarkup(
    createElement(LetterExperience, {
      view,
      reading: () => createElement("p", { "data-testid": "letter-body" }),
      ...props,
    }),
  );
}

function rich(props: {
  preview?: boolean;
  initiallyOpen?: boolean;
  briefReplay?: boolean;
}) {
  const document = blankDocument("寄");
  document.title = "信";
  document.to = "收";
  document.from = "寄";
  document.postmark = "";
  document.salutation = "";
  document.signoff = "";
  document.paragraphs[0].text = "";
  return renderToStaticMarkup(
    createElement(RichReader, { document, ...props }),
  );
}

describe("arrived letter reading", () => {
  it("plays the ceremony the first time the recipient opens an arrived letter", () => {
    const reading = arrivedReading({ ...recipient, status: "DELIVERED" });
    expect(reading).toEqual({ ceremony: true, replay: false });
    expect(letterKitOpenProps(reading)).toEqual({
      preview: false,
      initiallyOpen: false,
      briefReplay: false,
    });
    expect(mailLetterSurface({ ...recipient, status: "DELIVERED", inTransit: false })).toBe(
      "ceremony",
    );
  });

  it("lets an already opened letter go straight to the paper with an optional replay", () => {
    const reading = arrivedReading({ ...recipient, status: "OPENED" });
    expect(reading).toEqual({ ceremony: false, replay: true });
    expect(letterKitOpenProps(reading)).toEqual({
      preview: false,
      initiallyOpen: true,
      briefReplay: true,
    });
  });

  it("lets the sender read an arrived letter without the recipient opening", () => {
    for (const status of ["DELIVERED", "OPENED", "IN_TRANSIT"] as const) {
      const reading = arrivedReading({ ...sender, status });
      expect(reading).toEqual({ ceremony: false, replay: false });
      expect(letterKitOpenProps(reading).preview).toBe(true);
      expect(letterKitOpenProps(reading).initiallyOpen).toBe(true);
    }
  });

  it("keeps an in-transit letter sealed for the recipient", () => {
    expect(
      mailLetterSurface({ ...recipient, status: "IN_TRANSIT", inTransit: true }),
    ).toBe("transit");
    expect(
      mailLetterSurface({ ...recipient, status: "DELIVERED", inTransit: true }),
    ).toBe("transit");
  });
});

describe("opening presentation", () => {
  it("shows the envelope before the paper on a first open", () => {
    const html = renderToStaticMarkup(
      createElement(
        PlainLetterOpening,
        {
          ceremony: true,
          replay: false,
          envelope: { title: "信", to: "收", from: "寄", postmark: "" },
        },
        createElement("p", { "data-testid": "letter-body" }),
      ),
    );
    expect(html).toContain('data-testid="open-seal"');
    expect(html).toContain("用拆信刀划开火漆");
    expect(html).toContain('data-testid="wax-seal"');
    expect(html).toContain('data-testid="letter-opener"');
    expect(html).toContain('data-testid="envelope-stage"');
    expect(html).not.toContain('data-testid="letter-body"');
    expect(html).toContain("envelope gone");
  });

  it("shows the paper immediately when the ceremony is not required", () => {
    const opened = renderToStaticMarkup(
      createElement(
        PlainLetterOpening,
        {
          ceremony: false,
          replay: true,
          envelope: { title: "信", to: "收", from: "寄", postmark: "" },
        },
        createElement("p", { "data-testid": "letter-body" }),
      ),
    );
    expect(opened).toContain('data-testid="letter-body"');
    expect(opened).toContain('data-testid="replay-opening"');
    expect(opened).toContain("再看一次开封");
    expect(opened).not.toContain('data-testid="open-seal"');
    expect(opened).not.toContain('data-testid="envelope-stage"');

    const fromSender = renderToStaticMarkup(
      createElement(
        PlainLetterOpening,
        {
          ceremony: false,
          replay: false,
          envelope: { title: "信", to: "收", from: "寄", postmark: "" },
        },
        createElement("p", { "data-testid": "letter-body" }),
      ),
    );
    expect(fromSender).toContain('data-testid="letter-body"');
    expect(fromSender).not.toContain('data-testid="replay-opening"');
    expect(fromSender).not.toContain('data-testid="open-seal"');
  });

  it("starts a short replay on the envelope instead of the desk", () => {
    const full = renderToStaticMarkup(
      createElement(LetterCeremony, {
        title: "信",
        to: "收",
        from: "寄",
        postmark: "",
        onOpen() {},
        onMusic() {},
      }),
    );
    const brief = renderToStaticMarkup(
      createElement(LetterCeremony, {
        title: "信",
        to: "收",
        from: "寄",
        postmark: "",
        brief: true,
        onOpen() {},
        onMusic() {},
      }),
    );
    expect(full).toContain("stage show");
    expect(full).toContain("envelope gone");
    expect(brief).not.toContain("stage show");
    expect(brief).not.toContain("envelope gone");
    expect(brief).toContain("用拆信刀划开火漆");
    expect(brief).toContain('data-testid="letter-opener"');
  });

  it("uses the same ceremony-or-paper choice for the rich reader", () => {
    const first = rich({});
    expect(first).toContain('data-testid="open-seal"');
    expect(first).not.toContain('data-testid="letter-open"');

    const again = rich(letterKitOpenProps(arrivedReading({ ...recipient, status: "OPENED" })));
    expect(again).toContain('data-testid="letter-open"');
    expect(again).toContain("再封一次");
    expect(again).not.toContain('data-testid="open-seal"');

    const own = rich(letterKitOpenProps(arrivedReading({ ...sender, status: "DELIVERED" })));
    expect(own).toContain('data-testid="letter-open"');
    expect(own).not.toContain("再封一次");
    expect(own).not.toContain('data-testid="open-seal"');
  });

  it("keeps the sample experience closed until the ceremony finishes", () => {
    const sample = experience({});
    expect(sample).toContain('data-testid="open-seal"');
    expect(sample).not.toContain('data-testid="letter-body"');
    expect(sample).not.toContain('data-testid="letter-open"');
    expect(sample).not.toContain("再封一次");
  });

  it("does not offer an openable envelope while the letter is in transit", () => {
    const html = renderToStaticMarkup(
      createElement(InTransitLetter, {
        senderName: "寄信人",
        eta: "正在计算",
      }),
    );
    expect(html).toContain("这封信还在运输中");
    expect(html).toContain("到达之前不能拆阅");
    expect(html).toContain('data-testid="in-transit-letter"');
    expect(html).not.toContain('data-testid="open-seal"');
    expect(html).not.toContain('data-testid="envelope-stage"');
    expect(html).not.toContain('data-testid="letter-body"');
    expect(html).not.toContain('data-testid="letter-open"');
  });
});
