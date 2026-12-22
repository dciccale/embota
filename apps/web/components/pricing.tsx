import { type Offer, offers, price } from "@embota/backend/catalog";
import { ArrowRight, Check } from "lucide-react";
import Image from "next/image";
import { copy, type Locale } from "./copy";
import { Account, ArrowLink, Brand, Language } from "./navigation";
import "./pricing.css";

export function Pricing({ lang }: { lang: Locale }) {
  const es = lang === "es",
    t = copy[lang],
    amount = (plan: Offer) => price(plan, lang);
  const plans = [
    {
      art: "rabbit",
      title: es ? "Primer vistazo" : "First look",
      amount: es ? "Gratis" : "Free",
      intro: es
        ? "Conoce a tu protagonista antes de decidir."
        : "Meet your hero before you decide.",
      items: es
        ? [
            "Escribe, edita y ordena las páginas gratis",
            "Una ficha de personajes y hasta dos páginas ilustradas",
            "Una muestra por cuenta verificada, sin tarjeta",
          ]
        : [
            "Write, edit and reorder pages for free",
            "A character sheet and up to two illustrated pages",
            "Once per verified account, no card needed",
          ],
    },
    {
      art: "fox",
      title: "Storybook",
      amount: amount("storybook"),
      intro: es
        ? "Un cuento para leer esta noche y guardar para siempre."
        : "A book to read tonight and keep for years.",
      items: es
        ? [
            "Portada y hasta 20 páginas ilustradas",
            "Aprueba los personajes y el guion gráfico",
            offers.storybook.redraws +
              " redibujos para las ilustraciones que quieras cambiar",
          ]
        : [
            "A cover and up to 20 illustrated pages",
            "Approve your characters and storyboard",
            offers.storybook.redraws +
              " redraws for pictures you want to change",
          ],
    },
    {
      art: "owl",
      title: "Studio",
      amount: amount("studio"),
      intro: es
        ? "Revisa cada escena antes de dar el visto bueno."
        : "See every scene before you give the go-ahead.",
      items: es
        ? [
            "Todo lo que incluye Storybook",
            "Un borrador ilustrado del libro completo",
            offers.studio.redraws + " redibujos en total",
          ]
        : [
            "Everything in Storybook",
            "An illustrated draft of the entire book",
            offers.studio.redraws + " redraws in total",
          ],
    },
  ];
  return (
    <>
      <header className="masthead">
        <Brand lang={lang} />
        <div className="actions">
          <Language lang={lang} page="pricing" />
          <Account lang={lang} />
        </div>
      </header>
      <main className="prices wrap">
        <section className="price-intro">
          <p>
            {es
              ? "Un pago por cuento · Sin suscripción"
              : "One payment per book · No subscription"}
          </p>
          <h1>
            {es
              ? "Crea tu cuento antes de pagar."
              : "Write first. Pay when you’re ready."}
          </h1>
          <p>
            {es
              ? "Empieza con una idea o con tu propio texto. Revisa cada página y prueba las ilustraciones. Si te gusta el resultado, elige una edición y sigue trabajando en el mismo cuento."
              : "Start with an idea or your own manuscript. Read through the pages and try an illustrated preview. When you’re ready, choose an edition and keep editing the same book."}
          </p>
        </section>
        <div className="editions">
          {plans.map(({ art, title, amount, items, intro }) => (
            <section key={art}>
              <Image
                src={"/studio/" + art + ".webp"}
                alt=""
                width={136}
                height={136}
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
            </section>
          ))}
        </div>
        <div className="price-action">
          <a className="button primary" href="/app/books/new">
            {es ? "Empezar mi cuento" : "Start my story"}
            <ArrowRight aria-hidden />
          </a>
          <ArrowLink href={t.story}>
            {es ? "Leer un cuento de ejemplo" : "Read a sample book"}
          </ArrowLink>
        </div>
        <section className="purchase-notes">
          <h2>{es ? "¿Qué me llevo?" : "What do I get to keep?"}</h2>
          <p>
            {es
              ? "Con Storybook y Studio recibes un PDF para leer y otro para imprimir, sin marcas de agua. Ambas ediciones incluyen los mismos estilos, personajes coherentes y la misma calidad de imagen. La impresión y el envío no están incluidos."
              : "Storybook and Studio both include a reading PDF and a print-ready PDF, free of watermarks. You get the same styles, consistent characters and the same final image quality with either edition. Printing and shipping are separate."}
          </p>
          <h2>
            {es
              ? "¿Y si quiero cambiar una ilustración?"
              : "What if I want to change a picture?"}
          </h2>
          <p>
            {es
              ? "Cada redibujo sustituye una página, la portada o la ficha de personajes. Los cambios de texto y las correcciones automáticas son gratis. Si agotas los redibujos incluidos, puedes comprar diez más para ese cuento por "
              : "One redraw replaces a page, the cover or a character sheet. Text edits and automatic corrections are free. If you run out, ten more redraws for that book cost "}
            {amount("redraws")}.
          </p>
          <h2>
            {es
              ? "¿Puedo pasar a Studio más tarde?"
              : "Can I switch to Studio later?"}
          </h2>
          <p>
            {es
              ? "Sí. Al revisar el guion gráfico, antes de crear las ilustraciones finales, puedes pagar solo la diferencia de "
              : "Yes. When you review the storyboard, before final illustrations begin, you can upgrade for the difference of "}
            {amount("upgrade")}.
          </p>
        </section>
      </main>
      <footer>
        <Brand lang={lang} />
        <a href={t.privacy}>{t.privacyLabel}</a>
        <ArrowLink href={t.home}>
          {es ? "Volver al inicio" : "Back home"}
        </ArrowLink>
      </footer>
    </>
  );
}
