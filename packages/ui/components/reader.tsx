"use client";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { type ReactNode, useState } from "react";
export function Reader({
  pages,
  renderAside,
  hasCover = true,
  labels = {
    previous: "Previous page",
    next: "Next page",
    page: "Page",
    cover: "Cover",
  },
}: {
  pages: ReactNode[];
  renderAside?: (pageNumber: number) => ReactNode;
  hasCover?: boolean;
  labels?: { previous: string; next: string; page: string; cover: string };
}) {
  const [at, setAt] = useState(0);
  const start = Math.min(at, Math.max(0, pages.length - 1));
  const pageNumber = hasCover ? start : start + 1;
  return (
    <>
      <div className="reader">
        <div key={start} className="leaves">
          {pages[start]}
        </div>
        <div className="controls">
          <button
            type="button"
            aria-label={labels.previous}
            disabled={!start}
            onClick={() => setAt(start - 1)}
          >
            <ArrowLeft size={18} />
          </button>
          <span aria-live="polite">
            {!pageNumber ? labels.cover : `${labels.page} ${pageNumber}`}{" "}
            <span className="of">
              {" "}
              / {hasCover ? pages.length - 1 : pages.length}
            </span>
          </span>
          <button
            type="button"
            aria-label={labels.next}
            disabled={start + 1 >= pages.length}
            onClick={() => setAt(start + 1)}
          >
            <ArrowRight size={18} />
          </button>
        </div>
      </div>
      {renderAside?.(pageNumber)}
    </>
  );
}
