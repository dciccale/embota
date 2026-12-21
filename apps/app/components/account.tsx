import { headers } from "next/headers";
import Image from "next/image";
import { AccountForm, SecureConnectionNotice } from "./account-form";
import { LanguageSwitcher } from "./language";

async function needsHttps() {
  if (process.env.NODE_ENV !== "development") return false;
  // The dev client can stall before hydration on a LAN address. Render
  // the explanation on the server, including when the site proxies /app.
  const request = await headers();
  const host = request.get("x-forwarded-host") || request.get("host");
  return (
    request.get("x-forwarded-proto") === "http" &&
    !!host &&
    !/^(?:([a-z0-9-]+\.)*localhost|127(?:\.\d+){3}|\[::1\])(?::\d+)?$/i.test(
      host,
    )
  );
}

export async function Account({ mode }: { mode: "sign-in" | "sign-up" }) {
  return (
    <main className="account">
      <div className="row">
        <a className="brand" href="/">
          <Image
            unoptimized
            src="/app/embota.svg"
            alt=""
            width={49}
            height={44}
          />
          embota
        </a>
        <LanguageSwitcher />
      </div>
      {(await needsHttps()) ? (
        <SecureConnectionNotice />
      ) : (
        <AccountForm mode={mode} />
      )}
    </main>
  );
}
