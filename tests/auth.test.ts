import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  AuthError,
  authErrorResponse,
  createSessionToken,
  hashPassword,
  requireAuth,
  requireRole,
  SESSION_COOKIE_NAME,
  verifyPassword,
  verifySessionToken,
} from "../src/lib/auth";
import type { Role } from "../src/lib/validators";

const originalSessionSecret = process.env.SESSION_SECRET;

beforeAll(() => {
  process.env.SESSION_SECRET = "unit-test-session-secret-with-sufficient-length";
});

afterAll(() => {
  if (originalSessionSecret === undefined) {
    delete process.env.SESSION_SECRET;
  } else {
    process.env.SESSION_SECRET = originalSessionSecret;
  }
});

async function createAuthenticatedRequest(role: Role): Promise<Request> {
  const token = await createSessionToken("user-id", role);

  return new Request("http://localhost/api/auth/me", {
    headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
  });
}

describe("password helpers", () => {
  it("hashes passwords and verifies them without storing plaintext", async () => {
    const password = "correct-horse-battery-staple";
    const passwordHash = await hashPassword(password);

    expect(passwordHash).not.toContain(password);
    await expect(verifyPassword(password, passwordHash)).resolves.toBe(true);
    await expect(verifyPassword("different-password", passwordHash)).resolves
      .toBe(false);
  });

  it("rejects malformed hashes and short passwords", async () => {
    await expect(verifyPassword("some-password", "not-a-scrypt-hash")).resolves
      .toBe(false);
    await expect(hashPassword("short")).rejects.toBeInstanceOf(RangeError);
  });
});

describe("session helpers", () => {
  it("signs and verifies role-bearing session tokens", async () => {
    const token = await createSessionToken("admin-id", "ADMIN");

    await expect(verifySessionToken(token)).resolves.toEqual({
      userId: "admin-id",
      role: "ADMIN",
    });
  });

  describe("auth error responses", () => {
    it("uses the forbidden status for role failures", () => {
      const response = authErrorResponse(
        new AuthError("Forbidden.", 403),
        "Auth route",
      );

      expect(response.status).toBe(403);
    });

    it("does not expose unexpected error details to the client", async () => {
      const logError = vi.spyOn(console, "error").mockImplementation(() => {});

      try {
        const response = authErrorResponse(
          new Error("database connection details"),
          "Auth route",
        );

        expect(response.status).toBe(500);
        await expect(response.json()).resolves.toEqual({
          error: "Internal server error.",
        });
        expect(logError).toHaveBeenCalledOnce();
      } finally {
        logError.mockRestore();
      }
    });
  });

  it("rejects invalid session tokens", async () => {
    await expect(verifySessionToken("invalid-token")).resolves.toBeNull();
  });

  it("requires a valid session cookie", async () => {
    const request = new Request("http://localhost/api/auth/me");

    await expect(requireAuth(request)).rejects.toMatchObject({
      status: 401,
    });
  });

  it("rejects a member for an admin-only role check", async () => {
    const request = await createAuthenticatedRequest("MEMBER");

    await expect(requireRole(request, "ADMIN")).rejects.toBeInstanceOf(
      AuthError,
    );
    await expect(requireRole(request, "ADMIN")).rejects.toMatchObject({
      status: 403,
    });
  });

  it("accepts a user with the required role", async () => {
    const request = await createAuthenticatedRequest("ADMIN");

    await expect(requireRole(request, "ADMIN")).resolves.toEqual({
      userId: "user-id",
      role: "ADMIN",
    });
  });
});
