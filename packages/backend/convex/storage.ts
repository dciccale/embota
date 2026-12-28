import { AwsClient } from "aws4fetch";
import { XMLParser } from "fast-xml-parser";
import type { BookScope } from "./access";

type StorageScope = Pick<BookScope, "workspaceId"> &
  Partial<Pick<BookScope, "bookId">>;
export function prefix({ workspaceId, bookId }: StorageScope) {
  if (!/^[a-zA-Z0-9_-]+$/.test(workspaceId)) throw Error("Invalid owner");
  return (
    "workspaces/" + workspaceId + "/" + (bookId ? "books/" + bookId + "/" : "")
  );
}
export function validateKey(scope: StorageScope, key: string) {
  if (
    !key.startsWith(prefix(scope)) ||
    !/^[-a-zA-Z0-9_/.]+$/.test(key) ||
    key.includes("..") ||
    key.includes("/./")
  )
    throw Error("Invalid asset path");
  return key;
}
const printKey = /\/exports\/print-v\d+\.pdf$/;
export function exportKey(
  scope: StorageScope,
  {
    format,
    versionNumber,
  }: { format: "digital" | "print"; versionNumber: number },
) {
  const name = format === "print" ? "print" : "book";
  return `${prefix(scope)}exports/${name}-v${versionNumber}.pdf`;
}
// Name the download after the book, in plain ASCII for every browser and system.
export function fileName(
  { title, language }: { title: string; language: string },
  key: string,
) {
  const name =
    title
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 60)
      .replace(/^-|-$/g, "") || "embota";
  const suffix = language.startsWith("es") ? "-imprenta" : "-print";
  return name + (printKey.test(key) ? suffix : "") + ".pdf";
}
function bucketBase() {
  const { R2_ENDPOINT, R2_ACCOUNT_ID, R2_BUCKET } = process.env;
  const endpoint =
    R2_ENDPOINT ??
    (R2_ACCOUNT_ID
      ? "https://" + R2_ACCOUNT_ID + ".r2.cloudflarestorage.com"
      : null);
  if (
    !endpoint ||
    !R2_BUCKET ||
    !["embota-dev", "embota-prd"].includes(R2_BUCKET)
  )
    throw Error("Configure Embota R2 storage");
  return endpoint + "/" + R2_BUCKET + "/";
}

