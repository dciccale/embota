# Embota

<p align="center">
  <img src="logo.png" alt="Embota" width="50%" />
</p>

Embota turns a prompt into an illustrated children's book. The Bun CLI writes a story, a storyboard, a style guide and illustrated pages. It can also create a separate cover and a printable PDF. The Next.js apps are prototypes. They do not run the generator yet.

[Read Dandy the Dragon](examples/dandy-the-dragon/assets/dandy-the-dragon.pdf) · [See the prompt](prompts/dandy-the-dragon.txt) · [Explore the example files](examples/dandy-the-dragon/)

![First page of Dandy the Dragon](examples/dandy-the-dragon/assets/page-1.png)

## Install

Use Bun 1.4.0 and Node.js 20.9 or later. Run all commands from the repository root.

```sh
bun install --frozen-lockfile
```

## Generate a book

Set `OPENAI_API_KEY` in the root `.env.local` or your shell. Story and cover generation use paid APIs. Install ImageMagick for PDF export. On macOS, use `brew install imagemagick`.

Use a separate folder under `output/` for each book. Git ignores this directory.

```sh
export EMBOTA_OUTPUT_DIR=output/garden
bun run story "A curious cat explores a magical garden"
bun run pdf
```

Run the same story command again to resume. The CLI reuses saved narration, the outline, the style guide and existing page images. It stops if the saved prompt differs. Running `bun run story` without arguments uses the [Roque prompt](prompts/roque-y-el-taller-de-las-llaves-aventureras.txt). The default output directory is `output/`.

| Command | Result |
| --- | --- |
| `bun run story "…"` | Writes the story, prompts, JSON files and numbered PNGs under `assets/` in the selected directory. |
| `bun run cover` | Uses the saved outline and style to generate a separate `cover.png` with the title. |
| `bun run pdf` | Combines all numbered `assets/page-*.png` files in numeric order into `story.pdf`. It leaves the separate cover out. |

The cover and PDF commands replace their respective outputs. Generation and PDF export run outside the Turborepo cache.

The generator uses the [AI SDK](https://ai-sdk.dev) with GPT-4.1 for narration and the storyboard, GPT-4.1 mini for art direction and GPT Image 1 for illustrations. The default reader age is five. The CLI accepts ages one through six in [the story source](apps/cli/src/index.ts).

## Workspaces

| Directory | Purpose |
| --- | --- |
| [apps/cli](apps/cli/) | Story, cover and PDF commands |
| [apps/web](apps/web/) | Public Next.js site and reverse proxy for `/app` |
| [apps/app](apps/app/) | Next.js dashboard with Clerk authentication |
| [packages/backend](packages/backend/) | Convex schema, authentication and generated bindings |
| [packages/ui](packages/ui/) | Shared React components, hooks and Tailwind styles |

## Run the web apps

The web apps use separate environment files. Keep keys out of Git.

- Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` and `NEXT_PUBLIC_CONVEX_URL` in `apps/app/.env.local`. Optionally set `NEXT_PUBLIC_MARKETING_URL` for sign-out.
- Set `APP_ORIGIN` in `apps/web/.env.local` to the dashboard origin without its `/app` path. The default is `http://localhost:3001`.
- For backend development, configure `CONVEX_DEPLOYMENT` in `packages/backend/.env.local` and `CLERK_JWT_ISSUER_DOMAIN` in the Convex environment. Run `bun run dev:backend` separately to sync Convex functions.

```sh
bun run dev
```

Open [the site](http://localhost:3000) or [the dashboard](http://localhost:3000/app). If port 3001 is busy, use `APP_PORT=3101 bun run dev`. This changes the dashboard port and the web proxy together. To run just the public site, use `bun run --filter web dev`.

## Verify changes

```sh
bun run lint
bun run check-types
bun run test
bun run build
```

The tests run offline. The production builds require the web app configuration above. To build only one app, run `bun run build --filter=web` or `bun run build --filter=app`.
