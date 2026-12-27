/**
 * What this copy of the tool is running in: the browser, the system and what
 * the machine has, as far as a page is told.
 *
 * For the record of a verification (../domain/verificationreport.js), which is
 * of one browser on one machine and has to say which, and for the window that
 * says what is running (./aboutdialog.js). Nothing here is sent anywhere.
 *
 * A page is told less than it seems. Every browser gives itself out for
 * several others, so they are asked for in an order; a Mac's own version has
 * stood still in what they say since 2020, and so has Windows', so no system
 * has one here; and an iPad says that it is a Mac, which no Mac with a
 * touch screen is.
 */

/** In this order: Edge and Opera say that they are Chrome, and all of them that they are Safari. */
const BROWSERS = [
	['Edge', /\bEdg(?:e|A|iOS)?\/(\d+)/],
	['Opera', /\b(?:OPR|OPT)\/(\d+)/],
	['Samsung Internet', /\bSamsungBrowser\/(\d+)/],
	['Firefox', /\b(?:Firefox|FxiOS)\/(\d+)/],
	['Chrome', /(?:\bHeadlessChrome|\bChrome|\bCriOS)\/(\d+)/],
	['Safari', /\bVersion\/(\d+(?:\.\d+)?)\b.*\bSafari\//],
	['WebKit', /\bAppleWebKit\/(\d+(?:\.\d+)*)/],
];

const SYSTEMS = [
	['iOS', /\biPhone\b|\biPod\b/],
	['iPadOS', /\biPad\b/],
	['Android', /\bAndroid\b/],
	['ChromeOS', /\bCrOS\b/],
	['Windows', /\bWindows\b/],
	['macOS', /\bMacintosh\b|\bMac OS X\b/],
	['Linux', /\bLinux\b/],
];

/**
 * @param {{userAgent?: string, maxTouchPoints?: number, hardwareConcurrency?: number, deviceMemory?: number}} [nav]
 * @returns {{browser: string, system: string, cores: number|null, memory: number|null}}
 *   `memory` in GB, which only some browsers say, and never more than a few:
 *   what it is at the least
 */
export function thisMachine(nav = globalThis.navigator ?? {}) {
	const says = String(nav.userAgent ?? '');
	const [browser, version] = BROWSERS.map(([name, sign]) => [name, sign.exec(says)?.[1]]).find(([, v]) => v) ?? ['A browser that does not say which'];
	const system = SYSTEMS.find(([, sign]) => sign.test(says))?.[0] ?? '';
	return {
		browser: version ? `${browser} ${version}` : browser,
		system: system === 'macOS' && nav.maxTouchPoints > 1 ? 'iPadOS' : system,
		cores: nav.hardwareConcurrency > 0 ? nav.hardwareConcurrency : null,
		memory: nav.deviceMemory > 0 ? nav.deviceMemory : null,
	};
}

/** The same in a line: `Chrome 147 on macOS`. */
export const machineLine = ({ browser, system }) => (system ? `${browser} on ${system}` : browser);
