/* ==========================================================================
   THE ADDRESS PROXY - ITS RULES  (addresses.mjs)

   proj.html looks for street addresses in OpenStreetMap, by way of the
   Nominatim server that its foundation runs. The foundation's policy
   (operations.osmfoundation.org/policies/nominatim) allows a site one question
   a second at most, from all of its visitors together. A page cannot see to
   that: a browser knows of its own questions only. So the page asks here, and
   this asks Nominatim for everyone:

   - one question at a time, and over a second's rest after each answer;
   - nothing that has been asked already: an answer is kept for a month, and
     that nothing was found for a day;
   - nothing at all when Nominatim has refused, for as long as it says;
   - no more than a certain number in a day, and for one visitor, so that
     nobody can have lists of addresses looked up in the site's name.

   A question that can neither be answered nor asked is refused at once, and
   the page says that the search does not answer right now.

   worker.js runs this at Cloudflare and gives it what is Cloudflare's, as at:
   the storage, the clock and the way to Nominatim. The tests give it theirs.
   ========================================================================== */

const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

/* The rest after each answer, and after a question that got none. */
export const REST = 1.1 * SECOND;

/* How many questions wait or are on their way at once. One takes about a
   second and a half with its rest, and the page waits twelve seconds. */
export const LINE = 6;

/* How long an answer is kept, and one that found nothing. */
export const KEPT = 30 * DAY;
export const KEPT_NOTHING = DAY;

/* How many questions go to Nominatim in a day (UTC), and how many of them for
   one visitor in a spell. What is kept is given to anyone, and not counted. */
export const DAY_LIMIT = 1000;
export const VISITOR_LIMIT = 60;
export const SPELL = 10 * MINUTE;

/* What Nominatim answers when it wants to be left alone: the visitor or the
   site is blocked, asks too much, or it has too much to do. It is left for as
   long as its Retry-After says, but a minute at least and a day at most, and
   for an hour where it does not say. */
const REFUSALS = [403, 429, 503, 509];

/* The longest words, in characters: as LONGEST_NAME in proj-places.js. */
const LONGEST = 200;

/* The question in the address that the page asks, which is written as
   Nominatim's own: the words (q), in Sweden (countrycodes=se) or anywhere.
   null when it is none. The rest of the address is the page's business with
   Nominatim, and the same every time: query_for writes it. */
export function read_question(parameters) {
	const words = (parameters.get('q') || '').normalize('NFC').replace(/\s+/g, ' ').trim();
	const countries = parameters.get('countrycodes');
	if (!words || words.length > LONGEST || (countries !== null && countries !== 'se')) return null;
	return { words, anywhere: countries === null };
}

/* The question as Nominatim takes it: as ask_nominatim in proj-places.js. */
export function query_for({ words, anywhere }) {
	const query = new URLSearchParams({ q: words, format: 'jsonv2', addressdetails: '1', limit: '40', 'accept-language': 'sv' });
	if (!anywhere) query.set('countrycodes', 'se');
	return query;
}

/* What a question is kept by: a digest of its words, so that what people have
   typed is not kept in so many words. */
