const { fetchJson } = require("./http");

const API = "https://api.coingecko.com/api/v3";
const PAGE_SIZE = 250;
// Icons whose coins rank below this are reported as removal candidates.
const KEEP_RANK = 1000;

// Tokenized stocks, funds and private credit: real market caps, but not coins.
const NOT_A_COIN = [
	/\bxstock\b/i,
	/tokenized (stock|etf|fund)/i,
	/robinhood token|\brstock\b/i,
	/\b(fund|etf|t-bills?|treasury|government (bond|securities))\b/i,
	/^tradable /i,
	/^figure heloc$/i,
	/\bCLO\b/,
];

const isCoin = (coin) =>
	!NOT_A_COIN.some((re) => re.test(coin.name)) && /^[a-z0-9]+$/.test(coin.symbol.toLowerCase());

// Optional free demo key, raises the rate limit.
const get = (path) => {
	const key = process.env.COINGECKO_API_KEY;
	return fetchJson(API + path, key ? { "x-cg-demo-api-key": key } : {});
};

async function fetchMarkets(count = KEEP_RANK) {
	const coins = [];
	for (let page = 1; page <= Math.ceil(count / PAGE_SIZE); page++) {
		coins.push(
			...(await get(`/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${PAGE_SIZE}&page=${page}`))
		);
	}
	// A short list would make live coins look like removal candidates.
	if (coins.length < count * 0.95) {
		throw new Error(`Expected about ${count} coins, CoinGecko returned ${coins.length}`);
	}
	return coins;
}

// The ranked list leaves out wrapped and staked tokens (wbtc, steth), so coins
// absent from it are looked up by id and judged by their market cap.
async function fetchUnrankedCaps(manifest, markets) {
	const ranked = new Set(markets.map((c) => c.id));
	const ids = [
		...new Set(
			Object.values(manifest.icons)
				.map((e) => e.coingeckoId)
				.filter((id) => id && !ranked.has(id))
		),
	];
	const coins = await fetchCoins(ids);
	return new Map([...coins].map(([id, c]) => [id, c.market_cap || 0]));
}

// Current market data by id. Ids CoinGecko no longer lists are absent.
async function fetchCoins(ids) {
	const coins = new Map();
	for (let i = 0; i < ids.length; i += PAGE_SIZE) {
		const batch = await get(
			`/coins/markets?vs_currency=usd&per_page=${PAGE_SIZE}&ids=${ids.slice(i, i + PAGE_SIZE).join(",")}`
		);
		batch.forEach((c) => coins.set(c.id, c));
	}
	return coins;
}

const fetchList = () => get("/coins/list?include_platform=true");
const fetchPlatforms = () => get("/asset_platforms");

module.exports = { KEEP_RANK, isCoin, fetchMarkets, fetchUnrankedCaps, fetchCoins, fetchList, fetchPlatforms };
