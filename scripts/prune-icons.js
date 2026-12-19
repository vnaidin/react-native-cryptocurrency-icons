// Retires icons of inactive coins in two steps: first they are marked
// deprecated, and deleted only after a grace period. A coin that starts
// trading again in between becomes active.
//
// Entries with "keep": true, and fiat or unmatched ones, are left alone.
//
// Usage: npm run sync:prune [-- --summary=file.md]
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { fetchCoins } = require("./lib/coingecko");
const { readManifest, writeManifest } = require("./lib/manifest");
const { writeNotices } = require("./lib/notices");

const root = path.join(__dirname, "..");
const GRACE_DAYS = 90;
// Both must be low: some large institutional tokens barely trade in public.
const MIN_DAILY_VOLUME_USD = 1000;
const MIN_MARKET_CAP_USD = 10000000;
const DAY_MS = 86400000;

const isInactive = (coin) =>
	!coin ||
	((coin.total_volume || 0) < MIN_DAILY_VOLUME_USD && (coin.market_cap || 0) < MIN_MARKET_CAP_USD);

function findChanges(icons, coins, today) {
	const deprecated = [];
	const revived = [];
	const expired = [];
	for (const [symbol, entry] of Object.entries(icons)) {
		if (entry.keep || !["active", "deprecated"].includes(entry.status)) continue;

		// Without an id there is nothing to check, so only the date counts.
		const inactive = !entry.coingeckoId || isInactive(coins.get(entry.coingeckoId));
		if (entry.status === "active") {
			if (inactive) deprecated.push(symbol);
		} else if (!inactive) {
			revived.push(symbol);
		} else if (Date.parse(today) - Date.parse(entry.deprecatedSince) >= GRACE_DAYS * DAY_MS) {
			expired.push(symbol);
		}
	}
	return { deprecated, revived, expired };
}

function buildSummary({ deprecated, revived, expired }) {
	const line = (title, symbols) =>
		symbols.length ? [`**${title} (${symbols.length}):** ${symbols.map((s) => `\`${s}\``).join(", ")}`, ""] : [];
	return [
		...line("Removed, inactive for over 90 days", expired),
		...line("Newly deprecated, will be removed in 90 days", deprecated),
		...line("Trading again, no longer deprecated", revived),
		...(expired.length + deprecated.length
			? ["To keep an icon, add `\"keep\": true` to its entry in `icons/manifest.json`.", ""]
			: []),
	].join("\n");
}

async function main() {
	const manifest = readManifest();
	const { icons } = manifest;
	const today = new Date().toISOString().slice(0, 10);

	const ids = [...new Set(Object.values(icons).map((e) => e.coingeckoId).filter(Boolean))];
	const coins = await fetchCoins(ids);
	// A partial answer would make live coins look delisted.
	if (coins.size < ids.length * 0.9) {
		throw new Error(`Asked CoinGecko for ${ids.length} coins, got ${coins.size}`);
	}

	const changes = findChanges(icons, coins, today);
	for (const symbol of changes.deprecated) {
		icons[symbol] = { ...icons[symbol], status: "deprecated", deprecatedSince: today };
	}
	for (const symbol of changes.revived) {
		const { deprecatedSince, ...entry } = icons[symbol];
		icons[symbol] = { ...entry, status: "active" };
	}
	for (const symbol of changes.expired) {
		for (const file of [`originals/${symbol}.png`, `128/${symbol}.png`, `native/${symbol}.webp`]) {
			fs.rmSync(path.join(root, "icons", file), { force: true });
		}
		delete icons[symbol];
	}

	if (Object.values(changes).some((symbols) => symbols.length)) writeManifest(manifest);
	if (changes.expired.length) {
		writeNotices(manifest);
		// An empty list rebuilds the maps without touching other images.
		execFileSync(process.execPath, [path.join(__dirname, "generate.js"), "--only="], { stdio: "inherit" });
	}
	execFileSync(process.execPath, [path.join(__dirname, "check-icons.js")], { stdio: "inherit" });

	const summaryArg = process.argv.find((a) => a.startsWith("--summary="));
	if (summaryArg) fs.writeFileSync(summaryArg.slice("--summary=".length), buildSummary(changes));
	console.log(
		`Deprecated ${changes.deprecated.length}, revived ${changes.revived.length}, removed ${changes.expired.length}.`
	);
}

main().catch((err) => {
	console.error(err.message);
	process.exit(1);
});
