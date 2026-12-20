"use client";
import { api } from "@embota/backend/api";
import { type Offer, offers, price } from "@embota/backend/catalog";
import { useAction, useMutation, useQuery } from "convex/react";
import { scenes } from "./board";
import { Preview } from "./spreads";
import { Art, type Story, useAssets, useTask } from "./studio";

function Sample({ story }: { story: Story }) {
  const sheet = story.characters[0]?.sheetImageKey;
  const keys = story.pages.slice(0, 2).map((p) => p.version?.imageKey);
  const urls = useAssets(story.book._id, [sheet, ...keys]);
  return (
    <section className="sample-pages" aria-label="Your free preview">
      <div>
        <Art url={sheet && urls[sheet]} alt="Your cast" />
      </div>
      {scenes(story)
        .slice(0, 2)
        .map((scene, i) => {
          const key = keys[i];
          return (
            <div key={scene.id}>
              <Preview scene={scene} url={key && urls[key]} />
            </div>
          );
        })}
    </section>
  );
}

export function Billing({ story }: { story: Story }) {
  const options = useQuery(api.billing.options, {});
  const start = useMutation(api.billing.preview),
    open = useAction(api.checkout.open);
  const { busy, notice, run } = useTask();
  const { book, pendingPlan } = story;
  const { edition, status, _id: bookId } = book;
  if (!options || !edition) return null;
  const buy = (plan: Offer, cancel = false) => (
    <button
      key={cancel ? "cancel" : plan}
      type="button"
      disabled={busy}
      className={cancel ? "" : "primary"}
      onClick={() =>
        run(async () => {
          const url = await open({ bookId, plan, cancel });
          if (url) window.location.assign(url);
        })
      }
    >
      {cancel
        ? "Cancel checkout"
        : (pendingPlan ? "Resume checkout" : offers[plan].name) +
          " · " +
          price(plan)}
    </button>
  );
  const trial = story.creator && edition === "unpaid" && !options.used;
  const available = edition === "unpaid" || status === "preview_ready";
  const upgrade =
    edition === "storybook" && status === "awaiting_storyboard_approval";
  const extras =
    book.redraws === 0 &&
    (status === "ready" || status === "awaiting_character_approval");
  if (status === "failed") return null;
  if (edition === "preview" && status !== "preview_ready")
    return <p>Creating your free preview…</p>;
  return (
    <>
      {status === "preview_ready" && <Sample story={story} />}
      <section className="card stack">
        {available ? (
          <>
            <h3>
              {status === "preview_ready"
                ? "Keep this story going"
                : "Choose how to start"}
            </h3>
            {trial && (
              <p>
                {options.verified
                  ? "Try your story with a character sheet and two draft pages. One free preview per account."
                  : "Verify your email for a free preview."}
              </p>
            )}
            <p>
              Storybook includes a cover, up to 20 illustrated pages, both PDFs
              and 3 redraws. Studio adds a full draft for review and gives you
              10 redraws in total.
            </p>
          </>
        ) : (
          <p>
            {offers[edition === "studio" ? "studio" : "storybook"].name} ·{" "}
            {book.redraws} redraws left. Each new picture uses one redraw.
          </p>
        )}
        {upgrade && (
          <p>
            Upgrade before approving the storyboard to review a complete
            illustrated draft and get seven more redraws.
          </p>
        )}
        {notice}
        {(available || extras || upgrade || pendingPlan) && (
          <>
            <div className="row">
              {trial && options.verified && !pendingPlan && (
                <button
                  disabled={busy}
                  type="button"
                  onClick={() => run(() => start({ bookId }))}
                >
                  Preview for free
                </button>
              )}
              {options.owner ? (
                pendingPlan ? (
                  <>
                    {buy(pendingPlan)}
                    {buy(pendingPlan, true)}
                  </>
                ) : (
                  <>
                    {available && [buy("storybook"), buy("studio")]}
                    {upgrade && buy("upgrade")}
                    {extras && buy("redraws")}
                  </>
                )
              ) : (
                <p>Only the workspace owner can purchase.</p>
              )}
            </div>
            {options.owner && (
              <small>
                Stripe sandbox · Test payments only.{" "}
                <a href="/pricing">Compare editions ↗</a>
              </small>
            )}
          </>
        )}
      </section>
    </>
  );
}
