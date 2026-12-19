// Compares icons/manifest.json with CoinGecko and prints a Markdown report.
// Read-only: it never downloads, renames or deletes icons.
//
// Usage: npm run sync [-- --top=300]
const { KEEP_RANK, isCoin, fetchMarkets, fetchUnrankedCaps, fetchList } = require("./lib/coingecko");
const { readManifest, listIconFiles, coveredKeys, parseTop } = require("./lib/manifest");

function buildReport({ manifest, iconFiles, markets, unrankedCaps, list, top }) {
	const { icons, ignore } = manifest;
	const entries = Object.entries(icons);
	const rankOf = new Map(markets.map((c, i) => [c.id, i + 1]));
	const minCap = markets[markets.length - 1].market_cap;
	const listed = new Map(list.map((c) => [c.id, c]));
	const covered = coveredKeys(manifest);
	const topBySymbol = new Map();
	for (const coin of markets) {
		const symbol = coin.symbol.toLowerCase();
		if (!topBySymbol.has(symbol)) topBySymbol.set(symbol, coin);
	}

	const missing = [];
	const filtered = [];
	markets.slice(0, top).forEach((coin, i) => {
		if (covered.has(coin) || ignore.includes(coin.id)) return;
		const symbol = coin.symbol.toLowerCase();
		const line = `${i + 1}. \`${symbol}\` ${coin.name} (\`${coin.id}\`)`;
		if (!isCoin(coin)) filtered.push(line);
		else missing.push(line + (icons[symbol] ? " — **symbol already taken**" : ""));
	});

	const renamed = [];
	const conflicts = [];
	const delisted = [];
	const lowRank = [];
	for (const [symbol, entry] of entries) {
		if (entry.status === "static") continue;

		const holder = topBySymbol.get(symbol);
		if (holder && holder.id !== entry.coingeckoId) {
			const ours = entry.coingeckoId ? `\`${entry.coingeckoId}\`` : "an unmatched coin";
			conflicts.push(
				`\`${symbol}\`: our icon is ${ours}, the top coin is now ${holder.name} (\`${holder.id}\`, #${rankOf.get(holder.id)})`
			);
		}

		if (!entry.coingeckoId || entry.status === "deprecated") continue;
		const coin = listed.get(entry.coingeckoId);
		if (!coin) {
			delisted.push(`\`${symbol}\` (\`${entry.coingeckoId}\`)`);
			continue;
		}
		const current = coin.symbol.toLowerCase();
		if (current !== symbol && !icons[current] && !(entry.aliases || []).includes(current)) {
			renamed.push(`\`${symbol}\` → \`${current}\` (\`${entry.coingeckoId}\`)`);
		}
		const id = entry.coingeckoId;
		if (!rankOf.has(id) && (unrankedCaps.get(id) || 0) < minCap) lowRank.push(`\`${symbol}\``);
	}

	const deprecated = entries.filter(([, e]) => e.status === "deprecated").map(([s]) => `\`${s}\``);
	const unmatched = entries.filter(([, e]) => e.status === "unmatched").map(([s]) => `\`${s}\``);
	const noEntry = iconFiles.filter((s) => !icons[s]).map((s) => `\`${s}\``);
	const noFile = entries.filter(([s]) => !iconFiles.includes(s)).map(([s]) => `\`${s}\``);

	const section = (title, items, inline) => {
		if (items.length === 0) return [];
		const body = inline ? [items.join(" ")] : items.map((i) => `- ${i.replace(/^(\d+)\. /, "#$1 ")}`);
		return [`## ${title} (${items.length})`, "", ...body, ""];
	};

	return [
		"# Icon sync report",
		"",
		`Icons: ${iconFiles.length}. Compared with the CoinGecko top ${top} by market cap.`,
		"",
		...section("Icons without a manifest entry", noEntry, true),
		...section("Manifest entries without an icon", noFile, true),
		...section(`Missing from the top ${top}`, missing),
		...section("Skipped as not a coin", filtered),
		...section("Renamed on CoinGecko", renamed),
		...section("Symbol now used by another coin", conflicts),
		...section("No longer on CoinGecko", delisted),
		...section(`Outside the top ${KEEP_RANK}, kept while traded`, lowRank, true),
		...section("Deprecated, will be removed", deprecated, true),
		...section("Not matched to a CoinGecko id, review by hand", unmatched, true),
	].join("\n");
}

async function main() {
	const top = parseTop(process.argv, 300, KEEP_RANK);
	const manifest = readManifest();
	const markets = await fetchMarkets();
	const unrankedCaps = await fetchUnrankedCaps(manifest, markets);
	const list = await fetchList();
	console.log(buildReport({ manifest, iconFiles: listIconFiles(), markets, unrankedCaps, list, top }));
}

main().catch((err) => {
	console.error(err.message);
	process.exit(1);
});
