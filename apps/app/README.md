# apps/app

Application zone (Next.js) served under `basePath: "/app"`. See the root `README.md` for monorepo-wide commands and conventions.

## Scripts

```sh
bun run dev      # next dev
bun run build    # next build
bun run start    # next start
bun run lint     # biome check
bun run format   # biome format --write
```

## Dev URL

- App: http://localhost:3001/app

## Shared UI package

Transpiles `@embota/ui`. Use this import in a component.

```ts
import { Button } from "@embota/ui/components/button";
```
