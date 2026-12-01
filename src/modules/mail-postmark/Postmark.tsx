import type { ArrivedPostmarkMark } from "./postmark";

export function ArrivedPostmark({
  mark,
  className,
}: {
  mark: ArrivedPostmarkMark;
  className?: string;
}) {
  const lines = [
    mark.origin ? `寄 ${mark.origin}` : null,
    mark.destination ? `收 ${mark.destination}` : null,
    mark.sentOn ? `寄出 ${mark.sentOn}` : null,
    mark.deliveredOn ? `到达 ${mark.deliveredOn}` : null,
  ].filter((line): line is string => Boolean(line));
  const visible = lines.length ? lines : ["已送达"];

  return (
    <aside
      data-testid="arrived-postmark"
      aria-label={mark.summary}
      className={["pointer-events-none select-none", className]
        .filter(Boolean)
        .join(" ")}
    >
      <div
        aria-hidden="true"
        className="flex h-40 w-40 motion-safe:-rotate-6 flex-col items-center justify-center rounded-full border-2 border-[#8d2f2f] bg-[#fff6ea] px-3 text-center text-[#8d2f2f] shadow-[inset_0_0_0_5px_#fff6ea,inset_0_0_0_7px_#8d2f2f,0_10px_24px_rgba(90,40,30,0.18)]"
        style={{ fontFamily: "var(--serif, Georgia, serif)" }}
      >
        <p className="text-[10px] tracking-[0.35em]">邮戳</p>
        {visible.map((line) => (
          <p key={line} className="max-w-[8.5rem] text-[13px] leading-5">
            {line}
          </p>
        ))}
      </div>
    </aside>
  );
}
