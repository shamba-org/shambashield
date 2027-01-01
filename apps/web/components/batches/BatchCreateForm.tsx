"use client";

import Link from "next/link";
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
  "Evaluation date must be after season end, and season end after season start.";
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
  const [seasonStart, setSeasonStart] = useState(() => defaultDate(30));
  const [seasonEnd, setSeasonEnd] = useState(() => defaultDate(150));
  const [evaluationAt, setEvaluationAt] = useState(() => defaultDate(165));
  const [thresholdMm, setThresholdMm] = useState("80");
  const [payoutUsdc, setPayoutUsdc] = useState("10");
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
        timezone: "Africa/Nairobi",
        seasonStart: `${seasonStart}T00:00:00Z`,
        seasonEnd: `${seasonEnd}T23:59:59Z`,
        evaluationAt: `${evaluationAt}T23:59:59Z`,
        thresholdMmX100,
        payoutAmountStroops: parseUsdcToStroops(payoutUsdc).toString(),
        premiumStroops: "0",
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
        <p>No farmers in this cooperative yet.</p>
        <Link href="/farmers" className="nb-button nb-button-sm mt-3">
          Import demo farmers
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                {cell} ({activeFarmers.filter((farmer) => farmer.gridCellId === cell).length})
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="nb-label">Rainfall trigger (mm)</span>
          <input
            required
            inputMode="decimal"
            value={thresholdMm}
            onChange={(event) => setThresholdMm(event.target.value)}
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
      </div>

      <p className="border-l-4 border-ink pl-3 text-sm font-semibold">
        {eligibleCount} farmers · pays if rain is below {thresholdMm || "?"} mm · total{" "}
        {previewLiability}
      </p>

      {error !== null ? (
        <div className="nb-alert nb-alert-danger" role="alert">
          {error}
        </div>
      ) : null}

      <button type="submit" disabled={isSubmitting || eligibleCount === 0} className="nb-button">
        {isSubmitting ? "Creating..." : "Create draft batch"}
      </button>
    </form>
  );
}
