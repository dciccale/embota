import { type ReactNode, type Ref, useId } from "react";
import { useLanguage } from "./language";
import { type BookDraft, editorIdeaLimit, miniIdeaLimit } from "./mini-brief";
import { StylePicker } from "./style-picker";

export type DraftFields = {
  answers: BookDraft;
  update: (changes: Partial<BookDraft>) => void;
};

export function StoryFields({
  draft: { answers, update },
  mini = false,
  heading,
  children,
}: {
  draft: DraftFields;
  mini?: boolean;
  heading?: Ref<HTMLHeadingElement>;
  children?: ReactNode;
}) {
  const { lang, t } = useLanguage();
  const es = lang === "es";
  const id = useId();
  const tooLong = mini && answers.idea.length > miniIdeaLimit;
  return (
    <>
      <div className="book-form-title">
        <h2 ref={heading} tabIndex={-1}>
          <label htmlFor={id}>
            {es ? "¿De qué va el cuento?" : "What’s the story about?"}
          </label>
        </h2>
        <textarea
          id={id}
          name={mini ? "idea" : "userPrompt"}
          value={answers.idea}
          onChange={(event) => update({ idea: event.target.value })}
          required
          rows={3}
          maxLength={mini ? miniIdeaLimit : editorIdeaLimit}
          aria-invalid={tooLong || undefined}
          aria-describedby={tooLong ? `${id}-limit` : undefined}
          placeholder={
            mini
              ? es
                ? "Un zorro encuentra una estrella caída y busca cómo devolverla al cielo."
                : "A fox finds a fallen star and tries to put it back in the sky."
              : es
                ? "Cuéntanos la idea en unas frases o pega el cuento que ya has escrito."
                : "Describe your idea in a few sentences or paste a story you’ve already written."
          }
        />
        {tooLong && (
          <small id={`${id}-limit`} className="error" role="alert">
            {es
              ? `Mini admite hasta ${miniIdeaLimit} caracteres. Tienes ${answers.idea.length}. Si acortas el texto aquí, también cambiará en el editor.`
              : `Mini allows up to ${miniIdeaLimit} characters. You have ${answers.idea.length}. Shortening the text here also changes it in the editor.`}
          </small>
        )}
      </div>
      {children}
      <div className="fields story-settings">
        <label>
          {t("Book language")}
          <select
            name="language"
            value={answers.language}
            onChange={(event) => update({ language: event.target.value })}
            required
          >
            <option value="en">English</option>
            <option value="es">Español</option>
            <option value="fr">Français</option>
            <option value="de">Deutsch</option>
            <option value="it">Italiano</option>
            <option value="pt">Português</option>
            <option value="ca">Català</option>
          </select>
        </label>
        <label>
          {t("Reader age")}
          <select
            name={mini ? "age" : "ageGroup"}
            value={answers.age}
            onChange={(event) => update({ age: event.target.value })}
            required
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((age) => (
              <option key={age} value={age}>
                {age}{" "}
                {es
                  ? age === 1
                    ? "año"
                    : "años"
                  : age === 1
                    ? "year"
                    : "years"}
              </option>
            ))}
          </select>
        </label>
      </div>
      <StylePicker
        value={answers.style}
        onChange={(style) => update({ style })}
      />
    </>
  );
}
