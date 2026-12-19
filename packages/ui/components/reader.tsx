"use client";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { type ReactNode, useState } from "react";
export function Reader({
  pages,
  spread = false,
}: {
  pages: ReactNode[];
  spread?: boolean;
}) {
  const [at, setAt] = useState(0);
  const start = Math.min(at, Math.max(0, pages.length - 1));
  const step = spread && start > 0 ? 2 : 1;
  return (
    <div className="reader">
      <div key={start} className="leaves">
        {pages.slice(start, start + step)}
      </div>
      <div className="controls">
        <button
          type="button"
          aria-label="Previous page"
          disabled={!start}
          onClick={() => setAt(Math.max(0, start - (spread ? 2 : 1)))}
        >
          <ArrowLeft size={18} />
        </button>
        <span aria-live="polite">
          {!start
            ? "Cover"
            : "Page " +
              start +
              (step === 2 && start + 1 < pages.length
                ? " – " + (start + 1)
                : "")}{" "}
          <span className="of"> / {pages.length - 1}</span>
        </span>
        <button
          type="button"
          aria-label="Next page"
          disabled={start + step >= pages.length}
          onClick={() => setAt(start + step)}
        >
          <ArrowRight size={18} />
        </button>
      </div>
    </div>
  );
}
