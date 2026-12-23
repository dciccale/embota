"use client";
import { ArrowLeft, ArrowRight, Maximize2, X } from "lucide-react";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

export type BookReaderLabels = {
  previous: string;
  next: string;
  page: string;
  cover: string;
  open: string;
  close: string;
};
type BookPage = { id: string; content: ReactNode };
type Size = { width: number; spread: boolean };
type Drag = { leaf: number; amount: number };
type Book = {
  title: string;
  pages: BookPage[];
  hasCover: boolean;
  // Page width divided by page height.
  ratio: number;
  labels: BookReaderLabels;
};

// Space around the pages for the cover boards and the paper edges.
const margin = { x: 14, y: 8 };
// Pages this many leaves away are ready before the reader gets to them.
const nearby = 2;

function fit(
  width: number,
  height: number,
  ratio: number,
  onePage: boolean,
): Size {
  const tallest = (height - 2 * margin.y) * ratio;
  const single = Math.max(0, Math.min(width - 2 * margin.x, tallest));
  const double = Math.max(0, Math.min(width / 2 - margin.x, tallest));
  // Show two pages only while they stay large enough to read.
  const spread =
    !onePage && (double >= 380 || (double >= 200 && double >= single * 0.62));
  return { width: Math.floor(spread ? double : single), spread };
}

