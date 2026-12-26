import {
  type Brief,
  compositionLabels,
  compositions,
  counts,
  geometry,
  type Page,
} from "@embota/world-stories";
import { useLanguage } from "@/components/language";
import type { Message } from "./messages";

type Layout = Page["layout"];
const modes = {
  auto: {
    sample: ["split-vertical", "single"],
    hint: "Let the story set the pace.",
  },
  "full-page": {
    sample: ["single", "single"],
    hint: "One illustration on each page.",
  },
  mixed: {
    sample: ["single", "wide-top"],
    hint: "Mix big scenes with smaller moments.",
  },
  comic: {
    sample: ["three-panel", "grid-four"],
    hint: "Tell most scenes in a sequence of panels.",
  },
} satisfies Record<Brief["composition"], { sample: Layout[]; hint: Message }>;

export function LayoutIcon({ layout }: { layout: Layout }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 36" width="48" height="36">
      {Array.from({ length: counts[layout] }, (_, i) => {
        const { x, y, w, h } = geometry(layout, i);
        return (
          <rect
            key={`${x}-${y}`}
            x={x * 48 + 1}
            y={y * 36 + 1}
            width={w * 48 - 2}
            height={h * 36 - 2}
            rx={2}
            fill="currentColor"
            fillOpacity={i % 2 ? 0.4 : 0.8}
          />
        );
      })}
    </svg>
  );
}

export function CompositionPicker({
  initial = "auto",
}: {
  initial?: Brief["composition"];
}) {
  const { t, label } = useLanguage();
  return (
    <fieldset className="composition fields">
      <legend>{t("Page composition")}</legend>
      {compositions.map((mode) => {
        const { sample, hint } = modes[mode];
        return (
          <label key={mode}>
            <input
              type="radio"
              name="composition"
              value={mode}
              defaultChecked={mode === initial}
            />
            <span className="layout-samples">
              {sample.map((layout, i) => (
                <LayoutIcon
                  key={`${mode}-${i ? "right" : "left"}`}
                  layout={layout}
                />
              ))}
            </span>
            {label(compositionLabels[mode])}
            <small>{t(hint)}</small>
          </label>
        );
      })}
    </fieldset>
  );
}
