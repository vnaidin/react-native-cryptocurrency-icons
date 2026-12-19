const fs = require("fs");
const path = require("path");

const iconsDir = path.join(__dirname, "../../icons/128");
const manifestPath = path.join(__dirname, "../../icons/manifest.json");

const STATUSES = ["active", "unmatched", "static", "deprecated"];

function readManifest() {
	const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
	for (const [symbol, entry] of Object.entries(manifest.icons)) {
		if (!STATUSES.includes(entry.status)) {
			throw new Error(`manifest.json: "${symbol}" has unknown status "${entry.status}"`);
		}
		if (entry.status === "deprecated" && !/^\d{4}-\d{2}-\d{2}$/.test(entry.deprecatedSince)) {
			throw new Error(`manifest.json: "${symbol}" is deprecated but has no deprecatedSince date`);
		}
		if (entry.status === "active" && !entry.coingeckoId) {
			throw new Error(`manifest.json: "${symbol}" is active but has no coingeckoId`);
		}
	}
	return manifest;
}

// One line per entry keeps diffs readable.
function writeManifest(manifest) {
	const inline = (value) => JSON.stringify(value, null, 1).replace(/\n\s*/g, " ");
	const block = (object) =>
		`{\n${Object.keys(object)
			.sort()
			.map((key) => `\t\t${JSON.stringify(key)}: ${inline(object[key])}`)
			.join(",\n")}\n\t}`;

	fs.writeFileSync(
		manifestPath,
		`{\n\t"ignore": ${inline(manifest.ignore)},\n\t"rejected": ${block(manifest.rejected)},\n\t"icons": ${block(manifest.icons)}\n}\n`
	);
}

const listIconFiles = () =>
	fs
		.readdirSync(iconsDir)
		.filter((f) => f.endsWith(".png") && !f.startsWith("placeholder"))
		.map((f) => f.replace(".png", ""));

// A renamed coin counts as missing until its current symbol has an icon or alias.
function coveredKeys(manifest) {
	const keys = new Set();
	for (const [symbol, entry] of Object.entries(manifest.icons)) {
		if (!entry.coingeckoId) continue;
		for (const s of [symbol, ...(entry.aliases || [])]) keys.add(`${entry.coingeckoId}:${s}`);
	}
	return { has: (coin) => keys.has(`${coin.id}:${coin.symbol.toLowerCase()}`) };
}

function parseTop(argv, fallback, max) {
	const arg = argv.find((a) => a.startsWith("--top="));
	const top = arg ? Number(arg.slice("--top=".length)) : fallback;
	if (!Number.isInteger(top) || top < 1 || top > max) {
		throw new Error(`--top must be an integer from 1 to ${max}`);
	}
	return top;
}

module.exports = { readManifest, writeManifest, listIconFiles, coveredKeys, parseTop };
