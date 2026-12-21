"use client";
import { ConvexError } from "convex/values";
import { useLanguage } from "@/components/language";

export default function StudioError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const { t, label } = useLanguage();
  // Only these messages are written for the author.
  const reason =
    error instanceof ConvexError && typeof error.data === "string"
      ? label(error.data)
      : t("We couldn’t show this page. Your saved work is safe.");
  return (
    <main>
      <section className="card stack active-account" role="alert">
        <h1>{t("Something went wrong")}</h1>
        <p>{reason}</p>
        <div className="cluster">
          <button type="button" className="primary" onClick={() => retry()}>
            {t("Try again")}
          </button>
          {/* A full page load also clears a broken session or connection. */}
          <a className="button" href="/app">
            {t("Back to library")}
          </a>
        </div>
      </section>
    </main>
  );
}
