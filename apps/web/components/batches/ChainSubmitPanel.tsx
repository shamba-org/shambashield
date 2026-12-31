"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import type { ActionResult, ConfirmResult, PrepareResult } from "@/lib/actions";
import { signWithFreighter } from "@/lib/freighter";
import { networkDetails } from "@/lib/stellar-network";

type PanelStep = "idle" | "preparing" | "ready" | "signing" | "confirming" | "done";

interface ChainSubmitPanelProps {
  title: string;
  description: string;
  network: string;
  defaultSource: string;
  sourceHint: string;
  prepareLabel: string;
  children?: ReactNode;
  prepare: (source: string) => Promise<ActionResult<PrepareResult>>;
  confirm: (signedXdr: string) => Promise<ActionResult<ConfirmResult>>;
}

export function ChainSubmitPanel({
  title,
  description,
  network,
  defaultSource,
  sourceHint,
  prepareLabel,
  children,
  prepare,
  confirm,
}: ChainSubmitPanelProps) {
  const router = useRouter();
  const [source, setSource] = useState(defaultSource);
  const [step, setStep] = useState<PanelStep>("idle");
  const [unsignedXdr, setUnsignedXdr] = useState("");
  const [pastedXdr, setPastedXdr] = useState("");
  const [txHash, setTxHash] = useState("");
  const [error, setError] = useState<string | null>(null);

  const busy = step === "preparing" || step === "signing" || step === "confirming";

  async function handlePrepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStep("preparing");
    setError(null);
    const result = await prepare(source.trim());
    if (!result.ok) {
      setError(result.error);
      setStep("idle");
      return;
    }
    setUnsignedXdr(result.data.unsignedXdr);
    setStep("ready");
  }

  async function submitSigned(signedXdr: string) {
    setStep("confirming");
    setError(null);
    const result = await confirm(signedXdr);
    if (!result.ok) {
      setError(result.error);
      setStep("ready");
      return;
    }
    setTxHash(result.data.txHash);
    setStep("done");
    router.refresh();
  }

  async function handleFreighterSign() {
    setStep("signing");
    setError(null);
    const details = networkDetails(network);
    const signed = await signWithFreighter(unsignedXdr, details.passphrase, details.freighterNetwork);
    if (!signed.ok) {
      setError(signed.detail);
      setStep("ready");
      return;
    }
    await submitSigned(signed.signedXdr);
  }

  async function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pastedXdr.trim().length === 0) {
      setError("Paste the signed envelope first.");
      return;
    }
    await submitSigned(pastedXdr.trim());
  }

  function reset() {
    setStep("idle");
    setUnsignedXdr("");
    setPastedXdr("");
    setTxHash("");
    setError(null);
  }

  return (
    <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-slate-600">{description}</p>

      {step === "done" ? (
        <div className="mt-4 space-y-3">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
            <p className="font-medium">Submitted to {network}.</p>
            <p className="mt-1 break-all font-mono text-xs">{txHash}</p>
          </div>
          <button
            type="button"
            onClick={reset}
            className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50"
          >
            Start over
          </button>
        </div>
      ) : (
        <form onSubmit={handlePrepare} className="mt-4 space-y-4">
          {children}
          <label className="block text-sm">
            <span className="font-medium">Signing wallet</span>
            <input
              required
              value={source}
              onChange={(event) => setSource(event.target.value)}
              disabled={busy || step === "ready"}
              placeholder="G..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs disabled:opacity-60"
            />
            <span className="mt-1 block text-xs text-slate-500">{sourceHint}</span>
          </label>
          {step === "idle" || step === "preparing" ? (
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {step === "preparing" ? "Preparing..." : prepareLabel}
            </button>
          ) : null}
        </form>
      )}

      {step !== "idle" && step !== "preparing" && step !== "done" ? (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          <details className="text-xs">
            <summary className="cursor-pointer text-emerald-800">
              Review the unsigned envelope
            </summary>
            <p className="mt-2 break-all rounded-lg bg-slate-50 p-2 font-mono text-[11px] text-slate-600">
              {unsignedXdr}
            </p>
          </details>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleFreighterSign}
              disabled={busy}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {step === "signing" || step === "confirming"
                ? "Working..."
                : "Sign in Freighter and submit"}
            </button>
            <button
              type="button"
              onClick={reset}
              disabled={busy}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label className="block text-sm">
              <span className="font-medium">Or paste a signed envelope from any wallet</span>
              <textarea
                value={pastedXdr}
                onChange={(event) => setPastedXdr(event.target.value)}
                disabled={busy}
                rows={3}
                placeholder="Signed transaction XDR"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs disabled:opacity-60"
              />
            </label>
            <button
              type="submit"
              disabled={busy || pastedXdr.trim().length === 0}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {step === "confirming" ? "Submitting..." : "Submit pasted envelope"}
            </button>
          </form>
        </div>
      ) : null}

      {error !== null ? (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          {error}
        </div>
      ) : null}
    </section>
  );
}
