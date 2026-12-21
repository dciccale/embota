import { Sparkle } from "lucide-react";

export function OpeningBook({ children }: { children: string }) {
  return (
    <div className="opening-book" role="status">
      <div className="opening-spread" aria-hidden="true">
        <span className="opening-leaf">
          <Sparkle size={26} />
        </span>
        <span className="opening-leaf ruled" />
        <span className="opening-leaf ruled turning" />
      </div>
      {children}
    </div>
  );
}
