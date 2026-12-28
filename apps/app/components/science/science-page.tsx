import {
  type Anchor,
  addressOf,
  captionsFor,
  type Edit,
  pageColors,
  pageSize,
  pill,
  placeNames,
  type Rgb,
  smallestText,
  textSizeFor,
  thingsFor,
} from "@embota/world-science";
import {
  type CSSProperties,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Art, type Asset } from "../studio";

// The browser shows each page as the PDF prints it. The numbers are points.
const { width: W, height: H } = pageSize;
const css = (color: Rgb) =>
  `rgb(${color.map((part) => Math.round(part * 255)).join(" ")})`;
let ruler: CanvasRenderingContext2D | null | undefined;
function widthOf(word: string) {
  ruler ??= document.createElement("canvas").getContext("2d");
  if (!ruler) return word.length * pill.size * 0.6;
  ruler.font = `900 ${pill.size}px "Nunito Variable"`;
  return ruler.measureText(word).width;
}

export type Look = { paper: string; accent: string };
function Sheet({
  look,
  className,
  children,
}: {
  look: Look;
  className?: string;
  children: ReactNode;
}) {
  const { paper, ink, accent, chosen } = pageColors(look);
  return (
    <div
      className="science-page"
      style={
        {
          "--page-paper": css(paper),
          "--page-ink": css(ink),
          "--page-accent": css(accent),
          "--page-point": css(chosen),
          "--page-wide": W,
          aspectRatio: W / H,
        } as CSSProperties
      }
    >
      <div className={className}>{children}</div>
    </div>
  );
}

// Uses the largest text that fits, as the PDF does. A new text needs a new key.
function Fitted({
  largest,
  smallest,
  className,
  onFit,
  children,
}: {
  largest: number;
  smallest: number;
  className: string;
  // False when the smallest text is still too long.
  onFit?: (fits: boolean) => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const report = useRef(onFit);
  useLayoutEffect(() => {
    report.current = onFit;
  }, [onFit]);
  useLayoutEffect(() => {
    const area = box.current;
    if (!area) return;
    const fit = () => {
      if (!area.clientHeight) return;
      const fits = (size: number) => {
        area.style.setProperty("--text", String(size));
        return area.scrollHeight <= area.clientHeight + 1;
      };
      let size = largest;
      while (!fits(size) && size > smallest) size -= 0.5;
      report.current?.(size > smallest || fits(size));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(area);
    return () => observer.disconnect();
  }, [largest, smallest]);
  return (
    <div ref={box} className={className}>
      {children}
    </div>
  );
}

function Names({ labels }: { labels: Anchor[] }) {
  const { lines, under } = useMemo(() => placeNames(labels, widthOf), [labels]);
  const high = pill.height;
  return (
    <svg viewBox={`0 0 ${W} ${W}`} aria-hidden="true">
      {lines.map(({ a, left, top, width }, i) => {
        const [x, y] = [a.x * W, a.y * W];
        const line = {
          x1: Math.min(Math.max(x, left + 10), left + width - 10),
          y1: y > top + high / 2 ? top + high : top,
          x2: x,
          y2: y,
        };
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: Two parts can have the same name.
          <g key={i}>
            <line {...line} className="name-halo" />
            <line {...line} className="name-line" />
            <circle cx={x} cy={y} r={4.6} />
          </g>
        );
      })}
      {[...under, ...lines].map(({ a, left, top, width }, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: Two parts can have the same name.
        <g key={i}>
          <rect x={left} y={top} width={width} height={high} rx={high / 2} />
          <text x={left + 11} y={top + 16.6} fontSize={pill.size}>
            {a.word}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function SpreadPage({
  look,
  spread,
  number,
  image,
  labels,
  age,
  language,
  scaleNote,
  alt,
  onFit,
  children,
}: {
  look: Look;
  spread: Edit["spreads"][number];
  number: number;
  image?: Asset;
  labels: Anchor[];
  age: number;
  language: string;
  scaleNote: boolean;
  alt: string;
  onFit?: (fits: boolean) => void;
  // Tools on top of the picture.
  children?: ReactNode;
}) {
  return (
    <Sheet look={look} className="science-spread">
      <div className="science-picture">
        <Art image={image} alt={alt} loading="eager" />
        <Names labels={labels} />
        {scaleNote && <small>{captionsFor(language).scale}</small>}
        {children}
      </div>
      <Fitted
        key={JSON.stringify(spread)}
        className="science-text"
        largest={textSizeFor(age)}
        smallest={smallestText}
        onFit={onFit}
      >
        <h4>{spread.heading}</h4>
        <p>{spread.body}</p>
        {spread.aside && <aside>{spread.aside}</aside>}
      </Fitted>
      <b>{number}</b>
    </Sheet>
  );
}

export type Source = { url: string; title: string };
export function LastPage({
  look,
  text,
  sources,
  language,
  onFit,
}: {
  look: Look;
  text: Edit;
  sources: Source[];
  language: string;
  onFit?: (fits: boolean) => void;
}) {
  const say = captionsFor(language);
  const { tryIt, words } = text;
  return (
    <Sheet look={look} className="science-back">
      <Fitted
        key={JSON.stringify(text)}
        className="science-text"
        largest={19}
        smallest={8}
        onFit={onFit}
      >
        <h4>{tryIt.title}</h4>
        <p>
          {say.adult} {say.need}: {thingsFor(tryIt.need).join(", ")}.
        </p>
        <ol>
          {tryIt.steps.map((step, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: The place is the identity of a step.
            <li key={i}>{step}</li>
          ))}
        </ol>
        <p>
          <strong>
            {say.why} {tryIt.why}
          </strong>
        </p>
        <h5>{say.words}</h5>
        {words.map(({ word, meaning }, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: The place is the identity of a word.
          <p key={i}>
            {word}: {meaning}
          </p>
        ))}
      </Fitted>
      <footer>
        <strong>{say.adults}</strong>
        {sources.map(({ url }) => (
          <span key={url}>{addressOf(url)}</span>
        ))}
      </footer>
    </Sheet>
  );
}

// A point that a parent can move with the mouse, a finger or the arrow keys.
export function NamePoint({
  label,
  text,
  selected,
  onSelect,
  onMove,
}: {
  label: Anchor;
  text: string;
  selected: boolean;
  onSelect: () => void;
  onMove: (x: number, y: number) => void;
}) {
  const [held, hold] = useState(false);
  const inside = (n: number) =>
    Math.round(Math.min(0.99, Math.max(0.01, n)) * 1000) / 1000;
  return (
    <button
      type="button"
      className="name-point"
      aria-label={text}
      aria-pressed={selected}
      style={{ left: `${label.x * 100}%`, top: `${label.y * 100}%` }}
      onFocus={onSelect}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        onSelect();
        hold(true);
      }}
      onPointerMove={(event) => {
        const area = event.currentTarget.parentElement?.getBoundingClientRect();
        if (!held || !area?.width) return;
        onMove(
          inside((event.clientX - area.left) / area.width),
          inside((event.clientY - area.top) / area.height),
        );
      }}
      onPointerUp={() => hold(false)}
      onPointerCancel={() => hold(false)}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 0.05 : 0.01;
        const [x, y] =
          {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, -step],
            ArrowDown: [0, step],
          }[event.key] ?? [];
        if (x === undefined || y === undefined) return;
        event.preventDefault();
        onMove(inside(label.x + x), inside(label.y + y));
      }}
    />
  );
}
