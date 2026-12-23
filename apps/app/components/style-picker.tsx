import { Check, ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import { useLanguage } from "./language";
import "./style-picker.css";

const styles = [
  ["Gouache", "gouache"],
  ["Watercolor", "watercolor"],
  ["Paper cutout", "paper-cutout"],
  ["Colored pencil", "colored-pencil"],
  ["Vintage comic", "vintage-comic"],
] as const;

export function StylePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (style: string) => void;
}) {
  const { t } = useLanguage();
  const selected = styles.findIndex(([style]) => style === value);
  return (
    <fieldset className="style-picker">
      <legend>{t("Illustration style")}</legend>
      <div className="style-options">
        {styles.map(([style, image]) => (
          <label key={style}>
            <input
              type="radio"
              name="artStylePreset"
              value={style}
              checked={value === style}
              onChange={() => onChange(style)}
            />
            <Image
              src={`/app/styles/${image}.webp`}
              alt=""
              width={160}
              height={120}
              unoptimized
            />
            {value === style && <Check size={22} strokeWidth={3} />}
            <span>{t(style)}</span>
          </label>
        ))}
      </div>
      {selected < 0 && <small>{value}</small>}
      <StyleGallery selected={selected} onChange={onChange} />
    </fieldset>
  );
}

function StyleGallery({
  selected,
  onChange,
}: {
  selected: number;
  onChange: (style: string) => void;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [index, setIndex] = useState(0);
  const [style, image] = styles[index] ?? styles[0];
  function step(direction: number) {
    setIndex((i) => (i + direction + styles.length) % styles.length);
  }
  return (
    <>
      <button
        className="style-enlarge"
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setIndex(Math.max(0, selected));
          dialog.current?.showModal();
        }}
      >
        <Maximize2 size={17} /> {t("View style gallery")}
      </button>
      <dialog
        ref={dialog}
        className="style-gallery"
        aria-label={t("Illustration style")}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          step(event.key === "ArrowRight" ? 1 : -1);
        }}
      >
        <div className="gallery-title" aria-live="polite" aria-atomic="true">
          <strong>{t(style)}</strong>
          <span>
            {index + 1} / {styles.length}
          </span>
        </div>
        <button
          className="gallery-close"
          type="button"
          aria-label={t("Close")}
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <button
          className="gallery-prev"
          type="button"
          aria-label={t("Previous style")}
          onClick={() => step(-1)}
        >
          <ChevronLeft />
        </button>
        <Image
          className="gallery-art"
          src={`/app/styles/gallery/${image}.webp`}
          alt={t(style)}
          width={1600}
          height={1200}
          draggable={false}
          unoptimized
          onPointerDown={(event) => {
            if (!event.isPrimary) return;
            start.current = { x: event.clientX, y: event.clientY };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerCancel={() => {
            start.current = null;
          }}
          onPointerUp={(event) => {
            if (!start.current || !event.isPrimary) return;
            const dx = event.clientX - start.current.x;
            const dy = event.clientY - start.current.y;
            start.current = null;
            if (Math.abs(dx) > Math.max(40, Math.abs(dy)))
              step(dx < 0 ? 1 : -1);
          }}
        />
        <button
          className="gallery-next"
          type="button"
          aria-label={t("Next style")}
          onClick={() => step(1)}
        >
          <ChevronRight />
        </button>
        <div className="gallery-strip">
          {styles.map(([name, file], i) => (
            <button
              type="button"
              key={name}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
            >
              <Image
                src={`/app/styles/${file}.webp`}
                alt={t(name)}
                width={80}
                height={60}
                unoptimized
              />
            </button>
          ))}
        </div>
        <button
          className="gallery-apply"
          type="button"
          onClick={() => {
            dialog.current?.close();
            if (selected !== index) onChange(style);
          }}
        >
          <Check size={18} /> {t("Use this style")}
        </button>
      </dialog>
    </>
  );
}
