/**
 * Asking the server that has the engines on this machine (serve.py).
 *
 * Every request carries the token the server wrote into the page it served, and
 * a server has a new one each time it is started. So a page left open while
 * serve.py is started again holds the token of a server that is gone, and is
 * refused everything, with the engines right there. Loading the page again
 * would mend it, and take what has not been saved with it; what loading it
 * would get is read here instead: a request refused for its token -- which the
 * refusal says in a header -- has the page's address read once more for the
 * token there is now, and is made again with that. What the old server held of
 * runs is gone with it, and is answered for as gone.
 *
 * It opens nothing to a page of another site: that one cannot read this page,
 * which is why the token is where it is.
 *
 * The page and each of its workers ask for themselves, and each has a copy of
 * this module: whoever is refused first finds the new token for itself.
 */

/** The header the token goes in, and the one that says a request was refused for it. */
export const TOKEN_HEADER = 'X-Kompartment-Token';
export const REFUSED_HEADER = 'X-Kompartment-Refused';

/** The tokens of servers that are gone, each with the one of the server that took its place. */
const renewed = new Map();

/** The token to send where `token` was handed out: that one, or the one that has taken its place since. */
export function tokenNow(token) {
	let now = token;
	while (renewed.has(now)) now = renewed.get(now);
	return now;
}

/** The token in the page the server serves now, or null: another server, or none. */
async function tokenThere(get) {
	const res = await get('/', { cache: 'no-store' });
	if (!res.ok) return null;
	return /<meta name="kompartment-engines" content="([^"]+)">/.exec(await res.text())?.[1] ?? null;
}

/**
 * A request of the server, `fetch`'s but for the token.
 *
 * `large` is for one that sends a lot -- a model, a file: something small is
 * asked first, so that the token is right by then and the lot is sent once.
 *
 * @param {string} path
 * @param {string} token  as the page was given it
 * @param {RequestInit & {headers?: Record<string, string>, large?: boolean}} [init]
 * @param {typeof fetch} [get]
 * @returns {Promise<Response>}
 */
export async function engineFetch(path, token, { headers = {}, large = false, ...init } = {}, get = globalThis.fetch) {
	if (large) await engineFetch('/engine/info', token, {}, get);
	const ask = (t) => get(path, { ...init, headers: { ...headers, [TOKEN_HEADER]: t } });
	const had = tokenNow(token);
	const res = await ask(had);
	if (res.status !== 403 || res.headers?.get(REFUSED_HEADER) !== 'token') return res;
	const now = await tokenThere(get).catch(() => null);
	if (!now || now === had) return res;
	renewed.set(had, now);
	return ask(now);
}
