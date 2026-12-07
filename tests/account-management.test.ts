import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../src/core/api/api-error";
import { authApi } from "../src/features/auth/api/auth.api";
import { isCurrentPasswordReauthError } from "../src/features/auth/components/account-settings-form";
import {
  isAuthGuardRedirectSuppressed,
  suppressAuthGuardRedirect,
} from "../src/features/auth/components/auth-guard";
import { mapLoginError } from "../src/features/auth/components/login-form";
import { createApiClient } from "../src/core/api/api-client";
import { SessionManager } from "../src/core/auth/session-manager";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  profileSchema,
  resetPasswordSchema,
} from "../src/features/auth/schemas/account-management.schema";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("account recovery schemas validate email, strong password, and matching confirmation", () => {
  assert.equal(forgotPasswordSchema.safeParse({ email: " not-an-email " }).success, false);
  assert.equal(
    forgotPasswordSchema.parse({ email: " person@example.com " }).email,
    "person@example.com",
  );

  const validPassword = "LongEnoughPass123!";
  assert.equal(
    resetPasswordSchema.safeParse({ newPassword: validPassword, confirmPassword: "different" })
      .success,
    false,
  );
  assert.equal(
    resetPasswordSchema.safeParse({ newPassword: validPassword, confirmPassword: validPassword })
      .success,
    true,
  );
  assert.equal(
    changePasswordSchema.safeParse({
      currentPassword: validPassword,
      newPassword: validPassword,
      confirmPassword: validPassword,
    }).success,
    false,
  );
});

test("profile schema follows backend name, Vietnamese phone, and HTTP(S) avatar rules", () => {
  assert.equal(
    profileSchema.safeParse({ displayName: "  ", phone: "", avatarUrl: "" }).success,
    false,
  );
  assert.equal(
    profileSchema.safeParse({
      displayName: "An",
      phone: "0912345678",
      avatarUrl: "https://cdn.example/avatar.png",
    }).success,
    true,
  );
  assert.equal(
    profileSchema.safeParse({
      displayName: "An",
      phone: "0912345678",
      avatarUrl: "/media/user-avatars/user-1/avatar.png",
    }).success,
    true,
  );
  assert.equal(
    profileSchema.safeParse({
      displayName: "An",
      phone: "0912345678",
    }).success,
    true,
  );
  assert.equal(
    profileSchema.safeParse({
      displayName: "An",
      phone: "1234567890",
      avatarUrl: "javascript:alert(1)",
    }).success,
    false,
  );
});

test("public password reset requests use anonymous endpoints and include credentials only to clear the reset cookie", async () => {
  const calls: Array<{
    url: string;
    method?: string;
    credentials?: RequestCredentials;
    body: unknown;
    authorization: string | null;
  }> = [];
  globalThis.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      method: init?.method,
      credentials: init?.credentials,
      body: init?.body ? JSON.parse(String(init.body)) : null,
      authorization: new Headers(init?.headers).get("Authorization"),
    });
    return new Response(null, { status: String(url).endsWith("forgot-password") ? 202 : 204 });
  };

  const api = createApiClient("https://api.example.test/api");
  await authApi.forgotPassword(api, "person@example.com");
  await authApi.resetPassword(api, {
    email: "person@example.com",
    code: "encoded+/reset=token",
    newPassword: "NewStrongPassword123!",
  });

  assert.deepEqual(calls, [
    {
      url: "https://api.example.test/api/auth/forgot-password",
      method: "POST",
      credentials: "omit",
      body: { email: "person@example.com" },
      authorization: null,
    },
    {
      url: "https://api.example.test/api/auth/reset-password",
      method: "POST",
      credentials: "include",
      body: {
        email: "person@example.com",
        code: "encoded+/reset=token",
        newPassword: "NewStrongPassword123!",
      },
      authorization: null,
    },
  ]);
});

test("profile, change-password, and delete calls require Bearer auth and send credentials for cookie revocation", async () => {
  const session = new SessionManager();
  session.setToken({ accessToken: "account-session-token", expiresIn: 900 });
  const api = createApiClient("https://api.example.test/api", session);
  const calls: Array<{
    url: string;
    method?: string;
    credentials?: RequestCredentials;
    body: unknown;
    authorization: string | null;
  }> = [];
  globalThis.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      method: init?.method,
      credentials: init?.credentials,
      body: init?.body ? JSON.parse(String(init.body)) : null,
      authorization: new Headers(init?.headers).get("Authorization"),
    });
    if (String(url).endsWith("/auth/me")) {
      return Response.json({
        id: "account-id",
        displayName: "An",
        email: "person@example.com",
        role: "USER",
        emailConfirmed: true,
        phone: "0912345678",
        avatarUrl: "https://cdn.example/avatar.png",
      });
    }
    return new Response(null, { status: 204 });
  };

  const updated = await authApi.updateProfile(api, {
    displayName: "An",
    phone: "0912345678",
    avatarUrl: "https://cdn.example/avatar.png",
  });
  await authApi.changePassword(api, {
    currentPassword: "CurrentPassword123!",
    newPassword: "NewPassword123!",
  });
  await authApi.deleteAccount(api, { password: "CurrentPassword123!" });

  assert.equal(updated.phone, "0912345678");
  assert.deepEqual(
    calls.map(({ url, method, credentials, body, authorization }) => ({
      url: url.replace("https://api.example.test/api", ""),
      method,
      credentials,
      body,
      authorization,
    })),
    [
      {
        url: "/auth/me",
        method: "PUT",
        credentials: "omit",
        body: {
          displayName: "An",
          phone: "0912345678",
          avatarUrl: "https://cdn.example/avatar.png",
        },
        authorization: "Bearer account-session-token",
      },
      {
        url: "/auth/change-password",
        method: "POST",
        credentials: "include",
        body: { currentPassword: "CurrentPassword123!", newPassword: "NewPassword123!" },
        authorization: "Bearer account-session-token",
      },
      {
        url: "/auth/account",
        method: "DELETE",
        credentials: "include",
        body: { password: "CurrentPassword123!" },
        authorization: "Bearer account-session-token",
      },
    ],
  );
});

