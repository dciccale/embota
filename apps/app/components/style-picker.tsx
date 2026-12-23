import { Check, X, ZoomIn } from "lucide-react";
import Image from "next/image";
import { useRef } from "react";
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
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = styles.find(([style]) => style === value);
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
      {selected ? (
        <>
          <button
            className="style-enlarge"
            type="button"
            aria-haspopup="dialog"
            onClick={() => dialog.current?.showModal()}
          >
            <ZoomIn size={17} /> {t("View larger")}
          </button>
          <dialog ref={dialog} aria-label={t(selected[0])}>
            <div className="row">
              <strong>{t(selected[0])}</strong>
              <button
                type="button"
                aria-label={t("Close")}
                onClick={() => dialog.current?.close()}
              >
                <X size={20} />
              </button>
            </div>
            <Image
              src={`/app/styles/${selected[1]}.webp`}
              alt={t(selected[0])}
              width={800}
              height={600}
              unoptimized
            />
          </dialog>
        </>
      ) : (
        <small>{value}</small>
      )}
    </fieldset>
  );
}
