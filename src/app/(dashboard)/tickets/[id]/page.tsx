import { Suspense } from "react";
import { TicketDetail } from "@/components/ticket-detail";
import { PageSkeleton } from "@/components/feedback";

async function TicketRouteContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TicketDetail ticketId={id} />;
}

export default function TicketRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TicketRouteContent params={params} />
    </Suspense>
  );
}
