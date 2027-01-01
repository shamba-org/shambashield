"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { importFarmersAction } from "@/lib/actions";
import type { FarmerImportResponse } from "@/lib/api-types";

export function FarmerImportForm({ orgId }: { orgId: string }) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FarmerImportResponse | null>(null);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] ?? null);
    setError(null);
    setResult(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (file === null) {
      setError("Choose a CSV file first.");
      return;
    }
    setIsSubmitting(true);
    setError(null);
    setResult(null);
    try {
      const csv = await file.text();
      const result = await importFarmersAction(orgId, csv);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setResult(result.data);
      setFile(null);
      if (fileInput.current !== null) {
        fileInput.current.value = "";
      }
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not import the CSV file.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-3">
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          onChange={handleFileChange}
          className="block w-full max-w-md border-[3px] border-ink bg-paper-light p-1 text-sm file:mr-3 file:border-2 file:border-ink file:bg-yellow file:px-3 file:py-1.5 file:font-bold file:text-ink hover:file:bg-paper sm:w-auto"
        />
        <button
          type="submit"
          disabled={isSubmitting || file === null}
          className="nb-button"
        >
          {isSubmitting ? "Importing..." : "Import CSV"}
        </button>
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
        </div>
      ) : null}
    </div>
  );
}
