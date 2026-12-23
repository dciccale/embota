import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useRef } from "react";
import { useLanguage } from "./language";

export function useStepHeading() {
  const heading = useRef<HTMLHeadingElement>(null);
  function focusHeading() {
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "nearest" });
    });
  }
  return { heading, focusHeading };
}

export function BookSteps({
  story,
  second,
}: {
  story: boolean;
  second: "character" | "pages";
}) {
  const es = useLanguage().lang === "es";
  const label =
    second === "pages"
      ? es
        ? "Páginas y formato"
        : "Pages and layout"
      : es
        ? "Protagonista"
        : "Main character";
  return (
    <ol
      className="book-steps"
      aria-label={es ? "Pasos del cuento" : "Book creation steps"}
    >
      <li aria-current={story ? "step" : undefined}>
        <span>{story ? 1 : <Check size={16} strokeWidth={3} />}</span>
        {es ? "Historia" : "Story"}
      </li>
      <li aria-current={story ? undefined : "step"}>
        <span>2</span>
        {label}
      </li>
    </ol>
  );
}

export function BookActions({
  back,
  busy,
  disabled,
  label,
}: {
  back?: () => void;
  busy: boolean;
  disabled?: boolean;
  label: string;
}) {
  const { lang } = useLanguage();
  return (
    <div className="book-step-actions">
      {back && (
        <button type="button" onClick={back} disabled={busy}>
          <ArrowLeft size={18} /> {lang === "es" ? "Atrás" : "Back"}
        </button>
      )}
      <button
        key={back ? "finish" : "next"}
        type="submit"
        className="primary"
        disabled={busy || disabled}
      >
        {label}
        <ArrowRight size={18} />
      </button>
    </div>
  );
}
