"use client";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { type ReactNode, useState } from "react";
export function Reader({
  pages,
  renderAside,
  spread = false,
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
  spread?: boolean;
  hasCover?: boolean;
  labels?: { previous: string; next: string; page: string; cover: string };
}) {
  const [at, setAt] = useState(0);
  const start = Math.min(at, Math.max(0, pages.length - 1));
  const pageNumber = hasCover ? start : start + 1;
  const step = spread && pageNumber > 0 ? 2 : 1;
  return (
    <>
      <div className="reader">
        <div key={start} className="leaves">
          {pages.slice(start, start + step)}
        </div>
        <div className="controls">
          <button
            type="button"
            aria-label={labels.previous}
            disabled={!start}
            onClick={() => setAt(Math.max(0, start - (spread ? 2 : 1)))}
          >
            <ArrowLeft size={18} />
          </button>
          <span aria-live="polite">
            {!pageNumber
              ? labels.cover
              : `${labels.page} ${pageNumber}` +
                (step === 2 && start + 1 < pages.length
                  ? ` – ${pageNumber + 1}`
                  : "")}{" "}
            <span className="of">
              {" "}
              / {hasCover ? pages.length - 1 : pages.length}
            </span>
          </span>
          <button
            type="button"
            aria-label={labels.next}
            disabled={start + step >= pages.length}
            onClick={() => setAt(start + step)}
          >
            <ArrowRight size={18} />
          </button>
        </div>
      </div>
      {renderAside?.(pageNumber)}
    </>
  );
}
