const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Shared by all requests of a run, so a rate-limited run fails after about a minute.
const retryDelaysMs = [10000, 20000, 30000];

async function request(url, headers = {}) {
	while (true) {
		const res = await fetch(url, { headers, signal: AbortSignal.timeout(60000) });
		if (res.ok) return res;

		const retryable = res.status === 429 || res.status >= 500;
		if (!retryable || retryDelaysMs.length === 0) {
			throw new Error(`${res.status} for ${url}`);
		}
		const delay = retryDelaysMs.shift();
		console.error(`${res.status} for ${new URL(url).host}, retrying in ${delay / 1000}s...`);
		await sleep(delay);
	}
}

const fetchJson = async (url, headers) => (await request(url, headers)).json();
const fetchBuffer = async (url, headers) => Buffer.from(await (await request(url, headers)).arrayBuffer());

module.exports = { fetchJson, fetchBuffer };
