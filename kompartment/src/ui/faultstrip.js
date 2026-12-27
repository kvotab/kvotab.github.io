/**
 * The line that says the tool itself went wrong, and the window with what there
 * is to send about it: ./faults.js on the page.
 *
 * Above the tabs, where the problems of a model are, and in a line of its own:
 * a problem is mended in the model and goes when it is, and this is not and
 * does not. It is put away with its ×, and the same fault again does not bring
 * it back; another one does, and so does the same one where it has cut another
 * edit short.
 */

import { faultLog, faultOf, faultReport, meaningOf, pressName, pressTrail } from './faults.js';
import { openModal, modalIsOpen } from './modal.js';
import { dialogInfo } from './dialoginfo.js';
import { el } from './parts.js';

/** The keys worth a line in the report: those that do something rather than write something. */
const DOES = new Set(['Enter', 'Escape', 'Delete', 'Backspace', 'Tab', 'F1', 'ContextMenu']);

/**
 * @param {object} o
 * @param {HTMLElement} o.box  the line's place on the page
 * @param {Window} [o.page]
 * @param {() => Record<string, string>} o.about  what the program runs on and was doing, for the report
 * @param {() => string|null} o.during  what was going on, in words that follow "while"
 * @param {() => string|null} o.cutShort  the model as text where an edit changed it and was never
 *   finished, null where the undo history has the model as it stands
 * @param {() => void} o.putBack  puts the model back as it was before that edit
 * @param {() => void} o.save  Save…, as the button at the top
 * @param {(text: string, tone: string) => void} o.say  a notice, for where the line cannot be seen
 * @param {() => boolean} o.covered  whether the page above the tabs is not on show
 * @param {(pre: string) => HTMLElement} o.textBox  a text to read, all of it chosen at once
 * @param {(text: string, what: string) => void} o.copy
 * @param {(name: string, text: string, what: string) => void} o.saveText
 */
export function faultStrip({
	box, page = globalThis, about, during, cutShort, putBack, save, say, covered, textBox, copy, saveText,
}) {
	const log = faultLog();
	const presses = pressTrail();
	/** The fault the line is about, or null while there is none to say. */
	let shown = null;
	/** Whether the edit under way when it came was left half done, and still is. */
	let unfinished = false;
	/** Whether the step after that edit was written down with it, half done as it was. */
	let within = false;
	/** The model, as text, where the line was put away with an edit half done: it is left so. */
	let letBe = null;
	/** The look at the model that a fault met before is waiting for, or null. */
	let look = null;
	/** How long the last look took, in ms: a large model is looked at less often. */
	let took = 0;

	const report = () => faultReport({ faults: log.list, presses: presses.list, about: about() });

	const putAway = () => {
		letBe = unfinished ? cutShort() : null;
		shown = null;
		unfinished = false;
		within = false;
		render();
	};

	const button = (label, className, press) => {
		const b = el('button', { type: 'button', className }, label);
		b.addEventListener('click', press);
		return b;
	};

	function render() {
		box.replaceChildren();
		box.hidden = !shown;
		if (!shown) return;
		const means = meaningOf(shown);
		const text = el('span', { className: 'draft-what' },
			el('b', {}, 'Something went wrong in the tool, not in your model. '),
			means ? `${means.what} ${means.help} ` : '',
			unfinished ? 'The edit under way was not finished.'
				: within ? 'The edit under way was not finished, and went into the step after it: Undo takes them back together.'
					: means ? '' : 'The model is as you left it. If something on the page looks wrong now, save the model and load the page again.');
		box.append(text);
		if (unfinished) box.append(button('Take the edit back', 'primary', takeBack));
		box.append(button('Save…', 'ghost', save), button('Details…', 'ghost', open));
		const shut = button('×', 'ghost icon fault-shut', putAway);
		shut.setAttribute('aria-label', 'Put this line away');
		box.append(shut);
	}

	/** The window with the report in it. */
	function open() {
		const text = report();
		const modal = openModal({
			info: dialogInfo('fault-report'),
			title: 'A fault in the tool',
			wide: true,
			subtitle: 'What there is to send to whoever mends it. The model is not in it, only how large it is.',
			build: (body) => {
				body.append(textBox(text));
				const done = button('Close', 'primary', () => modal.close());
				body.append(el('div', { className: 'pdf-foot' },
					el('span', { className: 'pdf-note' }, 'Nothing is sent from here: copy it, or save it as a file.'),
					button('Copy', 'ghost', () => copy(text, 'the report')),
					button('Save as text…', 'ghost', () => saveText('kompartment-fault.txt', text, 'Fault report')),
					done));
			},
		});
	}

	/**
	 * A fault, met.
	 *
	 * @param {object|null} fault  as `faultOf` gives it
	 * @param {{quiet?: boolean}} [o]  `quiet` where it is said already in the list of problems
	 */
	function note(fault, { quiet = false } = {}) {
		if (!fault) return;
		const { fault: kept, again } = log.add({ ...fault, during: during() });
		if (quiet) return;
		// Asked once what raised it is out of the way: an edit is recorded at the
		// end of what makes it, and one still on its way is not cut short.
		if (!again) {
			setTimeout(() => tell(kept, cutShort()), 0);
			return;
		}
		// The same again says nothing by itself: some are raised by every
		// movement of the pointer. But it may have cut another edit short.
		look ??= setTimeout(() => {
			look = null;
			const from = performance.now();
			const cut = cutShort();
			took = performance.now() - from;
			if (cut !== null && cut !== letBe && !unfinished) tell(kept, cut);
		}, Math.max(250, 10 * took));
	}

	/**
	 * @param {object} fault  as the log keeps it
	 * @param {string|null} cut  as `cutShort` gives it
	 */
	function tell(fault, cut) {
		unfinished = cut !== null;
		within = false;
		shown = fault;
		render();
		if (covered() || modalIsOpen()) say('Something went wrong in the tool. A line above the tabs says what can be done.', 'warn');
	}

	/** Takes the half-done edit back, as Undo does too while there is one. @returns {boolean} whether there was one */
	function takeBack() {
		if (!(unfinished || letBe !== null) || cutShort() === null) return false;
		unfinished = false;
		letBe = null;
		putBack();
		render();
		return true;
	}

	/**
	 * To be called where the undo history has written the model down or put
	 * another in its place: no edit of it is half done any more.
	 *
	 * @param {{asStep?: boolean}} [o]  `asStep` where it was written down as it stood, with the half-done edit in it
	 */
	function settled({ asStep = false } = {}) {
		if (!(unfinished || letBe !== null) || cutShort() !== null) return;
		within = unfinished && asStep;
		unfinished = false;
		letBe = null;
		render();
	}

	page.addEventListener('error', (ev) => note(faultOf(ev)));
	page.addEventListener('unhandledrejection', (ev) => note(faultOf(ev)));
	const pressed = { capture: true, passive: true };
	page.addEventListener('pointerdown', (ev) => presses.note(pressName(ev.target, ev.button === 2 ? 'right press on' : 'press on')), pressed);
	page.addEventListener('keydown', (ev) => {
		if (ev.repeat || /^(Control|Meta)$/.test(ev.key) || !(ev.ctrlKey || ev.metaKey || DOES.has(ev.key))) return;
		const key = `${ev.ctrlKey ? 'Ctrl+' : ''}${ev.metaKey ? 'Cmd+' : ''}${ev.altKey ? 'Alt+' : ''}${ev.shiftKey ? 'Shift+' : ''}${ev.key}`;
		presses.note(pressName(ev.target, `${key} in`));
	}, pressed);

	return { note, open, putAway, takeBack, settled, get list() { return log.list; } };
}
