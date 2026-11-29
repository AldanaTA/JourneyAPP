import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { confirmEmail } from "@/auth/authApi";
import { useAuthStore } from "@/auth/authStore";
import { Spinner } from "@/components/ui/spinner";
import { AuthPageHeader, ErrorBox } from "./AuthFormParts";

/** One request per token: the link works once, so a second request (React's double effects) must not be sent. */
const confirming = new Map<string, Promise<string>>();
const confirmOnce = (token: string) => {
  if (!confirming.has(token)) confirming.set(token, confirmEmail(token));
  return confirming.get(token)!;
};

/** Opened from the link in a "confirm your new email" message (/confirm-email?token=...); works signed in or not. */
export default function ConfirmEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const signedIn = useAuthStore((state) => state.user !== null);
  const [state, setState] = useState<{ status: "working" } | { status: "done"; email: string } | { status: "error"; message: string }>(
    token ? { status: "working" } : { status: "error", message: "This link has no token. Open the link from the email again." },
  );

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    confirmOnce(token)
      .then((email) => !cancelled && setState({ status: "done", email }))
      .catch((reason: unknown) => !cancelled && setState({ status: "error", message: reason instanceof Error ? reason.message : "Something went wrong" }));
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="mx-auto max-w-md space-y-5">
      <AuthPageHeader title="Confirm your email" />
      {state.status === "working" && (
        <p className="flex items-center gap-2 text-slate-600" role="status">
          <Spinner className="h-4 w-4" /> Confirming…
        </p>
      )}
      {state.status === "done" && (
        <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-800" role="status">
          <p className="flex items-center gap-2 font-semibold">
            <CheckCircle2 size={18} aria-hidden="true" /> Your email is now {state.email}.
          </p>
          <p className="text-sm">Password reset links will go there from now on.</p>
        </div>
      )}
      {state.status === "error" && <ErrorBox message={state.message} />}
      <Link to={signedIn ? "/account" : "/login"} className="inline-block text-sm font-semibold text-violet-700 underline">
        {signedIn ? "Back to Account settings" : "Sign in"}
      </Link>
    </div>
  );
}
