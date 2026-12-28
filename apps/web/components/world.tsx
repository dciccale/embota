"use client";
import { Atom, BookHeart, type LucideIcon } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { Locale } from "./copy";

export type World = "stories" | "science";
export const worldCookie = "embota-world";

// Runs before first paint so the chosen world never flashes.
export const worldScript = `try{var q=new URLSearchParams(location.search).get("world"),c=document.cookie.match(/(?:^|; )${worldCookie}=(stories|science)(?:;|$)/),w=q==="science"||q==="stories"?q:c?c[1]:document.documentElement.dataset.world||"stories";if(q==="science"||q==="stories")document.cookie="${worldCookie}="+q+"; Path=/; Max-Age=31536000; SameSite=Lax";document.documentElement.dataset.world=w}catch{}`;

const worlds: Record<World, { en: string; es: string; Icon: LucideIcon }> = {
  stories: { en: "Stories", es: "Cuentos", Icon: BookHeart },
  science: { en: "Science", es: "Ciencia", Icon: Atom },
};
const order: readonly World[] = ["stories", "science"];

function readDomWorld(): World {
  if (typeof document === "undefined") return "stories";
  return document.documentElement.dataset.world === "science"
    ? "science"
    : "stories";
}

function saveWorld(world: World) {
  document.documentElement.dataset.world = world;
  // biome-ignore lint/suspicious/noDocumentCookie: Shared with /app so the studio opens in the same world.
  document.cookie = `${worldCookie}=${world}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

type WorldContextValue = {
  world: World;
  choose: (world: World) => void;
};

const WorldContext = createContext<WorldContextValue>({
  world: "stories",
  choose: () => {},
});

export const useWorld = () => useContext(WorldContext);

export function WorldProvider({ children }: { children: ReactNode }) {
  const [world, setWorld] = useState<World>("stories");
  useEffect(() => {
    setWorld(readDomWorld());
  }, []);
  const choose = useCallback((next: World) => {
    saveWorld(next);
    setWorld(next);
  }, []);
  return <WorldContext value={{ world, choose }}>{children}</WorldContext>;
}

// An open sample book always shows its own world, just like in the studio.
export function ForceWorld({ world }: { world: World }) {
  const { choose } = useWorld();
  useEffect(() => {
    choose(world);
  }, [world, choose]);
  return null;
}

export function WorldSwitch({ lang, to }: { lang: Locale; to?: string }) {
  const { world, choose } = useWorld();
  const label = lang === "es" ? "Tipo de libro" : "Kind of book";
  return (
    <nav className="world-switch" aria-label={label}>
      {order.map((id) => {
        const { Icon } = worlds[id];
        const name = worlds[id][lang];
        if (to)
          return (
            <a
              key={id}
              href={to}
              data-world-option={id}
              aria-current={id === world || undefined}
              title={name}
              onClick={() => choose(id)}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{name}</span>
            </a>
          );
        return (
          <button
            key={id}
            type="button"
            data-world-option={id}
            aria-pressed={id === world}
            title={name}
            onClick={() => choose(id)}
          >
            <Icon size={17} aria-hidden="true" />
            <span>{name}</span>
          </button>
        );
      })}
    </nav>
  );
}
