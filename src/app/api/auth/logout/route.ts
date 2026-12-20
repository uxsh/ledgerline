import { NextResponse } from "next/server";
import {
  authErrorResponse,
  clearSessionCookie,
  requireAuth,
} from "@/lib/auth";

export async function POST(request: Request): Promise<NextResponse> {
  let response: NextResponse;

  try {
    await requireAuth(request);
    response = NextResponse.json({ success: true });
  } catch (error) {
    response = authErrorResponse(error, "Logout route");
  }

  clearSessionCookie(response);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