test("avatar upload and delete call /auth/me/avatar with FormData or DELETE", async () => {
  const session = new SessionManager();
  session.setToken({ accessToken: "avatar-token", expiresIn: 900 });
  const api = createApiClient("https://api.example.test/api", session);
  const calls: Array<{
    url: string;
    method?: string;
    contentType: string | null;
    authorization: string | null;
    isFormData: boolean;
    hasImage: boolean;
  }> = [];

  globalThis.fetch = async (url, init) => {
    const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
    const headers = new Headers(init?.headers);
    calls.push({
      url: String(url).replace("https://api.example.test/api", ""),
      method: init?.method,
      contentType: headers.get("Content-Type"),
      authorization: headers.get("Authorization"),
      isFormData,
      hasImage: isFormData ? (init.body as FormData).get("image") instanceof File : false,
    });
    return Response.json({
      id: "account-id",
      displayName: "An",
      email: "person@example.com",
      role: "USER",
      emailConfirmed: true,
      phone: "0912345678",
      avatarUrl: init?.method === "DELETE" ? null : "/media/user-avatars/account-id/avatar.png",
    });
  };

  const file = new File(["png"], "avatar.png", { type: "image/png" });
  const uploaded = await authApi.uploadAvatar(api, file);
  const removed = await authApi.deleteAvatar(api);

  assert.equal(uploaded.avatarUrl, "/media/user-avatars/account-id/avatar.png");
  assert.equal(removed.avatarUrl, null);
  assert.deepEqual(calls, [
    {
      url: "/auth/me/avatar",
      method: "POST",
      contentType: null,
      authorization: "Bearer avatar-token",
      isFormData: true,
      hasImage: true,
    },
    {
      url: "/auth/me/avatar",
      method: "DELETE",
      contentType: null,
      authorization: "Bearer avatar-token",
      isFormData: false,
      hasImage: false,
    },
  ]);
});

test("mapLoginError checks backendCode before 401 fallback for Google and confirmation errors", () => {
  const t = (key: string) => key;

  assert.equal(
    mapLoginError(new ApiError(401, "unauthenticated", "msg", {}, "INVALID_GOOGLE_TOKEN"), t),
    "googleFailed",
  );
  assert.equal(
    mapLoginError(new ApiError(401, "unauthenticated", "msg", {}, "UNVERIFIED_GOOGLE_EMAIL"), t),
    "googleEmailUnverified",
  );
  assert.equal(
    mapLoginError(new ApiError(403, "forbidden", "msg", {}, "EMAIL_NOT_CONFIRMED"), t),
    "emailUnconfirmed",
  );
  assert.equal(
    mapLoginError(new ApiError(401, "unauthenticated", "msg", {}, "INVALID_CREDENTIALS"), t),
    "invalidCredentials",
  );
  assert.equal(mapLoginError(new ApiError(401, "unauthenticated", "msg"), t), "invalidCredentials");
});

test("isCurrentPasswordReauthError recognizes 422 REAUTHENTICATION_FAILED and fieldErrors", () => {
  assert.equal(
    isCurrentPasswordReauthError(
      new ApiError(422, "business-rule", "msg", {}, "REAUTHENTICATION_FAILED"),
    ),
    true,
  );
  assert.equal(
    isCurrentPasswordReauthError(
      new ApiError(400, "validation", "msg", { CurrentPassword: ["Wrong"] }),
    ),
    true,
  );
  assert.equal(
    isCurrentPasswordReauthError(new ApiError(500, "server", "msg", {}, "INTERNAL_ERROR")),
    false,
  );
});

test("suppressAuthGuardRedirect suppresses guard redirect only inside the suppression window", () => {
  const base = 100_000;
  assert.equal(isAuthGuardRedirectSuppressed(base), false);

  suppressAuthGuardRedirect(1500);
  const afterTrigger = Date.now();
  assert.equal(isAuthGuardRedirectSuppressed(afterTrigger + 100), true);
  assert.equal(isAuthGuardRedirectSuppressed(afterTrigger + 2000), false);
});
