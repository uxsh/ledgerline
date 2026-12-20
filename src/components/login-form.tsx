"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Activity, ArrowRight, LockKeyhole, Mail } from "lucide-react";
import { apiRequest } from "@/lib/client-api";
import type { SessionUser } from "@/lib/ui-types";

interface LoginResponse {
  user: SessionUser;
}

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function completeLogin(request: Promise<LoginResponse>) {
    setError(null);
    setSubmitting(true);

    try {
      await request;
      router.replace("/");
      router.refresh();
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "Unable to sign in.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void completeLogin(
      apiRequest<LoginResponse>("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      }),
    );
  }

  function tryDemo(role: "ADMIN" | "MEMBER") {
    void completeLogin(
      apiRequest<LoginResponse>("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      }),
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-12">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9">
        <div className="mb-8">
          <div className="mb-5 inline-flex rounded-xl bg-indigo-600 p-3 text-white">
            <Activity aria-hidden="true" size={22} />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">
            Sign in to Ledgerline
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Review operational signals and keep anomaly response moving.
          </p>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700">
              Email
            </span>
            <span className="relative block">
              <Mail
                aria-hidden="true"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                size={17}
              />
              <input
                autoComplete="email"
                className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3 text-sm text-slate-950 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
            </span>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700">
              Password
            </span>
            <span className="relative block">
              <LockKeyhole
                aria-hidden="true"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                size={17}
              />
              <input
                autoComplete="current-password"
                className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3 text-sm text-slate-950 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </span>
          </label>

          {error ? (
            <p
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <button
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={submitting}
            type="submit"
          >
            {submitting ? "Signing in..." : "Sign in"}
            {!submitting ? <ArrowRight aria-hidden="true" size={16} /> : null}
          </button>
        </form>

        {process.env.NODE_ENV !== "production" ? (
          <div className="mt-7 border-t border-slate-200 pt-6">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Demo access
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                className="h-10 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                disabled={submitting}
                onClick={() => tryDemo("ADMIN")}
                type="button"
              >
                Try as Demo Admin
              </button>
              <button
                className="h-10 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                disabled={submitting}
                onClick={() => tryDemo("MEMBER")}
                type="button"
              >
                Try as Demo Member
              </button>
            </div>
          </div>
        ) : null}
      </section>
    </main>
  );
}
