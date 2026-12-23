"use client";
import { api } from "@embota/backend/api";
import { libraryLimits } from "@embota/backend/catalog";
import { useMutation } from "convex/react";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/language";
import { Studio, useTask } from "@/components/studio";

function NewLibrary() {
  const { t, lang } = useLanguage();
  const create = useMutation(api.workspaces.create);
  const router = useRouter();
  const task = useTask();
  return (
    <section className="library-settings stack">
      <div className="heading">
        <span className="kicker">{t("Shared library")}</span>
        <h1>{t("Make books together")}</h1>
        <p>
          {t(
            "A shared library is a shelf for your family or friends. Everyone you invite can read and edit its books. Your personal library stays private.",
          )}
        </p>
        <p>
          {lang === "es"
            ? `Es gratis. Puedes tener hasta ${libraryLimits.owned} bibliotecas compartidas, con un máximo de ${libraryLimits.people} personas en cada una.`
            : `It’s free. You can own up to ${libraryLimits.owned} shared libraries, with up to ${libraryLimits.people} people in each.`}
        </p>
      </div>
      <form
        className="card stack"
        onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get("name"));
          task.run(async () => {
            const { slug } = await create({ name });
            router.push(`/library/${slug}/settings`);
          });
        }}
      >
        <label>
          {t("Library name")}
          <input
            name="name"
            required
            maxLength={64}
            placeholder={t("The García family")}
          />
        </label>
        {task.notice}
        <button disabled={task.busy} className="primary" type="submit">
          <Plus size={16} /> {t("Create library")}
        </button>
      </form>
    </section>
  );
}

export default function Page() {
  return (
    <Studio>
      <NewLibrary />
    </Studio>
  );
}
