import { afterEach, expect, test, vi } from "vitest";
import { serveMedia } from "./convex/storage";

const key = "workspaces/test/books/one/digital.pdf";
const origin = "https://example.com/media/";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("reject unsigned or out-of-scope media without contacting storage", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  for (const path of [
    key,
    "private.pdf?X-Amz-Signature=test",
    key + "%2f?X-Amz-Signature=test",
  ]) {
    expect((await serveMedia(new Request(origin + path))).status).toBe(404);
  }
  expect(request).not.toHaveBeenCalled();
});

test("only forward a signed read to the configured bucket and respect its verdict", async () => {
  vi.stubEnv("R2_ENDPOINT", "https://bucket.example.com");
  vi.stubEnv("R2_BUCKET", "embota-dev");
  const fetchMedia = vi
    .fn()
    .mockResolvedValueOnce(new Response("expired", { status: 403 }))
    .mockResolvedValueOnce(new Response("test pdf"));
  vi.stubGlobal("fetch", fetchMedia);
  const query = "?X-Amz-Signature=test&X-Amz-Expires=600";
  const request = new Request(origin + key + query);
  const expired = await serveMedia(request);
  expect(expired.status).toBe(403);
  expect(await expired.text()).toBe("");
  const ok = await serveMedia(request);
  expect(fetchMedia).toHaveBeenCalledWith(
    "https://bucket.example.com/embota-dev/" + key + query,
    { method: "GET", redirect: "error" },
  );
  expect(ok.headers.get("cache-control")).toContain("no-store");
  expect(ok.headers.get("content-type")).toBe("application/pdf");
  expect(await ok.text()).toBe("test pdf");
});
