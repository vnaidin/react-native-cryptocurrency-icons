# React Native Cryptocurrency Icons

657 cryptocurrency icons as PNG components for React Native. Works with bare RN, Expo, and any Metro-based workflow — no native linking, no SVG renderer needed.

**[Browse the gallery →](https://vnaidin.github.io/react-native-cryptocurrency-icons)**

---

## Install

```sh
npm install @vnaidin/react-native-cryptocurrency-icons
```

## Usage

```tsx
import { CryptoIcon } from '@vnaidin/react-native-cryptocurrency-icons';

<CryptoIcon
  symbol="btc"
  size={32}
/>
```

`symbol` is case-insensitive. Unknown symbols silently fall back to a placeholder — no crash.

### Props

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `symbol` | `string` | — | Coin symbol, e.g. `"btc"`, `"ETH"` |
| `size` | `number` | `32` | Rendered width/height in points |
| `resizeMode` | `ImageResizeMode` | `"contain"` | How the image scales within its bounds |
| `accessibilityLabel` | `string` | symbol uppercased | Screen reader label |
| `style` | `StyleProp<ImageStyle>` | — | Extra styles passed to `<Image>` |

### Utilities

```ts
import {
  getCryptoIconSource,
  getSupportedSymbols,
} from '@vnaidin/react-native-cryptocurrency-icons';

// Get the image source directly (useful for custom Image components)
const source = getCryptoIconSource('eth');

// Get all supported symbol strings
const symbols = getSupportedSymbols(); // ['0xbtc', 'aave', 'ada', ...]
```

---

## Adding a new coin

1. Drop a PNG into `icons/originals/` — any size, transparent background, named `<symbol>.png` (lowercase)
2. Run `npm run generate` — resizes to 128×128, writes the smaller WebP copies that React Native bundles to `icons/native/`, and regenerates `src/iconsMap.ts`
3. Add the coin to `icons/manifest.json` with its CoinGecko `id` (symbols are not unique)
4. Run `npm run build` and commit

Missing a coin? [Open an issue](https://github.com/vnaidin/react-native-cryptocurrency-icons/issues/new?assignees=vnaidin&labels=coin+request&template=add-currency.md&title=Add+Currency+%28Symbol%29).

---

## Removed icons

Icons of coins that are no longer traded are marked `deprecated` in [icons/manifest.json](icons/manifest.json) and removed after 90 days. After that the symbol shows the placeholder. If your app still needs one, open an issue.

---

## Dev reference

```sh
npm run generate     # Resize originals/ → icons/128/, regenerate iconsMap.ts + validate
npm run build        # Compile TypeScript (src/ → dist/) — run before committing
npm run check        # Validate iconsMap.ts ↔ icons/native/ are in sync (bidirectional)
npm run sync         # Report missing, renamed and outdated icons vs CoinGecko (changes nothing)
npm run sync:add     # Add missing top coins and refresh changed logos from open repositories
npm run sync:prune   # Deprecate icons of inactive coins, delete those deprecated for 90 days
npm run generateDoc  # Regenerate docs/index.html gallery
```

**Pre-commit hook** (Husky) runs `check`.

**Publishing** is automatic. All changes reach `main` through pull requests. When a merge changes `src/**` or the bundled icons, GitHub Actions publishes the next patch version to npm and creates a GitHub release. For a minor or major release, set the new version in `package.json` in your pull request. Otherwise leave it alone: the published version can be ahead of the one in the repository.

**Docs** (`docs/index.html`) are regenerated and deployed to GitHub Pages automatically on pushes to `main` that touch `docs/**`, `scripts/generate-html-gallery.js`, or `src/iconsMap.ts`.

---

## License

CC0-1.0 — icons originally from [cryptoicons.co](http://cryptoicons.co) by [Christopher Downer](https://github.com/cjdowner). React Native adaptation by [vnaidin](https://github.com/vnaidin). Icons taken from other open repositories keep their own licenses, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
