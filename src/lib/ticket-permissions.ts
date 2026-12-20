import { AuthError, type Session } from "./auth";
import type { TicketUpdate } from "./validators";

export function assertTicketUpdateAllowed(
  session: Session,
  currentAssigneeId: string | null,
  update: TicketUpdate,
): void {
  if (session.role === "ADMIN") {
    return;
  }

  if (update.assignedToId !== undefined) {
    throw new AuthError("Only admins may assign tickets.", 403);
  }

  if (currentAssigneeId !== session.userId) {
    throw new AuthError(
      "Members may update only tickets assigned to them.",
      403,
    );
  }
}
