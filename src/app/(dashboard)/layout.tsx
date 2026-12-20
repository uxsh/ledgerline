import { Suspense, type ReactNode } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import { PageSkeleton } from "@/components/feedback";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-50 p-6 sm:p-8">
          <div className="mx-auto max-w-7xl">
            <PageSkeleton />
          </div>
        </main>
      }
    >
      <DashboardShell>{children}</DashboardShell>
    </Suspense>
  );
}