async function digest({ words, anywhere }) {
	const bytes = new TextEncoder().encode((anywhere ? 'anywhere: ' : 'in Sweden: ') + words.toLowerCase());
	return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/* A refusal or a failure: its HTTP status, why in words, and when asking again
   can do any good. */
function no_answer(status, why, wait) {
	return { status, text: why + '\n', again: wait ? Math.ceil(wait / SECOND) : null };
}

/*
  at has:
    sql         the storage, as a Durable Object's: exec(query, ...values).toArray()
    now()       the time, in milliseconds since 1970
    sleep(ms)   resolves after that long
    wake(ms)    has forget() called after that long, unless it already will be
    ask(query)  asks Nominatim: { status, again (its Retry-After), text }
*/
export class AddressSearch {
	constructor(at) {
		this.at = at;
		at.sql.exec('CREATE TABLE IF NOT EXISTS answers (question TEXT PRIMARY KEY, until INTEGER NOT NULL, answer TEXT NOT NULL)');
		at.sql.exec('CREATE TABLE IF NOT EXISTS pace (one INTEGER PRIMARY KEY, next INTEGER NOT NULL, quiet INTEGER NOT NULL, day INTEGER NOT NULL, asked INTEGER NOT NULL)');
		/* When the next question may be sent, until when none may, and how many
		   have been on which day. Stored too, since the object is put away when
		   nobody has asked for a while. */
		this.pace = { next: 0, quiet: 0, day: 0, asked: 0, ...at.sql.exec('SELECT next, quiet, day, asked FROM pace').toArray()[0] };
		this.asking = new Map();		/* the questions in the line, each with its answer to come */
		this.last = Promise.resolve();	/* when the last of them has been answered */
		this.visitors = new Map();		/* how many questions each has had in this spell */
		this.spell_ends = 0;
	}

	/* The answer to a question that a visitor asks: { status, text, again }. */
	async find(question, visitor) {
		const key = await digest(question);
		const kept = this.at.sql.exec('SELECT answer FROM answers WHERE question = ? AND until > ?', key, this.at.now()).toArray()[0];
		if (kept) return { status: 200, text: kept.answer, again: null };
		if (!this.asking.has(key)) {
			const refused = this.closed() || this.full() || this.too_many_from(visitor);
			if (refused) return refused;
			const answer = this.last.then(() => this.ask(key, question)).finally(() => this.asking.delete(key));
			this.asking.set(key, answer);
			this.last = answer.catch(() => {});
		}
		return this.asking.get(key);
	}

	/* Whether nobody may ask for now, and why. */
	closed() {
		const now = this.at.now();
		if (now < this.pace.quiet) return no_answer(503, 'Nominatim has refused, and is left alone until ' + new Date(this.pace.quiet).toISOString(), this.pace.quiet - now);
		if (this.asked_today() >= DAY_LIMIT) return no_answer(503, 'no more addresses are looked up today', DAY - now % DAY);
		return null;
	}

	full() {
		return this.asking.size < LINE ? null : no_answer(503, 'too many are asking at once', LINE * REST);
	}

	/* Whether a visitor has had their share of this spell; if not, one more is
	   counted. Who they are is known by their network address, which is in
	   memory only and gone with the spell. */
	too_many_from(visitor) {
		const now = this.at.now();
		if (now >= this.spell_ends) {
			this.visitors.clear();
			this.spell_ends = now + SPELL;
		}
		const had = this.visitors.get(visitor) || 0;
		if (had >= VISITOR_LIMIT) return no_answer(429, 'too many addresses from one visitor', this.spell_ends - now);
		this.visitors.set(visitor, had + 1);
		return null;
	}

	asked_today() {
		return this.pace.day === Math.floor(this.at.now() / DAY) ? this.pace.asked : 0;
	}

	set_pace(changes) {
		Object.assign(this.pace, changes);
		this.at.sql.exec('INSERT OR REPLACE INTO pace (one, next, quiet, day, asked) VALUES (1, ?, ?, ?, ?)', this.pace.next, this.pace.quiet, this.pace.day, this.pace.asked);
	}

	/* Asks Nominatim, when those before in the line have had their answers. */
	async ask(key, question) {
		const refused = this.closed();	/* one of those before may have been */
		if (refused) return refused;
		const rest = this.pace.next - this.at.now();
		if (rest > 0) await this.at.sleep(rest);
		/* Stored before it is sent, so that it counts whatever happens then. */
		this.set_pace({ next: this.at.now() + REST, asked: this.asked_today() + 1, day: Math.floor(this.at.now() / DAY) });
		let answer, found = null;
		try {
			answer = await this.at.ask(query_for(question));
		} catch (err) {
			return no_answer(502, 'Nominatim did not answer: ' + err.message);
		} finally {
			this.pace.next = this.at.now() + REST;	/* from the answer, and not from when it was asked for */
		}
		if (REFUSALS.includes(answer.status)) {
			const wait = Math.min(DAY, Math.max(MINUTE, Number(answer.again) * SECOND || HOUR));
			this.set_pace({ quiet: this.at.now() + wait });
			return this.closed();
		}
		if (answer.status === 200) {
			try { found = JSON.parse(answer.text); } catch (err) { /* no answer of Nominatim's */ }
		}
		if (!Array.isArray(found)) return no_answer(502, 'Nominatim answered with HTTP ' + answer.status + ' and no list');
		this.at.sql.exec('INSERT OR REPLACE INTO answers (question, until, answer) VALUES (?, ?, ?)', key, this.at.now() + (found.length ? KEPT : KEPT_NOTHING), answer.text);
		await this.at.wake(DAY);
		return { status: 200, text: answer.text, again: null };
	}

	/* Once a day while there is anything kept: what has been kept long enough goes. */
	async forget() {
		this.at.sql.exec('DELETE FROM answers WHERE until <= ?', this.at.now());
		if (this.at.sql.exec('SELECT 1 FROM answers LIMIT 1').toArray().length) await this.at.wake(DAY);
	}
}
