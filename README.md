# Embota

Embota makes illustrated picture books for readers aged one to eight. Start with an idea or paste a story. Review the characters and storyboard, render a draft, then edit individual illustrations and export a PDF.

[Read Dandy the Dragon](examples/dandy-the-dragon/assets/dandy-the-dragon.pdf) · [See the prompt](prompts/dandy-the-dragon.txt)

![First page of Dandy the Dragon](examples/dandy-the-dragon/assets/page-1.png)

## Run the studio

Use Bun 1.4 and Node.js 22 or later. Run these commands from the repository root.

```sh
bun install --frozen-lockfile
bun dev
```

This starts the public site, studio and Convex development sync together. Open the public site in [English](http://localhost:3000) or [Spanish](http://localhost:3000/es). Read [Dandy’s sixteen-page adventure](http://localhost:3000/books/dandy/mixed) or another book from the shelf. Open [My books](http://localhost:3000/app) to sign in. Set `APP_PORT=3101 bun dev` if port 3001 is busy. The public site forwards `/app` and its assets to the studio. To run only the public site, use `bun run --filter web dev`.

### Configure a deployment

1. In Clerk, enable email and Google sign-in. Create a JWT template named `convex` with audience `convex` and the [workspace identity claims](packages/backend/convex/README.md#identity-and-invitations). Use the Clerk issuer URL for the same environment as the app keys.
2. Select your Convex deployment in `packages/backend/.env.local`. Configure its environment variables below. Use `bun run dev:backend` to run only Convex sync.
3. In `apps/app/.env.local`, set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` and `NEXT_PUBLIC_CONVEX_URL`. Set `NEXT_PUBLIC_MARKETING_URL` to the website origin for the account menu and sign-out if needed. The sign-in and sign-up routes are `/app/sign-in` and `/app/sign-up`. Both return to `/app`.
4. In `apps/web/.env.local`, set `APP_ORIGIN` to the studio origin without the path. The default is `http://localhost:3001`. Use the same `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `NEXT_PUBLIC_CONVEX_URL` as the studio so the website can show the signed-in account and active library.
5. Create private R2 buckets named `embota-dev` and `embota-prd`. Issue separate object read and write credentials for each bucket. Allow browser GET and HEAD requests from the respective site origins. See [the development CORS rules](packages/backend/cors.dev.json). Never put object credentials in a browser environment.
6. In Clerk, subscribe to `user.deleted` at the deployment's Convex HTTP site URL plus `/clerk`. Save the endpoint signing secret in Convex. Check the environment before deploying production code.

| Convex variable | Purpose |
| --- | --- |
| `CLERK_JWT_ISSUER_DOMAIN`, `CLERK_WEBHOOK_SECRET` | Authenticate sessions and verify account deletion events |
| `OPENAI_API_KEY` | Narration, character design, storyboard and visual checks |
| `GOOGLE_CLOUD_PROJECT`, optional `GOOGLE_CLOUD_LOCATION` | Vertex image generation, global by default |
| `VERTEX_FEDERATION` | For a federated deployment, a private JSON object containing issuer, audience, email, subject and key. See [authentication details](packages/backend/convex/README.md). |
| `GEMINI_API_KEY` | Direct Gemini billing when no Vertex project is set |
| `R2_ACCOUNT_ID` or `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Private image and PDF storage |

### Deploy Convex to production

Restrict the GitHub environment `convex-production` to the `main` branch. Store a production deploy key as its `CONVEX_DEPLOY_KEY` secret. On each push to `main`, [GitHub Actions](.github/workflows/convex.yml) tests, type-checks and lints the backend and story engine. It deploys only if the checks pass and the commit is still the latest on `main`. Vercel deploys the website and studio separately.

### Make and edit a book

The generator uses paid services. Estimates in the library use fixed rates in the [press](packages/press/src/index.ts). Provider invoices can differ.

- Choose **New book**. Select a language, age, 8–20 interior pages, page shape and art style. **Keep my narration** skips rewriting. The text must fit: a page holds up to 720 characters, or 180 with full-page illustrations. The studio compares the storyboard with your words and asks for one correction if they differ. Stage directions and headings can be left out. Review the resulting dialogue before drawing pages.
- For a story idea, the writer drafts the plot and an editor revises the read-aloud manuscript. A second review compares the illustrated storyboard with the brief, manuscript and approved cast. Open **Read the full manuscript** to read the prose. The illustrated PDF uses shorter panel captions. Later page edits leave the manuscript intact.
- Edit the character descriptions or attach reference photos you have permission to use. Regenerate the sheet after changes. A redraw keeps the rest of the previous sheet when you change something. Without changes, it starts a new design. Approve the sheet when the appearance is correct.
- Turn off storyboard review to go straight from character approval to the finished book. With review on, check layouts, speakers, dialogue and scene descriptions. Drag the handles to reorder pages. You can skip drafts or review 1K illustrations before the final 2K render.
- The studio checks each final illustration against the cast sheet and uses a checked cover as an additional reference. **Automatically correct illustration errors** allows up to two extra image edits during initial generation, including the cover (estimated $0.14 plus review costs). The studio checks each edit and restores the previous image if the issue score does not improve. Unresolved issues remain flagged. If the check is unavailable, the studio keeps the new illustration and marks it as not checked. Turn off corrections to only flag issues.
- Open a page to change dialogue, request a targeted image edit or choose an earlier version. Dialogue and ordering changes only require another export. Scene changes require regenerating that illustration. Check flagged images and the cover before sharing.
- Export a digital PDF or a print PDF with ⅛ inch bleed. Choose a final version for every page first. Export includes the cover and interior pages. The supplied font supports Latin text. The print option produces RGB output for ordinary printing.

Workflow progress persists when you close the browser. After an error, resolve the reported problem and retry. The workflow reuses completed steps. If the image service refuses a picture, the studio finishes the others, then lets you change the character details, photo, cover or scene notes before you try again. This uses no extra redraw. If a change to a finished book fails, the book stays available, the previous illustration is kept and no redraw is used. Deleting a book removes its stored versions and exports.

### Choose the page composition

The composition controls how the storyboard distributes action across a page. Choose it separately from the illustration style and page shape.

| Studio preference | CLI option | Generated storyboard |
| --- | --- | --- |
| Automatic | `--composition auto` | Choose layouts to fit the story. This is the default for new and existing briefs. |
| Full-page illustrations | `--composition full-page` | One scene per page. |
| Mixed vignettes | `--composition mixed` | Vary the layouts across the book. A one-page story uses multiple panels. |
| Comic style | `--composition comic` | Use multiple panels on most pages. |

Keep storyboard review enabled to change any page before rendering. Try stacked panels for a before-and-after scene, side-by-side panels for a conversation or three columns for a sequence of attempts. A wide panel can span the top or bottom of a pair of smaller panels. Use the four-panel grid for action and reactions. Changing to fewer panels removes the extra panels after confirmation. Check the speakers, text and scene order before approval.

## Run the CLI

Use a separate output directory per story. The default is `output/v2`. Set `OPENAI_API_KEY` and either `GEMINI_API_KEY` or `GOOGLE_CLOUD_PROJECT` in your shell or root `.env.local`. Vertex uses Application Default Credentials or a short-lived `GOOGLE_OAUTH_ACCESS_TOKEN`. Keep all credentials out of Git.

```sh
export EMBOTA_OUTPUT_DIR=output/garden
bun run story "A curious cat explores a garden" --age 4 --language en --pages 6 --aspect landscape --style Gouache --composition mixed --draft
bun run story
bun run story --page 3 --edit "Make the watering can light blue"
bun run pdf
```

| Command | Behavior |
| --- | --- |
| `bun run story "…" --keep-narration` | Use the supplied narration directly. With no prompt or saved brief, the CLI uses the Spanish Roque example. |
| `bun run story --draft` | Generate missing draft illustrations. Omit the flag for final images and the cover. |
| `bun run story --page 2` | Regenerate one page from the saved storyboard. Add `--draft` for draft quality. |
| `bun run story --from storyboard` | Restart at narration, style, sheet, storyboard, images or cover. Existing outputs from that stage onward move to the versions directory. |
| `bun run cover` | Replace only the cover and check the title. |
| `bun run pdf --print` | Build a PDF from saved images with bleed. Omit `--print` for digital output. Optionally add `assets/back-cover.jpg` or `assets/back-cover.png`. |

The CLI refuses a different prompt or brief in an existing directory. It supports completed legacy image sets for offline PDF assembly. New stories use a separate cover. ImageMagick is unnecessary.

## Workspaces and checks

The [press](packages/press/) is the shared platform. It contains the models, picture calls, estimates, drawing styles and PDF tools, and does not know what a book is about. Each kind of book is a world, with its own package. [World stories](packages/world-stories/) contains the schemas, prompts, checks and page layout of illustrated stories. Worlds can import the press, but never each other. [World science](packages/world-science/) makes science books: research with sources, a fact file, one explanation, two independent reviewers, pictures, exact diagrams and page layout. Its workflow and tables are in [convex/science](packages/backend/convex/science/), and it uses the same picture line, checkout, storage and libraries as the stories. A switch between Stories and Science sits beside the logo. It changes the look, the library and the form of **New book**. Science books use the Plus plan, with two included redraws and personal redraw packs. A finished science book opens in its own editor: change the words, move the names on a picture, ask for new pictures, go back to an earlier one and print the PDF again. The editor also shows the points that the reviewers were not sure about. [Worlds](packages/worlds/) lists the worlds. Its front desk reads their charters to choose a world for each request. A book without a saved world is a story. The press uses GPT-6 Luna for text and vision, Gemini 3.1 Flash Lite Image for drafts and Gemini Nano Banana 3 for reference sheets, finals and edits. The [backend](packages/backend/) runs Convex workflows. The [studio](apps/app/), [public site](apps/web/) and [CLI](apps/cli/) are separate workspaces.

```sh
bun run lint
bun run check-types
bun run test
bun run build
```

Automated tests run without paid APIs. The studio build requires the public Clerk and Convex configuration.
