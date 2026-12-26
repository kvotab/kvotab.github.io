/* tree-worker.js
   Web Worker to perform expensive HDF5 tree traversal and intersection
   without blocking the main thread. Expects messages:
     { cmd: 'computeIntersect', id, files: [{ name, buffer (ArrayBuffer) }, ...] }
     { cmd: 'cancel' }
   Replies with:
     { cmd: 'progress', id, fileIndex, totalFiles }
     { cmd: 'result', id, intersectedPaths: [...] }
     { cmd: 'error', id, message }
     { cmd: 'cancelled', id }
*/

self._cancelWorker = false;
let fileCounter = 0;

// indicate worker thread start (main thread can observe immediately)
try { self.postMessage({ cmd: 'started' }); } catch (e) { /* ignore */ }

// load h5wasm inside the worker (IIFE build)
//
// Pinned to the same version the page loads. '@latest' let the worker and
// the main thread run different builds, and made an upstream release able to
// break intersect mode with no change here. Pinned to the same bytes as well:
// importScripts cannot check a hash, so the build is fetched with the page's
// `integrity` -- the browser refuses anything else -- and run from those bytes.
// The second server has the same file, for when the first cannot be reached
// (rb-libs.js).
const h5wasmLoaded = (async function loadH5wasm() {
  const from = async (address) => {
    const answer = await fetch(address, { integrity: 'sha384-aTwh/FuQtcJd8ZKNGmoaUAXO8xDHXruMNlIXSL5FcavrkZ17sYyYy+oosr/yDsnf' });
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
    return answer;
  };
  const response = await from('https://cdn.jsdelivr.net/npm/h5wasm@0.10.3/dist/iife/h5wasm.js')
    .catch(() => from('https://unpkg.com/h5wasm@0.10.3/dist/iife/h5wasm.js'));
  const url = URL.createObjectURL(await response.blob());
  try { importScripts(url); } finally { URL.revokeObjectURL(url); }
})();

/** The library, once it is here; where it cannot be had, that is thrown at once, and the page does without the worker. */
async function waitForH5Wasm() {
  try {
    await h5wasmLoaded;
    if (self.h5wasm.ready instanceof Promise) await self.h5wasm.ready;
  } catch (e) {
    throw new Error(`h5wasm not available in worker: ${(e && e.message) || e}`);
  }
  return self.h5wasm;
}

// notify main thread when h5wasm becomes available inside the worker
(async function notifyH5Ready(){
  try {
    await waitForH5Wasm();
    try { self.postMessage({ cmd: 'h5ready' }); } catch (e) { /* ignore */ }
  } catch (e) {
    /* no-op */
  }
})();

/*
  Whether the walk goes into a group it has come to: not where a soft link
  leads back to one it is in, nor deeper than any file is made. walkInto in
  rb-utils.js, which a worker cannot share, does the same for the page.
*/
function walkInto(group, path, above) {
  let target = null;
  try { target = group.get_link(path); } catch (e) { /* not a link */ }
  const at = target || path.slice(path.lastIndexOf('/') + 1);
  const place = '/' + (at.startsWith('/') ? at : `${above[above.length - 1]}/${at}`).split('/').filter(p => p && p !== '.').join('/');
  return above.includes(place) || above.length > 64 ? null : [...above, place];
}

function collectAllPathsSync(group, prefix = '', above = [prefix || '/']) {
  const paths = new Set();
  try {
    const keys = (typeof group.keys === 'function') ? Array.from(group.keys()).sort() : [];
    for (const key of keys) {
      if (self._cancelWorker) throw new Error('cancelled');
      const path = prefix ? `${prefix}/${key}` : `/${key}`;
      paths.add(path);
      try {
        const obj = group.get(key);
        const into = obj && String(obj.type).toLowerCase() === 'group' ? walkInto(obj, path, above) : null;
        if (into) {
          for (const sp of collectAllPathsSync(obj, path, into)) paths.add(sp);
        }
      } catch (e) {
        // skip unreadable members
      }
    }
  } catch (e) {
    if (String(e && e.message || '').toLowerCase().includes('cancel')) throw e;
  }
  return paths;
}

self.onmessage = async function (ev) {
  const msg = ev.data || {};
  try {
    if (msg.cmd === 'cancel') {
      self._cancelWorker = true;
      // ack
      self.postMessage({ cmd: 'cancelled', id: msg.id || null });
      return;
    }

    if (msg.cmd === 'computeIntersect') {
      self._cancelWorker = false;
      const id = msg.id || null;
      const files = Array.isArray(msg.files) ? msg.files : [];

      // ensure h5wasm available
      try {
        await waitForH5Wasm();
      } catch (err) {
        self.postMessage({ cmd: 'error', id, message: err.message || String(err) });
        return;
      }

      const { FS, File } = self.h5wasm;
      if (!FS || !File) {
        self.postMessage({ cmd: 'error', id, message: 'h5wasm FS/File not available in worker' });
        return;
      }

      try {
        const pathSets = [];
        for (let i = 0; i < files.length; ++i) {
          if (self._cancelWorker) throw new Error('cancelled');
          const fobj = files[i];
          const buf = fobj && fobj.buffer;
          if (!buf || !(buf instanceof ArrayBuffer)) {
            // skip this file (not provided); report progress
            self.postMessage({ cmd: 'progress', id, fileIndex: i + 1, totalFiles: files.length });
            pathSets.push(new Set());
            continue;
          }

          // Date.now() alone collides when two requests land in the same
          // millisecond, which would overwrite a file that is still open.
          const fname = `/worker_file_${++fileCounter}_${Date.now()}_${i}.h5`;
          let hf = null;
          try {
            FS.writeFile(fname, new Uint8Array(buf));
            hf = new File(fname, 'r');
            const pset = collectAllPathsSync(hf, '');
            pathSets.push(pset);
          } catch (fileErr) {
            // if one file fails, continue but include empty set
            pathSets.push(new Set());
          } finally {
            // Close before unlinking: an open HDF5 handle keeps the contents
            // alive in the WASM heap even after the directory entry is gone.
            if (hf) { try { hf.close(); } catch (e) { /* ignore */ } }
            try { FS.unlink(fname); } catch (e) { /* ignore */ }
          }

          self.postMessage({ cmd: 'progress', id, fileIndex: i + 1, totalFiles: files.length });
        }

        if (self._cancelWorker) throw new Error('cancelled');

        // compute intersection
        let intersection = null;
        for (const s of pathSets) {
          if (intersection === null) intersection = new Set(s);
          else {
            for (const p of Array.from(intersection)) {
              if (!s.has(p)) intersection.delete(p);
            }
          }
        }
        intersection = intersection || new Set();

        self.postMessage({ cmd: 'result', id, intersectedPaths: Array.from(intersection) });
      } catch (err) {
        if (String(err && err.message || '').toLowerCase().includes('cancel')) {
          self.postMessage({ cmd: 'cancelled', id });
        } else {
          self.postMessage({ cmd: 'error', id, message: err.message || String(err) });
        }
      }
    }
  } catch (outerErr) {
    self.postMessage({ cmd: 'error', id: (msg && msg.id) || null, message: outerErr.message || String(outerErr) });
  }
};