// Forward only existing, time-limited R2 signatures. Never sign a caller-supplied path.
export async function serveMedia(request: Request) {
  const url = new URL(request.url);
  const key = url.pathname.slice("/media/".length);
  if (
    !/^workspaces\/[a-zA-Z0-9_-]+\/books\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_./-]+$/.test(
      key,
    ) ||
    key.includes("..") ||
    !url.searchParams.has("X-Amz-Signature")
  )
    return new Response(null, { status: 404 });
  // Limit the wait for headers only. A large download can take longer.
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), 30_000);
  let upstream: Response;
  try {
    upstream = await fetch(bucketBase() + key + url.search, {
      method: "GET",
      redirect: "error",
      signal: wait.signal,
    });
  } catch (error) {
    if (wait.signal.aborted) return new Response(null, { status: 504 });
    throw error;
  } finally {
    clearTimeout(timer);
  }
  if (!upstream.ok)
    return new Response(null, { status: upstream.status === 403 ? 403 : 404 });
  const pdf = key.endsWith(".pdf");
  const headers = new Headers({
    // A saved picture never changes. Its link stays the same for half an hour.
    "Cache-Control": pdf ? "private, no-store" : "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Content-Type": pdf
      ? "application/pdf"
      : upstream.headers.get("content-type") === "image/jpeg"
        ? "image/jpeg"
        : "image/png",
  });
  if (pdf)
    headers.set("Content-Disposition", 'attachment; filename="embota.pdf"');
  return new Response(upstream.body, { headers });
}
export function storage(scope: StorageScope) {
  const {
    R2_ACCESS_KEY_ID: accessKeyId,
    R2_SECRET_ACCESS_KEY: secretAccessKey,
  } = process.env;
  if (!accessKeyId || !secretAccessKey)
    throw Error("Configure Embota R2 storage");
  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    region: "auto",
    service: "s3",
  });
  const base = bucketBase();
  const path = prefix(scope);
  function url(key: string) {
    return base + validateKey(scope, key);
  }
  async function checked(target: string, options: RequestInit = {}) {
    const response = await client.fetch(target, {
      signal: AbortSignal.timeout(120_000),
      ...options,
    });
    if (!response.ok)
      throw Error("Storage request failed (" + response.status + ")");
    return response;
  }
  // One page of the files of this scope.
  async function list(options: string) {
    const res = await checked(
      `${base}?list-type=2&${options}&prefix=${encodeURIComponent(path)}`,
    );
    const page = new XMLParser({
      isArray: (name) => name === "Contents",
      parseTagValue: false,
    }).parse(await res.text()).ListBucketResult;
    if (!page) throw Error("Invalid R2 listing");
    const files: { Key: string }[] = page.Contents ?? [];
    const next: string | undefined = page.NextContinuationToken;
    return { keys: files.map((file) => file.Key), next };
  }
  return {
    // Copy files to another book or library. Returns the copied source keys.
    async copy(target: StorageScope, only?: ReadonlySet<string>) {
      const destination = prefix(target);
      const copied: string[] = [];
      let next: string | undefined;
      do {
        const page = await list(
          "max-keys=1000" +
            (next ? "&continuation-token=" + encodeURIComponent(next) : ""),
        );
        const keys = only
          ? page.keys.filter((key) => only.has(key))
          : page.keys;
        for (let i = 0; i < keys.length; i += 16)
          await Promise.all(
            keys.slice(i, i + 16).map(async (key) => {
              const to = destination + key.slice(path.length);
              const source = new URL(url(key)).pathname;
              const response = await checked(base + validateKey(target, to), {
                method: "PUT",
                headers: { "x-amz-copy-source": source },
              });
              // A copy can fail after the headers arrive.
              if ((await response.text()).includes("<Error>"))
                throw Error("Storage copy failed");
            }),
          );
        copied.push(...keys);
        next = page.next;
      } while (next);
      return copied;
    },
    async read(key: string) {
      return new Uint8Array(await (await checked(url(key))).arrayBuffer());
    },
    async put(key: string, bytes: Uint8Array) {
      const pdf = key.endsWith(".pdf");
      await checked(url(key), {
        method: "PUT",
        body: new Uint8Array(bytes),
        headers: {
          "Cache-Control": pdf ? "private, no-store" : "private, max-age=3600",
          ...(pdf
            ? { "Content-Disposition": 'attachment; filename="embota.pdf"' }
            : {}),
          "Content-Type": pdf
            ? "application/pdf"
            : bytes[0] === 255
              ? "image/jpeg"
              : "image/png",
        },
      });
    },
    async sign(key: string, name = "embota.pdf") {
      // Start links on the half hour so that browsers can reuse a downloaded picture.
      // Each link works for 30 to 60 minutes after it is created.
      const window = 30 * 60_000;
      const datetime = new Date(Math.floor(Date.now() / window) * window)
        .toISOString()
        .replace(/[:-]|\.\d{3}/g, "");
      const pdf = key.endsWith(".pdf");
      const target = new URL(url(key));
      target.searchParams.set("X-Amz-Expires", "3600");
      target.searchParams.set(
        "response-cache-control",
        pdf ? "private, no-store" : "private, max-age=3600",
      );
      if (pdf) {
        target.searchParams.set(
          "response-content-disposition",
          `attachment; filename="${name}"`,
        );
        target.searchParams.set("response-content-type", "application/pdf");
      }
      const signed = (
        await client.sign(target.toString(), {
          method: "GET",
          aws: { signQuery: true, datetime },
        })
      ).url;
      return signed;
    },
    async clear() {
      for (;;) {
        const { keys } = await list("max-keys=100");
        if (!keys.length) return;
        for (let i = 0; i < keys.length; i += 8)
          await Promise.all(
            keys
              .slice(i, i + 8)
              .map((key) => checked(url(key), { method: "DELETE" })),
          );
      }
    },
  };
}
