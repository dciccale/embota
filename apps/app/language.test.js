import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { drawingStyles } from "@embota/press";
import { LanguageMenu } from "@embota/ui/components/language-menu";
import { readLanguage } from "@embota/ui/lib/language";
import { compositionLabels, layoutDescriptions } from "@embota/world-stories";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { stages } from "./components/generation-stage";
import { translate } from "./components/messages";

test("the Studio accepts supported preferences and defaults to English", () => {
  expect(readLanguage("es")).toBe("es");
  expect(readLanguage("en")).toBe("en");
  expect(readLanguage("fr")).toBe("en");
  expect(readLanguage(undefined)).toBe("en");
});

test("both menu variants identify the current language before hydration", () => {
  for (const [lang, label] of [
    ["en", "Language · English"],
    ["es", "Idioma · Español"],
  ]) {
    for (const props of [
      { links: { en: "/", es: "/es" } },
      { onSelect: () => {} },
    ]) {
      const html = renderToStaticMarkup(
        createElement(LanguageMenu, { lang, ...props }),
      );
      expect(html).toContain(`aria-label="${label}"`);
      expect(html).toContain('aria-haspopup="menu"');
    }
  }
});

test("every drawing style has both sample pictures", () => {
  for (const { image } of drawingStyles) {
    for (const file of [image, `gallery/${image}`])
      expect(existsSync(`${import.meta.dir}/public/styles/${file}.webp`)).toBe(
        true,
      );
  }
});

test("editor labels follow the interface language and preserve custom styles", () => {
  const en = translate("en");
  const es = translate("es");
  for (const text of [
    ...Object.values(compositionLabels),
    ...Object.values(layoutDescriptions),
    ...Object.values(stages).map(([, title]) => title),
  ]) {
    expect(en.label(text)).toBe(text);
    expect(es.label(text)).not.toBe(text);
  }
  expect(es.readerLabels.next).toBe("Página siguiente");
  expect(es.t("Book language")).toBe("Idioma del libro");
  expect(es.label("Watercolor")).toBe("Acuarela");
  expect(es.label("Custom style")).toBe("Custom style");
});
