/**
 * About Kompartment: which copy this is, what it runs on, whether it has been
 * verified, whose work is in it, and how it is cited.
 *
 * What somebody has to write down who uses a result: the build and the licence,
 * what solved it and on what, and the last verification
 * (./verifydialog.js), which is opened from here. And what somebody needs who
 * asks for help: *Copy the details* puts all of it on the clipboard as text,
 * with nothing in it of what a model says.
 *
 * What is told here is what the page knows; nothing is asked of anybody but
 * the browser, and nothing is sent.
 */

import { dateText, listed, verdictOf, verdictText } from '../domain/verificationreport.js';
import { howLongAgo } from './autosave.js';
import { dialogInfo } from './dialoginfo.js';
import { openModal } from './modal.js';
import { el } from './parts.js';
import { machineLine } from './thismachine.js';

/** Where the tool is, for whoever cites it: the page, and not the address this copy happens to be served at. */
const HOME = 'https://kvotab.se/kompartment.html';

/**
 * What in it is somebody else's work, or follows it: the part, whose it is,
 * and on what terms. `file` is the notice that goes with it, whose text the
 * terms open.
 */
export const BUILT_ON = [
	{
		part: 'Solvers ndf, ros23 and dp45', from: 'Written here from Shampine and Reichelt (1997), Dormand and Prince (1980), and Hairer and Wanner (1996)', terms: 'MIT',
	},
	{
		part: 'Solvers of DifferentialEquations.jl', from: 'A port of parts of OrdinaryDiffEq.jl, by Chris Rackauckas, Yingbo Ma and others', terms: 'MIT',
		file: 'src/ode/julia/LICENSE',
	},
	{ part: 'Their GMRES', from: 'A port of Krylov.jl’s, by Alexis Montoison, Dominique Orban and others', terms: 'MPL 2.0', file: 'src/ode/julia/LICENSE' },
	{ part: 'Solvers of SciPy', from: 'Python, NumPy and SciPy by way of Pyodide, fetched from cdn.jsdelivr.net the first time one of them is used', terms: 'BSD, PSF, MPL 2.0' },
	{
		part: 'Global sensitivity', from: 'A port of GlobalSensitivity.jl, with parts of KernelDensity.jl, Interpolations.jl and ComplexityMeasures.jl', terms: 'MIT',
		file: 'src/domain/gsa.LICENSE',
	},
	{ part: 'Sensitivity methods of SALib', from: 'A port of parts of SALib, by Jon Herman, Will Usher and others', terms: 'MIT', file: 'src/domain/salib.LICENSE' },
	{ part: 'Paths through rock', from: 'Written here from the reports SKB TR-19-06, Appendix B, and TR-90-01', terms: 'MIT' },
	{ part: 'Exponentials and logarithms', from: 'The routines of fdlibm, by Sun Microsystems', terms: 'Freely distributable' },
	{ part: 'The error function', from: 'W. J. Cody’s CALERF, in Netlib’s SPECFUN', terms: 'Public domain' },
	{ part: 'Nuclides and their decay', from: 'ICRP Publication 107, Nuclear Decay Data for Dosimetric Calculations (2008)', terms: '© ICRP' },
];

/** How it is cited: the build is the version, and its year the year. */
export const citation = (build) => `Kvot AB (${build.slice(0, 4)}). Kompartment, build ${build} [Computer program]. ${HOME}`;

