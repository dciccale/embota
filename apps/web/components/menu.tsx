"use client";
import { Menu } from "lucide-react";
import { type ReactNode, useRef } from "react";

export function MobileMenu({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDetailsElement>(null);
  function close() {
    if (panel.current) panel.current.open = false;
  }
  return (
    <details
      className="mobile-menu"
      ref={panel}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          close();
          panel.current?.querySelector("summary")?.focus();
        }
      }}
    >
      <summary aria-label={label}>
        <Menu />
      </summary>
      <nav onClickCapture={close}>{children}</nav>
    </details>
  );
}
