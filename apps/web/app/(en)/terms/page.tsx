import { Privacy } from "@/components/privacy";

export const metadata = {
  title: "Terms of service · Embota",
  description:
    "Terms of service, digital delivery and withdrawal rules for Embota.",
  alternates: { languages: { en: "/terms", es: "/es/terminos" } },
};

export default function Page() {
  return (
    <Privacy lang="en" page="terms" date="2026-12-28">
      <h1>Terms of service</h1>
      <p>
        Embota is operated by CLIPIN FIT S.L., located at Calle Sevilla, 15,
        Coworking Jerez, 11402 Jerez de la Frontera, Cádiz, Spain. Contact us at{" "}
        <a href="mailto:hola@clipin.fit">hola@clipin.fit</a>. By using Embota or
        placing an order, you agree to these terms.
      </p>
      <h2>What Embota provides</h2>
      <p>
        Embota lets you create personalized digital children’s picture books
        delivered as downloadable PDF files. You can also buy extra illustration
        redraw packs and translated editions of your finished paid books. Embota
        provides digital files only and does not print or ship physical books.
      </p>
      <h2>Prices, payment and taxes</h2>
      <p>
        Every plan, redraw pack and translation is a one-time payment in euros
        with no subscription. Displayed prices include applicable taxes. Stripe
        processes payments on our behalf. Free previews are limited to one per
        verified account.
      </p>
      <h2>Immediate delivery and right of withdrawal</h2>
      <p>
        Book generation, translated editions and redraw packs are digital
        content not supplied on a physical medium. Delivery begins immediately
        after payment is confirmed.
      </p>
      <p>
        Under EU and Spanish consumer protection law (Article 103(m) of Royal
        Legislative Decree 1/2007), by checking the consent box at checkout you
        expressly request that digital generation or delivery begin immediately
        and acknowledge that you lose the 14-day statutory right of withdrawal
        once generation starts, or once redraws from a pack are used.
      </p>
      <p>
        This does not limit your statutory rights if the digital content is not
        delivered. If a technical failure prevents Embota from completing your
        paid order, we will retry or refund the order. Contact{" "}
        <a href="mailto:hola@clipin.fit">hola@clipin.fit</a> with your order
        details if you need help.
      </p>
      <h2>AI-generated content and edits</h2>
      <p>
        Stories and illustrations are created using AI models based on your
        inputs. Small visual imperfections can occur. You can edit book text and
        re-export PDFs for free, and use included or purchased redraws to
        replace illustrations. Translated editions translate the book text as
        saved at purchase time; later edits to one edition do not change the
        other.
      </p>
      <h2>Your content and rights</h2>
      <p>
        You keep ownership of the ideas, manuscripts and photos you supply. As
        between you and CLIPIN FIT S.L., you may download, read, print and share
        your finished books for personal or commercial use, subject to
        applicable law and third-party rights.
      </p>
      <p>
        You must have the right to use any text, names or reference photos you
        upload. Do not submit illegal, harmful, abusive or infringing content.
        Automated safety filters may refuse certain prompts or images, including
        photos of real people or protected characters.
      </p>
      <h2>Shared libraries and accounts</h2>
      <p>
        Shared libraries let invited members view and collaborate on books
        according to the permissions set by the owner or book author. Extra
        redraw packs belong to the personal account of the buyer and do not
        expire while the account stays active. Deleting your account permanently
        removes your personal library and unused pack balance.
      </p>
      <h2>Privacy and applicable law</h2>
      <p>
        Our <a href="/privacy">Privacy policy</a> explains how we process
        personal data. These terms are governed by Spanish law, without limiting
        mandatory consumer protections that apply in your country of residence.
      </p>
    </Privacy>
  );
}
