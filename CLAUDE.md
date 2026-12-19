# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run build        # Compile TypeScript (src/ → dist/) — always run before publishing
npm run generate     # Resize icons/originals/ → icons/128/, write icons/native/ WebP copies, regenerate iconsMap.ts, webIconsList.ts + CoinSymbol type, then validate
npm run check        # Validate iconsMap.ts references match files on disk (bidirectional)
npm run sync         # Read-only report: icons/manifest.json vs CoinGecko top 300 (-- --top=N, max 1000)
npm run sync:add     # Add missing top coins from open logo repos, refresh changed ones (-- --top=N, default 500)
npm run sync:prune   # Deprecate icons of inactive coins, delete those deprecated for 90+ days
npm run generateDoc  # Regenerate the static HTML icon gallery in docs/
npm run deploy:docs  # generateDoc + push to gh-pages branch
```

No test suite. The pre-commit hook (Husky) runs `npm run check`. Versions are not bumped in commits, see Publishing.

## Architecture

React Native image library that maps cryptocurrency symbols to bundled PNG assets. The component is intentionally minimal — no SVG, no vector rendering, just static PNGs via React Native's `Image` so it works across RN, Expo, and bare workflows without any native linking.

**How it works end-to-end:**

`CryptoIcon` ([src/index.tsx](src/index.tsx)) lowercases `symbol`, looks it up in the flat `icons` map from [src/iconsMap.ts](src/iconsMap.ts), and renders an `<Image>`. Unknown symbols silently fall back to a placeholder from [src/placeholder.ts](src/placeholder.ts). The `size` prop controls rendered `width`/`height` in points (defaults to 32); the 128px asset scales down in hardware — always sharp on retina.

**The iconsMap is generated, not hand-edited** — [src/iconsMap.ts](src/iconsMap.ts) is ~520 lines of static `require()` calls pointing at `icons/128/`, rebuilt by `npm run generate` (see [scripts/generate.js](scripts/generate.js)) from whatever PNGs exist in that directory. Metro bundler requires static paths to bundle assets; dynamic paths won't work in React Native.

**Adding a new coin:**
1. Drop a PNG into [icons/originals/](icons/originals/) — any size, transparent background, `<symbol>.png` lowercase
2. Run `npm run generate` — resizes it to 128×128 via `sharp` into [icons/128/](icons/128/), regenerates `iconsMap.ts` and the `CoinSymbol` union type from the filesystem, then validates
3. Add an entry to [icons/manifest.json](icons/manifest.json)

**The manifest is hand-maintained** — [icons/manifest.json](icons/manifest.json) maps each symbol to a CoinGecko `id`, because symbols are not unique. Statuses: `active` (has an id), `unmatched` (no confirmed id), `static` (fiat and other non-coins), `deprecated` (still bundled, deleted 90 days after `deprecatedSince`). `keep: true` protects an icon from cleanup, for legacy symbols apps still use such as `matic`. Optional `aliases` lists newer symbols and silences the rename report. `ignore` holds CoinGecko ids that should never be suggested. It is used only by the sync scripts, not at runtime.

**Automatic updates:** [.github/workflows/update-icons.yml](.github/workflows/update-icons.yml) runs [scripts/add-icons.js](scripts/add-icons.js) and [scripts/prune-icons.js](scripts/prune-icons.js) monthly and opens a PR; a human checks the logos and merges. Logos come from the repositories in [scripts/lib/logo-sources.js](scripts/lib/logo-sources.js), matched by contract address, id or full name, never by symbol alone. Entries with a `source` are refreshed when that file changes; delete `source`, `sourcePath` and `sourceSha` to take an icon over by hand. A wrong logo goes into `rejected` (`coingeckoId` → sources to skip). [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the icon count in the README are generated, do not edit them.

**Publishing:** GitHub Actions ([.github/workflows/publish.yml](.github/workflows/publish.yml)) runs on pushes to `main`, which only accepts pull requests. If the merge touches `src/**`, `icons/128/**`, `icons/native/**` or the `version` field, it publishes to npm and creates a GitHub release. The version is the next patch after the latest published one, so `package.json` may lag behind; set a higher version there only for a minor or major release. A separate job in the same workflow regenerates and deploys the GitHub Pages gallery whenever `docs/**`, `icons/128/**`, `scripts/generate-html-gallery.js`, or `src/**` changed. `dist/` is committed and included in the published package — always run `npm run build` locally before pushing.
