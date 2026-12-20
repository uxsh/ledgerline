import { Prisma } from "../generated/prisma/client";
import { NextResponse } from "next/server";
import { authErrorResponse, AuthError } from "./auth";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 404 | 409 | 503,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    const body: unknown = await request.json();
    return body;
  } catch {
    throw new ApiError("Request body must be valid JSON.", 400);
  }
}

export function apiErrorResponse(
  error: unknown,
  routeName: string,
): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  if (error instanceof AuthError) {
    return authErrorResponse(error, routeName);
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002" || error.code === "P2003") {
      return NextResponse.json(
        { error: "The request conflicts with existing data." },
        { status: 409 },
      );
    }

    if (error.code === "P2025") {
      return NextResponse.json(
        { error: "The requested record was not found." },
        { status: 404 },
      );
    }
  }

  return authErrorResponse(error, routeName);
}
