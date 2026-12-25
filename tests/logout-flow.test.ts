import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { I18nextProvider } from "react-i18next";
import { createApiClient } from "../src/core/api/api-client";
import { ApiError, type ApiErrorCode } from "../src/core/api/api-error";
import { createRuntime, RuntimeContext, type Runtime } from "../src/core/config/runtime";
import * as authGuard from "../src/features/auth/components/auth-guard";
import { useLogout } from "../src/features/auth/hooks/use-logout";
import { WeddingAccessProvider } from "../src/features/weddings/components/wedding-access-provider";
import { createI18nInstance } from "../src/i18n/client";

const weddingId = "11111111-1111-4111-8111-111111111111";
const weddingPage = `/weddings/${weddingId}/overview`;

function render(runtime: Runtime, pushed: string[], child: ReactNode) {
  const router = { push: (href: string) => pushed.push(href) } as unknown as NonNullable<
    Parameters<typeof AppRouterContext.Provider>[0]["value"]
  >;
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18nInstance("vi") },
      createElement(
        AppRouterContext.Provider,
        { value: router },
        createElement(
          PathnameContext.Provider,
          { value: weddingPage },
          createElement(
            RuntimeContext.Provider,
            { value: runtime },
            createElement(QueryClientProvider, { client: runtime.queryClient }, child),
          ),
        ),
      ),
    ),
  );
}

async function logOut(respond: () => Response | Promise<Response>) {
  const runtime = createRuntime();
  // Tests have no API address configured; without one the request would never be sent.
  runtime.api = createApiClient("https://api.example.test", runtime.session);
  runtime.session.setToken({ accessToken: "account-a", expiresIn: 3600 });
  const pushed: string[] = [];
  let logout: (() => Promise<void>) | undefined;
  function Probe() {
    logout = useLogout().logout;
    return null;
  }
  render(runtime, pushed, createElement(Probe));

  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    requests.push(String(input));
    return respond();
  };
  try {
    await logout!();
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(requests, ["https://api.example.test/auth/logout"]);
  return { runtime, pushed };
}

test("an expired session remembers the page so the same person can continue", () => {
  authGuard.clearSignedOut();
  assert.equal(
    authGuard.loginRedirectPath(weddingPage),
    `/login?returnTo=${encodeURIComponent(weddingPage)}`,
  );
  assert.equal(authGuard.loginRedirectPath(null), "/login?returnTo=%2Fdashboard");
});

test("choosing to log out does not send the next account to the previous account's page", async () => {
  authGuard.clearSignedOut();
  const { runtime, pushed } = await logOut(() => new Response(null, { status: 204 }));

  assert.equal(runtime.session.authenticated, false);
  assert.deepEqual(pushed, ["/login"]);
  assert.equal(authGuard.loginRedirectPath(weddingPage), "/login");

  // The next sign-in starts afresh: if that session expires, its own page is remembered.
  authGuard.clearSignedOut();
  assert.match(authGuard.loginRedirectPath(weddingPage), /returnTo=/);
});

for (const [reason, respond] of [
  ["the connection drops", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["the server fails", () => new Response(null, { status: 503 })],
] as const)
  test(`the person stays signed in on the same page when ${reason} during logout`, async () => {
    authGuard.clearSignedOut();
    const { runtime, pushed } = await logOut(respond);

    // The refresh cookie is still valid, so showing the sign-in page would hide a live session.
    assert.equal(runtime.session.authenticated, true);
    assert.deepEqual(pushed, []);
    assert.match(authGuard.loginRedirectPath(weddingPage), /returnTo=/);
  });

test("a session the server already ended counts as logged out", async () => {
  authGuard.clearSignedOut();
  const { runtime, pushed } = await logOut(() => new Response(null, { status: 401 }));

  assert.equal(runtime.session.authenticated, false);
  assert.deepEqual(pushed, ["/login"]);
  authGuard.clearSignedOut();
});

async function renderAccessError(status: number, code: ApiErrorCode) {
  const runtime = createRuntime();
  runtime.session.setToken({ accessToken: "account-b", expiresIn: 3600 });
  // Keep the failed query as it is instead of showing the loading state again.
  runtime.queryClient.setDefaultOptions({ queries: { retry: false, retryOnMount: false } });
  await runtime.queryClient.prefetchQuery({
    queryKey: ["weddings", "access", weddingId, 0],
    queryFn: () => Promise.reject(new ApiError(status, code, "")),
  });
  try {
    const page = { weddingId, children: "NOI DUNG TIEC" };
    return render(runtime, [], createElement(WeddingAccessProvider, page));
  } finally {
    runtime.queryClient.clear();
  }
}

test("someone without access to a wedding gets a way out, not only a retry", async () => {
  const html = await renderAccessError(403, "forbidden");

  assert.match(html, /Bạn không có quyền thực hiện thao tác này/);
  assert.match(html, /<a[^>]*href="\/dashboard"[^>]*>Về trang chính<\/a>/);
  assert.doesNotMatch(html, /NOI DUNG TIEC/);
});

test("a connection problem on the person's own wedding only offers a retry", async () => {
  const html = await renderAccessError(0, "network");

  assert.match(html, /Thử lại/);
  assert.doesNotMatch(html, /Về trang chính/);
});
