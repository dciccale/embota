import {
  minPages,
  type Offer,
  offers,
  packs,
  price,
  sample,
} from "@embota/backend/catalog";
import { ArrowRight, Check } from "lucide-react";
import Image from "next/image";
import { scienceSample } from "./books";
import { copy, type Locale } from "./copy";
import { Account, ArrowLink, Brand, Language } from "./navigation";
import { scienceCopy } from "./science-copy";
import "./pricing.css";

export function Pricing({ lang }: { lang: Locale }) {
  const es = lang === "es",
    t = copy[lang],
    s = scienceCopy[lang],
    amount = (plan: Offer) => price(plan, lang);
  const plans = [
    {
      art: "rabbit",
      scienceArt: "tortoise",
      mini: false,
      title: es ? "Gratis" : "Free",
      amount: es ? "0 €" : "€0",
      intro: es
        ? "Conoce a tus personajes antes de decidir."
        : "Meet your characters before you decide.",
      items: es
        ? [
            "Escribe y corrige el texto de tu cuento",
            `Ficha de personajes y hasta ${sample.pages} páginas ilustradas`,
            `${sample.corrections} corrección de la muestra`,
            "Una muestra por cuenta verificada, sin tarjeta",
          ]
        : [
            "Write and edit your story",
            `Character sheet and up to ${sample.pages} illustrated pages`,
            `${sample.corrections} sample correction`,
            "One sample per verified account, no card needed",
          ],
    },
    {
      art: "bear",
      scienceArt: "chameleon",
      mini: true,
      title: offers.mini.name,
      amount: amount("mini"),
      intro: es
        ? "Tú pones la idea. Nosotros hacemos el resto."
        : "You bring the idea. We do the rest.",
      items: es
        ? [
            `Portada y ${offers.mini.pages} páginas ilustradas`,
            "Cinco preguntas, sin vista previa antes de pagar",
            `Texto editable y ${offers.mini.redraws} redibujo al recibirlo`,
            "PDF para leer e imprimir en casa",
          ]
        : [
            `Cover and ${offers.mini.pages} illustrated pages`,
            "Five questions, no preview before payment",
            `Edit the text and use ${offers.mini.redraws} redraw after delivery`,
            "PDF for reading and printing at home",
          ],
    },
    ...(["plus", "pro"] as const).map((id) => {
      const plan = offers[id];
      return {
        mini: false,
        art: id === "plus" ? "fox" : "owl",
        scienceArt: id === "plus" ? "otter" : "elephant",
        title: plan.name,
        amount: amount(id),
        intro:
          id === "plus"
            ? es
              ? "Para leer juntos antes de dormir."
              : "For bedtime stories you read together."
            : es
              ? "Para regalar y guardar siempre."
              : "To give as a gift and keep forever.",
        items: es
          ? [
              `Portada y de ${minPages} a ${plan.pages} páginas ilustradas`,
              "Revisa los personajes y el guion gráfico",
              `${plan.redraws} redibujos incluidos`,
              plan.print
                ? "PDF para casa y otro para imprenta"
                : "PDF para leer e imprimir en casa",
            ]
          : [
              `Cover and ${minPages} to ${plan.pages} illustrated pages`,
              "Review the characters and storyboard",
              `${plan.redraws} redraws included`,
              plan.print
                ? "Home PDF and a separate print-shop PDF"
                : "PDF for reading and printing at home",
            ],
      };
    }),
  ];
  return (
    <>
      <header className="masthead">
        <Brand lang={lang} showSwitch />
        <div className="actions">
          <Language lang={lang} page="pricing" />
          <Account lang={lang} />
        </div>
      </header>
      <main className="prices wrap">
        <section className="price-intro">
          <p>{es ? "Precios con impuestos incluidos" : "Prices include tax"}</p>
          <h1>{es ? "Elige tu libro" : "Choose your book"}</h1>
          <p>
            {es
              ? "Un pago por libro. Sin suscripción."
              : "One payment per book. No subscription."}
          </p>
          <p className="science-price-hint" data-only="science">
            {s.pricingHint}
          </p>
        </section>
        <div className="editions">
          {plans.map(
            ({ art, scienceArt, title, amount, items, intro, mini }) => (
              <section key={art}>
                <Image
                  src={`/studio/${art}.webp`}
                  alt=""
                  width={136}
                  height={136}
                  data-only="stories"
                  unoptimized
                />
                <Image
                  src={`/studio/${scienceArt}.webp`}
                  alt=""
                  width={136}
                  height={136}
                  data-only="science"
                  unoptimized
                />
                <h2>{title}</h2>
                <strong>{amount}</strong>
                <p>{intro}</p>
                <ul>
                  {items.map((item) => (
                    <li key={item}>
                      <Check aria-hidden size={18} />
                      {item}
                    </li>
                  ))}
                </ul>
                <a
                  className="button"
                  href={mini ? "/app/mini" : "/app/books/new"}
                >
                  {mini
                    ? es
                      ? "Crear un Mini"
                      : "Create a Mini"
                    : es
                      ? "Crear un cuento"
                      : "Start a story"}
                  <ArrowRight size={17} aria-hidden />
                </a>
              </section>
            ),
          )}
        </div>
        <div className="price-action">
          <p>
            {es
              ? "Te avisaremos por correo cuando tu cuento de pago esté listo."
              : "We’ll email you when your paid book is ready."}
          </p>
          <span data-only="stories">
            <ArrowLink href={t.story}>
              {es ? "Leer un cuento de ejemplo" : "Read a sample book"}
            </ArrowLink>
          </span>
          <span data-only="science">
            <ArrowLink href={scienceSample(lang)}>
              {es
                ? "Leer un libro de ciencia de ejemplo"
                : "Read a sample science book"}
            </ArrowLink>
          </span>
        </div>
        <section className="purchase-notes">
          <h2>{es ? "¿Puedo imprimir mi cuento?" : "Can I print my book?"}</h2>
          <p>
            {es
              ? "Sí. Puedes imprimir en casa cualquier PDF. Con Mini, Plus y Pro te descargas el cuento sin marcas de agua. Pro incluye además un PDF con margen de corte para la imprenta. No enviamos libros en papel."
              : "Yes. You can print any PDF at home. Mini, Plus and Pro include a watermark-free PDF. Pro also includes a print-shop PDF with extra room for trimming. We don’t send a printed book."}
          </p>
          <h2>{es ? "¿Qué es un redibujo?" : "What is a redraw?"}</h2>
          <p>
            {es
              ? "Con un redibujo puedes cambiar la ilustración de una página, la portada o la ficha de personajes. Editar el texto y las correcciones automáticas son gratis."
              : "One redraw replaces a page illustration, the cover or the character sheet. Text edits and automatic corrections are free."}
          </p>
          <h2>
            {es
              ? "¿Y si necesito más redibujos?"
              : "What if I need more redraws?"}
          </h2>
          <p>
            {es
              ? "Puedes comprar un pack cuando quieras. Los redibujos no caducan y solo tú puedes usarlos en los cuentos de pago que puedas editar. Primero se usan los que incluye cada cuento."
              : "Buy a pack at any time. Your redraws never expire. Only you can use them, on any paid book you can edit. Each book’s included redraws go first."}
          </p>
          <ul className="pack-prices">
            {packs.map((id) => (
              <li key={id}>
                {offers[id].redraws} {es ? "redibujos" : "redraws"}{" "}
                <strong>{amount(id)}</strong>
              </li>
            ))}
          </ul>
          <h2>
            {es
              ? "¿Puedo traducir mi cuento a otro idioma?"
              : "Can I translate my book into another language?"}
          </h2>
          <p>
            {es
              ? `Sí. Cuando termines cualquier cuento de pago, puedes crear una edición en otro idioma por ${amount("language")}. Traducimos el texto actual, pintamos una portada nueva y creamos un cuento editable con su PDF.`
              : `Yes. Once any paid book is finished, you can create an edition in another language for ${amount("language")}. We translate your current text, paint a new cover and create a new editable book and PDF.`}
          </p>
        </section>
      </main>
      <footer>
        <Brand lang={lang} />
        <a href={t.privacy}>{t.privacyLabel}</a>
        <a href={t.terms}>{t.termsLabel}</a>
        <ArrowLink href={t.home}>
          {es ? "Volver al inicio" : "Back home"}
        </ArrowLink>
      </footer>
    </>
  );
}
