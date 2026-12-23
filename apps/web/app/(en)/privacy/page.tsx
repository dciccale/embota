import { Privacy } from "@/components/privacy";

export const metadata = {
  title: "Privacy policy · Embota",
  description:
    "How Embota handles your account, stories, photos and shared libraries.",
  alternates: { languages: { en: "/privacy", es: "/es/privacidad" } },
};

export default function Page() {
  return (
    <Privacy lang="en">
      <h1>Privacy policy</h1>
      <p>
        CLIPIN FIT S.L. is responsible for how Embota uses personal data. You
        can reach us at <a href="mailto:hola@clipin.fit">hola@clipin.fit</a> or
        at Calle Sevilla, 15, Coworking Jerez, 11402 Jerez de la Frontera,
        Cádiz, Spain.
      </p>
      <h2>Your account and Google sign-in</h2>
      <p>
        We use Clerk to sign you in and protect your account. You can use email
        or choose Google. If you choose Google, Google shares your account
        identifier, email address and basic profile, such as your name and
        profile picture, with Clerk for Embota. We use these details to identify
        you, display your profile and manage access to your libraries. Embota
        does not request access to Gmail, Drive or your contacts.
      </p>
      <p>
        We need an account to save your work. We use cookies and browser storage
        for sign-in, preferences and invitation links. When you sign in to pay
        for Mini, this tab keeps your answers until the draft is saved or the
        tab closes. You can disconnect Embota in your{" "}
        <a href="https://myaccount.google.com/connections">Google Account</a>.
        This does not delete your Embota books.
      </p>
      <h2>How we protect and share Google user data</h2>
      <p>
        Google signs you in through OAuth. Your Google password stays with
        Google. Clerk stores your linked account and profile. Clerk sends Embota
        a signed token with your user ID, name, email and verification status.
        Convex checks the token and stores your user ID, display name and
        verified email to manage your libraries and invitations. We use Plunk to
        send invitations and to email you a link when your paid book is ready.
        The link opens your book after sign-in.
      </p>
      <p>
        We use HTTPS to encrypt data in transit. We check membership and
        permissions before showing library data. In a shared library, members
        can see your name. Owners and administrators can also see your email. We
        do not sell Google user data or use it for advertising or AI training.
        Our use of Google user data follows the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">
          Google API Services User Data Policy
        </a>
        , including its Limited Use requirements.
      </p>
      <p>
        We keep the linked profile while your Google account is connected. To
        remove your Embota profile and personal library, delete your Embota
        account or contact <a href="mailto:hola@clipin.fit">hola@clipin.fit</a>.
        The retention rules below explain which records may remain.
      </p>
      <h2>Stories and illustrations</h2>
      <p>
        To create and export your books, we process your instructions,
        manuscripts, character descriptions, optional reference photos, edits,
        illustrations and PDFs. OpenAI helps write and review stories and check
        images. Google Cloud Vertex AI creates illustrations from text and
        reference images. These services receive the content needed for each
        task. We do not send your Google sign-in profile as part of a book
        request.
      </p>
      <p>
        Use fictional names where possible. Avoid sensitive details. Only
        include another person’s information or photo if you have permission to
        use it. Take particular care with children’s names and photos.
      </p>
      <h2>Shared libraries</h2>
      <p>
        Members can see books in their shared library and information that
        identifies collaborators, such as their names. If someone invites you,
        they provide your email address so we can match the invitation to a
        verified account. We remove expired invitations periodically. Members
        may keep copies of books they download.
      </p>
      <h2>How we run Embota</h2>
      <p>
        Vercel hosts the site. Convex stores account and book records in
        Ireland. Cloudflare R2 stores files. If you use paid checkout, Stripe
        processes payment details. We keep order references, prices and payment
        status.
      </p>
      <p>
        We process account, book and order data to provide the service you
        request under our contract. We have a legitimate interest in managing
        invitations, securing Embota, preventing abuse and diagnosing errors.
        For these purposes we may process IP addresses, device information,
        usage logs and trial records. We keep billing records to meet legal
        obligations.
      </p>
      <h2>International transfers</h2>
      <p>
        Providers may process data outside the European Economic Area, including
        in the United States. Depending on the destination and provider,
        protections may include an EU adequacy decision or standard contractual
        clauses. Contact us for details or a copy of the applicable safeguards.
      </p>
      <h2>How long we keep data</h2>
      <p>
        We keep your account while it is active and your books until you delete
        them or close the library. Deleting your account starts removal of your
        personal library and profile. Shared books may remain with other
        members. We retain limited identifiers to prevent reuse of deleted
        sessions and repeated free trials. Logs and backups may persist through
        their rotation cycles. We retain transaction and dispute records for the
        applicable legal and claims periods.
      </p>
      <h2>Your rights</h2>
      <p>
        Email <a href="mailto:hola@clipin.fit">hola@clipin.fit</a> to request
        access, correction, deletion, restriction or a portable copy of your
        data, or to object to processing based on legitimate interests. Where we
        rely on consent, you can withdraw it at any time without affecting
        earlier processing. You can complain to your local data protection
        authority or the{" "}
        <a href="https://www.aepd.es/">Spanish Data Protection Agency</a>.
      </p>
    </Privacy>
  );
}
