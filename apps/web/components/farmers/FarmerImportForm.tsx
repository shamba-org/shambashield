"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { importFarmersAction } from "@/lib/actions";
import type { FarmerImportResponse } from "@/lib/api-types";

export function FarmerImportForm({
  orgId,
  sampleCsv,
}: {
  orgId: string;
  sampleCsv: string;
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [csvText, setCsvText] = useState(sampleCsv);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FarmerImportResponse | null>(null);
  const isSample = csvText.trim() === sampleCsv.trim();

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (file === null) {
      return;
    }
    setCsvText(await file.text());
    setFileName(file.name);
    setError(null);
    setResult(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (csvText.trim().length === 0) {
      setError("Choose a CSV file first.");
      return;
    }
    setIsSubmitting(true);
    setError(null);
    setResult(null);
    try {
      const result = await importFarmersAction(orgId, csvText);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setResult(result.data);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not import the CSV file.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="nb-stamp nb-stamp-wrap bg-paper-light">
            {fileName === null
              ? "Demo file loaded: farmers.csv (5 fake farmers)"
              : `Custom file loaded: ${fileName}`}
          </span>
          <button type="submit" disabled={isSubmitting} className="nb-button">
            {isSubmitting
              ? "Importing..."
              : isSample
                ? "Import demo farmers"
                : "Import farmers from CSV"}
          </button>
        </div>

        <details className="text-xs">
          <summary className="cursor-pointer font-semibold text-blue">
            Use a different CSV
          </summary>
          <div className="mt-3 space-y-3">
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="block w-full max-w-md border-2 border-ink bg-paper-light p-1 text-xs file:mr-3 file:border-2 file:border-ink file:bg-yellow file:px-3 file:py-1 file:font-bold file:text-ink"
            />
            <textarea
              value={csvText}
              onChange={(event) => {
                setCsvText(event.target.value);
                setFileName(null);
                setResult(null);
              }}
              rows={4}
              aria-label="CSV text"
              className="nb-input font-mono text-[11px]"
            />
            <p className="text-muted">
              Columns: external_ref, full_name, phone, lat, lon, payout_address,
              payout_provider, consent_version, consent_language, consent_method,
              consent_captured_at. Fake data only.
            </p>
          </div>
        </details>
      </form>

      {error !== null ? (
        <div className="nb-alert nb-alert-danger" role="alert">
          {error}
        </div>
      ) : null}

      {result !== null ? (
        <div className="nb-alert nb-alert-success">
          <p className="font-bold">Imported {result.importedCount} farmers.</p>
          {result.warnings.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
              {result.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
          <Link href="/batches" className="nb-button nb-button-sm mt-3">
            Create a batch
          </Link>
        </div>
      ) : null}
    </div>
  );
}
