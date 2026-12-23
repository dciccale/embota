"use client";
import { Download } from "lucide-react";
import { useLanguage } from "@/components/language";
import { scenes } from "./board";
import { Reader } from "./spreads";
import { type Story, useAssets } from "./studio";

// Members who cannot edit a moved book read it here.
export function SharedBook({ story }: { story: Story }) {
  const { t } = useLanguage();
  const { book, pages, characters, latest } = story;
  const asset = useAssets(book._id, [
    book.coverKey ?? characters[0]?.sheetImageKey,
    ...pages.map((page) => page.version?.imageKey),
    latest?.pdfKey,
  ]);
  const link = asset(latest?.pdfKey)?.url;
  return (
    <>
      <div className="row">
        <p>
          {t("You can read this book. Its author chooses who can edit it.")}
        </p>
        {link && (
          <a className="button primary" href={link} download>
            <Download size={17} />{" "}
            {t(
              latest?.format === "digital"
                ? "Download digital PDF"
                : "Download print-shop PDF",
            )}
          </a>
        )}
      </div>
      <Reader story={story} items={scenes(story)} asset={asset} />
    </>
  );
}
