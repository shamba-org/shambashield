import { redirect } from "next/navigation";
import { SignInForm } from "@/components/auth/SignInForm";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function SignInPage() {
  const session = await getSession();
  if (session !== null) {
    redirect("/batches");
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div>
        <p className="text-sm font-medium text-emerald-800">ShambaShield</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Sign in to the cooperative workspace
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Invite-only. Enter your work email and the single-use code from your operations
          contact. Each code works once and expires after 24 hours.
        </p>
      </div>
      <div className="mt-6 rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
        <SignInForm />
      </div>
      <p className="mt-4 text-xs text-slate-500">
        Sessions last 12 hours on this device. Public transparency pages need no sign-in.
      </p>
    </div>
  );
}
