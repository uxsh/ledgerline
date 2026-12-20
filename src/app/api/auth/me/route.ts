import { NextResponse } from "next/server";
import {
  authErrorResponse,
  clearSessionCookie,
  requireAuth,
} from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const session = await requireAuth(request);
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
      },
    });

    if (!user || user.role !== session.role) {
      const response = NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      );
      clearSessionCookie(response);
      response.headers.set("Cache-Control", "no-store");
      return response;
    }

    const response = NextResponse.json({ user });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    const response = authErrorResponse(error, "Current session route");
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
}
