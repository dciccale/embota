import { afterEach, expect, test, vi } from "vitest";
import type { Id } from "./convex/_generated/dataModel";
import { exportKey, fileName, serveMedia, storage } from "./convex/storage";

const key = "workspaces/test/books/one/digital.pdf";
const origin = "https://example.com/media/";

afterEach(() => {
  vi.useRealTimers();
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
    { method: "GET", redirect: "error", signal: expect.any(AbortSignal) },
  );
  expect(ok.headers.get("cache-control")).toContain("no-store");
  expect(ok.headers.get("content-type")).toBe("application/pdf");
  expect(await ok.text()).toBe("test pdf");
});

test("answer instead of hanging when storage does not respond", async () => {
  vi.useFakeTimers();
  vi.stubEnv("R2_ENDPOINT", "https://bucket.example.com");
  vi.stubEnv("R2_BUCKET", "embota-dev");
  vi.stubGlobal(
    "fetch",
    (_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason)),
      ),
  );
  const response = serveMedia(new Request(origin + key + "?X-Amz-Signature=x"));
  await vi.advanceTimersByTimeAsync(30_000);
  expect((await response).status).toBe(504);
});

test("signed R2 links are direct, reusable for half an hour and carry response headers", async () => {
  vi.useFakeTimers({ now: new Date("2026-01-01T10:05:00Z") });
  vi.stubEnv("R2_ENDPOINT", "https://bucket.example.com");
  vi.stubEnv("R2_BUCKET", "embota-dev");
  vi.stubEnv("R2_ACCESS_KEY_ID", "test");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "test");
  const picture = "workspaces/test/books/one/cover/v1.jpg.small.jpg";
  const store = storage({
    workspaceId: "test" as Id<"workspaceAccounts">,
    bookId: "one" as Id<"books">,
  });
  const link = await store.sign(picture);
  const parsed = new URL(link);
  expect(parsed.origin + parsed.pathname).toBe(
    "https://bucket.example.com/embota-dev/" + picture,
  );
  const query = parsed.searchParams;
  expect(query.get("X-Amz-Date")).toBe("20260101T100000Z");
  expect(query.get("X-Amz-Expires")).toBe("3600");
  expect(query.get("X-Amz-Signature")).toBeTruthy();
  expect(query.get("response-cache-control")).toBe("private, max-age=3600");
  expect(query.get("response-content-disposition")).toBeNull();
  vi.setSystemTime(new Date("2026-01-01T10:29:59Z"));
  expect(await store.sign(picture)).toBe(link);
  vi.setSystemTime(new Date("2026-01-01T10:30:00Z"));
  expect(await store.sign(picture)).not.toBe(link);

  const pdfLink = new URL(await store.sign(key));
  expect(pdfLink.origin + pdfLink.pathname).toBe(
    "https://bucket.example.com/embota-dev/" + key,
  );
  expect(pdfLink.searchParams.get("response-cache-control")).toBe(
    "private, no-store",
  );
  expect(pdfLink.searchParams.get("response-content-disposition")).toBe(
    'attachment; filename="embota.pdf"',
  );
  expect(pdfLink.searchParams.get("response-content-type")).toBe(
    "application/pdf",
  );

  // Legacy /media/ proxy keeps working for links issued before rollout.
  vi.stubGlobal("fetch", async () => new Response("art"));
  const response = await serveMedia(
    new Request(origin + picture + parsed.search),
  );
  expect(response.headers.get("cache-control")).toBe("private, max-age=3600");
});

test("a download is named after its book", () => {
  const scope = {
    workspaceId: "test" as Id<"workspaceAccounts">,
    bookId: "one" as Id<"books">,
  };
  const digital = exportKey(scope, { format: "digital", versionNumber: 2 });
  const print = exportKey(scope, { format: "print", versionNumber: 3 });
  const spanish = { title: "¡El niño y la luna! ", language: "es" };
  expect(fileName(spanish, digital)).toBe("el-nino-y-la-luna.pdf");
  expect(fileName(spanish, print)).toBe("el-nino-y-la-luna-imprenta.pdf");
  expect(fileName({ title: "Pip", language: "en" }, print)).toBe(
    "pip-print.pdf",
  );
  expect(fileName({ title: "星", language: "en" }, digital)).toBe("embota.pdf");
});
test("storage uploads set cache and download headers", async () => {
  vi.stubEnv("R2_ENDPOINT", "https://bucket.example.com");
  vi.stubEnv("R2_BUCKET", "embota-dev");
  vi.stubEnv("R2_ACCESS_KEY_ID", "test");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "test");
  const requests: { url: string; headers: Headers }[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      requests.push({ url: req.url, headers: req.headers });
      return new Response(null, { status: 200 });
    },
  );
  const store = storage({
    workspaceId: "test" as Id<"workspaceAccounts">,
    bookId: "one" as Id<"books">,
  });
  await store.put(key, new Uint8Array([37, 80, 68, 70]));
  await store.put(
    "workspaces/test/books/one/cover/v1.jpg",
    new Uint8Array([255, 216, 255]),
  );
  expect(requests[0]?.headers.get("cache-control")).toBe("private, no-store");
  expect(requests[0]?.headers.get("content-disposition")).toBe(
    'attachment; filename="embota.pdf"',
  );
  expect(requests[0]?.headers.get("content-type")).toBe("application/pdf");
  expect(requests[1]?.headers.get("cache-control")).toBe(
    "private, max-age=3600",
  );
  expect(requests[1]?.headers.get("content-type")).toBe("image/jpeg");
});
test("a move copies every page of files inside the bucket", async () => {
  vi.stubEnv("R2_ENDPOINT", "https://bucket.example.com");
  vi.stubEnv("R2_BUCKET", "embota-dev");
  vi.stubEnv("R2_ACCESS_KEY_ID", "test");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "test");
  const requests: string[] = [];
  let failed = "";
  const listing = (name: string, next = "") =>
    `<ListBucketResult><Contents><Key>workspaces/a/books/one/${name}</Key></Contents>${next}</ListBucketResult>`;
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const { pathname, searchParams } = new URL(req.url);
      if (req.method === "PUT") {
        expect(req.headers.get("authorization")).toContain("x-amz-copy-source");
        requests.push(`${req.headers.get("x-amz-copy-source")} > ${pathname}`);
        return new Response(failed || "<CopyObjectResult/>");
      }
      return new Response(
        searchParams.get("continuation-token") === "007+/="
          ? listing("cover/v1.jpg")
          : listing(
              "pages/v1.jpg.small.jpg",
              "<NextContinuationToken>007+/=</NextContinuationToken>",
            ),
      );
    },
  );
  const bookId = "one" as Id<"books">;
  const store = storage({
    workspaceId: "a" as Id<"workspaceAccounts">,
    bookId,
  });
  const target = { workspaceId: "b" as Id<"workspaceAccounts">, bookId };
  expect(await store.copy(target)).toEqual([
    "workspaces/a/books/one/pages/v1.jpg.small.jpg",
    "workspaces/a/books/one/cover/v1.jpg",
  ]);
  const path = "/embota-dev/workspaces/";
  expect(requests).toEqual([
    `${path}a/books/one/pages/v1.jpg.small.jpg > ${path}b/books/one/pages/v1.jpg.small.jpg`,
    `${path}a/books/one/cover/v1.jpg > ${path}b/books/one/cover/v1.jpg`,
  ]);
  failed = "<Error><Code>InternalError</Code></Error>";
  await expect(store.copy(target)).rejects.toThrow("copy failed");
});
