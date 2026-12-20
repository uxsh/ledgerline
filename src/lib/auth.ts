import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { errors, jwtVerify, SignJWT } from "jose";
import { NextResponse } from "next/server";
import { roleSchema, type Role } from "./validators";

const SESSION_DURATION_SECONDS = 60 * 60 * 8;
const SESSION_ISSUER = "ledgerline";
const SCRYPT_KEY_LENGTH = 64;

export const SESSION_COOKIE_NAME = "ledgerline_session";

export interface Session {
  userId: string;
  role: Role;
}

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly status: 401 | 403,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

function deriveKey(
  password: string,
  salt: string,
  keyLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(derivedKey);
    });
  });
}

function getSessionKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;

  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 bytes.");
  }

  return new TextEncoder().encode(secret);
}

function readSessionCookie(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie");

  if (!cookieHeader) {
    return null;
  }

  for (const cookie of cookieHeader.split(";")) {
    const separatorIndex = cookie.indexOf("=");

    if (separatorIndex < 0) {
      continue;
    }

    const name = cookie.slice(0, separatorIndex).trim();

    if (name === SESSION_COOKIE_NAME) {
      return cookie.slice(separatorIndex + 1).trim();
    }
  }

  return null;
}

export async function hashPassword(password: string): Promise<string> {
  if (password.length < 12) {
    throw new RangeError("Password must contain at least 12 characters.");
  }

  const salt = randomBytes(16).toString("hex");
  const derivedKey = await deriveKey(password, salt, SCRYPT_KEY_LENGTH);

  return `scrypt$${salt}$${derivedKey.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  passwordHash: string,
): Promise<boolean> {
  const [algorithm, salt, encodedKey, ...extraParts] = passwordHash.split("$");

  if (
    algorithm !== "scrypt" ||
    !salt ||
    !/^[a-f0-9]{32}$/i.test(salt) ||
    !encodedKey ||
    !/^[a-f0-9]{128}$/i.test(encodedKey) ||
    extraParts.length > 0
  ) {
    return false;
  }

  const expectedKey = Buffer.from(encodedKey, "hex");
  const actualKey = await deriveKey(password, salt, expectedKey.length);

  return timingSafeEqual(actualKey, expectedKey);
}

export async function createSessionToken(
  userId: string,
  role: Role,
): Promise<string> {
  return new SignJWT({ role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(SESSION_ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(getSessionKey());
}

export async function verifySessionToken(
  token: string,
): Promise<Session | null> {
  let payload;

  try {
    ({ payload } = await jwtVerify(token, getSessionKey(), {
      algorithms: ["HS256"],
      issuer: SESSION_ISSUER,
    }));
  } catch (error) {
    if (error instanceof errors.JOSEError) {
      return null;
    }

    throw error;
  }

  const role = roleSchema.safeParse(payload.role);

  if (!payload.sub || !role.success) {
    return null;
  }

  return { userId: payload.sub, role: role.data };
}

export async function requireAuth(request: Request): Promise<Session> {
  const token = readSessionCookie(request);

  if (!token) {
    throw new AuthError("Authentication required.", 401);
  }

  const session = await verifySessionToken(token);

  if (!session) {
    throw new AuthError("Session is invalid or expired.", 401);
  }

  return session;
}

export async function requireRole(
  request: Request,
  requiredRole: Role,
): Promise<Session> {
  const session = await requireAuth(request);

  if (session.role !== requiredRole) {
    throw new AuthError("You do not have permission to perform this action.", 403);
  }

  return session;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/" as const,
    maxAge: SESSION_DURATION_SECONDS,
  };
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    ...sessionCookieOptions(),
    maxAge: 0,
    expires: new Date(0),
  });
}

export function authErrorResponse(
  error: unknown,
  routeName: string,
): NextResponse {
  if (error instanceof AuthError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status },
    );
  }

  console.error(`${routeName} failed.`, error);
  return NextResponse.json(
    { error: "Internal server error." },
    { status: 500 },
  );
}
