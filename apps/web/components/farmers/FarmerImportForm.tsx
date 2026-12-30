"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ApiError, apiFetch } from "@/lib/api-client";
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
      const response = await apiFetch<FarmerImportResponse>("/api/farmers/import", {
        method: "POST",
        body: JSON.stringify({ orgId, csv }),
      });
      setResult(response);
      setFile(null);
      if (fileInput.current !== null) {
        fileInput.current.value = "";
      }
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not import the CSV file.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-3">
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          onChange={handleFileChange}
          className="block text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-emerald-900 hover:file:bg-emerald-100"
        />
        <button
          type="submit"
          disabled={isSubmitting || file === null}
          className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? "Importing..." : "Import CSV"}
        </button>
      </form>
      {error !== null ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          {error}
        </div>
      ) : null}
      {result !== null ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
          <p className="font-medium">Imported {result.importedCount} farmers.</p>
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
