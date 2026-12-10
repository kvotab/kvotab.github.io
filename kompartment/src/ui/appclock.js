/**
 * The time on show on a page of an app: one of the run's output times, which
 * the page's Time slider moves and every part of the page that follows it
 * reads (see `timeParts` in ../domain/apps.js).
 *
 * **One of the output times, by its place among them**, as the slider under
 * a scene and the one over the diagram are (./sceneview.js, ./holdingsbar.js):
 * a run reported at a hundred times in its first century and a hundred more
 * to a million years would spend all but a hair of a clock's slider on the
 * second half.
 *
 * **Kept as a time, not as a place.** A run at other controls may report
 * other times -- a control that sets how long the run is does -- so what the
 * page keeps is the time, and each run is asked where that time is in it
 * (`timeKept`).
 *
 * **The viewer's once the viewer has moved it.** Until then a page stands
 * where its Time slider's settings say it opens, at every run. From the
 * first move -- a hand on the slider or on a chart, or the run played -- the
 * time is kept for the session and is the app's: another page with a Time
 * slider is at it too, so that what was found on one page is looked at on
 * the next. It is written nowhere.
 *
 * **Played as a scene is played**: a step every `PLAY_MS`, in at most
 * `PLAY_STEPS` of them (`playedSteps`), from the time on show to the last,
 * and from the first where it is at the last.
 *
 * Nothing here draws. `onMove` is told that the time moved or that playing
 * started or stopped, and whoever made the clock brings its parts up to date.
 */

import { timeParts, timeKept } from '../domain/apps.js';
import { playedSteps } from '../domain/scenevalues.js';

/** How long a step of a run being played stays up, and the most steps one is played in. */
export const PLAY_MS = 90;
export const PLAY_STEPS = 240;

export class PageClock {
	/**
	 * @param {object} opts
	 * @param {number|null} [opts.at]  the time the page opens at: see `timeIndex`
	 * @param {{k?: number, time?: number}} [opts.kept]  where the viewer left
	 *   it, kept by the page
	 * @param {(() => void)|null} [opts.onMove]
	 */
	constructor({ at = null, kept = {}, onMove = null } = {}) {
		this.at = at;
		this.kept = kept;
		this.onMove = onMove;
		/** The run's output times, and how many there are. */
		this.t = null;
		this.times = 0;
		/** The place of the time on show among them, -1 before a run; and the time. */
		this.k = -1;
		this.time = NaN;
		this.playing = false;
		this.timer = 0;
	}

	/** Reads a run: the time kept is found among its output times. */
	read(results) {
		const t = results?.t ?? null;
		this.t = t;
		this.times = t?.length ?? 0;
		this.k = timeKept(t, this.kept, this.at);
		this.time = this.k >= 0 ? t[this.k] : NaN;
		if (this.k < 0) this.stop();
		return this;
	}

	keep() {
		this.kept.k = this.k;
		this.kept.time = this.time;
	}

	/** To the output time at place `k`, as near as there is one. Whether it moved. */
	move(k) {
		if (!this.times) return false;
		const to = Math.min(this.times - 1, Math.max(0, Math.round(Number(k)) || 0));
		if (to === this.k) return false;
		this.k = to;
		this.time = this.t[to];
		this.keep();
		return true;
	}

	/** A hand on the slider, or on a chart: the time goes there, and a run being played stops. */
	set(k) {
		const was = this.playing;
		this.stop();
		if (this.move(k) || was) this.onMove?.();
	}

	/** Plays the run, or stops playing it: with nothing said, the other of what it is doing. */
	play(on = !this.playing) {
		const was = this.playing;
		this.stop();
		if (on && this.times > 1) {
			if (this.k >= this.times - 1) this.move(0);
			// A run of thousands of output times is played in steps of several.
			const { stride } = playedSteps(this.times, PLAY_STEPS);
			this.playing = true;
			this.timer = setInterval(() => {
				const end = this.times - 1;
				this.move(Math.min(end, this.k + stride));
				if (this.k >= end) this.stop();
				this.onMove?.();
			}, PLAY_MS);
		}
		if (this.playing !== was) this.onMove?.();
	}

	/** Stops a run being played, and says nothing of it. */
	stop() {
		clearInterval(this.timer);
		this.timer = 0;
		this.playing = false;
	}
}

/**
 * The clock of a page: null where the page has no Time slider, which is a
 * page whose parts are each read by their own settings.
 *
 * @param {object[]} parts  the page's parts, as ../domain/apps.js reads them
 * @param {object} [opts]  `kept` and `onMove`: see `PageClock`
 */
export function pageClock(parts, opts = {}) {
	const sliders = timeParts(parts);
	if (!sliders.length) return null;
	// Where it opens is said by the first slider that says: a page has one time.
	const at = sliders.map((c) => c.at).find((v) => v != null && Number.isFinite(v)) ?? null;
	return new PageClock({ ...opts, at });
}
