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
    <section className="nb-panel p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="font-display text-2xl leading-none">{title}</h2>
        <span className="nb-stamp bg-blue text-paper-light">{network}</span>
      </div>
      <p className="mt-2 text-sm text-muted">{description}</p>

      {step === "done" ? (
        <div className="mt-5 space-y-4">
          <div className="nb-alert nb-alert-success">
            <p className="font-bold">Submitted to {network}.</p>
            <p className="mt-1 break-all font-mono text-xs">{txHash}</p>
          </div>
          <button type="button" onClick={reset} className="nb-button nb-button-light nb-button-sm">
            Start over
          </button>
        </div>
      ) : (
        <form onSubmit={handlePrepare} className="mt-5 space-y-4">
          {children}
          <label className="block">
            <span className="nb-label">Signing wallet</span>
            <input
              required
              value={source}
              onChange={(event) => setSource(event.target.value)}
              disabled={busy || step === "ready"}
              placeholder="G..."
              className="nb-input mt-2 font-mono text-xs"
            />
            <span className="mt-2 block text-xs text-muted">{sourceHint}</span>
          </label>
          {step === "idle" || step === "preparing" ? (
            <button type="submit" disabled={busy} className="nb-button">
              {step === "preparing" ? "Preparing..." : prepareLabel}
            </button>
          ) : null}
        </form>
      )}

      {step !== "idle" && step !== "preparing" && step !== "done" ? (
        <div className="mt-5 space-y-4 border-t-2 border-ink pt-5">
          <details className="text-xs">
            <summary className="cursor-pointer font-mono font-semibold text-blue underline decoration-2 underline-offset-2">
              Review the unsigned envelope
            </summary>
            <p className="mt-2 break-all whitespace-pre-wrap border-2 border-ink bg-paper p-3 font-mono text-[11px] text-muted">
              {unsignedXdr}
            </p>
          </details>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={handleFreighterSign} disabled={busy} className="nb-button">
              {step === "signing" || step === "confirming"
                ? "Working..."
                : "Sign in Freighter and submit"}
            </button>
            <button
              type="button"
              onClick={reset}
              disabled={busy}
              className="nb-button nb-button-light"
            >
              Cancel
            </button>
          </div>
          <form onSubmit={handleManualSubmit} className="space-y-3">
            <label className="block">
              <span className="nb-label">Or paste a signed envelope from any wallet</span>
              <textarea
                value={pastedXdr}
                onChange={(event) => setPastedXdr(event.target.value)}
                disabled={busy}
                rows={3}
                placeholder="Signed transaction XDR"
                className="nb-input mt-2 font-mono text-xs"
              />
            </label>
            <button
              type="submit"
              disabled={busy || pastedXdr.trim().length === 0}
              className="nb-button nb-button-light"
            >
              {step === "confirming" ? "Submitting..." : "Submit pasted envelope"}
            </button>
          </form>
        </div>
      ) : null}

      {error !== null ? (
        <div className="nb-alert nb-alert-danger mt-5" role="alert">
          {error}
        </div>
      ) : null}
    </section>
  );
}
