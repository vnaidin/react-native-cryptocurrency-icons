// Adds missing top coins from openly licensed logo repositories and refreshes
// icons whose source file changed. Existing hand-made icons are never touched.
//
// Usage: npm run sync:add [-- --top=500] [--summary=file.md] [--preview-base=url]
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const { KEEP_RANK, isCoin, fetchMarkets, fetchList, fetchPlatforms } = require("./lib/coingecko");
const { REPOS, SOLANA_CHAIN_ID, loadSources } = require("./lib/logo-sources");
const { readManifest, writeManifest, coveredKeys, parseTop } = require("./lib/manifest");

const root = path.join(__dirname, "..");
const SIZE = 256;
const DEFAULT_TOP = 500;
const CONCURRENCY = 8;

const option = (name) => {
	const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
	return arg && arg.slice(name.length + 3);
};

// Squares, rounded ones included, are cropped to a circle to match the set;
// logos on a transparent background keep their shape.
async function render(source) {
	const isSvg = !source.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
	let options = {};
	if (isSvg) {
		const { width, height } = await sharp(source, { limitInputPixels: false }).metadata();
		options = { density: Math.min(2400, Math.max(1, (72 * SIZE) / Math.max(width, height))) };
	}
	const image = await sharp(source, options)
		.resize(SIZE, SIZE, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
		.ensureAlpha()
		.png()
		.toBuffer();

	const { data } = await sharp(image).raw().toBuffer({ resolveWithObject: true });
	const alpha = (x, y) => data[(y * SIZE + x) * 4 + 3];
	// These points are inside a rounded square but outside the inscribed circle.
	const near = Math.round(SIZE * 0.1);
	const far = SIZE - 1 - near;
	const isSquare = [alpha(near, near), alpha(far, near), alpha(near, far), alpha(far, far)].every((a) => a > 128);
	if (!isSquare) return image;

	const circle = Buffer.from(
		`<svg width="${SIZE}" height="${SIZE}"><circle cx="${SIZE / 2}" cy="${SIZE / 2}" r="${SIZE / 2}"/></svg>`
	);
	return sharp(image).composite([{ input: circle, blend: "dest-in" }]).png().toBuffer();
}

function describeCoins(list, platforms) {
	const chainIds = new Map(platforms.map((p) => [p.id, p.chain_identifier]));
	chainIds.set("solana", SOLANA_CHAIN_ID);
	const nativeChains = new Map();
	for (const p of platforms) {
		if (!p.chain_identifier || !p.native_coin_id) continue;
		nativeChains.set(p.native_coin_id, [...(nativeChains.get(p.native_coin_id) || []), p]);
	}
	return new Map(
		list.map((coin) => [
			coin.id,
			{
				contracts: Object.entries(coin.platforms || {})
					.map(([platform, address]) => ({ chainId: chainIds.get(platform), address }))
					.filter((c) => c.chainId && /^[0-9a-z]{32,44}$/i.test(c.address)),
				// Other chains may use the coin for gas under their own brand.
				nativeChainIds: (nativeChains.get(coin.id) || [])
					.filter((p) => p.id.startsWith(coin.id.slice(0, 4)))
					.map((p) => p.chain_identifier),
			},
		])
	);
}

function findChanges(manifest, sources, coins, details) {
	const changes = [];
	const notFound = [];
	const taken = [];

	for (const [symbol, entry] of Object.entries(manifest.icons)) {
		if (!entry.source) continue;
		const sha = sources[entry.source].shaOf(entry.sourcePath);
		if (sha && sha !== entry.sourceSha) changes.push({ symbol, entry: { ...entry, sourceSha: sha }, updated: true });
	}

	const covered = coveredKeys(manifest);
	const claimed = new Set(Object.keys(manifest.icons));
	for (const coin of coins) {
		if (covered.has(coin) || manifest.ignore.includes(coin.id) || !isCoin(coin)) continue;
		const symbol = coin.symbol.toLowerCase();
		if (claimed.has(symbol)) {
			taken.push({ symbol, coin });
			continue;
		}
		const rejected = manifest.rejected[coin.id] || [];
		const detail = details.get(coin.id) || { contracts: [], nativeChainIds: [] };
		const source = Object.keys(sources).find(
			(name) => !rejected.includes(name) && sources[name].find({ ...coin, ...detail })
		);
		if (!source) {
			notFound.push({ symbol, coin });
			continue;
		}
		const sourcePath = sources[source].find({ ...coin, ...detail });
		claimed.add(symbol);
		changes.push({
			symbol,
			coin,
			entry: {
				coingeckoId: coin.id,
				status: "active",
				source,
				sourcePath,
				sourceSha: sources[source].shaOf(sourcePath),
			},
		});
	}
	return { changes, notFound, taken };
}

function writeNotices(manifest) {
	const sections = Object.entries(REPOS).flatMap(([name, repo]) => {
		const symbols = Object.keys(manifest.icons).filter((s) => manifest.icons[s].source === name);
		if (symbols.length === 0) return [];
		const license = fs.readFileSync(path.join(__dirname, `licenses/${name}.txt`), "utf8").trim();
		return [
			`## ${repo}`,
			"",
			`These icons are rendered from [${repo}](https://github.com/${repo}), resized and, where needed, cropped to a circle. They are covered by the license below, not by this package's CC0-1.0 license.`,
			"",
			symbols.sort().map((s) => `\`${s}\``).join(", "),
			"",
			"```",
			license,
			"```",
			"",
		];
	});
	fs.writeFileSync(
		path.join(root, "THIRD_PARTY_NOTICES.md"),
		[
			"# Third-party notices",
			"",
			"<!-- Generated by scripts/add-icons.js from icons/manifest.json -->",
			"",
			...sections,
			"## Trademarks",
			"",
			"Coin names and logos are trademarks of their respective owners. Their use here",
			"identifies the projects and does not imply endorsement.",
			"",
		].join("\n")
	);
}

function buildSummary({ changes, notFound, taken, images, previewBase }) {
	const picture = (url) => (url ? `<img src="${url}" width="48">` : "");
	const ours = (symbol) => picture(previewBase && `${previewBase}/icons/128/${symbol}.png`);
	const names = (items) => items.map((i) => `\`${i.symbol}\` ${i.coin.name}`).join(", ");
	return [
		"Check that every new icon shows the same brand as the CoinGecko logo. To drop a wrong one, delete its files and manifest entry, and add its CoinGecko id to `rejected` in `icons/manifest.json`.",
		"",
		"| Symbol | Coin | Icon | CoinGecko | Source | |",
		"|---|---|---|---|---|---|",
		...changes.map(
			(c) =>
				`| \`${c.symbol}\` | \`${c.entry.coingeckoId}\` | ${ours(c.symbol)} | ${picture(images.get(c.entry.coingeckoId))} | ${c.entry.source} | ${c.updated ? "updated" : "new"} |`
		),
		"",
		...(notFound.length ? [`**No open logo found (${notFound.length}):** ${names(notFound)}`, ""] : []),
		...(taken.length ? [`**Symbol already taken (${taken.length}):** ${names(taken)}`, ""] : []),
	].join("\n");
}

async function main() {
	const top = parseTop(process.argv, DEFAULT_TOP, KEEP_RANK);
	const manifest = readManifest();

	const sources = await loadSources();
	const markets = await fetchMarkets(top);
	const details = describeCoins(await fetchList(), await fetchPlatforms());
	const found = findChanges(manifest, sources, markets.slice(0, top), details);

	// Render everything before writing, so a failure leaves the project untouched.
	const queue = [...found.changes];
	const rendered = new Map();
	const failed = new Set();
	await Promise.all(
		Array.from({ length: CONCURRENCY }, async () => {
			while (queue.length) {
				const { symbol, entry } = queue.shift();
				const file = await sources[entry.source].download(entry.sourcePath);
				try {
					rendered.set(symbol, await render(file));
				} catch (err) {
					failed.add(symbol);
					console.error(`Skipped ${symbol}: ${err.message}`);
				}
			}
		})
	);
	const changes = found.changes.filter((c) => !failed.has(c.symbol));

	for (const { symbol, entry } of changes) {
		fs.writeFileSync(path.join(root, `icons/originals/${symbol}.png`), rendered.get(symbol));
		manifest.icons[symbol] = entry;
	}
	if (changes.length) {
		writeManifest(manifest);
		writeNotices(manifest);
		const only = changes.map((c) => c.symbol).join(",");
		execFileSync(process.execPath, [path.join(__dirname, "generate.js"), `--only=${only}`], { stdio: "inherit" });
	}

	// Run here, not in package.json: npm passes "--" arguments only to the last command.
	execFileSync(process.execPath, [path.join(__dirname, "check-icons.js")], { stdio: "inherit" });

	const summaryPath = option("summary");
	if (summaryPath) {
		const images = new Map(markets.map((c) => [c.id, c.image]));
		fs.writeFileSync(summaryPath, buildSummary({ ...found, changes, images, previewBase: option("preview-base") }));
	}
	const updated = changes.filter((c) => c.updated).length;
	console.log(
		`Added ${changes.length - updated}, updated ${updated}, no open logo for ${found.notFound.length}, symbol taken for ${found.taken.length}.`
	);
}

main().catch((err) => {
	console.error(err.message);
	process.exit(1);
});
