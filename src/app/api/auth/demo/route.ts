import { NextResponse } from "next/server";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  verifyPassword,
} from "@/lib/auth";
import { readJsonBody, ApiError, apiErrorResponse } from "@/lib/api-response";
import { prisma } from "@/lib/db";
import { roleSchema } from "@/lib/validators";

const demoAccounts = {
  ADMIN: {
    email: "admin@ledgerline.local",
    passwordVariable: "DEMO_ADMIN_PASSWORD",
  },
  MEMBER: {
    email: "member@ledgerline.local",
    passwordVariable: "DEMO_MEMBER_PASSWORD",
  },
} as const;

export async function POST(request: Request): Promise<NextResponse> {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  try {
    const body = await readJsonBody(request);
    const role =
      typeof body === "object" && body !== null && "role" in body
        ? roleSchema.safeParse(body.role)
        : null;

    if (!role?.success) {
      throw new ApiError("Demo role is invalid.", 400);
    }

    const account = demoAccounts[role.data];
    const password = process.env[account.passwordVariable];

    if (!password) {
      throw new ApiError("Demo login is not configured.", 503);
    }

    const user = await prisma.user.findUnique({
      where: { email: account.email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        passwordHash: true,
      },
    });

    if (
      !user ||
      user.role !== role.data ||
      !(await verifyPassword(password, user.passwordHash))
    ) {
      throw new ApiError("Demo account is not available.", 503);
    }

    const token = await createSessionToken(user.id, user.role);
    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return apiErrorResponse(error, "Demo login route");
  }
}
