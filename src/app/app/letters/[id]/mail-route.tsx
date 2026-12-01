import {
  describeLetterRoute,
  type LetterRouteInput,
  type RouteStop,
} from "@/lib/mail-route";

function Stop({
  title,
  stop,
  cityTestId,
  officeTestId,
}: {
  title: string;
  stop: RouteStop;
  cityTestId: string;
  officeTestId: string;
}) {
  return (
    <div className="min-w-0 flex-1">
      <p className="text-xs tracking-[0.16em] text-[#8a6a45]">{title}</p>
      <p className="mt-1 break-words text-lg font-semibold" data-testid={cityTestId}>
        {stop.cityLabel}
      </p>
      <p className="mt-1 break-words text-sm text-[#6f5a43]" data-testid={officeTestId}>
        {stop.officeLabel}
      </p>
    </div>
  );
}

function Schematic({
  complete,
  statusLabel,
}: {
  complete: boolean;
  statusLabel: string;
}) {
  const stroke = complete ? "#6b4f32" : "#c4a574";
  return (
    <svg
      viewBox="0 0 168 56"
      className="h-14 w-full max-w-[9.5rem] shrink-0"
      aria-hidden="true"
    >
      <line
        x1="14"
        y1="18"
        x2="154"
        y2="18"
        stroke={stroke}
        strokeWidth="2"
        strokeDasharray={complete ? undefined : "5 5"}
      />
      <circle cx="14" cy="18" r="6" fill="#8a6a45" />
      <circle
        cx="154"
        cy="18"
        r="6"
        fill={complete ? "#8a6a45" : "#fffaf0"}
        stroke="#8a6a45"
        strokeWidth="2"
      />
      <text x="84" y="46" textAnchor="middle" fill="#6f5a43" fontSize="12">
        {statusLabel}
      </text>
    </svg>
  );
}

export function MailRoute({
  letter,
  className = "",
}: {
  letter: LetterRouteInput;
  className?: string;
}) {
  const route = describeLetterRoute(letter);
  return (
    <section
      aria-label="邮路"
      data-testid="mail-route"
      data-route-status={route.status}
      data-route-progress={route.progress}
      data-route-fallback={route.sameCityFallback ? "same-city" : "none"}
      data-route-plotted={route.plotted ? "yes" : "no"}
      className={`rounded-3xl border border-[#d7c3a4] bg-[#fffaf0] p-5 text-[#2f241b] ${className}`}
    >
      <p className="text-sm tracking-[0.22em] text-[#8a6a45]">邮路</p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Stop
          title="寄件邮局"
          stop={route.origin}
          cityTestId="mail-route-origin-city"
          officeTestId="mail-route-origin-office"
        />
        <Schematic complete={route.pathComplete} statusLabel={route.statusLabel} />
        <Stop
          title="收件邮局"
          stop={route.destination}
          cityTestId="mail-route-destination-city"
          officeTestId="mail-route-destination-office"
        />
      </div>
      <p className="mt-4 text-sm text-[#6f5a43]" data-testid="mail-route-status">
        状态：{route.statusLabel}
      </p>
      {route.etaLine ? (
        <p className="mt-2 text-sm text-[#6f5a43]" data-testid="mail-route-eta">
          {route.etaLine}
        </p>
      ) : null}
      {route.arrivedLine ? (
        <p className="mt-2 text-sm text-[#6f5a43]" data-testid="mail-route-arrived">
          {route.arrivedLine}
        </p>
      ) : null}
      {route.note ? (
        <p className="mt-2 text-sm leading-7 text-[#6f5a43]" data-testid="mail-route-note">
          {route.note}
        </p>
      ) : null}
    </section>
  );
}
