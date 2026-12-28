import { Check, Sparkles } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import { useLanguage } from "./language";

// One member of the team works, and the others show what they finished.
export function TeamProgress({
  lead,
  name,
  title,
  team,
  inLine,
  hint,
  children,
}: {
  lead: string;
  name: string;
  title: string;
  team: { id: string; name: string; done: string | null }[];
  inLine: boolean;
  hint?: string;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <section className="generation stage" aria-label={t("Book progress")}>
      <div className="generation-focus">
        <div className="generation-portrait" key={lead}>
          <Image
            unoptimized
            src={`/app/studio/${lead}.webp`}
            alt=""
            width={196}
            height={196}
          />
          <Sparkles aria-hidden="true" size={30} />
        </div>
        <div role="status" aria-atomic="true">
          <span className="kicker">{name}</span>
          <h2>{title}</h2>
          {children}
        </div>
      </div>
      {inLine && (
        <p>
          {t(
            "The illustration service is busy. Your book is in line and will continue automatically.",
          )}
        </p>
      )}
      <ul
        className="creative-team generation-team"
        aria-label={t("Team activity")}
      >
        {team.map(({ id, name, done }) => {
          const active = lead === id;
          return (
            <li
              className="team-member"
              key={id}
              aria-current={active ? "step" : undefined}
            >
              <Image
                unoptimized
                src={`/app/studio/${id}.webp`}
                alt=""
                width={64}
                height={64}
              />
              <div>
                <strong>{name}</strong>
                <small>
                  {active ? (
                    <span className="activity-dot" />
                  ) : done ? (
                    <Check size={15} aria-hidden="true" />
                  ) : null}
                  {active ? t("Working now") : (done ?? t("Waiting"))}
                </small>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="hint">
        {hint}{" "}
        {t(
          "Work continues if you close this tab. You can return from your library.",
        )}
      </p>
    </section>
  );
}