/** Facts as lines of text, for whoever they are sent to. */
export const factLines = (facts) => Object.entries(facts).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}: ${v}`).join('\n');

/**
 * What came of the last verification, in a line; the last by each that solves.
 *
 * @param {object[]} outcomes  the latest first
 * @param {(outcome: object) => string} oldFor  why one is out of date, or ''
 */
export function verifiedLines(outcomes, oldFor) {
	return outcomes.map((outcome) => {
		const old = oldFor(outcome);
		return {
			ok: verdictOf(outcome).ok && !old,
			text: `${verdictText(outcome)} Solved by ${outcome.with}, ${howLongAgo(outcome.when)} (${dateText(new Date(outcome.when))}).${old ? ` ${old}.` : ''}`,
		};
	});
}

const row = (what, ...says) => [el('dt', {}, what), el('dd', {}, ...says)];

/**
 * The terms as a button that opens the notice's text, and the place it opens
 * in. Read from the copy the page came from and shown here: a file called
 * LICENSE has no type a server knows, and a link to it saves it instead.
 */
function noticeOf(path, terms, part) {
	const text = el('pre', { className: 'about-notice', tabIndex: 0, role: 'region', 'aria-label': `The licence of ${part}` });
	const b = el('button', { type: 'button', className: 'link-btn', 'aria-label': `${terms}: the licence of ${part}`, 'aria-expanded': 'false' }, terms);
	const under = el('div', { hidden: true }, text);
	b.addEventListener('click', async () => {
		under.hidden = !under.hidden;
		b.setAttribute('aria-expanded', String(!under.hidden));
		b.dispatchEvent(new CustomEvent('notice', { detail: !under.hidden }));
		if (under.hidden || text.textContent) return;
		try {
			const res = await fetch(path);
			if (!res.ok) throw new Error(`the server answered ${res.status}`);
			text.textContent = await res.text();
		} catch (e) {
			text.textContent = `Could not read ${path}: ${e.message}`;
		}
	});
	return { b, under };
}

/**
 * @param {object} opts
 * @param {string} opts.build
 * @param {object} opts.machine  from `thisMachine`
 * @param {string[]} opts.engines  the engines there are beside this browser, in words
 * @param {string} opts.solving  what runs are solved by now
 * @param {string[]} opts.keeps  what this browser keeps for the tool, in words
 * @param {object[]} opts.outcomes  the last verification by each that solves, the latest first
 * @param {(outcome: object) => string} opts.oldFor
 * @param {() => object} opts.details  what there is to tell of the page, for a report
 * @param {() => void} opts.onVerify
 * @param {(text: string, what: string) => void} opts.copy
 */
export function openAboutDialog({ build, machine, engines, solving, keeps, outcomes, oldFor, details, onVerify, copy }) {
	const verified = verifiedLines(outcomes, oldFor);
	const cite = citation(build);
	let handle = null;
	handle = openModal({
		info: dialogInfo('about'),
		title: 'About Kompartment',
		subtitle: 'Compartment models and the transport of radionuclides, worked out in the browser',
		wide: true,
		className: 'about-modal',
		build(body) {
			const verify = el('button', { type: 'button', className: 'ghost' }, 'Verify the installation…');
			verify.addEventListener('click', () => { handle.close(); onVerify(); });
			const copyCite = el('button', { type: 'button', className: 'ghost', 'aria-label': 'Copy the citation' }, 'Copy');
			copyCite.addEventListener('click', () => copy(cite, 'the citation'));
			const all = el('button', { type: 'button', className: 'ghost' }, 'Copy the details');
			all.addEventListener('click', () => copy(factLines({
				...details(), Engines: engines.join(', ') || 'none', Verified: verified.map((v) => v.text).join(' ') || 'not in this browser',
			}), 'the details of this copy'));
			const close = el('button', { type: 'button', className: 'primary' }, 'Close');
			close.addEventListener('click', () => handle.close());
			const own = noticeOf('LICENSE', 'MIT', 'Kompartment');
			const parts = BUILT_ON.flatMap(({ part, from, terms, file }) => {
				const notice = file && noticeOf(file, terms, part);
				const line = el('tr', {}, el('th', { scope: 'row' }, part), el('td', {}, from), el('td', {}, notice ? notice.b : terms));
				if (!notice) return [line];
				const under = el('tr', { className: 'about-under', hidden: true }, el('td', { colSpan: 3 }, notice.under));
				notice.b.addEventListener('notice', (ev) => { under.hidden = !ev.detail; });
				return [line, under];
			});
			body.append(
				el('dl', { className: 'about-facts' },
					...row('Build', build),
					...row('Licence', own.b, ', © 2026 Kvot AB', own.under),
					...row('Verified', el('div', { className: 'about-verified' },
						verified.length ? el('div', {}, ...verified.map((v) => el('p', {}, el('span', { className: v.ok ? 'about-sign is-good' : 'about-sign is-off', 'aria-hidden': 'true' }, v.ok ? '✓' : '!'), ` ${v.text}`)))
							: el('p', {}, 'Not yet in this browser.'),
						verify)),
					...row('This browser', `${machineLine(machine)}${machine.cores ? `, ${machine.cores} cores` : ''}${machine.memory ? `, ${machine.memory} GB of memory or more` : ''}`),
					...row('Runs are solved', `${solving}.${engines.length ? ` On this machine there ${engines.length === 1 ? 'is' : 'are'} also ${listed(engines)}.` : ''}`),
					...row('Kept here', `${[...keeps, 'how you left the panels and the settings of the page'].join(', ').replace(/^./, (c) => c.toUpperCase())}. Clearing this site’s data in the browser clears it.`)),
				el('h3', {}, 'To cite it'),
				el('div', { className: 'about-cite' }, el('p', {}, cite), copyCite),
				el('h3', {}, 'What it is built on'),
				el('div', { className: 'about-scroll' }, el('table', { className: 'about-table' },
					el('thead', {}, el('tr', {}, ...['Part', 'From', 'Terms'].map((h) => el('th', { scope: 'col' }, h)))),
					el('tbody', {}, ...parts))),
				el('div', { className: 'pdf-foot' }, el('span', { className: 'pdf-note' }, 'Models stay on this computer: nothing of one is sent anywhere.'), all, close));
		},
	});
	return handle;
}
