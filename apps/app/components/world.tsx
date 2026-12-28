"use client";
import { api } from "@embota/backend/api";
import { type WorldId, worldIds, worldOf } from "@embota/worlds";
import { useConvexAuth, useQuery } from "convex/react";
import { Atom, BookHeart, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import { useLanguage } from "./language";
import type { Message } from "./messages";
import { worldCookie } from "./world-cookie";

const worlds: Record<WorldId, [Message, LucideIcon]> = {
  stories: ["Stories", BookHeart],
  science: ["Science", Atom],
};
type Current = {
  world: WorldId;
  choose: (world: WorldId) => void;
};
const World = createContext<Current>({
  world: "stories",
  choose: () => {},
});
export const useWorld = () => useContext(World);

// The look, the library and the order form follow the chosen world.
export function WorldProvider({
  initial,
  children,
}: {
  initial: WorldId;
  children: ReactNode;
}) {
  const { bookId } = useParams<{ bookId?: string }>();
  const { isAuthenticated } = useConvexAuth();
  const story = useQuery(
    api.books.get,
    isAuthenticated && bookId ? { bookId } : "skip",
  );
  const [chosen, choose] = useState(initial);
  // An open book shows its own world, and the library after it does too.
  const opened = bookId && story ? worldOf(story.book) : undefined;
  const [last, setLast] = useState<WorldId>();
  if (opened !== last) {
    setLast(opened);
    if (opened) choose(opened);
  }
  useEffect(() => {
    // biome-ignore lint/suspicious/noDocumentCookie: The server reads this preference for the first paint.
    document.cookie = `${worldCookie}=${chosen}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [chosen]);
  const world = opened ?? chosen;
  return (
    <World value={{ world, choose }}>
      <div className="world" data-world={world}>
        {children}
      </div>
    </World>
  );
}

export function WorldSwitch({ to }: { to: string }) {
  const { t } = useLanguage();
  const { world, choose } = useWorld();
  return (
    <nav className="world-switch" aria-label={t("Kind of book")}>
      {worldIds.map((id) => {
        const [name, Icon] = worlds[id];
        return (
          <Link
            key={id}
            href={to}
            aria-current={id === world || undefined}
            title={t(name)}
            onNavigate={() => choose(id)}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{t(name)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
