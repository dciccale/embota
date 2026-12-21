"use client";

import * as Avatar from "@radix-ui/react-avatar";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { BookOpen, CircleUserRound, Globe2, LogOut } from "lucide-react";
import type { Language } from "../lib/language";

type Props = {
  lang: Language;
  user: {
    fullName: string | null;
    primaryEmailAddress: { emailAddress: string } | null;
    imageUrl: string;
  };
  onProfile: () => void;
  onSignOut: () => void;
} & (
  | { from: "studio"; website: string }
  | { from: "website"; workspace: string | undefined }
);

export function AccountMenu(props: Props) {
  const { user, lang, onProfile, onSignOut } = props;
  const es = lang === "es";
  const email = user.primaryEmailAddress?.emailAddress;
  const name = user.fullName || email || (es ? "Cuenta" : "Account");
  return (
    <Menu.Root>
      <Menu.Trigger
        className="account-trigger"
        aria-label={es ? "Abrir menú de usuario" : "Open user menu"}
      >
        <Avatar.Root className="account-avatar">
          <Avatar.Image src={user.imageUrl} alt="" />
          <Avatar.Fallback>{name.charAt(0).toUpperCase()}</Avatar.Fallback>
        </Avatar.Root>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          className="account-menu"
          align="end"
          sideOffset={6}
          collisionPadding={10}
        >
          <Menu.Label className="account-identity">
            <strong>{name}</strong>
            {email && email !== name && <small>{email}</small>}
          </Menu.Label>
          <Menu.Item asChild>
            {props.from === "studio" ? (
              <a href={props.website} rel="external">
                <Globe2 size={18} aria-hidden />
                {es ? "Volver a la web" : "Back to website"}
              </a>
            ) : (
              <a href="/app">
                <BookOpen size={18} aria-hidden />
                <span>
                  {es ? "Mis libros" : "My books"}
                  {props.workspace && <small>{props.workspace}</small>}
                </span>
              </a>
            )}
          </Menu.Item>
          <Menu.Item onSelect={onProfile}>
            <CircleUserRound size={18} aria-hidden />
            {es ? "Gestionar cuenta" : "Manage account"}
          </Menu.Item>
          <Menu.Item onSelect={onSignOut}>
            <LogOut size={18} aria-hidden />
            {es ? "Cerrar sesión" : "Sign out"}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