function Face({
  page,
  side,
  visible,
}: {
  page?: BookPage;
  side: "front" | "back";
  visible: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const id = page?.id;
  // Show the words and the picture together, when the picture is complete.
  useLayoutEffect(() => {
    const face = ref.current;
    if (!face || !id) return;
    const check = () =>
      setReady([...face.querySelectorAll("img")].every((img) => img.complete));
    check();
    face.addEventListener("load", check, true);
    face.addEventListener("error", check, true);
    return () => {
      face.removeEventListener("load", check, true);
      face.removeEventListener("error", check, true);
    };
  }, [id]);
  return (
    <div
      ref={ref}
      className="book-face"
      data-side={side}
      data-ready={!page || ready}
      inert={!visible}
    >
      {page && <div className="book-content">{page.content}</div>}
    </div>
  );
}

function Leaves({
  pages,
  at,
  size,
  ratio,
  drag,
}: {
  pages: BookPage[];
  at: number;
  size: Size;
  ratio: number;
  drag: Drag | null;
}) {
  const { width, spread } = size;
  const total = spread ? Math.ceil(pages.length / 2) : pages.length;
  const book = useRef<HTMLDivElement>(null);
  const leaves = useRef<(HTMLDivElement | null)[]>([]);
  // How far each leaf is turned, from 0 to 1.
  const turns = useRef<{ angle: number; speed: number }[]>([]);

  useLayoutEffect(() => {
    let frame = 0;
    let before = 0;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const goal = (i: number) =>
      drag?.leaf === i ? drag.amount : i < at ? 1 : 0;
    const state = Array.from(
      { length: total },
      (_, i) => turns.current[i] ?? { angle: goal(i), speed: 0 },
    );
    turns.current = state;
    function draw() {
      state.forEach(({ angle }, i) => {
        const leaf = leaves.current[i];
        if (!leaf) return;
        leaf.style.transform = `rotateY(${-180 * angle}deg)`;
        // The order changes when the leaf stands straight up.
        leaf.style.zIndex = String(angle < 0.5 ? total - i : i + 1);
        leaf.style.visibility = !spread && angle >= 0.5 ? "hidden" : "";
        leaf.style.setProperty(
          "--shade",
          String(Math.sin(Math.PI * Math.min(1, Math.max(0, angle))) * 0.34),
        );
      });
      // A closed book sits in the center. It moves aside as the cover opens.
      const closed = spread ? 1 - (state[0]?.angle ?? 0) : 0;
      if (book.current)
        book.current.style.transform = closed
          ? `translateX(${(-closed * width) / 2}px)`
          : "";
    }
    function step(now: number) {
      const time = Math.min(before ? (now - before) / 1000 : 1 / 60, 1 / 30);
      before = now;
      let moving = false;
      state.forEach((turn, i) => {
        // On one page, a leaf that comes back is hidden until halfway.
        // Start there, so that the page moves immediately.
        if (!spread && goal(i) === 0 && turn.angle > 0.5) {
          turn.angle = 0.5;
          turn.speed = 0;
        }
        const distance = goal(i) - turn.angle;
        if (
          still ||
          drag?.leaf === i ||
          (Math.abs(distance) < 0.001 && Math.abs(turn.speed) < 0.01)
        ) {
          turn.angle = goal(i);
          turn.speed = 0;
          return;
        }
        // A spring that stops without a bounce. On one page, only the first
        // half of a forward turn is visible, so it is slower.
        const [pull, brake] = !spread && goal(i) === 1 ? [24, 9.8] : [56, 15];
        turn.speed += (pull * distance - brake * turn.speed) * time;
        turn.angle += turn.speed * time;
        moving = true;
      });
      draw();
      if (moving) frame = requestAnimationFrame(step);
    }
    draw();
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [at, drag, total, spread, width]);

  const edge = (count: number) => Math.min(8, Math.max(0, count) * 1.2);
  return (
    <div
      ref={book}
      className="book"
      data-spread={spread}
      style={
        {
          width: spread ? width * 2 : width,
          height: Math.round(width / ratio),
          perspective: width * 5,
          "--page": `${width}px`,
          "--page-size": width,
          "--turned": `${edge(at - 1)}px`,
          "--unturned": `${edge(total - at - 1)}px`,
        } as React.CSSProperties
      }
    >
      <div className="book-back" />
      {Array.from({ length: total }, (_, i) => {
        const front = pages[spread ? i * 2 : i];
        const back = spread ? pages[i * 2 + 1] : undefined;
        const near = i >= at - nearby - 1 && i <= at + nearby;
        return (
          <div
            key={front?.id}
            ref={(leaf) => {
              leaves.current[i] = leaf;
            }}
            className="book-leaf"
            data-board={i === 0}
          >
            <Face
              side="front"
              page={near ? front : undefined}
              visible={i === at}
            />
            <Face
              side="back"
              page={near ? back : undefined}
              visible={i === at - 1}
            />
          </div>
        );
      })}
      {spread && <div className="book-edge" />}
    </div>
  );
}

function BookView({
  title,
  pages,
  hasCover,
  ratio,
  labels,
  page,
  goTo,
  onePage = false,
  renderTools,
  children,
}: Book & {
  page: number;
  onePage?: boolean;
  goTo: (page: number) => void;
  renderTools?: (pageNumbers: number[]) => ReactNode;
  children: ReactNode;
}) {
  const view = useRef<HTMLDivElement>(null);
  const limit = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<Size>();
  const [drag, setDrag] = useState<Drag | null>(null);
  const press = useRef<{ x: number; y: number; time: number } | null>(null);
  const dragged = useRef(false);

  useLayoutEffect(() => {
    const area = view.current;
    const tallest = limit.current;
    if (!area || !tallest) return;
    const measure = () => {
      const next = fit(area.clientWidth, tallest.offsetHeight, ratio, onePage);
      setSize((old) =>
        old?.width === next.width && old.spread === next.spread ? old : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    observer.observe(tallest);
    return () => observer.disconnect();
  }, [ratio, onePage]);

  const spread = !!size?.spread;
  const current = Math.min(page, pages.length - 1);
  // The number of leaves on the left side.
  const at = spread ? Math.ceil(current / 2) : current;
  const last = spread ? Math.floor(pages.length / 2) : pages.length - 1;
  const shown = (spread ? [at * 2 - 1, at * 2] : [at]).filter(
    (i) => i >= 0 && i < pages.length,
  );
  const numbers = shown
    .map((i) => (hasCover ? i : i + 1))
    .filter((number) => number > 0);
  function turn(to: number) {
    const next = Math.min(last, Math.max(0, to));
    if (next !== at) goTo(spread ? Math.max(0, next * 2 - 1) : next);
  }
  function onKeyDown(event: KeyboardEvent) {
    const to = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      Home: 0,
      End: last,
    }[event.key];
    if (to === undefined || event.altKey || event.metaKey || event.ctrlKey)
      return;
    event.preventDefault();
    turn(to);
  }
  function onPointerDown(event: PointerEvent) {
    dragged.current = false;
    if (!event.isPrimary || event.button) return;
    press.current = {
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
    };
  }
  function onPointerMove(event: PointerEvent) {
    const start = press.current;
    if (!start || !size || !event.isPrimary) return;
    const x = event.clientX - start.x;
    if (!dragged.current) {
      if (Math.abs(x) < 8 || Math.abs(x) < Math.abs(event.clientY - start.y))
        return;
      dragged.current = true;
      view.current?.setPointerCapture(event.pointerId);
    }
    const moved = Math.min(1, Math.abs(x) / (size.width * 1.5));
    if (x < 0 && at < last) setDrag({ leaf: at, amount: moved });
    else if (x > 0 && at > 0)
      // On one page, the previous leaf becomes visible halfway through its turn.
      setDrag({ leaf: at - 1, amount: (spread ? 1 : 0.5) - moved });
    else setDrag(null);
  }
  function onPointerUp(event: PointerEvent) {
    const start = press.current;
    press.current = null;
    setDrag(null);
    if (!start || !dragged.current || !size) return;
    const x = event.clientX - start.x;
    const speed = Math.abs(x) / Math.max(1, event.timeStamp - start.time);
    if (Math.abs(x) > size.width * 0.3 || (Math.abs(x) > 24 && speed > 0.35))
      turn(x < 0 ? at + 1 : at - 1);
  }
  function onPointerCancel() {
    press.current = null;
    setDrag(null);
  }
  const tap = (to: number) => () => {
    if (!dragged.current) turn(to);
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: A fieldset is for form fields.
    <div
      className="book-reader"
      role="group"
      aria-label={title}
      onKeyDown={onKeyDown}
    >
      <div
        ref={view}
        className="book-view"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        <span ref={limit} className="book-limit" />
        {size && size.width > 0 && (
          <Leaves
            key={String(spread)}
            pages={pages}
            at={at}
            size={size}
            ratio={ratio}
            drag={drag}
          />
        )}
        <button
          type="button"
          className="book-tap"
          tabIndex={-1}
          aria-hidden="true"
          disabled={at === 0}
          onClick={tap(at - 1)}
        />
        <button
          type="button"
          className="book-tap"
          tabIndex={-1}
          aria-hidden="true"
          disabled={at === last}
          onClick={tap(at + 1)}
        />
      </div>
      <div className="book-controls">
        <div className="book-tools" data-actions={!!renderTools}>
          {renderTools?.(numbers)}
        </div>
        <div className="book-turns">
          <button
            type="button"
            aria-label={labels.previous}
            aria-disabled={at === 0}
            onClick={() => turn(at - 1)}
          >
            <ArrowLeft size={18} />
          </button>
          <span aria-live="polite">
            {numbers.length ? (
              <>
                {labels.page} {numbers.join(" – ")}{" "}
                <span className="of">
                  / {hasCover ? pages.length - 1 : pages.length}
                </span>
              </>
            ) : (
              labels.cover
            )}
          </span>
          <button
            type="button"
            aria-label={labels.next}
            aria-disabled={at === last}
            onClick={() => turn(at + 1)}
          >
            <ArrowRight size={18} />
          </button>
        </div>
        <div className="book-tools">{children}</div>
      </div>
    </div>
  );
}

/**
 * A picture book with pages that turn. It shows two pages when there is room
 * and one page on small screens. Full screen always shows one page. The size
 * does not change while pictures load.
 */
export function BookReader({
  renderTools,
  ...book
}: Book & {
  // Actions for the visible pages. They are not in the full screen view.
  renderTools?: (pageNumbers: number[]) => ReactNode;
}) {
  const [page, goTo] = useState(0);
  const [full, setFull] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (full) dialog.current?.showModal();
  }, [full]);
  const { labels, title, pages } = book;
  if (!pages.length) return null;
  return (
    <>
      <BookView {...book} page={page} goTo={goTo} renderTools={renderTools}>
        <button
          type="button"
          className="book-open"
          aria-label={labels.open}
          title={labels.open}
          onClick={() => setFull(true)}
        >
          <Maximize2 size={17} />
        </button>
      </BookView>
      {full && (
        <dialog
          ref={dialog}
          className="book-screen"
          aria-label={title}
          onClose={() => setFull(false)}
        >
          <BookView {...book} page={page} goTo={goTo} onePage>
            <button
              type="button"
              className="book-open"
              aria-label={labels.close}
              title={labels.close}
              onClick={() => dialog.current?.close()}
            >
              <X size={19} />
            </button>
          </BookView>
        </dialog>
      )}
    </>
  );
}
