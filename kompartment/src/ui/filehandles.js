/**
 * Files the browser lets the page go back to.
 *
 * Chrome and Edge hand a page a *handle* for a file chosen in their own open
 * and save dialogs, or dropped on the window: something to read the file again
 * through, and to write to it once the reader has allowed that. It is what
 * makes ⌘S after Open… write to the file that was opened. Safari and Firefox
 * give a page the file's contents and nothing more, so there every save is a
 * download, and everything here answers that there is no handle.
 */

/**
 * Whether a file that was opened is one Save writes back to: one with the
 * model in it and nothing else. An archive may hold a run beside its model, or
 * somebody's own files, and an Ecolego project is another tool's: writing the
 * model there would take the rest away. Asked of what the file was read as
 * (`bare`) as well as of its name, which may say something else.
 */
export function writesBack(name, bare = true) {
	return bare && /\.json(\.gz)?$/i.test(String(name ?? ''));
}

/** Which writing of a file this is: when it was written and how large it is. */
export const stampOf = (file) => ({ modified: file.lastModified, size: file.size });

/** The same of the file behind a handle as it is now; null where it cannot be read. */
export async function stampNow(handle) {
	try {
		return stampOf(await handle.getFile());
	} catch {
		return null;
	}
}

/**
 * The stamp of a file that a model is in and that nobody has a stamp of, as
 * where the page went before the file it had written could be looked at: what
 * is there may be somebody else's, so it is no writing of it that is known.
 */
export const NOT_KNOWN = { modified: null, size: null };

/** Whether a file has been written to by somebody else between two stamps of it. */
export const movedOn = (was, now) => !!was && !!now
	&& (was.modified !== now.modified || was.size !== now.size);

/** Whether two handles are to one file. A handle that cannot be asked is not. */
export async function sameFile(a, b) {
	try {
		return a === b || !!await a.isSameEntry?.(b);
	} catch {
		return false;
	}
}

/** What the page is writing or is about to, each with its file. */
const writings = new Set();

/**
 * A turn at writing to a file. A file that two writers are open on holds what the one that is closed last has written,
 * and a browser does not say which of two that will be: so one at a time, in the order they were asked for.
 *
 * @param {object} handle
 * @returns {{before: () => Promise<void>, over: () => void}} `before` waits for what was to be written to the same file
 *   when this turn was taken; `over` lets the next one go on, and is called however this one ends
 */
export function turnAt(handle) {
	const first = [...writings];
	const mine = { handle };
	mine.done = new Promise((resolve) => { mine.over = resolve; });
	writings.add(mine);
	return {
		before: async () => { for (const one of first) if (await sameFile(one.handle, handle)) await one.done; },
		over: () => { writings.delete(mine); mine.over(); },
	};
}

/** Leave of the browser's for one way of using a file, asked for where it has not been given. */
async function leaveTo(handle, mode) {
	try {
		if (!handle.queryPermission || await handle.queryPermission({ mode }) === 'granted') return true;
		return await handle.requestPermission({ mode }) === 'granted';
	} catch {
		return false;
	}
}

/**
 * Leave to write to the file, asked for where the browser has not been given
 * it: once for each file and visit, in the browser's own words. Whether it was
 * given; a refusal is found again by the write, which says so.
 */
export const mayWrite = (handle) => leaveTo(handle, 'readwrite');

/** The same to read one kept from an earlier visit, which has to be asked for from a press. */
export const mayRead = (handle) => leaveTo(handle, 'read');

/** Whether one of the browser's own dialogs for a file is up, or asked for. */
let dialogUp = false;

/**
 * Has one of them opened by `open`, unless there is one already. A page may have
 * one at a time, and a second is refused with the same error as a page that may
 * not ask at all: so it is not asked for, and answers as one that was closed
 * without choosing does.
 */
export async function oneFileDialog(open) {
	if (dialogUp) throw new DOMException('Another file dialog is open.', 'AbortError');
	dialogUp = true;
	try {
		return await open();
	} finally {
		dialogUp = false;
	}
}

/**
 * The browser's own dialog for opening a file.
 *
 * @param {object} o
 * @param {string} o.what    what the files are, for the dialog's list of kinds
 * @param {string[]} o.ends  the endings it offers, each with its dot
 * @param {() => void} [o.onChosen]  called as a file is chosen: a drive that has
 *   gone to sleep may take seconds to hand it over
 * @returns {Promise<{file: File, handle: object}|null|undefined>} null where it
 *   was closed without choosing, undefined where this browser has no such dialog
 */
export async function chooseFile({ what, ends, onChosen = () => {} }) {
	if (typeof globalThis.showOpenFilePicker !== 'function') return undefined;
	try {
		const [handle] = await oneFileDialog(() => globalThis.showOpenFilePicker({
			types: [{ description: what, accept: { 'application/json': ends } }],
		}));
		onChosen();
		return { file: await handle.getFile(), handle };
	} catch (e) {
		// Closed without choosing. Anything else -- a frame that may not ask, a
		// file that went away -- is for the older way of asking.
		return e?.name === 'AbortError' ? null : undefined;
	}
}

/** The files a drop has, items that are no files left out: in the order `files` has them. */
const filesOf = (transfer) => [...(transfer?.items ?? [])].filter((item) => item.kind === 'file');

/**
 * Which of the files in a drop are folders, each in its place: a browser gives
 * one as a file, which then cannot be read.
 */
export const droppedFolders = (transfer) => filesOf(transfer).map((item) => !!item.webkitGetAsEntry?.()?.isDirectory);

/**
 * The handles of the files in a drop, each in the place its file has among
 * them: two files from two folders may have one name. Null where there is none.
 * Asked for before the drop's handler returns, which is when a browser stops
 * answering.
 *
 * @param {DataTransfer} transfer
 * @returns {Promise<Array<object|null>>}
 */
export function droppedHandles(transfer) {
	const names = [...(transfer?.files ?? [])].map((f) => f.name);
	const asked = filesOf(transfer)
		.map((item) => (typeof item.getAsFileSystemHandle === 'function'
			? Promise.resolve(item.getAsFileSystemHandle()).catch(() => null) : null));
	return Promise.all(asked)
		.then((all) => names.map((name, i) => (all[i]?.kind === 'file' && all[i].name === name ? all[i] : null)));
}
