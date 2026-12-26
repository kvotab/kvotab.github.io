/* ==========================================================================
   PYLAB.HTML: THE START PAGE

   The tab that is there at a visit with no file open, from the first moment
   on: how far Python has come, ways to begin, the files opened last, where
   to read about the desktop and the language, and the examples, each with a
   picture of what it draws. HOME has a button for it.

     PL.StartView       the page's view (App.openView)
     PL.start.wanted()  whether it is to be there when the page opens
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el, icon } = U;
  const HOME = '/home/user';

  /* The examples: file, title, what it shows; their pictures are pylab/images/start/NAME.webp (tests/start_pictures.py). */
  const EXAMPLES = [
    ['basics', 'First steps', 'Numbers, matrices, indexing, text, cells and structs'],
    ['sections', 'Section by section', 'A script in parts, each run by itself'],
    ['waves', 'Line plots', 'Several lines, a legend, labels and a grid'],
    ['surfaces', 'Surfaces and contours', 'A surface, its contours and a filled contour plot'],
    ['lorenz', 'A differential equation', 'The Lorenz system by ode45, in three dimensions'],
    ['stats_demo', 'Random numbers', 'A histogram with its density, and summary statistics'],
    ['collatz', 'A function of your own', 'With help of its own, an error and a plot'],
    ['spiral', 'An animation', 'Drawn as the loop runs'],
    ['wavelab', 'An app', 'A window with sliders, menus and a toolbar'],
  ];

  const wanted = () => U.store.get('startPage', true) && !((U.store.get('open', null) || {}).files || []).length && !U.store.keys('draft:').length;

  class StartView {
    constructor(app) {
      this.app = app;
      const k = U.modName;
      const go = (name, label, title, fn, keys) => {
        const b = el('button', { class: 'pl-start-go', type: 'button', title }, icon(name), el('span', null, label), keys ? el('span', { class: 'k', 'aria-hidden': 'true' }, keys) : null);
        b.addEventListener('click', fn);
        return b;
      };
      const part = (title, ...kids) => { const id = `pl-start-${title.replace(/\W+/g, '-').toLowerCase()}`; return el('section', { 'aria-labelledby': id }, el('h3', { id }, title), ...kids); };
      this.load = el('p', { class: 'pl-start-load' }, el('span', { class: 't' }), el('span', { class: 'pl-loadbar', 'aria-hidden': 'true' }, el('span')));
      this.what = el('p', null, 'Programs in the MATLAB language, compiled to Python and run in this tab. Nothing is sent to a server.');
      this.files = el('div', { class: 'pl-start-files', translate: 'no' });
      const show = el('input', { type: 'checkbox' });
      show.checked = U.store.get('startPage', true);
      show.addEventListener('change', () => U.store.set('startPage', show.checked));
      this.el = el('div', { class: 'pl-start', tabindex: '-1' },
        el('div', { class: 'pl-start-head' }, el('h2', null, 'PyLAB'), this.what, this.load),
        el('div', { class: 'pl-start-cols' },
          part('Begin',
            // (in a tab the browser keeps this key for a window of its own)
            go('newscript', 'New Script', 'A new script in the Editor', () => app.newFile('script'), matchMedia('(display-mode: standalone)').matches ? `${k}N` : ''),
            go('newfunc', 'New Function', 'A new function file in the Editor', () => app.newFile('function')),
            go('open', 'Open…', 'Open a file that is here', () => app.openDialog(), `${k}O`),
            PL.disk.can ? go('openfolder', 'Open Folder…', 'Work in a folder on your computer: its files are read from there, and what you save goes there', () => PL.disk.open(app)) : null,
            go('upload', 'Upload Files…', 'Copy files from your computer into the current folder', () => app.pickUpload(app.cwd)),
            go('import', 'Import Data…', 'Variables from a MAT-file, a spreadsheet or a text file', () => app.importData())),
          part('Opened last', this.files),
          part('Learn',
            go('run', 'First steps', 'A tour of ten minutes: commands, variables, a plot, a script', () => app.openHelp('topic:first')),
            go('help', 'Guide', 'How the desktop works, by subject', () => app.openHelp()),
            go('newfunc', 'Functions', 'Every function there is, by subject', () => app.openHelp('topic:functions')),
            go('compare', 'What is different here', 'What the language has here, and what it has not', () => app.openHelp('topic:language')),
            go('find', 'Search', 'Commands, files, functions and Help by a few letters', () => app.searchBox.open(), `${k}K`))),
        part('Examples', el('div', { class: 'pl-start-cards' }, ...EXAMPLES.map(([name, title, about]) => this._card(name, title, about)))),
        el('div', { class: 'pl-start-foot' }, el('label', { class: 'pl-check' }, show, el('span', null, 'Show this page when no file is open at the start'))));
      app.on('loading', () => this._progress());
      this._progress();
      this.follow();
    }

    _card(name, title, about) {
      const b = el('button', { class: 'pl-start-card', type: 'button', title: `${name}.m: open it in the Editor` },
        el('span', { class: 'pic' }, el('img', { src: `./pylab/images/start/${name}.webp`, alt: '', width: '232', height: '145', loading: 'lazy', decoding: 'async' })), el('span', { class: 't' }, title), el('span', { class: 'd' }, about));
      b.addEventListener('click', () => this.example(`${name}.m`));
      return b;
    }

    /* An example in the Editor; one that is not in the examples folder (any longer) is fetched anew. */
    async example(file) {
      if (!(await this.app.whenFiles())) return;
      const path = `${HOME}/examples/${file}`;
      if ((await PL.engine.fs('exists', { path }).catch(() => false)) !== 'file') {
        try {
          const r = await fetch(`./pylab/py/plab/examples/${file}?v=${encodeURIComponent(document.documentElement.dataset.build || '')}`);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          await PL.engine.fs('write', { path, data: await r.text() });
          this.app.folder.refresh();
        } catch (e) { U.toast(`The example could not be fetched: ${e.message}`, 5000); return; }
      }
      this.app.openFile(path);
    }

    /* While Python loads: how far it has come, and that one need not wait for it; in the place of what the desktop is, so
       that nothing moves when it is there. */
    _progress() {
      const at = this.app.loading || 0, on = PL.engine.state !== 'ready' && PL.engine.state !== 'error';
      this.load.classList.toggle('is-off', !on);
      this.what.classList.toggle('is-off', on);
      this.load.setAttribute('aria-hidden', String(!on));
      if (!on) return;
      this.load.querySelector('.pl-loadbar > span').style.width = `${Math.round(100 * Math.min(1, at))}%`;
      U.setText(this.load.querySelector('.t'), `Python is loading, ${Math.round(100 * at)} %. Files open meanwhile; a command runs as soon as Python is here.`);
    }

    /* The files opened last, those that are still there. (Called when the tab comes into view, and when files change.) */
    async follow() {
      const files = (await this.app.recentFiles()).slice(0, 6);
      const now = JSON.stringify([files, new Date().toDateString()]);
      if (now === this._drawn) return;
      this._drawn = now;
      this.files.replaceChildren(...(files.length ? files.map((r) => {
        const dir = U.dirname(r.p), b = el('button', { class: 'pl-start-go', type: 'button', title: r.p }, U.fileIcon(PL.search.kindOf(r.p)), el('span', null, U.basename(r.p)), el('span', { class: 'd' }, PL.disk.called(dir)), el('span', { class: 'k' }, PL.keeping.when(r.t)));
        b.addEventListener('click', () => this.app.openFile(r.p));
        return b;
      }) : [el('p', { class: 'pl-start-none', translate: 'yes' }, 'The files you open are listed here. They are kept in this browser, on this computer.')]));
    }

    takeKeys() { const b = this.el.querySelector('button'); if (b) b.focus({ focusVisible: true }); }
  }

  PL.StartView = StartView;
  PL.start = { wanted, EXAMPLES };
})(window);
