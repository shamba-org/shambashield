"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  formatUsdcFromStroops,
  parseMmToMmX100,
  parseUsdcToStroops,
} from "@shambashield/shared";
import { createBatchAction } from "@/lib/actions";
import type { FarmerRow } from "@/lib/api-types";

const DATE_ORDER_ERROR =
  "Evaluation date must be after the season end date, and season end must be after season start.";
const THRESHOLD_ERROR =
  "Rainfall threshold must be more than 0 mm, with up to 2 decimal places.";

function defaultDate(daysFromNow: number): string {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + daysFromNow);
  return date.toISOString().slice(0, 10);
}

export function BatchCreateForm({
  orgId,
  gridCells,
  farmers,
}: {
  orgId: string;
  gridCells: string[];
  farmers: FarmerRow[];
}) {
  const router = useRouter();
  const [seasonName, setSeasonName] = useState("2027 Long Rains Demo");
  const [gridCellId, setGridCellId] = useState(gridCells[0] ?? "");
  const [timezone, setTimezone] = useState("Africa/Nairobi");
  const [seasonStart, setSeasonStart] = useState(() => defaultDate(30));
  const [seasonEnd, setSeasonEnd] = useState(() => defaultDate(150));
  const [evaluationAt, setEvaluationAt] = useState(() => defaultDate(165));
  const [thresholdMm, setThresholdMm] = useState("80");
  const [payoutUsdc, setPayoutUsdc] = useState("10");
  const [premiumUsdc, setPremiumUsdc] = useState("0");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeFarmers = farmers.filter((farmer) => farmer.status === "active");
  const eligibleCount = activeFarmers.filter(
    (farmer) => farmer.gridCellId === gridCellId,
  ).length;

  let previewLiability = "Not ready";
  try {
    if (eligibleCount > 0) {
      const stroops = parseUsdcToStroops(payoutUsdc) * BigInt(eligibleCount);
      previewLiability = `${formatUsdcFromStroops(stroops)} USDC`;
    }
  } catch {
    previewLiability = "Enter a valid USDC amount";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      if (gridCellId.length === 0) {
        throw new RangeError("Import farmers first so a grid cell is available.");
      }
      if (!(seasonStart < seasonEnd && seasonEnd < evaluationAt)) {
        throw new RangeError(DATE_ORDER_ERROR);
      }
      let thresholdMmX100: number;
      try {
        thresholdMmX100 = parseMmToMmX100(thresholdMm);
      } catch {
        throw new RangeError(THRESHOLD_ERROR);
      }
      if (thresholdMmX100 <= 0) {
        throw new RangeError(THRESHOLD_ERROR);
      }
      const payload = {
        orgId,
        seasonName: seasonName.trim(),
        gridCellId,
        timezone: timezone.trim(),
        seasonStart: `${seasonStart}T00:00:00Z`,
        seasonEnd: `${seasonEnd}T23:59:59Z`,
        evaluationAt: `${evaluationAt}T23:59:59Z`,
        thresholdMmX100,
        payoutAmountStroops: parseUsdcToStroops(payoutUsdc).toString(),
        premiumStroops: parseUsdcToStroops(premiumUsdc.trim() === "" ? "0" : premiumUsdc).toString(),
      };
      const result = await createBatchAction(payload);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(`/batches/${result.data.batch.id}`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the batch.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (gridCells.length === 0) {
    return (
      <div className="nb-alert nb-alert-warning">
        No active farmers are in this cooperative yet. Import the sample CSV on the Farmers
        screen, then come back to create a batch.
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="nb-label">Season name</span>
          <input
            required
            value={seasonName}
            onChange={(event) => setSeasonName(event.target.value)}
            className="nb-input mt-2"
          />
        </label>
        <label className="block">
          <span className="nb-label">Grid cell</span>
          <select
            value={gridCellId}
            onChange={(event) => setGridCellId(event.target.value)}
            className="nb-input mt-2"
          >
            {gridCells.map((cell) => (
              <option key={cell} value={cell}>
                {cell} ({activeFarmers.filter((farmer) => farmer.gridCellId === cell).length} farmers)
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="nb-label">Timezone</span>
          <input
            required
            value={timezone}
            onChange={(event) => setTimezone(event.target.value)}
            className="nb-input mt-2"
          />
        </label>
        <label className="block">
          <span className="nb-label">Rainfall threshold (mm)</span>
          <input
            required
            inputMode="decimal"
            value={thresholdMm}
            onChange={(event) => setThresholdMm(event.target.value)}
            className="nb-input mt-2"
          />
        </label>
        <label className="block">
          <span className="nb-label">Season start (UTC)</span>
          <input
            required
            type="date"
            value={seasonStart}
            onChange={(event) => setSeasonStart(event.target.value)}
            className="nb-input mt-2"
          />
        </label>
        <label className="block">
          <span className="nb-label">Season end (UTC)</span>
          <input
            required
            type="date"
            value={seasonEnd}
            onChange={(event) => setSeasonEnd(event.target.value)}
            className="nb-input mt-2"
          />
        </label>
        <label className="block">
          <span className="nb-label">Evaluation date (UTC)</span>
          <input
            required
            type="date"
            value={evaluationAt}
            onChange={(event) => setEvaluationAt(event.target.value)}
            className="nb-input mt-2"
          />
        </label>
        <label className="block">
          <span className="nb-label">Payout per farmer (USDC)</span>
          <input
            required
            inputMode="decimal"
            value={payoutUsdc}
            onChange={(event) => setPayoutUsdc(event.target.value)}
            className="nb-input mt-2"
          />
        </label>
        <label className="block">
          <span className="nb-label">Premium (USDC, optional)</span>
          <input
            inputMode="decimal"
            value={premiumUsdc}
            onChange={(event) => setPremiumUsdc(event.target.value)}
            className="nb-input mt-2"
          />
        </label>
      </div>

      <div className="nb-panel-flat bg-yellow p-4 text-sm">
        <p className="font-bold">Preview before you create</p>
        <dl className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="font-mono text-xs">Trigger rule</dt>
            <dd className="mt-1 font-semibold">Rainfall is strictly below {thresholdMm || "?"} mm</dd>
          </div>
          <div>
            <dt className="font-mono text-xs">Enrolled farmers</dt>
            <dd className="mt-1 font-semibold">{eligibleCount} active farmers in this grid cell</dd>
          </div>
          <div>
            <dt className="font-mono text-xs">Total liability</dt>
            <dd className="mt-1 font-semibold">{previewLiability}</dd>
          </div>
          <div>
            <dt className="font-mono text-xs">Chain status</dt>
            <dd className="mt-1 font-semibold">Local draft only. Not submitted to Testnet.</dd>
          </div>
        </dl>
      </div>

      {error !== null ? (
        <div className="nb-alert nb-alert-danger" role="alert">
          {error}
        </div>
      ) : null}

      <button type="submit" disabled={isSubmitting || eligibleCount === 0} className="nb-button">
        {isSubmitting ? "Creating local draft..." : "Create batch and build Merkle preview"}
      </button>
    </form>
  );
}
