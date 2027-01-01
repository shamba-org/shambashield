"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { loginAction } from "@/lib/actions";

export function SignInForm({ defaultEmail = "" }: { defaultEmail?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(defaultEmail);
  const [code, setCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    const result = await loginAction(email, code);
    setIsSubmitting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.push("/batches");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <label className="block">
        <span className="nb-label">Work email</span>
        <input
          required
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="nb-input mt-2"
        />
      </label>
      <label className="block">
        <span className="nb-label">Invite code</span>
        <input
          required
          autoComplete="one-time-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="Ask your operations contact for a code"
          className="nb-input mt-2 font-mono tracking-widest"
        />
      </label>
      {error !== null ? (
        <div className="nb-alert nb-alert-danger" role="alert">
          {error}
        </div>
      ) : null}
      <button type="submit" disabled={isSubmitting} className="nb-button w-full">
        {isSubmitting ? "Signing in..." : "Sign in"}
      </button>
    </form>
  );
}
