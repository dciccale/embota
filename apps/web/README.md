# apps/web

Public site (Next.js). See the root `README.md` for monorepo-wide commands and conventions.

## Scripts

```sh
bun run dev      # next dev
bun run build    # next build
bun run start    # next start
bun run lint     # biome check
bun run format   # biome format --write
```

## Dev URLs

- Web: http://localhost:3000

## Multi‑zone rewrites

This app forwards `/app` routes to the application zone using `APP_ORIGIN`.

```sh
# in apps/web/.env.local
APP_ORIGIN=http://localhost:3001
```

The proxy forwards these routes.

- `/app` → `${APP_ORIGIN}/app`
- `/app/:path*` → `${APP_ORIGIN}/app/:path*`

## Shared UI package

Transpiles `@embota/ui`. Use this import in a component.

```ts
import { Button } from "@embota/ui/components/button";
```
