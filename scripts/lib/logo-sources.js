// Openly licensed logo repositories, in order of preference: the ones keyed by
// contract address proved the most accurate and current. A logo is matched
// by contract address, CoinGecko id or full name, never by symbol alone.
const { fetchJson, fetchBuffer } = require("./http");

const REPOS = {
	smoldapp: "SmolDapp/tokenAssets",
	metamask: "MetaMask/contract-metadata",
	web3icons: "0xa3k5/web3icons",
	trustwallet: "trustwallet/assets",
};

// CoinGecko has no numeric id for Solana and TRON. The Solana one is what
// SmolDapp uses, the TRON one is the chain's own.
const SOLANA_CHAIN_ID = 1151111081099710;
const TRON_CHAIN_ID = 728126428;

// Folder names in trustwallet/assets.
const TRUSTWALLET_CHAINS = {
	1: "ethereum",
	56: "smartchain",
	137: "polygon",
	8453: "base",
	42161: "arbitrum",
	[SOLANA_CHAIN_ID]: "solana",
	[TRON_CHAIN_ID]: "tron",
};

const normalize = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");

async function loadRepo(repo) {
	const headers = process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
	const { sha } = await fetchJson(`https://api.github.com/repos/${repo}/commits/HEAD`, headers);
	const { tree, truncated } = await fetchJson(
		`https://api.github.com/repos/${repo}/git/trees/${sha}?recursive=1`,
		headers
	);
	if (truncated) throw new Error(`GitHub returned an incomplete file list for ${repo}`);

	const raw = (file) =>
		fetchBuffer(
			`https://raw.githubusercontent.com/${repo}/${sha}/${file.split("/").map(encodeURIComponent).join("/")}`
		);
	return {
		raw,
		blobs: new Map(tree.filter((f) => f.type === "blob").map((f) => [f.path, f.sha])),
		// Case-insensitive lookup: address checksums differ between sources.
		byLower: new Map(tree.map((f) => [f.path.toLowerCase(), f.path])),
	};
}

async function web3iconsFinder(repo) {
	const load = async (kind) =>
		JSON.parse(await repo.raw(`packages/common/src/metadata/${kind}.json`)).map((item) => ({
			names: [item.name, item.name + "network"].map(normalize),
			symbol: normalize(item.symbol || ""),
			nativeCoinId: item.nativeCoinId,
			addresses: new Set(Object.values(item.addresses || {}).map((a) => String(a).toLowerCase())),
			file: `raw-svgs/${kind}/background/${String(item.filePath).split(":").pop()}.svg`,
		}));
	const [tokens, networks] = await Promise.all([load("tokens"), load("networks")]);

	return (coin) => {
		const symbol = normalize(coin.symbol);
		const name = normalize(coin.name);
		const token = tokens.find(
			(t) =>
				t.symbol === symbol &&
				(t.names.includes(name) || coin.contracts.some((c) => t.addresses.has(c.address.toLowerCase())))
		);
		const network = networks.find((n) => n.names.includes(name));
		return [token, network].filter(Boolean).map((hit) => hit.file);
	};
}

const smoldappFinder = () => (coin) => [
	...coin.contracts.map((c) => `tokens/${c.chainId}/${c.address}/logo.svg`),
	...coin.contracts.map((c) => `tokens/${c.chainId}/${c.address}/logo-128.png`),
	...coin.nativeChainIds.map((id) => `chains/${id}/logo.svg`),
];

const metamaskFinder = () => (coin) =>
	coin.contracts.flatMap((c) => {
		const asset =
			c.chainId === SOLANA_CHAIN_ID
				? `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:${c.address}`
				: `eip155:${c.chainId}/erc20:${c.address}`;
		return ["svg", "png"].map((ext) => `icons/${asset}.${ext}`);
	});

const trustwalletFinder = () => (coin) =>
	coin.contracts
		.filter((c) => TRUSTWALLET_CHAINS[c.chainId])
		.map((c) => `blockchains/${TRUSTWALLET_CHAINS[c.chainId]}/assets/${c.address}/logo.png`);

const FINDERS = {
	web3icons: web3iconsFinder,
	smoldapp: smoldappFinder,
	metamask: metamaskFinder,
	trustwallet: trustwalletFinder,
};

async function loadSources() {
	const entries = await Promise.all(
		Object.entries(REPOS).map(async ([name, repoName]) => {
			const repo = await loadRepo(repoName);
			const candidates = await FINDERS[name](repo);
			const source = {
				find(coin) {
					for (const candidate of candidates(coin)) {
						const path = repo.byLower.get(candidate.toLowerCase());
						if (path) return path;
					}
					return null;
				},
				shaOf: (path) => repo.blobs.get(path),
				download: repo.raw,
			};
			return [name, source];
		})
	);
	// Keeps the order of REPOS no matter which one loaded first.
	return Object.fromEntries(entries);
}

module.exports = { REPOS, SOLANA_CHAIN_ID, TRON_CHAIN_ID, loadSources };
