"use client";
import Link from "next/link";
import { useLanguage } from "@/components/language";
import { OpeningBook } from "@/components/opening-book";

export function BriefHeading({ privacy }: { privacy?: string }) {
  const { t } = useLanguage();
  return (
    <div className="heading">
      <span className="kicker">{t("New book")}</span>
      <h1>{t("What’s your story?")}</h1>
      <p>
        {t(
          "Describe your idea and the storyteller will write the story. If you’ve already written it, paste your manuscript and choose to keep your wording.",
        )}
      </p>
      {privacy && <p>{privacy}</p>}
      <Link className="edit-link" href="/sample">
        {t("Try editing Dandy’s story →")}
      </Link>
    </div>
  );
}

export function BriefLoading() {
  const { t } = useLanguage();
  return (
    <section className="new-book">
      <BriefHeading />
      <div className="card">
        <OpeningBook>{t("Opening the editor…")}</OpeningBook>
      </div>
    </section>
  );
}
