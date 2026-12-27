/**
 * Which notices are on show when another comes.
 *
 * One press can bring two of them. ⌘S reads the box that is being typed in, which
 * may refuse what is in it, and then saves; a model that is opened ends the run of
 * the one before it, and has a word to say of its own. Were each to take the place
 * of the last, the first of two like that would be there for some hundredths of a
 * second, and nobody would ever read that what they typed was refused. So what
 * nobody can have read stays, and the next is put under it.
 *
 * The page's side of it -- the box, the lines in it and when they go -- is `flash` in
 * ./app.js.
 */

/** How long one stays, in milliseconds. A warning is worth reading; news is not. */
const LIFE = { info: 4200, warn: 7500, act: 15000 };

/** So many at once, at the most. */
const MOST = 3;

/** How long this one is to stay: with something to press, long enough to be pressed. */
export const lifeOf = (tone, act = null) => (act ? LIFE.act : LIFE[tone] ?? LIFE.info);

/**
 * Of those on show, the ones that stay as another comes, in the order they came.
 *
 * One that was there when somebody last did something with the page has been seen,
 * and so has one that has had its time. One with something to press stays its time
 * whatever is done meanwhile, being said most often because somebody was busy.
 * What only says that something is under way gives place to what comes of it, and
 * so does one whose words the next begins with.
 *
 * @param {Array<{text: string, act: object|null, at: number, until: number}>} shown
 * @param {{text: string}} next
 * @param {{now: number, done: number, held?: (one: object) => boolean}} when  the time; when something was last
 *        done with the page; and whether one is under the pointer or has the keyboard, and so stays
 */
export const stillUnread = (shown, next, { now, done, held = () => false }) => shown.filter((one) => (
	(one.act ? now < one.until || held(one) : now < one.until && one.at >= done)
	&& !one.text.endsWith('…') && !next.text.startsWith(one.text))).slice(1 - MOST);
