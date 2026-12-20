"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ClipboardList,
  Database,
  FileClock,
  LayoutDashboard,
  LogOut,
} from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest } from "@/lib/client-api";
import type { SessionUser } from "@/lib/ui-types";
import { RoleBadge } from "./badges";
import { ErrorState, Skeleton } from "./feedback";

interface SessionContextValue {
  user: SessionUser | null;
  ready: boolean;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const session = useContext(SessionContext);

  if (!session) {
    throw new Error("useSession must be used inside the dashboard layout.");
  }

  return session;
}

const navigation = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/datasets", label: "Datasets", icon: Database },
  { href: "/tickets", label: "Tickets", icon: ClipboardList },
  { href: "/audit-logs", label: "Audit logs", icon: FileClock },
];

function isSessionUser(value: unknown): value is { user: SessionUser } {
  if (typeof value !== "object" || value === null || !("user" in value)) {
    return false;
  }

  const user = value.user;

  return (
    typeof user === "object" &&
    user !== null &&
    "id" in user &&
    typeof user.id === "string" &&
    "email" in user &&
    typeof user.email === "string" &&
    "name" in user &&
    typeof user.name === "string" &&
    "role" in user &&
    (user.role === "ADMIN" || user.role === "MEMBER")
  );
}

function pageTitle(pathname: string): string {
  if (pathname.startsWith("/datasets")) return "Datasets";
  if (pathname.startsWith("/tickets")) return "Ticket triage";
  if (pathname.startsWith("/audit-logs")) return "Audit logs";
  return "Operational overview";
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadSession = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await apiRequest<unknown>("/api/auth/me", { signal });

      if (!isSessionUser(response)) {
        throw new Error("The session response is invalid.");
      }

      setUser(response.user);
    } catch (requestError) {
      if (requestError instanceof DOMException && requestError.name === "AbortError") {
        return;
      }

      const message =
        requestError instanceof Error
          ? requestError.message
          : "Unable to load your session.";

      if (message === "Authentication required." || message.includes("invalid or expired")) {
        router.replace("/login");
        return;
      }

      setError(message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => loadSession(controller.signal));
    return () => controller.abort();
  }, [loadSession]);

  async function handleLogout() {
    setLoggingOut(true);

    try {
      await apiRequest<{ success: boolean }>("/api/auth/logout", {
        method: "POST",
      });
      router.replace("/login");
    } catch (logoutError) {
      setError(
        logoutError instanceof Error
          ? logoutError.message
          : "Unable to end your session.",
      );
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <SessionContext.Provider value={{ user, ready: !loading && user !== null }}>
      <div className="relative min-h-screen">
        <div
          aria-hidden={user === null}
          className={`${user === null ? "invisible" : "visible"} min-h-screen bg-slate-50 md:grid md:grid-cols-[248px_minmax(0,1fr)]`}
        >
          <aside className="border-b border-slate-200 bg-white md:flex md:min-h-screen md:flex-col md:border-b-0 md:border-r">
            <Link
              className="flex h-16 items-center gap-2.5 px-5 text-slate-950"
              href="/"
            >
              <span className="rounded-lg bg-indigo-600 p-2 text-white">
                <Activity aria-hidden="true" size={18} />
              </span>
              <span className="text-base font-bold tracking-tight">OpsPulse AI</span>
            </Link>
            <nav
              aria-label="Main navigation"
              className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:gap-1.5 md:px-3 md:py-5"
            >
              {navigation.map(({ href, label, icon: Icon }) => {
                const active =
                  pathname === href ||
                  (href !== "/" && pathname.startsWith(`${href}/`));

                return (
                  <Link
                    aria-current={active ? "page" : undefined}
                    className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? "bg-indigo-50 text-indigo-700"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
                    }`}
                    href={href}
                    key={href}
                  >
                    <Icon aria-hidden="true" size={18} />
                    {label}
                  </Link>
                );
              })}
            </nav>
            {user ? (
              <div className="hidden border-t border-slate-200 p-4 md:block">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {user.name}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {user.email}
                    </p>
                  </div>
                  <RoleBadge role={user.role} />
                </div>
                <button
                  className="inline-flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 hover:text-slate-950 disabled:opacity-50"
                  disabled={loggingOut}
                  onClick={handleLogout}
                  type="button"
                >
                  <LogOut aria-hidden="true" size={16} />
                  {loggingOut ? "Signing out..." : "Sign out"}
                </button>
              </div>
            ) : null}
          </aside>
          <div className="min-w-0">
            <header className="flex min-h-16 items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-8">
              <div>
                <h1 className="text-base font-semibold text-slate-950">
                  {pageTitle(pathname)}
                </h1>
                <p className="mt-0.5 text-xs text-slate-500">
                  Operational intelligence workspace
                </p>
              </div>
              {user ? (
                <>
                  <div className="flex items-center gap-2 md:hidden">
                    <RoleBadge role={user.role} />
                    <button
                      aria-label={loggingOut ? "Signing out" : "Sign out"}
                      className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                      disabled={loggingOut}
                      onClick={handleLogout}
                      type="button"
                    >
                      <LogOut aria-hidden="true" size={18} />
                    </button>
                  </div>
                  <div className="hidden items-center gap-3 md:flex">
                    <span className="text-sm font-medium text-slate-700">
                      {user.name}
                    </span>
                    <RoleBadge role={user.role} />
                  </div>
                </>
              ) : null}
            </header>
            {error && user ? (
              <div className="px-5 pt-4 sm:px-8">
                <ErrorState message={error} />
              </div>
            ) : null}
            <main className="mx-auto w-full max-w-[1440px] px-5 py-7 sm:px-8 sm:py-9">
              {children}
            </main>
          </div>
        </div>
        {loading ? (
          <div className="fixed inset-0 z-50 bg-slate-50 p-6">
            <div className="mx-auto max-w-7xl space-y-6">
              <Skeleton className="h-10 w-48" />
              <Skeleton className="h-5 w-72 max-w-full" />
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }, (_, index) => (
                  <Skeleton className="h-28" key={index} />
                ))}
              </div>
              <Skeleton className="h-80" />
            </div>
          </div>
        ) : null}
        {!loading && !user ? (
          <main className="fixed inset-0 z-50 flex items-center justify-center bg-slate-50 px-6">
            <div className="w-full max-w-2xl">
              <ErrorState
                message={error ?? "Your session could not be loaded."}
                onRetry={() => {
                  setLoading(true);
                  setError(null);
                  void loadSession();
                }}
              />
            </div>
          </main>
        ) : null}
      </div>
    </SessionContext.Provider>
  );
}
