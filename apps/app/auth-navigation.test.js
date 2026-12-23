import { expect, mock, test } from "bun:test";
import { NextRequest } from "next/server";
import { recoveryUrl, studioDestination, websiteHome } from "./auth-navigation";

mock.module("@clerk/nextjs/server", () => ({
  clerkMiddleware: (handler) => handler,
}));
const { default: proxy } = await import("./proxy");

const origin = "https://studio.example";
function request(path) {
  return new NextRequest(origin + path, { nextConfig: { basePath: "/app" } });
}

test("signed-in users go straight to their destination on both account routes", async () => {
  const signedIn = async () => ({ userId: "reader" });
  for (const path of [
    "/app/sign-in",
    "/app/sign-up",
    "/app/sign-in/sso-callback",
  ]) {
    const response = await proxy(signedIn, request(path));
    expect(response.headers.get("location")).toBe(`${origin}/app`);
    const mini = await proxy(
      signedIn,
      request(`${path}?redirect_url=%2Fapp%2Fmini`),
    );
    expect(mini.headers.get("location")).toBe(`${origin}/app/mini`);
    const invitation = await proxy(
      signedIn,
      request(`${path}?redirect_url=%2Fapp%2Finvitations`),
    );
    expect(invitation.headers.get("location")).toBe(
      `${origin}/app/invitations`,
    );
  }
});

test("a forwarded book link retains its query and fragment", async () => {
  const book = "/app/books/abc-123?page=2#panel";
  const req = request(
    "/app/sign-in?redirect_url=" +
      encodeURIComponent(`https://public.example${book}`),
  );
  req.headers.set("x-forwarded-host", "public.example");
  req.headers.set("x-forwarded-proto", "https");
  const res = await proxy(async () => ({ userId: "reader" }), req);
  expect(new URL(res.headers.get("location")).href).toBe(origin + book);
});

test("signed-out callbacks and invitations remain public and Studio pages stay protected", async () => {
  const auth = Object.assign(async () => ({ userId: null }), {
    protect: mock(),
  });
  for (const path of [
    "/app/sign-in/sso-callback",
    "/app/sign-up",
    "/app/invitations",
    "/app/mini",
  ]) {
    expect(await proxy(auth, request(path))).toBeUndefined();
  }
  expect(auth.protect).not.toHaveBeenCalled();
  for (const path of [
    "/app",
    "/app/books/new",
    "/app/library/the-family",
    "/app/sign-in-other",
  ]) {
    await proxy(auth, request(path));
  }
  expect(auth.protect).toHaveBeenCalledTimes(4);
});

test("return links stay in the Studio and never loop back into sign-in", () => {
  for (const url of [
    "https://other.example/app",
    "//other.example/app",
    "/app/sign-in",
    "/app/sign-up/sso-callback",
    "https://[",
    "/app/../other",
    null,
  ]) {
    expect(studioDestination(url, origin)).toBe("/app");
  }
  for (const path of [
    "/app/new-library",
    "/app/library/la-familia-garcia",
    "/app/library/la-familia-garcia/new",
    "/app/library/la-familia-garcia/settings",
  ])
    expect(studioDestination(path, origin)).toBe(path);
  expect(studioDestination("/app/library/family/other", origin)).toBe("/app");
});

test("loading recovery preserves the destination, retries only once and skips callbacks", () => {
  const link = `${origin}/app/sign-in?redirect_url=%2Fapp%2Fbooks%2Fnew`;
  const retry = recoveryUrl(link);
  expect(retry).toBe(`${link}&clerk_recovery=1`);
  expect(recoveryUrl(retry)).toBeNull();
  expect(recoveryUrl(`${origin}/app/sign-in/sso-callback`)).toBeNull();
  expect(recoveryUrl(`${origin}/app/sign-up/verify-email-address`)).toBeNull();
  expect(recoveryUrl(`${link}&code=abc`)).toBeNull();
});

test("the Studio account menu returns to the localized website outside /app", () => {
  for (const base of ["", "/", "https://example.com", "https://example.com/"]) {
    const root = base.replace(/\/$/, "");
    expect(websiteHome("en", base)).toBe(root + "/");
    expect(websiteHome("es", base)).toBe(root + "/es");
  }
});
