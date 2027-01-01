interface RainGaugeProps {
  thresholdMmX100: number;
  observedMmX100: number | null;
}

export function RainGauge({ thresholdMmX100, observedMmX100 }: RainGaugeProps) {
  const scaleMax = Math.max(thresholdMmX100, observedMmX100 ?? 0, 1) * 1.25;
  const observedPct =
    observedMmX100 === null ? 0 : Math.min(100, (observedMmX100 / scaleMax) * 100);
  const thresholdPct = Math.min(96, Math.max(4, (thresholdMmX100 / scaleMax) * 100));
  const below = observedMmX100 !== null && observedMmX100 < thresholdMmX100;

  return (
    <div className="nb-panel-flat p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-muted">Observed rain</p>
          <p className="mt-1 font-display text-4xl leading-none">
            {observedMmX100 === null ? "None yet" : `${(observedMmX100 / 100).toFixed(2)} mm`}
          </p>
        </div>
        <div className="text-right">
          <p className="font-mono text-xs text-muted">Payout line</p>
          <p className="mt-1 font-mono text-sm font-semibold">
            {(thresholdMmX100 / 100).toFixed(2)} mm
          </p>
        </div>
      </div>
      <div className="relative mt-6 h-10 border-[3px] border-ink bg-paper">
        {observedMmX100 !== null ? (
          <div
            className={`h-full ${below ? "bg-blue" : "bg-green"}`}
            style={{ width: `${observedPct}%` }}
          />
        ) : null}
        <div
          className="absolute inset-y-[-6px] w-[3px] bg-ink"
          style={{ left: `${thresholdPct}%` }}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className={`inline-block h-2.5 w-4 ${below ? "bg-blue" : "bg-green"}`} />
          observed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-[3px] bg-ink" />
          payout line
        </span>
      </div>
      <p className="mt-3 text-xs text-muted">
        {observedMmX100 === null
          ? "No oracle observation has been proposed yet."
          : below
            ? "Rain is below the payout line. The batch triggers."
            : "Rain is above the payout line. The batch expires."}
      </p>
    </div>
  );
}
