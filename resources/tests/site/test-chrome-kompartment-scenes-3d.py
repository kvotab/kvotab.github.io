"""Kompartment: a scene in three dimensions.

A Scene part of an app, and the scene's own tab of the App designer, draw a
scene as lit solids that are turned by hand: by the graphics card, from the
scene's surfaces, with the names, the key and the scale bar painted over the
picture by the routines the flat views use. See
kompartment/src/domain/scenemesh.js and scenecamera.js, and
kompartment/src/ui/scene3d.js, scenespace.js, sceneview.js and sceneeditor.js.
What needs no graphics card is tested in kompartment/test/scenes3d.js.

This test starts a server and a browser of its own, since the picture needs a
Chrome that has its graphics card -- the recipe in README.md starts one
without (--disable-gpu), which offers no WebGL 2. CHROME names another browser
binary. Nothing else has to be running.

The picture itself, drawn of a small scene made for it and read back pixel by
pixel:
  - a face is its shape's colour times what the light makes of the way it
    looks, where the page says the point is; the ground is the ground;
  - a shape inside another is hidden, and a face that lies flush in a larger
    shape's is the smaller shape's, from eighty-four places round and above,
    two rings of them a hair off straight above; from straight above a lid's
    own edges are drawn on it;
  - a cut takes away the side the picture opens from: the faces it makes are
    each shape's colour, the inner over the outer; seen from behind the rest
    stands, and opened from the other side the other side is taken away;
  - a marked shape's edges are drawn bold on it and nowhere else, and faintly
    through what stands in front of one that is hidden;
  - new colours are a look-up written, not the surfaces sent again; a picture
    at two device pixels a pixel is the same picture, sharper;
  - five thousand shapes: each is found where it is and in its own colour,
    past the 255th and the 1024th;
  - the card taking its surface away is said, and the picture is drawn again
    when it is given back; the card reports no error throughout.

The part and the editor, with real presses, drags, the wheel and keys, on the
bundled biosphere model:
  - the designer offers 3D among a Scene part's views, with where it opens
    from and what it is cut across, each with its (i); what is chosen is
    stored as the reader reads it;
  - on the running app the picture is reached by the keys, and says the shape
    under the pointer and what it holds; pointing at a shape does not resize
    the picture, in a narrow window either;
  - the names are painted where their shapes are seen;
  - arrows are drawn over the picture of what moves between the shapes, and
    said under the pointer: at the last time into the soil, into the well and
    out of it, and the strip says that the one from the repository, inside
    the rock, is not drawn;
  - the wheel is the page's until the picture has been clicked, and the
    picture's with Ctrl at once; a drag turns it, shift-drag moves it by what
    the pointer moved, the arrows turn it a step, + and - bring it closer and
    take it away, and Home, a double click and Reset view put it back as it
    opened, pixel for pixel; every key the picture acts on is taken from the
    browser, and one it does not is left to it;
  - Save offers the picture as PNG and JPEG, and the PNG is the picture on
    screen at twice the size under its caption; the picture on screen is left
    as it was;
  - Save offers the run three ways. Animation (GIF) is the picture as it has
    been turned at each time play steps through, twice the size, each for as
    long as play shows it and the last held, its first and last pictures the
    screen's at those times and its first a PNG of the same picture dot for
    dot, with the picture and its strip held while it is made and as they
    were after; and once a picture is saved, still or moving, the pointer
    finds the shape that is under it on screen, not the one the saved
    picture has there. For ParaView is an archive whose list of
    times, table of shapes and grids are read back: every cell the right way
    round, the cells of a shape its volume, the repository holding at the
    start what the model starts it with and the rock at the end what the
    strip says. For Tecplot is one text file of a zone a time sharing one
    set of cells, of the same volumes and the same numbers to seven digits;
  - on a screen of two dots a pixel the picture has four times the dots, a
    shape is still found under the pointer, and the PNG is the picture on
    screen dot for dot;
  - cut across north the repository shows in its rock, in the deepest colour
    of the ramp, and the names are painted on the faces the cut made;
  - whoever looks at the app moves the cut: the strip's Cut starts as the part
    cuts the picture, its slider takes the cut through the scene and the
    caption follows it, Seen whole and a level are theirs to choose, and
    Reset view brings back the part's cut, which stays as the designer left it;
  - the picture follows the page from dark to light;
  - with the card's surface taken away the part says so in the picture's
    place and saves no picture, still or moving, while the file for Tecplot
    is made as ever; and the picture comes back with the surface;
  - in the scene's tab of the designer 3D is a fourth view: a click selects a
    shape, shift-click adds one, a click on nothing clears; a drag and the
    arrow keys turn it, a double click puts it back, and it is cut across any
    of the three directions;
  - in a browser with no WebGL 2 the part and the editor say so in a
    sentence, no picture is saved, still or moving, the archive for ParaView
    is made as ever, and the flat views draw the scene as before;
  - the page raised nothing, the browser logged no fault of the card's, and
    no key was left to it.

Exit status is 0 when every check passes.
"""
import asyncio, base64, csv, functools, html, http.server, io, json, os, re, shutil, signal, struct, subprocess, sys, tempfile, threading, time
import urllib.request, zipfile
import xml.etree.ElementTree as ET
import websockets

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(HERE, '..'))
from serve import Server  # noqa: E402  (the page tests' server: a listen queue long enough for a page's modules)

CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')

# What every page of the test is given before its own scripts run: what it raises, the keys and the turns of
# the wheel it is sent and whether it took them, and the words painted on a scene's canvas: each with where it
# is painted, how wide it is, how it is aligned and how tall its letters are, in pixels of the page.
WATCH = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
window.__keys = [];
addEventListener('keydown', (e) => {
  const sent = { key: e.key, on: e.target.dataset?.prop || e.target.className || e.target.tagName, taken: null };
  window.__keys.push(sent);
  setTimeout(() => { sent.taken = e.defaultPrevented; }, 0);
}, true);
window.__wheels = [];
addEventListener('wheel', (e) => {
  const sent = { ctrl: e.ctrlKey, taken: null };
  window.__wheels.push(sent);
  setTimeout(() => { sent.taken = e.defaultPrevented; }, 0);
}, { capture: true, passive: true });
window.__texts = [];
{
  const fill = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
    const of = this.canvas?.className ?? '';
    if (typeof of === 'string' && of.includes('scene')) {
      const m = this.getTransform();
      const dots = window.devicePixelRatio || 1;
      window.__texts.push([String(text), (m.a * x + m.e) / dots, (m.d * y + m.f) / dots, of,
        (this.measureText(text).width * m.a) / dots, this.textAlign, ((parseFloat(/([0-9.]+)px/.exec(this.font)?.[1]) || 12) * m.d) / dots]);
      if (window.__texts.length > 4000) window.__texts.splice(0, 2000);
    }
    return fill.call(this, text, x, y, ...rest);
  };
}"""

# And, for the page that is to have no WebGL: a browser that offers none.
NO_WEBGL = """{
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /^webgl/.test(String(kind)) ? null : real.call(this, kind, ...rest); };
}"""

IN = "document.querySelector('#panel-app %s')"
PROP = "document.querySelector('#panel-app [data-prop=%s]')"
RUN = "document.querySelector('#app-run %s')"
CANVAS = IN % '.scene-edit-canvas'

# The renderer on a scene made for it, read back pixel by pixel. Everything it finds is handed back as numbers.
RENDERER = r"""(async () => {
  const at = (f) => import('/kompartment/src/' + f);
  const [cam, space, card] = await Promise.all([at('domain/scenecamera.js'), at('ui/scenespace.js'), at('ui/scene3d.js')]);
  const out = { can: space.SpacePicture.can(), drawing: space.SpacePicture.drawing() };
  const r = card.renderer();
  if (!r) return JSON.stringify(out);
  const gl = r.gl;
  out.card = { version: gl.getParameter(gl.VERSION), depth: gl.getParameter(gl.DEPTH_BITS), samples: gl.getParameter(gl.SAMPLES) };
  const W = 640, H = 480;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const colours = { surface: '#ffffff', line: 'rgba(0, 0, 0, 0.22)', select: '#2a78d6' };
  const SELECT = [42, 120, 214];
  const FILL = { rock: '#c86432', lid: '#3264c8', waste: '#32c864', drum: '#c8c832', behind: '#9632c8' };
  const RGB = Object.fromEntries(Object.entries(FILL).map(([k, v]) => [k, [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16))]));
  // A rock with a lid flush in its top and waste inside it, a drum beside it and a block behind it.
  const shapes = [
    { id: 'rock', form: 'box', at: [0, 0, 0], size: [20, 10, 8] },
    { id: 'lid', form: 'box', at: [4, 0, 6], size: [4, 4, 2] },
    { id: 'waste', form: 'box', at: [-4, 0, 2], size: [4, 4, 3] },
    { id: 'drum', form: 'cylinder', at: [20, 0, 0], radius: 3, height: 6 },
    { id: 'behind', form: 'box', at: [0, 30, 0], size: [6, 2, 4] },
  ];
  const index = Object.fromEntries(shapes.map((s, i) => [s.id, i]));
  const pic = new space.SpacePicture();
  pic.of(shapes);
  out.levels = [...pic.mesh.levels];
  const origin = pic.mesh.origin;
  const rel = (p) => [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
  const look = (bearing, elevation) => ({ bearing, elevation, zoom: 1, pan: [0, 0], fitted: [bearing, elevation] });
  const paint = (lk, more = {}) => pic.paint(ctx, W, H, { look: lk, colours, fill: (shape) => FILL[shape.id], ratio: 1, ...more });
  const rgbAt = (c, x, y) => [...c.getImageData(Math.floor(x), Math.floor(y), 1, 1).data].slice(0, 3);
  const pix = (camera, p) => {
    const [x, y] = camera.project(rel(p));
    return { at: [x, y], rgb: rgbAt(ctx, x, y), id: pic.shapeAt(x, y)?.id ?? null };
  };
  const lit = (camera, name, normal) => RGB[name].map((v) => v * cam.shadeOf(normal, camera.light));
  const within = (event, ms) => Promise.race([event.then(() => true), new Promise((done) => setTimeout(() => done(false), ms))]);
  const seenOf = () => { const g = pic.seeing().regions(shapes.length); return Object.fromEntries(shapes.map((s, i) => [s.id, g[i * 7 + 6]])); };
  const boxOf = (camera, lo, hi) => {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) {
      const [px, py] = camera.project(rel([x, y, z]));
      b[0] = Math.min(b[0], px); b[1] = Math.min(b[1], py); b[2] = Math.max(b[2], px); b[3] = Math.max(b[3], py);
    }
    return b;
  };

  // Whole, from the usual place.
  let camera = paint(look(30, 30));
  out.painted = !!camera;
  if (!camera) return JSON.stringify(out);
  out.errors = [gl.getError()];
  out.ground = [...ctx.getImageData(2, 2, 1, 1).data];
  out.faces = {
    top: { got: pix(camera, [-6, -3, 8]), want: lit(camera, 'rock', [0, 0, 1]), of: 'rock' },
    south: { got: pix(camera, [-6, -5, 3]), want: lit(camera, 'rock', [0, -1, 0]), of: 'rock' },
    east: { got: pix(camera, [10, -2, 3]), want: lit(camera, 'rock', [1, 0, 0]), of: 'rock' },
    drum: { got: pix(camera, [20, 0, 6]), want: lit(camera, 'drum', [0, 0, 1]), of: 'drum' },
    lid: { got: pix(camera, [4, 0, 8]), want: lit(camera, 'lid', [0, 0, 1]), of: 'lid' },
  };
  out.shades = [[0, 0, 1], [0, -1, 0], [1, 0, 0]].map((n) => cam.shadeOf(n, camera.light));
  out.seen = seenOf();
  out.wasteAt = pix(camera, [-4, 0, 3.5]).id;
  out.outside = pic.shapeAt(3, 3)?.id ?? null;
  // Round the drum's wall the light changes by degrees: towards it brighter than away from it.
  const wall = (deg) => pix(camera, [20 + 3 * Math.cos((deg * Math.PI) / 180), 3 * Math.sin((deg * Math.PI) / 180), 3]);
  out.wall = [-100, -75, -50, -25].map((deg) => ({ deg, ...wall(deg) }));

  // From the south and level the block behind the rock is hidden; from above it is seen.
  paint(look(0, 0));
  out.level = seenOf();
  paint(look(0, 90));
  out.above = seenOf();

  // A face flush in a larger shape's: the smaller shape's, from all round and from low to straight above -- and from a
  // hundredth and a thousandth of a degree off straight above, where the two faces are at one depth to all but the
  // last of what the card keeps of a depth, and only the step a level is brought forward by tells them apart.
  const flush = { tried: 0, wrongId: 0, wrongColour: 0, worst: null };
  for (const elevation of [15, 30, 50, 70, 89.99, 89.999, 90]) {
    for (let bearing = 0; bearing < 360; bearing += 30) {
      camera = paint(look(bearing, elevation));
      const want = lit(camera, 'lid', [0, 0, 1]);
      for (let a = 0; a < 7; a++) {
        for (let b = 0; b < 7; b++) {
          const got = pix(camera, [2.7 + (2.6 * a) / 6, -1.3 + (2.6 * b) / 6, 8]);
          flush.tried++;
          const off = got.rgb.some((v, k) => Math.abs(v - want[k]) > 2.5);
          if (got.id !== 'lid') flush.wrongId++;
          if (off) flush.wrongColour++;
          if ((off || got.id !== 'lid') && !flush.worst) flush.worst = { bearing, elevation, got, want };
        }
      }
    }
  }
  out.flush = flush;
  // From straight above the lid's own edges are drawn on it whole, as the rock's are on the rock: across its west
  // side the green, which the lid and the rock have alike, dips by what a line a pixel wide takes of it -- and by
  // half of that if the half of the line that lies over the lid were behind the lid's own face.
  {
    camera = paint(look(0, 90));
    const [x0, y0] = camera.project(rel([1.6, 0, 8]));
    const [x1] = camera.project(rel([2.4, 0, 8]));
    const from = Math.floor(Math.min(x0, x1));
    const row = ctx.getImageData(from, Math.floor(y0), Math.ceil(Math.abs(x1 - x0)) + 1, 1).data;
    const flat = 100 * cam.shadeOf([0, 0, 1], camera.light);
    let dip = 0;
    for (let i = 1; i < row.length; i += 4) dip += Math.max(0, flat - row[i]);
    out.rim = { dip, whole: 0.22 * flat, across: row.length / 4 };
  }

  // Cut across north at 0, opened from the usual place: what is south of it is taken away.
  const plane = cam.cutPlane('y', 0, [30, 30]);
  camera = paint(look(30, 30), { plane });
  out.plane = plane;
  out.cut = {
    rock: { got: pix(camera, [-8.5, 0, 1]), want: lit(camera, 'rock', [0, -1, 0]), of: 'rock' },
    waste: { got: pix(camera, [-4, 0, 3.5]), want: lit(camera, 'waste', [0, -1, 0]), of: 'waste' },
    lid: { got: pix(camera, [4, 0, 7]), want: lit(camera, 'lid', [0, -1, 0]), of: 'lid' },
    north: { got: pix(camera, [-6, 3, 8]), want: lit(camera, 'rock', [0, 0, 1]), of: 'rock' },
    // Where the top was, south of the cut, the cut face shows instead.
    south: { got: pix(camera, [-6, -3, 8]), want: lit(camera, 'rock', [0, -1, 0]), of: 'rock' },
  };
  // And low on what was the south face there is nothing left to see.
  out.gone = pix(camera, [-6, -5, 3]);
  out.cutSeen = seenOf();
  // Seen from behind the faces of the cut look away: the rest stands, and what is inside stays hidden.
  camera = paint(look(210, 30), { plane });
  out.back = { north: { got: pix(camera, [0, 5, 4]), want: lit(camera, 'rock', [0, 1, 0]), of: 'rock' } };
  out.backSeen = seenOf();
  // Opened from the north-west instead, it is the north that is taken away.
  const other = cam.cutPlane('y', 0, [210, 30]);
  camera = paint(look(210, 30), { plane: other });
  out.other = {
    plane: other,
    rock: { got: pix(camera, [-8.5, 0, 1]), want: lit(camera, 'rock', [0, 1, 0]), of: 'rock' },
    waste: { got: pix(camera, [-4, 0, 3.5]), want: lit(camera, 'waste', [0, 1, 0]), of: 'waste' },
    seen: seenOf(),
  };
  out.errors.push(gl.getError());

  // A marked shape: its edges bold where it is, and nothing else changed.
  camera = paint(look(30, 30));
  const plain = ctx.getImageData(0, 0, W, H).data;
  const changedBy = (marked) => {
    paint(look(30, 30), { marked: new Set(marked) });
    const now = ctx.getImageData(0, 0, W, H).data;
    const list = [];
    for (let i = 0; i < now.length; i += 4) {
      if (now[i] !== plain[i] || now[i + 1] !== plain[i + 1] || now[i + 2] !== plain[i + 2]) list.push(i / 4);
    }
    return { now, list };
  };
  const inBox = (k, b, slack) => { const x = k % W; const y = Math.floor(k / W); return x >= b[0] - slack && x <= b[2] + slack && y >= b[1] - slack && y <= b[3] + slack; };
  {
    const { now, list } = changedBy(['drum']);
    const box = boxOf(camera, [17, -3, 0], [23, 3, 6]);
    let bold = 0;
    for (const k of list) if ([0, 1, 2].every((c) => Math.abs(now[k * 4 + c] - SELECT[c]) <= 3)) bold++;
    out.marked = { changed: list.length, bold, outside: list.filter((k) => !inBox(k, box, 3)).length };
  }
  {
    // One that is hidden: faintly through the rock, between the rock's colour and three tenths of the way to the mark's.
    const { now, list } = changedBy(['waste']);
    const box = boxOf(camera, [-6, -2, 2], [-2, 2, 5]);
    let off = 0;
    let most = 0;
    for (const k of list) {
      for (let c = 0; c < 3; c++) {
        const from = plain[k * 4 + c];
        const to = from * 0.7 + SELECT[c] * 0.3;
        const v = now[k * 4 + c];
        if (v < Math.min(from, to) - 2.5 || v > Math.max(from, to) + 2.5) off++;
        if (Math.abs(to - from) > 20) most = Math.max(most, (v - from) / (to - from));
      }
    }
    out.through = { changed: list.length, outside: list.filter((k) => !inBox(k, box, 3)).length, off, most };
  }

  // Seen through, and left out. The rock seen through by half: where the waste is inside it, the picture is half the
  // rock's colour and half the waste's, and the waste is found there; where nothing solid is behind it, the rock is
  // found, lighter than solid. Left out, nothing of the rock is drawn or found, and the waste is its own colour.
  {
    const inside = [-4, -2, 3.5];
    camera = paint(look(30, 30), { through: new Map([['rock', 50]]) });
    const waste = lit(camera, 'waste', [0, -1, 0]);
    out.seeThrough = {
      over: pix(camera, inside), want: lit(camera, 'rock', [0, -1, 0]).map((v, k) => (v + waste[k]) / 2),
      clear: pix(camera, [6, -5, 3]), solid: lit(camera, 'rock', [0, -1, 0]), error: gl.getError(),
    };
    camera = paint(look(30, 30), { hidden: new Set(['rock']) });
    out.leftOut = { over: pix(camera, inside), want: waste, clear: pix(camera, [6, -5, 3]), seen: seenOf(), error: gl.getError() };
    camera = paint(look(30, 30));
  }

  // Other colours: the look-up written, and the surfaces on the card the ones that were there.
  const held = r.held.get(pic.mesh);
  camera = pic.paint(ctx, W, H, { look: look(30, 30), colours, fill: (shape) => (shape.id === 'rock' ? '#102030' : FILL[shape.id]), ratio: 1 });
  out.recoloured = { same: !!held && r.held.get(pic.mesh) === held, got: pix(camera, [-6, -3, 8]).rgb, want: [16, 32, 48].map((v) => v * cam.shadeOf([0, 0, 1], camera.light)) };

  // Two device pixels a pixel: the same picture at twice the size.
  {
    const big = document.createElement('canvas');
    big.width = W * 2; big.height = H * 2;
    const bctx = big.getContext('2d', { willReadFrequently: true });
    bctx.scale(2, 2);
    const c2 = pic.paint(bctx, W, H, { look: look(30, 30), colours, fill: (shape) => FILL[shape.id], ratio: 2 });
    const spot = (p) => { const [x, y] = c2.project(rel(p)); return rgbAt(bctx, x * 2, y * 2); };
    out.sharp = {
      top: { got: { rgb: spot([-6, -3, 8]) }, want: lit(c2, 'rock', [0, 0, 1]) },
      drum: { got: { rgb: spot([20, 0, 6]) }, want: lit(c2, 'drum', [0, 0, 1]) },
      ground: rgbAt(bctx, 5, 5),
      surface: [r.canvas.width, r.canvas.height],
    };
  }
  out.errors.push(gl.getError());

  // Five thousand drums, seen from above: each where it is, in its own colour.
  {
    const many = Array.from({ length: 5000 }, (_, i) => ({ id: 's' + i, form: 'cylinder', at: [(i % 100) * 3, Math.floor(i / 100) * 3, 0], radius: 1, height: 2 }));
    const tint = (i) => [40 + (i % 200), 40 + Math.floor(i / 200) * 8, 128];
    const crowd = new space.SpacePicture();
    const t0 = performance.now();
    crowd.of(many);
    const t1 = performance.now();
    const wide = document.createElement('canvas');
    wide.width = 1280; wide.height = 720;
    const wctx = wide.getContext('2d', { willReadFrequently: true });
    const how = { look: look(0, 90), colours, fill: (shape) => { const [a, b, c] = tint(Number(shape.id.slice(1))); return `rgb(${a}, ${b}, ${c})`; }, ratio: 1 };
    let c = crowd.paint(wctx, 1280, 720, how);
    gl.finish();
    const t2 = performance.now();
    c = crowd.paint(wctx, 1280, 720, how);
    gl.finish();
    const t3 = performance.now();
    const o = crowd.mesh.origin;
    const list = [0, 1, 255, 256, 1023, 1024, 1025, 2047, 2048, 4095, 4096, 4999].map((k) => {
      const [x, y] = c.project([(k % 100) * 3 - o[0], Math.floor(k / 100) * 3 - o[1], 2 - o[2]]);
      return { k, id: crowd.shapeAt(x, y)?.id ?? null, rgb: rgbAt(wctx, x, y), want: tint(k).map((v) => v * cam.shadeOf([0, 0, 1], c.light)) };
    });
    const t4 = performance.now();
    out.crowd = { sides: crowd.mesh.sides, triangles: crowd.mesh.index.length / 3, mesh: t1 - t0, first: t2 - t1, again: t3 - t2, read: t4 - t3, list };
    crowd.destroy();
  }
  out.errors.push(gl.getError());

  // The card takes its surface away, and gives it back.
  {
    const ext = gl.getExtension('WEBGL_lose_context');
    out.lose = !!ext;
    if (ext) {
      const lost = new Promise((done) => r.canvas.addEventListener('webglcontextlost', done, { once: true }));
      ext.loseContext();
      out.lostCame = await within(lost, 5000);
      // Chrome gives a context back only once the event that said it was lost has been heard out: a task later.
      await new Promise((done) => setTimeout(done, 0));
      out.lost = { painted: paint(look(30, 30)) !== null, drawing: space.SpacePicture.drawing(), can: space.SpacePicture.can(), says: space.spaceTrouble() === space.SPACE_AWAY, error: gl.getError() };
      const back = new Promise((done) => r.canvas.addEventListener('webglcontextrestored', done, { once: true }));
      ext.restoreContext();
      out.backCame = await within(back, 5000);
      camera = out.backCame ? paint(look(30, 30)) : null;
      out.restored = {
        painted: !!camera, drawing: space.SpacePicture.drawing(),
        top: camera ? { got: pix(camera, [-6, -3, 8]), want: lit(camera, 'rock', [0, 0, 1]), of: 'rock' } : null,
        lid: camera ? { got: pix(camera, [4, 0, 8]), want: lit(camera, 'lid', [0, 0, 1]), of: 'lid' } : null,
        error: gl.getError(),
      };
    }
  }
  pic.destroy();
  return JSON.stringify(out);
})()"""

# A Scene part's strip and picture, wherever it is drawn.
STRIP = """JSON.stringify((() => {
  const view = %s;
  if (!view) return null;
  const q = (s) => view.querySelector(s);
  const canvas = q('.scene-canvas');
  const r = canvas.getBoundingClientRect();
  const cs = getComputedStyle(view);
  return {
    off: [q('.holdings-play'), q('.holdings-time'), q('.holdings-family'), q('.holdings-scale')].map((e) => e.disabled),
    k: Number(q('.holdings-time').value), max: Number(q('.holdings-time').max),
    nuclide: q('.holdings-family').hidden ? null : q('.holdings-family').value,
    readout: q('.scene-readout').textContent,
    caption: canvas.getAttribute('aria-label'),
    space: canvas.classList.contains('is-space'), role: canvas.getAttribute('role'), tab: canvas.getAttribute('tabindex'),
    focused: document.activeElement === canvas,
    home: q('.scene-home') ? !q('.scene-home').hidden && q('.scene-home').getBoundingClientRect().width > 0 : null,
    box: [r.x, r.y, r.width, r.height],
    size: [canvas.width, canvas.height],
    held: [1, 2, 3, 4, 5].map((i) => cs.getPropertyValue('--held-' + i).trim()),
    surface: cs.getPropertyValue('--surface-1').trim(),
  };
})())"""

# Which shape the strip says is under each point of a picture, asked of every few pixels of it: {name: [[x, y], ...]}
# in pixels of the picture. Asked as the page is asked by a pointer, without one: to find places, which real
# moves of the pointer then go to.
SCAN = """JSON.stringify((() => {
  const view = %s;
  const c = view.querySelector('.scene-canvas');
  const r = c.getBoundingClientRect();
  const out = {};
  for (let j = 2; j < r.height - 2; j += %d) {
    for (let i = 2; i < r.width - 2; i += %d) {
      c.dispatchEvent(new PointerEvent('pointermove', { clientX: r.x + i, clientY: r.y + j, bubbles: true }));
      const said = view.querySelector('.scene-readout').textContent;
      // An arrow over the shapes says what moves between them, and off them the strip may say how many
      // arrows cannot be drawn: neither is a shape.
      if (said.includes(':') && !said.includes(' → ') && !/ not drawn: /.test(said)) (out[said.split(':')[0]] ??= []).push([i, j]);
    }
  }
  c.dispatchEvent(new PointerEvent('pointerleave', {}));
  return out;
})())"""

# The arrows on a picture, found as SCAN finds the shapes: {'A → B': [what the strip says, at how many points]}.
ARROWS = """JSON.stringify((() => {
  const view = %s;
  const c = view.querySelector('.scene-canvas');
  const r = c.getBoundingClientRect();
  const out = {};
  for (let j = 2; j < r.height - 2; j += %d) {
    for (let i = 2; i < r.width - 2; i += %d) {
      c.dispatchEvent(new PointerEvent('pointermove', { clientX: r.x + i, clientY: r.y + j, bubbles: true }));
      const said = view.querySelector('.scene-readout').textContent;
      if (said.includes(' → ')) (out[said.split(':')[0]] ??= [said, 0])[1]++;
    }
  }
  c.dispatchEvent(new PointerEvent('pointerleave', {}));
  return out;
})())"""

# The picture as a number, and the box of what is drawn on its ground above the foot: [left, top, right].
SEEN = """JSON.stringify((() => {
  const c = %s.querySelector('.scene-canvas');
  const ctx = c.getContext('2d');
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let hash = 2166136261;
  for (let i = 0; i < d.length; i++) hash = Math.imul(hash ^ d[i], 16777619);
  const g = [d[4 * (c.width + 1)], d[4 * (c.width + 1) + 1], d[4 * (c.width + 1) + 2]];
  let left = Infinity, top = Infinity, right = -Infinity, n = 0;
  for (let y = 0; y < c.height - 80; y++) {
    for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      if (Math.abs(d[i] - g[0]) + Math.abs(d[i + 1] - g[1]) + Math.abs(d[i + 2] - g[2]) < 24) continue;
      n++;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
    }
  }
  return { hash: hash >>> 0, ground: g, box: n ? [left, top, right] : null, n };
})())"""

PIXELS = """JSON.stringify((() => {
  const canvas = %s.querySelector('.scene-canvas');
  const ctx = canvas.getContext('2d');
  return %s.map(([x, y]) => [...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3));
})())"""

# The shades a face is drawn in from the usual place: looking up, south and east, and north.
SHADES = """(async () => { const cam = await import('/kompartment/src/domain/scenecamera.js');
  const light = cam.lightOf(cam.basisOf(30, 30));
  return JSON.stringify([[0, 0, 1], [0, -1, 0], [1, 0, 0]].map((n) => cam.shadeOf(n, light))); })()"""

SHAPES = ['Geosphere', 'Repository', 'Soil', 'Well']
NUCLIDES = ['I-129', 'Cl-36', 'Tc-99', 'Se-79']
# The most dots of a moving picture's first that may be off a PNG of the same picture by more than 24 of 255. Where
# this was written none of 1.4 million was, and 35 by more than 8, which is what a list of 255 colours costs; with
# the solids drawn at one dot a pixel and blown up to two, some 2,600 were, along every edge.
SHARP_MOST = 100
# What the bundled model starts its repository with, by nuclide.
START = {n: float(v) for n, v in next(c for c in json.load(open(os.path.join(ROOT, 'kompartment', 'examples', 'biosphere.json')))['compartments']
                                      if c['name'] == 'Repository')['initial'].items()}


def rgb(hex_colour):
    """A stylesheet's #rrggbb as three numbers."""
    h = hex_colour.lstrip('#')
    return [int(h[i:i + 2], 16) for i in (0, 2, 4)]


def close_to(got, want, tol=2.5):
    return got is not None and want is not None and all(abs(a - b) <= tol for a, b in zip(got, want))


def face_ok(face, tol=2.5):
    """A point of the picture: the shape that is there, in its colour as it is lit."""
    return close_to(face['got']['rgb'], face['want'], tol) and ('of' not in face or face['got'].get('id') == face['of'])


def most(colours):
    seen = {}
    for c in colours:
        seen[tuple(c)] = seen.get(tuple(c), 0) + 1
    return [list(c) for c, _ in sorted(seen.items(), key=lambda kv: -kv[1])]


def under_edge(found, step=6):
    """A shape and a place in it close under its upper edge: the shape is seen there and a step higher, and three and
    four steps higher it is not. A picture to keep is drawn twenty pixels lower than the one on screen, under its
    caption: what is seen where, read off that one, has something else at this place."""
    for name in sorted(found):
        at = {tuple(p) for p in found[name]}
        for i, j in sorted(at, key=lambda p: (p[1], p[0])):
            if (all((i + a, j + b) in at for a, b in ((0, -step), (0, step), (-step, 0), (step, 0)))
                    and (i, j - 3 * step) not in at and (i, j - 4 * step) not in at):
                return name, [i, j]
    return None, None


def middle(spots):
    """The place of a shape's nearest the middle of all it is seen at."""
    cx = sum(p[0] for p in spots) / len(spots)
    cy = sum(p[1] for p in spots) / len(spots)
    return min(spots, key=lambda p: (p[0] - cx) ** 2 + (p[1] - cy) ** 2)


def off_words(spots, by=80):
    """A place of a shape a way to the left of its middle, where its name and its number are painted: what a picture
    saved and the one on screen are compared at is the shape's colour, not the edge of a letter drawn at another size."""
    mx, my = middle(spots)
    return min(spots, key=lambda p: (p[0] - (mx - by)) ** 2 + (p[1] - my) ** 2)


# The menu that is open: its headings, and each item with whether it is greyed and what it says beside its name.
MENU = """JSON.stringify((() => {
  const p = document.querySelector('.menu-layer .menu-panel:last-child');
  return !p ? null : { headings: [...p.querySelectorAll('.menu-heading')].map((h) => h.textContent.trim()),
    items: [...p.querySelectorAll('.menu-item')].map((b) => [b.querySelector('.menu-label').textContent.trim(), b.disabled, b.querySelector('.menu-hint')?.textContent ?? '']) };
})())"""

# One of the menu's items, by its name.
PICK = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.trim() === %s)"

# What the page saves is kept for the test and not written to disk; what the strip says is kept as it changes.
KEEP = """(() => { window.__made = URL.createObjectURL; window.__press = HTMLAnchorElement.prototype.click; window.__blob = null; window.__name = null; window.__said = [];
  URL.createObjectURL = (b) => { window.__blob = b; return window.__made.call(URL, b); };
  HTMLAnchorElement.prototype.click = function () { window.__name = this.download; };
  const r = %s.querySelector('.scene-readout');
  window.__watch = new MutationObserver(() => { window.__said.push(r.textContent); });
  window.__watch.observe(r, { childList: true, characterData: true, subtree: true }); })()"""
UNKEEP = "(() => { window.__watch?.disconnect(); URL.createObjectURL = window.__made; HTMLAnchorElement.prototype.click = window.__press; })()"

# Whether a picture is held while its run is saved: the part marked, and its picture and the rows of its strip out of reach.
HELD = "JSON.stringify((() => { const v = %s; return [v.classList.contains('is-saving'), v.querySelector('.scene-wrap').inert, [...v.querySelectorAll('.holdings-row')].map((r) => r.inert)]; })())"

# A GIF the page saved, read by the browser's own decoder: how many pictures, how long each stays, and the colours
# of some of them at places given in pixels of the picture on screen -- two dots a pixel, under a line of twenty.
MOVING = """(async () => {
  const blob = window.__blob;
  const decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: 'image/gif' });
  await decoder.tracks.ready;
  await decoder.completed;
  const track = decoder.tracks.selectedTrack;
  const out = { name: window.__name, type: blob.type, bytes: blob.size, frames: track.frameCount, forever: track.repetitionCount === Infinity,
    ms: [], size: null, at: {} };
  const want = %s;
  const places = %s;
  for (let i = 0; i < track.frameCount; i++) {
    const { image } = await decoder.decode({ frameIndex: i });
    out.ms.push(Math.round(image.duration / 1000));
    out.size = [image.displayWidth, image.displayHeight];
    if (want.includes(i)) {
      const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      out.at[i] = places.map(([x, y]) => [...ctx.getImageData(Math.round(2 * x), Math.round(2 * (y + 20)), 1, 1).data].slice(0, 3));
    }
    image.close();
  }
  return JSON.stringify(out);
})()"""

# The first picture of a GIF the page saved against a PNG it saved of the same picture, dot for dot under the line
# that says what they are of: how many dots differ by more than 8, 24 and 64 levels of 255 in a colour.
SHARP = """(async () => {
  const decoder = new ImageDecoder({ data: await window.__blob.arrayBuffer(), type: 'image/gif' });
  await decoder.tracks.ready;
  const { image } = await decoder.decode({ frameIndex: 0 });
  const w = image.displayWidth;
  const h = image.displayHeight;
  const a = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  a.drawImage(image, 0, 0);
  image.close();
  const bmp = await createImageBitmap(window.__png);
  const out = { size: [w, h], png: [bmp.width, bmp.height], dots: 0, off: null };
  if (bmp.width !== w || bmp.height !== h) return JSON.stringify(out);
  const b = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  b.drawImage(bmp, 0, 0);
  const head = 40;
  const p = a.getImageData(0, head, w, h - head).data;
  const q = b.getImageData(0, head, w, h - head).data;
  out.dots = p.length / 4;
  out.off = [0, 0, 0];
  for (let i = 0; i < p.length; i += 4) {
    const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]));
    if (d > 8) out.off[0]++;
    if (d > 24) out.off[1]++;
    if (d > 64) out.off[2]++;
  }
  return JSON.stringify(out);
})()"""

# What the page saved, for the test to read: its name, its kind, and its bytes in base64.
SAVED = """(async () => { const b = window.__blob; const bytes = new Uint8Array(await b.arrayBuffer());
  let text = ''; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  return JSON.stringify({ name: window.__name, type: b.type, data: btoa(text) }); })()"""


def read_vtu(text):
    """A VTK grid's arrays by name, in the file's order, read by its tags: each says its own length first."""
    arrays = {}
    for m in re.finditer(r'<DataArray type="(\w+)" Name="([^"]*)"[^>]*format="binary">([A-Za-z0-9+/=]*)</DataArray>', text):
        raw = base64.b64decode(m.group(3))
        said = struct.unpack('<I', raw[:4])[0]
        if said != len(raw) - 4:
            raise AssertionError('%s says %d bytes and has %d' % (m.group(2), said, len(raw) - 4))
        kind = {'Float64': 'd', 'Int32': 'i', 'UInt8': 'B'}[m.group(1)]
        arrays[html.unescape(m.group(2))] = list(struct.unpack('<%d%s' % (said // struct.calcsize(kind), kind), raw[4:]))
    return arrays


def cell_volume(points, ids):
    """A cell's volume by its corners in VTK's order, above nought for one the right way round: a wedge as three
    pyramids on a corner, a hexahedron as two wedges."""
    if len(ids) == 8:
        a, b, c, d, e, f, g, h = ids
        return cell_volume(points, [a, b, c, e, f, g]) + cell_volume(points, [a, c, d, e, g, h])
    a, b, c, d, e, f = [points[3 * i:3 * i + 3] for i in ids]

    def six(o, u, v, w):
        ux, uy, uz = u[0] - o[0], u[1] - o[1], u[2] - o[2]
        vx, vy, vz = v[0] - o[0], v[1] - o[1], v[2] - o[2]
        wx, wy, wz = w[0] - o[0], w[1] - o[1], w[2] - o[2]
        return ux * (vy * wz - vz * wy) - uy * (vx * wz - vz * wx) + uz * (vx * wy - vy * wx)
    return (six(a, b, c, d) + six(b, c, d, e) + six(c, d, e, f)) / 6


def grid_shapes(grid):
    """A grid by its shapes: {number: {'volume', 'cells', 'least': the least volume of a cell, name: the values on its cells}}."""
    out = {}
    start = 0
    names = [n for n in grid if n not in ('TimeValue', 'Points', 'connectivity', 'offsets', 'types', 'Shape')]
    for i, (end, kind, shape) in enumerate(zip(grid['offsets'], grid['types'], grid['Shape'])):
        ids = grid['connectivity'][start:end]
        start = end
        if (kind, len(ids)) not in ((12, 8), (13, 6)):
            raise AssertionError('cell %d is of kind %s with %d corners' % (i, kind, len(ids)))
        v = cell_volume(grid['Points'], ids)
        of = out.setdefault(shape, {'volume': 0.0, 'cells': 0, 'least': v, **{n: set() for n in names}})
        of['volume'] += v
        of['cells'] += 1
        of['least'] = min(of['least'], v)
        for n in names:
            of[n].add(grid[n][i])
    return out


def read_tecplot(text):
    """A Tecplot text file by its keywords: {notes, title, variables, zones: [{name, nodes, elements, time, strand,
    vars: {number: [text]}, cells}]}, a zone that shares another's variables or cells holding the very same lists."""
    lines = text.split('\n')
    at = 0
    notes = []
    while lines[at].startswith('#'):
        notes.append(lines[at][2:])
        at += 1
    title = re.match(r'TITLE = "(.*)"$', lines[at]).group(1)
    variables = re.findall(r'"([^"]*)"', lines[at + 1].split('=', 1)[1])
    at += 2
    zones = []

    def numbers(n):
        nonlocal at
        out = []
        while len(out) < n:
            out.extend(lines[at].split())
            at += 1
        if len(out) != n:
            raise AssertionError('an array of %d numbers where %d were due' % (len(out), n))
        return out

    while at < len(lines) and lines[at].strip():
        m = re.match(r'ZONE T="(.*)"$', lines[at])
        if not m:
            raise AssertionError('no zone where one was due: %r' % lines[at][:60])
        at += 1
        head = ''
        while at < len(lines) and lines[at].startswith(' '):
            head += lines[at]
            at += 1
        if 'ZONETYPE=FEBRICK' not in head or 'DATAPACKING=BLOCK' not in head or head.count('DOUBLE') != len(variables):
            raise AssertionError('a zone of another kind: %r' % head[:120])
        nodes = int(re.search(r'NODES=(\d+)', head).group(1))
        elements = int(re.search(r'ELEMENTS=(\d+)', head).group(1))
        centred = re.search(r'VARLOCATION=\(\[(\d+)(?:-(\d+))?\]=CELLCENTERED\)', head)
        c0, c1 = int(centred.group(1)), int(centred.group(2) or centred.group(1))
        passive = re.search(r'PASSIVEVARLIST=\[(\d+)(?:-(\d+))?\]', head)
        p0, p1 = (int(passive.group(1)), int(passive.group(2) or passive.group(1))) if passive else (0, -1)
        share = re.search(r'VARSHARELIST=\(\[(\d+)-(\d+)\]=(\d+)\)', head)
        s0, s1, source = (int(share.group(1)), int(share.group(2)), int(share.group(3))) if share else (0, -1, 0)
        linked = re.search(r'CONNECTIVITYSHAREZONE=(\d+)', head)
        time_ = re.search(r'SOLUTIONTIME=([^\s,]+)', head)
        strand = re.search(r'STRANDID=(\d+)', head)
        zone = {'name': m.group(1), 'nodes': nodes, 'elements': elements, 'time': float(time_.group(1)) if time_ else None,
                'strand': int(strand.group(1)) if strand else 0, 'vars': {}}
        for v in range(1, len(variables) + 1):
            if p0 <= v <= p1:
                continue
            zone['vars'][v] = zones[source - 1]['vars'][v] if s0 <= v <= s1 else numbers(elements if c0 <= v <= c1 else nodes)
        zone['cells'] = zones[int(linked.group(1)) - 1]['cells'] if linked else [[int(n) for n in numbers(8)] for _ in range(elements)]
        zones.append(zone)
    return {'notes': notes, 'title': title, 'variables': variables, 'zones': zones}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):  # noqa: D102
        pass


def start_server():
    """The repository served on a port of its own: (server, port)."""
    httpd = Server(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.socket.getsockname()[1]


def start_chrome(profile):
    """A headless Chrome with its graphics card, heard by nobody: (process, port)."""
    proc = subprocess.Popen(
        [CHROME, '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
         '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-background-networking',
         '--disable-component-update', '--window-size=1500,950', 'about:blank'],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    port_file = os.path.join(profile, 'DevToolsActivePort')
    end = time.time() + 30
    while time.time() < end:
        if proc.poll() is not None:
            raise RuntimeError('Chrome stopped at once (exit %s)' % proc.returncode)
        try:
            with open(port_file, encoding='ascii') as fh:
                return proc, int(fh.readline())
        except (OSError, ValueError):
            time.sleep(0.1)
    proc.terminate()
    raise RuntimeError('Chrome did not say which port it listens on')


async def run(http_port, cdp_port):
    page_url = 'http://127.0.0.1:%d/kompartment/index.html?model=biosphere.json' % http_port
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % cdp_port))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        counter = [0]
        logged = []
        failures = []
        passed = [0]
        session = None

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        async def cmd(method, params=None, sid=None, seconds=60):
            counter[0] += 1
            mid = counter[0]
            message = {'id': mid, 'method': method, 'params': params or {}}
            if sid:
                message['sessionId'] = sid
            await bws.send(json.dumps(message))
            end = time.monotonic() + seconds
            while True:
                try:
                    reply = json.loads(await asyncio.wait_for(bws.recv(), max(0.1, end - time.monotonic())))
                except asyncio.TimeoutError:
                    what = (params or {}).get('expression', '')
                    raise AssertionError('the browser did not answer %s in %d s%s' % (method, seconds, ': ' + ' '.join(what.split())[:160] if what else '')) from None
                if reply.get('id') == mid:
                    return reply
                # What the browser says of the page meanwhile: its console, and the card's complaints.
                if reply.get('method') == 'Log.entryAdded':
                    entry = reply['params']['entry']
                    logged.append('%s %s: %s' % (entry.get('source'), entry.get('level'), entry.get('text', '')[:200]))
                elif reply.get('method') == 'Runtime.consoleAPICalled' and reply['params'].get('type') in ('error', 'warning'):
                    logged.append('console %s: %s' % (reply['params']['type'],
                                  ' '.join(str(a.get('value', a.get('description', ''))) for a in reply['params'].get('args', []))[:200]))

        async def ev(expression, seconds=60):
            # The page's own limit ends a script that runs on; a promise that never settles is ended by ours.
            reply = await cmd('Runtime.evaluate',
                              {'expression': expression, 'awaitPromise': True,
                               'returnByValue': True, 'timeout': seconds * 1000}, session, seconds + 20)
            result = reply.get('result', {})
            if 'exceptionDetails' in result:
                raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:400])
            return result.get('result', {}).get('value')

        async def mouse(kind, x, y, buttons=0, clicks=1, modifiers=0, button=None):
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': button or ('left' if kind != 'mouseMoved' or buttons else 'none'),
                      'buttons': buttons, 'clickCount': clicks, 'modifiers': modifiers}, session)

        async def press(x, y, clicks=1, pause=0.3, modifiers=0):
            await mouse('mouseMoved', x, y, modifiers=modifiers)
            for n in range(1, clicks + 1):
                await mouse('mousePressed', x, y, 1, n, modifiers)
                await mouse('mouseReleased', x, y, 0, n, modifiers)
            await asyncio.sleep(pause)

        async def drag(x0, y0, x1, y1, steps=8, modifiers=0):
            await mouse('mouseMoved', x0, y0, modifiers=modifiers)
            await mouse('mousePressed', x0, y0, 1, modifiers=modifiers)
            for i in range(1, steps + 1):
                await mouse('mouseMoved', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, 1, modifiers=modifiers)
                await asyncio.sleep(0.03)
            await mouse('mouseReleased', x1, y1, 0, modifiers=modifiers)
            await asyncio.sleep(0.45)

        async def wheel(x, y, delta, modifiers=0):
            await cmd('Input.dispatchMouseEvent', {'type': 'mouseWheel', 'x': x, 'y': y, 'deltaX': 0, 'deltaY': delta,
                                                   'modifiers': modifiers}, session)
            await asyncio.sleep(0.45)

        async def click(expression):
            xy = await ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({ block: 'nearest' });
              const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)
            if not xy:
                raise AssertionError('nothing to click: ' + expression[:90])
            await press(*xy)

        KEYS = {'ArrowRight': 39, 'ArrowLeft': 37, 'ArrowUp': 38, 'ArrowDown': 40, 'Home': 36, 'End': 35}

        async def key(name, pause=0.3):
            """A key: one of the named ones, or a character."""
            if name in KEYS:
                base = {'key': name, 'code': name, 'windowsVirtualKeyCode': KEYS[name], 'nativeVirtualKeyCode': KEYS[name]}
                await cmd('Input.dispatchKeyEvent', dict(base, type='rawKeyDown'), session)
                await cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'), session)
            else:
                await cmd('Input.dispatchKeyEvent', {'type': 'keyDown', 'text': name, 'key': name}, session)
                await cmd('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': name}, session)
            if pause:
                await asyncio.sleep(pause)

        async def typed(expression, text):
            """Types over what a box holds, key by key, and leaves the box: which is when it is read."""
            await ev("(() => { const e = %s; e.focus(); e.select(); })()" % expression)
            for ch in text:
                await cmd('Input.dispatchKeyEvent', {'type': 'keyDown', 'text': ch, 'key': ch}, session)
                await cmd('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': ch}, session)
            await asyncio.sleep(0.1)
            await ev("document.activeElement?.blur()")
            await asyncio.sleep(0.4)

        async def until(expression, seconds=20):
            for _ in range(int(seconds / 0.1)):
                if await ev(expression):
                    return True
                await asyncio.sleep(0.1)
            return False

        async def open_tab(script):
            """A tab of its own, looked at, with `script` run before each page's own."""
            tid = (await cmd('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
            sid = (await cmd('Target.attachToTarget', {'targetId': tid, 'flatten': True}))['result']['sessionId']
            await cmd('Page.enable', {}, sid)
            await cmd('Runtime.enable', {}, sid)
            await cmd('Log.enable', {}, sid)
            await cmd('Network.enable', {}, sid)
            await cmd('Network.setCacheDisabled', {'cacheDisabled': True}, sid)
            await cmd('Page.addScriptToEvaluateOnNewDocument', {'source': script}, sid)
            await cmd('Emulation.setDeviceMetricsOverride',
                      {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, sid)
            await cmd('Page.bringToFront', {}, sid)
            return tid, sid

        async def load():
            await cmd('Page.navigate', {'url': page_url}, session)
            for _ in range(100):
                await asyncio.sleep(0.15)
                try:
                    if await ev("document.querySelectorAll('.graph-nodes .gnode').length > 3"):
                        break
                except AssertionError:
                    pass
            await asyncio.sleep(0.6)

        async def tab(name):
            await click("document.querySelector('.tab[data-tab=%s]')" % name)

        async def model_now():
            """The model as the page holds it, read off the JSON tab."""
            await tab('model')
            m = await ev("JSON.parse(document.querySelector('#json').value)")
            await tab('app')
            return m

        def part_of(m):
            return next((c for p in m['app']['pages'] for c in p['components'] if c.get('type') == 'scene'), {})

        async def choose(expression, value):
            # A list's own menu is the browser's and out of a page's reach: the choice is made as the menu makes it.
            await ev("""(() => { const s = %s; s.value = %s;
              s.dispatchEvent(new Event('change', { bubbles: true })); })()""" % (expression, json.dumps(value)))
            await asyncio.sleep(0.4)

        async def strip(view):
            return json.loads(await ev(STRIP % view))

        async def scan(view, step=6):
            return json.loads(await ev(SCAN % (view, step, step)))

        async def seen(view):
            return json.loads(await ev(SEEN % view))

        async def pixels(view, places):
            return json.loads(await ev(PIXELS % (view, json.dumps(places))))

        async def frames(n=2):
            """So many frames of the page drawn; false where it draws none."""
            return await ev("""new Promise((done) => { let left = %d; const t = setTimeout(() => done(false), 4000);
              const step = () => { if (--left <= 0) { clearTimeout(t); done(true); } else requestAnimationFrame(step); };
              requestAnimationFrame(step); })""" % n)

        async def settled():
            """Past the moment a picture's words are left off while it is turned."""
            await asyncio.sleep(0.3)
            await frames(2)

        async def to_part():
            """The designer on the page with the scene on it, the Scene part selected."""
            await click("[...document.querySelectorAll('#panel-app .appd-pages:not(.appd-scenes) .appd-page')].find((b) => b.textContent.trim() === 'Section')")
            await click("[...document.querySelectorAll('#panel-app .appd-item')].find((i) => i.querySelector('.app-part')?.dataset.type === 'scene')")
            await asyncio.sleep(0.2)

        async def run_app():
            await click("[...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.includes('Run app'))")
            await until("!!document.querySelector('#app.is-app-run')", 5)
            await click("[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent.trim() === 'Section')")
            view = RUN % '.scene-view'
            # The run on the part, and what moves between its shapes.
            return (await until("!!%s && !%s.querySelector('.holdings-time').disabled" % (view, view))
                    and await until("!%s.querySelector('.scene-readout').textContent.startsWith('Working out')" % view))

        async def edit_app():
            await click(RUN % '.app-run-edit')
            await until("!document.querySelector('#app.is-app-run')", 5)

        async def away():
            """The pointer taken off the picture, onto the page's own bar."""
            await mouse('mouseMoved', 700, 8)
            await asyncio.sleep(0.15)
            await frames(2)

        # ---------------------------------------------------------------------------------------------
        async def with_card():
            nonlocal session
            target, session = await open_tab(WATCH)
            if await ev('document.visibilityState') != 'visible':
                raise AssertionError('the test’s tab is not shown, so nothing would be drawn in it')
            await load()
            if not await frames(3):
                raise AssertionError('the page draws no frames: is the display off, or the screen locked?')

            # --- the picture itself ------------------------------------------------------------------
            r = json.loads(await ev(RENDERER, 120))
            if not r.get('can'):
                failures.append('this Chrome offers no WebGL 2, so the picture cannot be checked: start one with its graphics card (CHROME=...)')
                return
            print('   the card: %s, %s depth bits, %s samples' % (r['card']['version'], r['card']['depth'], r['card']['samples']))
            check(r['drawing'] and r['painted'] and r['levels'] == [0, 1, 1, 0, 0], 'the picture: drawn %s, the shapes’ levels %s' % (r.get('painted'), r.get('levels')))
            check(r['ground'] == [255, 255, 255, 255], 'the ground is %s' % r['ground'])
            for name, face in r['faces'].items():
                check(face_ok(face), 'the %s face is %s of %s at %s; lit it is %s' % (name, face['got']['rgb'], face['got']['id'], face['got']['at'], face['want']))
            up, south, east = r['shades']
            check(0.7 <= east < up <= 1 and 0.7 <= south < up and len({round(up, 3), round(south, 3), round(east, 3)}) == 3,
                  'the light makes %s of a top, %s of a south and %s of an east face' % (up, south, east))
            check(r['seen']['waste'] == 0 and r['wasteAt'] == 'rock' and r['outside'] is None and all(r['seen'][s] > 200 for s in ('rock', 'lid', 'drum', 'behind')),
                  'whole, so many pixels of each are seen: %s; where the waste is, %s; in the corner, %s' % (r['seen'], r['wasteAt'], r['outside']))
            wall = [w['rgb'][0] for w in r['wall']]
            check(all(w['id'] == 'drum' for w in r['wall']) and len(set(wall)) >= 3, 'round the drum’s wall the red runs %s' % wall)
            check(r['level']['behind'] == 0 and r['level']['rock'] > 1000 and r['above']['behind'] > 100,
                  'the block behind the rock: %s pixels from the south, %s from above' % (r['level']['behind'], r['above']['behind']))
            f = r['flush']
            check(f['tried'] == 84 * 49 and f['wrongId'] == 0 and f['wrongColour'] == 0,
                  'a lid flush with the top of its rock: of %d places %d are another shape’s and %d another colour; the first %s' % (f['tried'], f['wrongId'], f['wrongColour'], f['worst']))
            rim = r['rim']
            check(rim['across'] >= 8 and 0.8 * rim['whole'] <= rim['dip'] <= 1.25 * rim['whole'],
                  'from straight above, across the lid’s west side the green dips by %.1f in all over %s pixels; a line a pixel wide takes %.1f' % (rim['dip'], rim['across'], rim['whole']))
            check(r['plane'] == {'axis': 1, 'at': 0, 'away': -1}, 'the cut is %s' % r['plane'])
            for name, face in r['cut'].items():
                check(face_ok(face), 'cut, the %s is %s of %s; lit it is %s' % (name, face['got']['rgb'], face['got']['id'], face['want']))
            check(r['gone']['id'] is None and r['gone']['rgb'] == [255, 255, 255], 'where the south face was there is %s' % r['gone'])
            check(r['cutSeen']['waste'] > 200 and r['cutSeen']['rock'] < r['seen']['rock'], 'cut, the waste is seen in %s pixels and the rock in %s of %s' % (r['cutSeen']['waste'], r['cutSeen']['rock'], r['seen']['rock']))
            check(face_ok(r['back']['north']) and r['backSeen']['waste'] == 0 and r['backSeen']['lid'] > 100,
                  'the cut seen from behind: the north face %s, the waste in %s pixels, the lid in %s' % (r['back']['north']['got'], r['backSeen']['waste'], r['backSeen']['lid']))
            o = r['other']
            check(o['plane'] == {'axis': 1, 'at': 0, 'away': 1} and face_ok(o['rock']) and face_ok(o['waste']) and o['seen']['behind'] == 0,
                  'opened from the north-west: %s, the rock %s, the waste %s, the block behind in %s pixels' % (o['plane'], o['rock']['got'], o['waste']['got'], o['seen']['behind']))
            m = r['marked']
            check(m['bold'] > 150 and m['outside'] == 0 and m['changed'] < 6000, 'a marked drum: %s' % m)
            t = r['through']
            check(t['changed'] > 60 and t['outside'] == 0 and t['off'] == 0 and 0.85 <= t['most'] <= 1.1, 'marked waste, through the rock: %s' % t)
            st = r['seeThrough']
            check(close_to(st['over']['rgb'], st['want'], 4) and st['over']['id'] == 'waste' and st['clear']['id'] == 'rock'
                  and all(c > w + 5 for c, w in zip(st['clear']['rgb'], st['solid'])) and st['error'] == 0,
                  'the rock seen through by half: over the waste inside it %s for %s, found %s; where nothing is behind it %s against %s solid, found %s'
                  % (st['over']['rgb'], [round(v) for v in st['want']], st['over']['id'], st['clear']['rgb'], [round(v) for v in st['solid']], st['clear']['id']))
            lo = r['leftOut']
            check(close_to(lo['over']['rgb'], lo['want']) and lo['over']['id'] == 'waste' and lo['clear']['id'] is None
                  and lo['clear']['rgb'] == [255, 255, 255] and lo['seen']['rock'] == 0 and lo['error'] == 0,
                  'the rock left out: the waste %s for %s, found %s; beside it %s, found %s; the rock in %s pixels'
                  % (lo['over']['rgb'], [round(v) for v in lo['want']], lo['over']['id'], lo['clear']['rgb'], lo['clear']['id'], lo['seen']['rock']))
            c = r['recoloured']
            check(c['same'] and close_to(c['got'], c['want']), 'other colours: the surfaces kept %s, the rock’s top %s for %s' % (c['same'], c['got'], c['want']))
            s = r['sharp']
            check(face_ok(s['top']) and face_ok(s['drum']) and s['ground'] == [255, 255, 255] and s['surface'][0] >= 1280 and s['surface'][1] >= 960,
                  'at two device pixels: %s' % s)
            crowd = r['crowd']
            wrong = [e for e in crowd['list'] if e['id'] != 's%d' % e['k'] or not close_to(e['rgb'], e['want'])]
            check(crowd['sides'] == 24 and crowd['triangles'] == 5000 * 92 and not wrong, 'five thousand drums: %s' % (wrong[:3] or crowd))
            print('   five thousand drums: surfaces in %.0f ms, the first picture in %.0f ms, the next in %.0f ms, twelve looked up in %.0f ms'
                  % (crowd['mesh'], crowd['first'], crowd['again'], crowd['read']))
            check(r['lose'] and r.get('lostCame') and r['lost'] == {'painted': False, 'drawing': False, 'can': True, 'says': True, 'error': 37442},
                  'the card’s surface taken away (the page told: %s): %s' % (r.get('lostCame'), r.get('lost')))
            back = r.get('restored') or {}
            check(r.get('backCame') and back.get('painted') and back.get('drawing') and back.get('error') == 0 and face_ok(back['top']) and face_ok(back['lid']),
                  'the surface given back (the page told: %s): %s' % (r.get('backCame'), back))
            check(r['errors'] == [0, 0, 0, 0], 'the card reports %s' % r['errors'])

            # --- the designer: 3D among a part's views -----------------------------------------------
            await tab('app')
            await to_part()
            views = await ev("[...%s.options].map((o) => [o.value, o.textContent])" % (PROP % '"view"'))
            check(views == [['plan', 'Plan'], ['front', 'From the south'], ['side', 'From the east'], ['3d', '3D']], 'a Scene part’s views are %s' % views)
            check(not await ev('!!%s' % (PROP % '"from-0"')), 'a flat view is asked where it is seen from')
            await choose(PROP % '"view"', '3d')
            part = part_of(await model_now())
            check(part.get('view') == '3d' and part.get('from', 0) is None and part.get('cut', 0) is None and part.get('cut_axis') == 'z',
                  'chosen 3D, the part is stored as %s' % {k: part.get(k) for k in ('view', 'from', 'cut', 'cut_axis')})
            rows = json.loads(await ev("""JSON.stringify((() => { const q = (p) => document.querySelector('#panel-app [data-prop="' + p + '"]');
              return { from: ['from-0', 'from-1'].map((p) => q(p) ? [q(p).value, q(p).placeholder, q(p).getAttribute('aria-label')] : null),
                across: q('cut_axis') ? [...q('cut_axis').options].map((o) => [o.value, o.textContent]) : null,
                note: [...document.querySelectorAll('#panel-app .appd-note')].map((p) => p.textContent),
                info: [...document.querySelectorAll('#panel-app .info-btn')].map((b) => b.dataset.info) }; })())"""))
            check(rows['from'] == [['', '30', 'Round from the south'], ['', '30', 'Up from level']], 'where it opens from: %s' % rows['from'])
            check(rows['across'] == [['z', 'a level, as the plan'], ['y', 'north, as from the south'], ['x', 'east, as from the east']], 'cut across: %s' % rows['across'])
            check('It opens seen from the south-east, 30° up, and whoever looks at it turns it from there.' in rows['note'], 'the rows say %s' % rows['note'])
            check(all('app:' + k in rows['info'] for k in ('scene-view', 'scene-from', 'scene-cut')), 'the (i) of the rows are %s' % rows['info'])
            titles = []
            for topic in ('scene-view', 'scene-from', 'scene-cut'):
                await click("document.querySelector('#panel-app .info-btn[data-info=\"app:%s\"]')" % topic)
                titles.append(await ev("document.querySelector('#info-panel .info-panel-title')?.textContent ?? null"))
                # The panel lies over the settings it explains: closed, before the next (i) can be pressed.
                await click("document.querySelector('#info-panel .info-panel-close')")
            check(titles == ['The view of a scene', 'Where a 3D picture is seen from', 'A cut through the scene'], 'the (i) open %s' % titles)
            await typed(PROP % '"from-0"', '120')
            part = part_of(await model_now())
            note = await ev("[...document.querySelectorAll('#panel-app .appd-note')].map((p) => p.textContent).join(' | ')")
            DRAWN = IN % '.scene-view'
            s = await strip(DRAWN)
            check(part.get('from') == [120, 30] and 'from the north-east, 30° up' in note and '3D from the north-east, 30° up' in (s['caption'] or ''),
                  'seen from 120 round: stored %s, the rows say %r, the picture %r' % (part.get('from'), note, s['caption']))
            await typed(PROP % '"from-0"', '30')
            part = part_of(await model_now())
            s = await strip(DRAWN)
            check(part.get('from', 0) is None and s['space'] and '3D from the south-east, 30° up' in (s['caption'] or ''),
                  'back at the usual place: stored %s, the picture %r' % (part.get('from', 'nothing'), s['caption']))
            # How it opens drawing its shapes: the Shapes row opens the menu of them a viewer has, and what is chosen is
            # the part's own -- the soil seen through by half and the repository left out -- until every shape is shown.
            SHAPES_ROW = PROP % '"shapes"'
            PANEL_ROWS = "[...document.querySelectorAll('.menu-layer .menu-panel:%s .menu-item')]"
            PANEL_NAMES = "JSON.stringify(%s.map((b) => b.querySelector('.menu-label').textContent))"
            said_before = await ev(SHAPES_ROW + '.textContent')

            async def look_of(name, way):
                await click(SHAPES_ROW)
                root = PANEL_ROWS % 'first-child'
                await click('%s[%d]' % (root, json.loads(await ev(PANEL_NAMES % root)).index(name)))
                last = PANEL_ROWS % 'last-child'
                await click('%s[%d]' % (last, json.loads(await ev(PANEL_NAMES % last)).index(way)))
                await ev("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))")

            await look_of('Soil', 'See-through 50 %')
            await look_of('Repository', 'Hidden')
            m = await model_now()
            # Called by what each shows, as a shape with no name is.
            ids = {sh.get('name') or (sh.get('series') or [{}])[0].get('block'): sh.get('id') for sc in m.get('scenes', []) for sh in sc.get('shapes', [])}
            part = part_of(m)
            said_after = await ev(SHAPES_ROW + '.textContent')
            check(said_before == 'All solid' and part.get('see_through') == {ids.get('Soil'): 50} and part.get('hidden') == [ids.get('Repository')]
                  and said_after == '1 hidden, 1 see-through',
                  'the Shapes row said %r, then %r; the part stores %s and %s' % (said_before, said_after, part.get('hidden'), part.get('see_through')))
            await click(SHAPES_ROW)
            await click('%s[0]' % (PANEL_ROWS % 'first-child'))
            part = part_of(await model_now())
            check(part.get('hidden') == [] and part.get('see_through') is None and await ev(SHAPES_ROW + '.textContent') == 'All solid',
                  'every shape shown again, the part stores %s and %s' % (part.get('hidden'), part.get('see_through')))

            # --- on the running app ---------------------------------------------------------------------
            VIEW = RUN % '.scene-view'
            check(await run_app(), 'the run did not arrive on the scene')
            await away()
            await settled()
            s = await strip(VIEW)
            # It opens at the end of the run, as a page's Time slider does.
            check(s['space'] and s['role'] == 'application' and s['tab'] == '0' and s['home'] is True and not s['focused']
                  and s['caption'] == 'From the repository to the well · 3D from the south-east, 30° up · 1e6 year · Tc-99',
                  'the picture on the app: %s' % {k: s[k] for k in ('space', 'role', 'tab', 'home', 'focused', 'caption')})
            # Its slider to the first time, where the rock, the soil and the well hold nothing yet: moved as a
            # hand moves it, with no key -- one would reach the picture too, which takes Home and the arrows.
            await ev("""(() => { const r = %s.querySelector('.holdings-time'); r.value = '0';
              r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); })()""" % VIEW)
            # Its names were placed where it opened, for the amounts of the end of the run, and are kept as the
            # time moves; Reset view places them again, here, as every later return to how it opened does.
            await ev("%s.querySelector('.scene-home').click()" % VIEW)
            await away()
            await settled()
            # Painted again at that time, its words and arrows placed: what it is now is what it opened as.
            await frames(4)
            await asyncio.sleep(0.8)
            await frames(2)
            s = await strip(VIEW)
            check(s['caption'] == 'From the repository to the well · 3D from the south-east, 30° up · 0 year · Tc-99' and not s['focused'],
                  'Home: the picture is %r' % s['caption'])
            x, y, w, h = s['box']
            first = await seen(VIEW)
            check(first['n'] > 20000 and first['box'], 'the picture is %s' % first)
            spots = await scan(VIEW)
            check(sorted(spots) == ['Geosphere', 'Soil', 'Well'], 'under the pointer the whole scene has %s' % sorted(spots))
            shades = json.loads(await ev(SHADES))
            pale = rgb(s['held'][0])
            lit_pale = [[v * k for v in pale] for k in shades]
            for name in ('Geosphere', 'Soil'):
                got = await pixels(VIEW, spots.get(name, []))
                faces = [next((k for k, want in enumerate(lit_pale) if close_to(c, want)), None) for c in got]
                lit = [k for k in faces if k is not None]
                # The rest are the points an edge or a name is drawn over.
                check(got and len(lit) >= 0.9 * len(got) and len(set(lit)) >= 2,
                      'of %d points of the %s %d are the palest of the ramp as a face is lit (%s), on %d faces; most are %s'
                      % (len(got), name, len(lit), [[round(v) for v in c] for c in lit_pale], len(set(lit)), most(got)[:4]))
            # Pointed at with the pointer itself: the shape and what it holds, its edges marked, and the picture no other size.
            gx, gy = middle(spots['Geosphere'])
            await mouse('mouseMoved', x + gx, y + gy)
            await frames(2)
            said = await strip(VIEW)
            pointed = await seen(VIEW)
            check(said['readout'] == 'Geosphere: 0 Bq' and said['box'] == s['box'] and said['size'] == s['size'] and pointed['hash'] != first['hash'],
                  'pointed at, the strip says %r and the picture is %s by %s' % (said['readout'], said['box'][2:], said['size']))
            wx, wy = middle(spots['Well'])
            await mouse('mouseMoved', x + wx, y + wy)
            said = await strip(VIEW)
            check(said['readout'] == 'Well: 0 Bq', 'on the well’s rim the strip says %r' % said['readout'])
            await away()
            # Off the shapes the strip says what it said before: here that the repository's arrow cannot be drawn,
            # the repository being inside the rock.
            gone = await strip(VIEW)
            check((await seen(VIEW))['hash'] == first['hash'] and gone['readout'] == s['readout'],
                  'the pointer gone, the picture is not as it was, or the strip says %r and not %r' % (gone['readout'], s['readout']))

            # The names are painted where their shapes are seen.
            await ev('window.__texts.length = 0')
            await mouse('mouseMoved', x + gx, y + gy)
            await away()
            texts = [t for t in await ev('window.__texts') if 'scene-canvas' in t[3]]
            named = {t[0]: [t[1], t[2]] for t in texts if t[0] in SHAPES}
            check('Geosphere' in named and 'Soil' in named and 'Repository' not in named, 'the names painted are %s' % sorted(named))
            for name, (tx, ty) in named.items():
                await mouse('mouseMoved', x + tx, y + ty)
                said = (await strip(VIEW))['readout']
                check(said.startswith(name + ':'), 'the name %s is painted at %s, where the strip says %r' % (name, [round(tx), round(ty)], said))
            await away()

            # Arrows over the picture: at the last time what moves into the soil, into the well and out of it, each
            # said under the pointer; the repository's, inside the rock, is not drawn, and the strip says so.
            await ev(VIEW + ".querySelector('.holdings-time').focus()")
            await key('End')
            await settled()
            late = json.loads(await ev(ARROWS % (VIEW, 4, 4)))
            await away()
            told = (await strip(VIEW))['readout']
            check(sorted(late) == ['Geosphere → Soil', 'Soil → Well', 'Well → outside the model']
                  and all(late[n][0].endswith(by) for n, by in (('Geosphere → Soil', ', by Migration'), ('Soil → Well', ', by Leaching'),
                                                                 ('Well → outside the model', ', by Flushing')))
                  and told == '1 arrow is not drawn: a shape at one end is hidden from this view.',
                  'at the last time the arrows over the picture are %s, and the strip says %r' % ({n: a[0] for n, a in late.items()}, told))
            await ev(VIEW + ".querySelector('.holdings-time').focus()")
            await key('Home')
            await settled()
            check((await seen(VIEW))['hash'] == first['hash'], 'back at the first time, the picture is not as it was')

            # The wheel: the page's until the picture is taken hold of; with Ctrl the picture's at once.
            await ev('window.__wheels.length = 0')
            await wheel(x + gx, y + gy, -240)
            await away()
            await settled()
            idle = await seen(VIEW)
            # Left to the page, the wheel may have scrolled it: the picture is where it is now.
            x, y, w, h = (await strip(VIEW))['box']
            await wheel(x + gx, y + gy, -240, modifiers=2)
            await away()
            await settled()
            near = await seen(VIEW)
            wheels = await ev('window.__wheels')
            check(idle['hash'] == first['hash'] and near['hash'] != first['hash'] and near['box'][0] < first['box'][0]
                  and wheels == [{'ctrl': False, 'taken': False}, {'ctrl': True, 'taken': True}],
                  'the wheel over a picture not taken hold of: %s; the picture from %s to %s' % (wheels, first['box'], near['box']))
            await click(VIEW + ".querySelector('.scene-home')")
            await away()
            await settled()
            check((await seen(VIEW))['hash'] == first['hash'], 'Reset view does not put a zoomed picture back as it opened')
            # A click on the picture takes hold of it, and changes nothing of it.
            await press(x + gx, y + gy)
            await ev('window.__wheels.length = 0')
            held = await strip(VIEW)
            await wheel(x + gx, y + gy, 240)
            await away()
            await settled()
            far = await seen(VIEW)
            wheels = await ev('window.__wheels')
            check(held['focused'] and held['caption'] == s['caption'] and wheels == [{'ctrl': False, 'taken': True}] and far['box'][0] > first['box'][0],
                  'clicked, the picture has the keys (%s) and the wheel %s takes it from %s to %s' % (held['focused'], wheels, first['box'], far['box']))
            await press(x + gx, y + gy, clicks=2)
            await away()
            await settled()
            check((await seen(VIEW))['hash'] == first['hash'], 'a double click does not put the picture back as it opened')

            # How the shapes are drawn. The Shapes button's menu has each shape, ticked where it is drawn, opening the ways
            # it can be; the soil seen through by half draws what is under it -- the geosphere is found where the soil's
            # name was -- and left out, the soil is not found there either; the menu stays open as they change.
            SHAPE_ROWS = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')]"
            SHAPE_TICKS = "JSON.stringify(%s.map((b) => [b.querySelector('.menu-label').textContent, b.querySelector('.menu-tick')?.textContent ?? null, b.querySelector('.menu-hint')?.textContent ?? null]))" % SHAPE_ROWS
            SHAPES_BUTTON = VIEW + ".querySelector('.scene-shapes')"
            LOOKS = ['Solid', 'See-through 25 %', 'See-through 50 %', 'See-through 75 %', 'Hidden']
            check(await ev(SHAPES_BUTTON + '.textContent') == 'Shapes' and not await ev(SHAPES_BUTTON + '.hidden'), 'no Shapes button on the picture')

            async def soil_to(look):
                await click(SHAPES_BUTTON)
                rows = json.loads(await ev(SHAPE_TICKS))
                soil = [i[0] for i in rows].index('Soil')
                await click('%s[%d]' % (SHAPE_ROWS, soil))
                ways = json.loads(await ev(SHAPE_TICKS))
                await click('%s[%d]' % (SHAPE_ROWS, LOOKS.index(look)))
                await frames(3)
                after = json.loads(await ev(SHAPE_TICKS))
                still = await ev("!!document.querySelector('.menu-layer')")
                await ev("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))")
                await away()
                await settled()
                return rows, ways, after, still

            rows, ways, after, still = await soil_to('See-through 50 %')
            check(rows[0][0] == 'Show every shape' and sorted(i[0] for i in rows[1:]) == SHAPES and all(i[1] == '\u2713' for i in rows[1:]),
                  'the menu of the shapes is %s' % rows)
            check([w[0] for w in ways] == LOOKS and [w[1] for w in ways] == ['\u2713', '', '', '', ''] and still
                  and [w[1] for w in after] == ['', '', '\u2713', '', ''],
                  'the soil opens %s, and after See-through 50 %% %s (the menu open: %s)' % (ways, after, still))
            seen_through = await seen(VIEW)
            sx, sy = named['Soil']
            await mouse('mouseMoved', x + sx, y + sy)
            said = (await strip(VIEW))['readout']
            await away()
            check(seen_through['hash'] != first['hash'] and await ev(SHAPES_BUTTON + '.textContent') == 'Shapes · 1 see-through' and said.startswith('Geosphere:')
                  and not await ev("!!document.querySelector('.menu-layer')"),
                  'the soil seen through: the button says %r, and where its name was the strip says %r' % (await ev(SHAPES_BUTTON + '.textContent'), said))
            rows, ways, after, still = await soil_to('Hidden')
            without = await seen(VIEW)
            await mouse('mouseMoved', x + sx, y + sy)
            said = (await strip(VIEW))['readout']
            await away()
            check([w[1] for w in after] == ['', '', '', '', '\u2713'] and without['hash'] not in (first['hash'], seen_through['hash'])
                  and await ev(SHAPES_BUTTON + '.textContent') == 'Shapes · 1 hidden' and not said.startswith('Soil:'),
                  'without the soil the button says %r, and where its name was the strip says %r' % (await ev(SHAPES_BUTTON + '.textContent'), said))
            # A right-click on a shape, not dragged: the menu of that shape. All but it leaves the geosphere alone.
            gx2, gy2 = named['Geosphere']
            await mouse('mouseMoved', x + gx2, y + gy2)
            await mouse('mousePressed', x + gx2, y + gy2, buttons=2, button='right')
            await mouse('mouseReleased', x + gx2, y + gy2, buttons=0, button='right')
            await frames(2)
            rows = json.loads(await ev(SHAPE_TICKS))
            check([i[0] for i in rows] == ['Hide Geosphere', 'See through Geosphere', 'Hide all but Geosphere', 'Show every shape'] and rows[3][2] == '1 hidden',
                  'a right-click on the geosphere opens %s' % rows)
            await click('%s[2]' % SHAPE_ROWS)
            await away()
            await settled()
            alone = await seen(VIEW)
            check(await ev(SHAPES_BUTTON + '.textContent') == 'Shapes · 3 hidden' and alone['hash'] not in (first['hash'], without['hash']),
                  'with all but the geosphere left out, the button says %r' % await ev(SHAPES_BUTTON + '.textContent'))
            # Reset view: as it opened, every shape the part draws, solid.
            await click(VIEW + ".querySelector('.scene-home')")
            await away()
            await settled()
            check((await seen(VIEW))['hash'] == first['hash'] and await ev(SHAPES_BUTTON + '.textContent') == 'Shapes',
                  'Reset view does not bring the shapes back: %r' % await ev(SHAPES_BUTTON + '.textContent'))

            # A drag turns it; with shift it is moved, by what the pointer moved.
            await drag(x + gx, y + gy, x + gx - 150, y + gy)
            await away()
            await settled()
            turned = await strip(VIEW)
            check(turned['caption'] == 'From the repository to the well · 3D from the east, 30° up · 0 year · Tc-99', 'dragged 150 pixels left: %r' % turned['caption'])
            await drag(x + gx, y + gy, x + gx, y + gy + 50)
            await away()
            await settled()
            turned = await strip(VIEW)
            check('3D from the east, 50° up' in turned['caption'], 'dragged 50 pixels down: %r' % turned['caption'])
            await click(VIEW + ".querySelector('.scene-home')")
            await away()
            await settled()
            check((await seen(VIEW))['hash'] == first['hash'] and (await strip(VIEW))['caption'] == s['caption'], 'Reset view does not put a turned picture back as it opened')
            # Taken a step away first, so that none of it leaves the picture when it is moved.
            await press(x + gx, y + gy)
            await key('-')
            await away()
            await settled()
            small = await seen(VIEW)
            await drag(x + gx, y + gy, x + gx + 60, y + gy - 24, modifiers=8)
            await away()
            await settled()
            moved = await seen(VIEW)
            by = [moved['box'][0] - small['box'][0], moved['box'][1] - small['box'][1], moved['box'][2] - small['box'][2]]
            check((await strip(VIEW))['caption'] == s['caption'] and small['box'][0] > first['box'][0] and all(abs(a - b) <= 1 for a, b in zip(by, [60, -24, 60])),
                  'shift-dragged 60 right and 24 up, the picture moved %s (left, top, right) from %s' % (by, small['box']))
            await click(VIEW + ".querySelector('.scene-home')")
            await away()
            await settled()
            check((await seen(VIEW))['hash'] == first['hash'], 'Reset view does not put a moved picture back as it opened')

            # The keys, once it has been clicked: each one it acts on is taken, and one it does not is left.
            await press(x + gx, y + gy)
            await ev('window.__keys.length = 0')
            await key('ArrowUp')
            await settled()
            up_ = (await strip(VIEW))['caption']
            for _ in range(4):
                await key('ArrowLeft', pause=0.05)
            await settled()
            left_ = (await strip(VIEW))['caption']
            await key('Home')
            await away()
            await settled()
            home_ = await seen(VIEW)
            await press(x + gx, y + gy)
            await key('+')
            await away()
            await settled()
            plus_ = await seen(VIEW)
            await key('-')
            await away()
            await settled()
            minus_ = await seen(VIEW)
            await key('a')
            keys = [k for k in await ev('window.__keys') if 'scene-canvas' in k['on']]
            check('3D from the south-east, 45° up' in up_ and '3D from the east, 45° up' in left_ and home_['hash'] == first['hash'],
                  'the arrows: up %r, four to the left %r; Home puts it back: %s' % (up_, left_, home_['hash'] == first['hash']))
            check(plus_['box'][0] < first['box'][0] and plus_['box'][2] > first['box'][2] and minus_['hash'] == first['hash'],
                  '+ takes the picture from %s to %s, and - back: %s' % (first['box'], plus_['box'], minus_['hash'] == first['hash']))
            check([k['key'] for k in keys] == ['ArrowUp'] + ['ArrowLeft'] * 4 + ['Home', '+', '-', 'a'] and all(k['taken'] for k in keys[:-1]) and keys[-1]['taken'] is False,
                  'the keys sent to the picture: %s' % [(k['key'], k['taken']) for k in keys])

            # Save, the picture: in dots, the picture on screen at twice the size under its caption. A picture in three
            # dimensions is no drawing, so there is no SVG of it; the run's three are there, with a run on the picture.
            await away()
            await ev("""(() => { window.__made = URL.createObjectURL; window.__press = HTMLAnchorElement.prototype.click; window.__blob = null; window.__name = null;
              URL.createObjectURL = (b) => { window.__blob = b; return window.__made.call(URL, b); };
              HTMLAnchorElement.prototype.click = function () { window.__name = this.download; }; })()""")
            await click(VIEW + ".querySelector('.scene-save')")
            menu = json.loads(await ev(MENU))
            await click(PICK % json.dumps('PNG'))
            await until('!!window.__blob', 8)
            places = [[gx, gy], off_words(spots['Soil']), [3, 3]]
            saved = json.loads(await ev("""(async () => { const b = window.__blob;
              URL.createObjectURL = window.__made; HTMLAnchorElement.prototype.click = window.__press;
              if (!b) return JSON.stringify({ name: window.__name, type: null });
              const bmp = await createImageBitmap(b);
              const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
              const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0);
              return JSON.stringify({ name: window.__name, type: b.type, size: [bmp.width, bmp.height],
                at: %s.map(([x, y]) => [...ctx.getImageData(Math.round(2 * x), Math.round(2 * (y + 20)), 1, 1).data].slice(0, 3)) }); })()""" % json.dumps(places)))
            await away()
            await settled()
            on_screen = await pixels(VIEW, places)
            check(menu and menu['headings'] == ['The picture', 'The run']
                  and menu['items'] == [[k, False, ''] for k in ('PNG', 'JPEG', 'Copy as picture', 'Animation (GIF)', 'For ParaView', 'For Tecplot')],
                  'under a picture in three dimensions with a run on it Save offers %s' % menu)
            check(saved.get('name') == 'From the repository to the well - scene.png' and saved.get('type') == 'image/png'
                  and saved.get('size') == [2 * s['size'][0], 2 * (s['size'][1] + 20)],
                  'Save, PNG writes %s (%s), %s for a picture of %s' % (saved.get('name'), saved.get('type'), saved.get('size'), s['size']))
            check(saved.get('at') and all(close_to(a, b, 1.5) for a, b in zip(saved['at'], on_screen)), 'the picture saved has %s where the one on screen has %s' % (saved.get('at'), on_screen))
            check((await seen(VIEW))['hash'] == first['hash'], 'saving the picture changed the one on screen')

            # A step of the time is new colours on the same picture.
            await ev("window.__canvas = %s.querySelector('.scene-canvas')" % VIEW)
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('End')
            await away()
            later = await seen(VIEW)
            ls = await strip(VIEW)
            check(ls['k'] == ls['max'] and ls['caption'].endswith('· 1e6 year · Tc-99') and later['hash'] != first['hash'] and later['box'] == first['box']
                  and await ev("window.__canvas === %s.querySelector('.scene-canvas')" % VIEW),
                  'at the last time: %r, the picture %s' % (ls['caption'], later['box']))
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('Home')

            # --- the run saved whole ------------------------------------------------------------------------
            # As a moving picture: the picture as it has been turned, at each time play steps through -- of this run's
            # 400 every second, and the last -- at twice its size under its caption. What the screen shows at the first
            # time and at the last, read off it first, is what the first and the last picture have.
            points = ls['max'] + 1
            stride = max(1, -(-points // 240))
            played = list(range(0, points, stride))
            if played[-1] != points - 1:
                played.append(points - 1)
            # Places all over the picture, to tell the picture as it is turned from the one it opens as.
            grid = [[w * i / 11, h * j / 8] for i in range(1, 11) for j in range(1, 8)]
            opened = await pixels(VIEW, grid)
            await press(x + gx, y + gy)
            for _ in range(4):
                await key('ArrowLeft', pause=0.05)
            await away()
            await settled()
            turned = await seen(VIEW)
            ts = await strip(VIEW)
            around = await scan(VIEW)
            places = [middle(around['Geosphere']), middle(around.get('Soil') or around['Geosphere']), [3, 3]] + grid
            at_first = await pixels(VIEW, places)
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('End')
            px, py = places[0]
            await mouse('mouseMoved', x + px, y + py)
            await frames(2)
            said_last = (await strip(VIEW))['readout']
            await away()
            at_last = await pixels(VIEW, places)
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('Home')
            await away()
            await settled()
            check((await seen(VIEW))['hash'] == turned['hash'] and turned['hash'] != first['hash']
                  and ts['caption'] == 'From the repository to the well · 3D from the east, 30° up · 0 year · Tc-99',
                  'turned four steps the picture is %r' % ts['caption'])
            await ev(KEEP % VIEW)
            # A PNG of the picture as it stands now, which the first picture of the moving one is held against below.
            # And the first the pointer does after a picture is saved: the card drew the saved one last, lower by
            # its caption, and what is under the pointer is to be asked of the picture on screen.
            edge_name, edge = under_edge(around)
            await click(VIEW + ".querySelector('.scene-save')")
            await click(PICK % json.dumps('PNG'))
            await until('!!window.__blob', 8)
            await ev('window.__png = window.__blob; window.__blob = null; window.__name = null; window.__said = []')
            if edge:
                await mouse('mouseMoved', x + edge[0], y + edge[1])
                await frames(2)
            under_png = (await strip(VIEW))['readout']
            await away()
            await settled()
            await ev('window.__said = []')
            await click(VIEW + ".querySelector('.scene-save')")
            await click(PICK % json.dumps('Animation (GIF)'))
            held = json.loads(await ev(HELD % VIEW))
            check(await until('!!window.__blob', 180), 'no moving picture was saved: the strip says %r' % await ev(VIEW + ".querySelector('.scene-readout').textContent"))
            moving = json.loads(await ev(MOVING % (json.dumps([0, len(played) - 1]), json.dumps(places)), 180))
            said = await ev('window.__said')
            free = json.loads(await ev(HELD % VIEW))
            after = await strip(VIEW)
            sharp = json.loads(await ev(SHARP, 60))
            if edge:
                await mouse('mouseMoved', x + edge[0], y + edge[1])
                await frames(2)
            under_gif = (await strip(VIEW))['readout']
            await away()
            await settled()
            print('   the first picture against a PNG of the same: of %s dots %s differ by more than 8, 24 and 64 of 255' % (sharp['dots'], sharp['off']))
            check(sharp['off'] is not None and sharp['off'][1] <= SHARP_MOST,
                  'the first picture of the moving one, %s, differs from the PNG of the same picture, %s, by more than 24 of 255 at %s of %s dots'
                  % (sharp['size'], sharp['png'], sharp['off'] and sharp['off'][1], sharp['dots']))
            check(edge is not None and under_png.startswith(edge_name + ':') and under_gif.startswith(edge_name + ':'),
                  'close under the upper edge of %s, at %s, the pointer finds %r once a picture is saved and %r once a moving one is'
                  % (edge_name, edge, under_png, under_gif))
            check(moving['name'] == 'From the repository to the well - scene.gif' and moving['type'] == 'image/gif' and moving['forever']
                  and moving['frames'] == len(played) == 201 and moving['size'] == [2 * s['size'][0], 2 * (s['size'][1] + 20)]
                  and moving['ms'] == [90] * (len(played) - 1) + [1500],
                  'the moving picture is %s (%s): %s pictures of %s, %s; play steps through %d of the run’s %d output times, and the picture is %s on screen'
                  % (moving['name'], moving['type'], moving['frames'], moving['size'], sorted(set(moving['ms'])), len(played), points, s['size']))
            ends = [moving['at']['0'], moving['at'][str(len(played) - 1)]]
            # Off by more than a colour of a list of 255 can be: at a place where a letter or an edge is drawn, which two
            # canvases draw a little differently.
            off = [sum(not close_to(a, b, 6) for a, b in zip(got_, want)) for got_, want in zip(ends, (at_first, at_last))]
            as_opened = sum(not close_to(a, b, 6) for a, b in zip(ends[0][3:], opened))
            changed = sum(not close_to(a, b, 6) for a, b in zip(at_first, at_last))
            print('   the moving picture: of %d places %s are not as on screen at the first time and at the last; %d are not as the picture opened, and %d change over the run'
                  % (len(places), off, as_opened, changed))
            check(max(off) <= 3 and as_opened >= 10 and changed >= 3 and all(close_to(a, b, 6) for got_, want in zip(ends, (at_first, at_last)) for a, b in zip(got_[:3], want[:3])),
                  'of %d places the first and the last picture differ from the screen, turned, at %s; from the picture as it opened the first differs at %d; %d change over the run'
                  % (len(places), off, as_opened, changed))
            check(held == [True, True, [True, True]] and free == [False, False, [False, False]]
                  and said[:1] == ['Saving the run…'] and 'Saving the run: picture %d of %d…' % (len(played), len(played)) in said
                  and after['readout'] == 'Saved as a moving picture: 201 times, from 0 to 1e6 year: every 2nd of the run\'s 400 output times, and the last.',
                  'while it is saved the picture and its strip are %s, and after %s; the strip said %s … and then %r' % (held, free, said[:3], after['readout']))
            check((await seen(VIEW))['hash'] == turned['hash'] and [after['k'], after['caption']] == [ts['k'], ts['caption']],
                  'the run saved, the picture on screen is not as it was: %r' % after['caption'])

            # For ParaView: an archive of the scene as cells, a grid for every output time, with what each shape holds
            # of every nuclide on its cells. Read here by the format's own account: the archive whole, the list of the
            # times, the table of the shapes, and the first grid and the last.
            await ev('window.__blob = null; window.__name = null; window.__said = []')
            await click(VIEW + ".querySelector('.scene-save')")
            await click(PICK % json.dumps('For ParaView'))
            check(await until('!!window.__blob', 180), 'no archive for ParaView was saved: the strip says %r' % await ev(VIEW + ".querySelector('.scene-readout').textContent"))
            got = json.loads(await ev(SAVED, 120))
            told = await ev(VIEW + ".querySelector('.scene-readout').textContent")
            archive = zipfile.ZipFile(io.BytesIO(base64.b64decode(got['data'])))
            names = archive.namelist()
            sets = ET.fromstring(archive.read('scene.pvd')).find('Collection').findall('DataSet')
            times = [float(d.get('timestep')) for d in sets]
            table = list(csv.DictReader(io.StringIO(archive.read('shapes.csv').decode('utf-8'), newline='')))
            page = archive.read('README.txt').decode('utf-8')
            check(got['name'] == 'From the repository to the well - ParaView.zip' and got['type'] == 'application/zip' and archive.testzip() is None
                  and names == ['scene.pvd'] + [d.get('file') for d in sets] + ['shapes.csv', 'README.txt'] and len(sets) == points
                  and names[1] == 'scene_0000.vtu' and names[points] == 'scene_%04d.vtu' % (points - 1)
                  and told == 'Saved for ParaView: %d times, from 0 to 1e6 year, with 5 variables.' % points,
                  'for ParaView: %s (%s) of %d files, %s … %s; %r' % (got['name'], got['type'], len(names), names[:2], names[-2:], told))
            check(times[0] == 0 and times[-1] == 1e6 and all(b > a for a, b in zip(times, times[1:])),
                  'the list of the times runs from %s to %s' % (times[:2], times[-2:]))
            wanted = ['%s [Bq]' % n for n in NUCLIDES + ['All nuclides']]
            grids = [read_vtu(archive.read(sets[k].get('file')).decode('utf-8')) for k in (0, points - 1)]
            by = [grid_shapes(g) for g in grids]
            check(all(list(g)[:6] == ['TimeValue', 'Points', 'connectivity', 'offsets', 'types', 'Shape'] and list(g)[6:] == wanted for g in grids)
                  and [g['TimeValue'] for g in grids] == [[0.0], [1e6]] and grids[0]['Points'] == grids[1]['Points'] and grids[0]['connectivity'] == grids[1]['connectivity'],
                  'a grid holds %s at %s' % ([list(g) for g in grids][0], [g['TimeValue'] for g in grids]))
            # The cells of each shape: each the right way round, and together the shape's own volume, as the table has it.
            sizes = {int(r['shape']): [by[0].get(int(r['shape']), {}).get('volume'), float(r['volume_m3'])] for r in table}
            check(sorted(r['name'] for r in table) == SHAPES and sorted(by[0]) == [1, 2, 3, 4] and all(of['least'] > 0 for of in by[0].values())
                  and all(got_ is not None and abs(got_ - want) <= 1e-5 * want for got_, want in sizes.values())
                  and [r['shows'] for r in table] == [r['name'] for r in table],
                  'the table has %s; the cells of each shape come to [by the cells, by the table] %s, the least of a cell %s'
                  % ([(r['shape'], r['name'], r['form'], r['shows']) for r in table], sizes, {k: of['least'] for k, of in by[0].items()}))
            # The numbers: one a shape, on every cell of it. At the start the repository holds what the model starts it
            # with and nothing else holds anything; at the end the rock holds what the strip said under the pointer.
            number = {r['name']: int(r['shape']) for r in table}
            one = sorted(number) == SHAPES and all(len(of[n]) == 1 for b in by for of in b.values() for n in wanted)
            held_at = [{name: {n: next(iter(b[number[name]][n])) for n in wanted} for name in number} for b in by] if one else [{}, {}]
            strip_says = float(said_last.split(':')[1].split()[0]) if said_last.startswith('Geosphere: ') else None
            check(one and all(abs(held_at[0]['Repository']['%s [Bq]' % n] - START[n]) <= 1e-9 * START[n] for n in NUCLIDES)
                  and abs(held_at[0]['Repository']['All nuclides [Bq]'] - sum(START.values())) <= 1e-9 * sum(START.values())
                  and all(v == 0 for name in number if name != 'Repository' for v in held_at[0][name].values()),
                  'at the start the grid has %s; the model starts the repository with %s' % (held_at[0], START))
            check(one and strip_says and abs(held_at[1]['Geosphere']['Tc-99 [Bq]'] - strip_says) <= 2e-3 * strip_says,
                  'at the end the grid has %s of Tc-99 in the rock; the strip said %r' % (one and held_at[1]['Geosphere']['Tc-99 [Bq]'], said_last))
            check(page.isascii() and 'Open scene.pvd in ParaView and press Apply.' in page and all('  %s ' % n in page for n in wanted)
                  and 'the list of the times: %d times, from 0 to 1e6 year\r\n' % points in page,
                  'the page in the archive says: %r' % page[:400])

            # For Tecplot: the same scene and the same numbers in one text file, a zone a time. Held against the grids.
            await ev('window.__blob = null; window.__name = null; window.__said = []')
            await click(VIEW + ".querySelector('.scene-save')")
            await click(PICK % json.dumps('For Tecplot'))
            check(await until('!!window.__blob', 120), 'no file for Tecplot was saved: the strip says %r' % await ev(VIEW + ".querySelector('.scene-readout').textContent"))
            got = json.loads(await ev(SAVED, 120))
            told = await ev(VIEW + ".querySelector('.scene-readout').textContent")
            await ev(UNKEEP)
            tec = read_tecplot(base64.b64decode(got['data']).decode('utf-8'))
            zones = tec['zones']
            check(got['name'] == 'From the repository to the well - Tecplot.dat' and got['type'] == 'text/plain'
                  and tec['variables'] == ['X [m]', 'Y [m]', 'Z [m]', 'Shape'] + wanted and len(zones) == points
                  and [z['time'] for z in zones] == times and all(z['strand'] == 1 for z in zones) and zones[0]['name'] == '0 year'
                  and all(z['cells'] is zones[0]['cells'] and z['vars'][1] is zones[0]['vars'][1] and z['vars'][4] is zones[0]['vars'][4] for z in zones[1:])
                  and told == 'Saved for Tecplot: %d times, from 0 to 1e6 year, with 5 variables.' % points,
                  'for Tecplot: %s (%s), %s, %d zones from %r; %r' % (got['name'], got['type'], tec['variables'], len(zones), zones[0]['name'], told))
            # Its cells: a brick each, a wedge with two corners said twice, of the volume the grids' cells have.
            z0 = zones[0]
            coords = [c for xyz in zip(*(map(float, z0['vars'][v]) for v in (1, 2, 3))) for c in xyz]
            tvol = {}
            for shape, b in zip(z0['vars'][4], z0['cells']):
                ids = [n - 1 for n in (b if len(set(b)) == 8 else [b[0], b[1], b[2], b[4], b[5], b[6]])]
                tvol[int(shape)] = tvol.get(int(shape), 0.0) + cell_volume(coords, ids)
            check(z0['elements'] == len(grids[0]['types']) and all(abs(tvol.get(k, 0) - of['volume']) <= 1e-6 * of['volume'] for k, of in by[0].items()),
                  'the Tecplot cells come to %s by shape; the grids’ to %s' % (tvol, {k: of['volume'] for k, of in by[0].items()}))
            # Its numbers: seven digits of what the grids have, at the first time and at the last.
            worst = 0.0
            for z, held_ in ((zones[0], held_at[0]), (zones[-1], held_at[1])):
                for v, n in enumerate(wanted, start=5):
                    for shape, word in zip(z['vars'][4], z['vars'][v]):
                        want = held_.get(next(name for name in number if number[name] == int(shape)), {}).get(n)
                        if want is None:
                            worst = float('inf')
                        elif want:
                            worst = max(worst, abs(float(word) - want) / abs(want))
                        elif float(word) != 0:
                            worst = float('inf')
            check(worst <= 5e-7, 'the Tecplot numbers are off the grids’ by up to %.3g of the number' % worst)

            # Put back as it opened, for what follows.
            await press(x + gx, y + gy)
            await key('Home')
            await away()
            await settled()
            check((await seen(VIEW))['hash'] == first['hash'], 'Home, after the run was saved, does not put the picture back as it opened')

            # A narrow window: pointing at a shape still leaves the picture its size.
            await cmd('Emulation.setDeviceMetricsOverride', {'width': 620, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session)
            await asyncio.sleep(0.5)
            await ev(VIEW + ".querySelector('.scene-canvas').scrollIntoView({ block: 'center' })")
            await away()
            await settled()
            narrow = await strip(VIEW)
            nspots = await scan(VIEW, 9)
            px, py = middle(nspots.get('Geosphere') or [[40, 40]])
            await mouse('mouseMoved', narrow['box'][0] + px, narrow['box'][1] + py)
            await frames(2)
            pointed = await strip(VIEW)
            check(pointed['readout'].startswith('Geosphere:') and pointed['box'][2:] == narrow['box'][2:] and pointed['size'] == narrow['size'],
                  'in a narrow window, pointed at (%r) the picture is %s; it was %s' % (pointed['readout'], pointed['box'][2:], narrow['box'][2:]))
            await cmd('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session)
            await asyncio.sleep(0.5)
            await away()

            # A screen of two dots a pixel: the picture has four times the dots, a shape is still found under the
            # pointer, and the picture saved is the one on screen, dot for dot, under its caption.
            await cmd('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 950, 'deviceScaleFactor': 2, 'mobile': False}, session)
            await asyncio.sleep(0.5)
            await ev(VIEW + ".querySelector('.scene-canvas').scrollIntoView({ block: 'center' })")
            await away()
            fine = await strip(VIEW)
            fspots = await scan(VIEW, 9)
            fx, fy = middle(fspots.get('Geosphere') or [[40, 40]])
            await mouse('mouseMoved', fine['box'][0] + fx, fine['box'][1] + fy)
            await frames(2)
            pointed = await strip(VIEW)
            await away()
            await settled()
            fine = await strip(VIEW)
            check(await ev('window.devicePixelRatio') == 2 and fine['size'] == [2 * round(fine['box'][2]), 2 * round(fine['box'][3])]
                  and sorted(fspots) == sorted(spots) and pointed['readout'].startswith('Geosphere:'),
                  'at two dots a pixel the picture has %s dots for %s pixels, under the pointer it has %s, and pointed at it says %r'
                  % (fine['size'], fine['box'][2:], sorted(fspots), pointed['readout']))
            await ev("""(() => { window.__made = URL.createObjectURL; window.__press = HTMLAnchorElement.prototype.click; window.__blob = null;
              URL.createObjectURL = (b) => { window.__blob = b; return window.__made.call(URL, b); };
              HTMLAnchorElement.prototype.click = function () {}; })()""")
            await click(VIEW + ".querySelector('.scene-save')")
            await click("[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.trim() === 'PNG')")
            await until('!!window.__blob', 8)
            # Drawn again, to have the words of the picture on screen and where they are: two canvases need not
            # draw a letter with one weight, so the pictures are held together everywhere but on their words.
            await ev('window.__texts.length = 0')
            await mouse('mouseMoved', fine['box'][0] + fx, fine['box'][1] + fy)
            await frames(2)
            await away()
            await settled()
            words = [t for t in await ev('window.__texts') if 'scene-canvas' in t[3]]
            # Where the picture on screen is see-through the page's ground shows: the saved one has it painted.
            dots = json.loads(await ev("""(async () => { const b = window.__blob;
              URL.createObjectURL = window.__made; HTMLAnchorElement.prototype.click = window.__press;
              if (!b) return JSON.stringify({ size: null });
              const bmp = await createImageBitmap(b);
              const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
              const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0);
              const on = %s.querySelector('.scene-canvas');
              const out = { size: [bmp.width, bmp.height], screen: [on.width, on.height] };
              if (bmp.width !== on.width || bmp.height !== on.height + 40) return JSON.stringify(out);
              const a = ctx.getImageData(0, 40, on.width, on.height).data;
              const d = on.getContext('2d').getImageData(0, 0, on.width, on.height).data;
              const ground = [a[4 * (on.width + 1)], a[4 * (on.width + 1) + 1], a[4 * (on.width + 1) + 2]];
              const worded = new Uint8Array(on.width * on.height);
              for (const [, x, y, , wide, align, tall] of %s) {
                const left = align === 'center' ? x - wide / 2 : align === 'right' || align === 'end' ? x - wide : x;
                const box = [left - 4, y - 1.5 * tall - 4, left + wide + 4, y + 1.5 * tall + 4].map((v) => Math.round(2 * v));
                for (let j = Math.max(0, box[1]); j < Math.min(on.height, box[3]); j++) worded.fill(1, j * on.width + Math.max(0, box[0]), j * on.width + Math.min(on.width, box[2]));
              }
              let far = 0, most = 0, drawn = 0, words = 0;
              for (let i = 0; i < d.length; i += 4) {
                if (worded[i / 4]) { words++; continue; }
                const alpha = d[i + 3] / 255;
                let off = 0;
                let own = 0;
                for (let k = 0; k < 3; k++) {
                  const v = d[i + k] * alpha + ground[k] * (1 - alpha);
                  off = Math.max(off, Math.abs(a[i + k] - v));
                  own = Math.max(own, Math.abs(a[i + k] - ground[k]));
                }
                if (own > 24) drawn++;
                if (off > 24) far++;
                if (off > most) most = off;
              }
              return JSON.stringify({ ...out, far, most: Math.round(most), drawn, words }); })()""" % (VIEW, json.dumps(words))))
            check(dots.get('size') == [fine['size'][0], fine['size'][1] + 40] and dots.get('drawn', 0) > 20000 and dots.get('far', 1e9) <= 60
                  and len(words) >= 4 and dots.get('words', 1e9) < 0.2 * fine['size'][0] * fine['size'][1],
                  'at two dots a pixel the picture saved has %s dots for %s on screen; off its %s words (%s dots) it draws on %s, and %s of them are not as on screen (by up to %s of 255)'
                  % (dots.get('size'), dots.get('screen'), len(words), dots.get('words'), dots.get('drawn'), dots.get('far'), dots.get('most')))
            print('   at two dots a pixel: off its words the picture saved draws on %s dots, of which %s are not as on screen (by up to %s of 255)'
                  % (dots.get('drawn'), dots.get('far'), dots.get('most')))
            await cmd('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session)
            await asyncio.sleep(0.5)
            await away()

            # --- cut across north: the repository in its rock ---------------------------------------------
            await edit_app()
            await to_part()
            await choose(PROP % '"cut_axis"', 'y')
            label = await ev("document.querySelector('#panel-app').textContent.includes('Cut north at')")
            await typed(PROP % '"cut"', '0')
            part = part_of(await model_now())
            check(part.get('cut_axis') == 'y' and part.get('cut') == 0 and label, 'cut across north at 0: stored %s, the row named for it: %s'
                  % ({k: part.get(k) for k in ('cut', 'cut_axis')}, label))
            check(await run_app(), 'the run did not arrive on the cut scene')
            await away()
            await settled()
            s = await strip(VIEW)
            x, y, w, h = s['box']
            check(s['caption'] == 'From the repository to the well · 3D from the south-east, 30° up, cut 0 m north · 0 year · Tc-99', 'cut, the picture is %r' % s['caption'])
            spots = await scan(VIEW)
            check(sorted(spots) == SHAPES, 'under the pointer the cut scene has %s' % sorted(spots))
            if 'Repository' in spots:
                rx, ry = middle(spots['Repository'])
                await mouse('mouseMoved', x + rx, y + ry)
                said = (await strip(VIEW))['readout']
                await away()
                deep = [v * shades[1] for v in rgb(s['held'][4])]
                got = most(await pixels(VIEW, spots['Repository']))[:1]
                check(said.startswith('Repository: ') and said.endswith(' Bq') and float(said.split(':')[1].split()[0]) > 0,
                      'on the repository’s cut face the strip says %r' % said)
                check(got and close_to(got[0], deep), 'the repository’s cut face is %s; the deepest of the ramp, lit from the south, is %s' % (got, [round(v) for v in deep]))
                await ev('window.__texts.length = 0')
                await mouse('mouseMoved', x + rx, y + ry)
                await away()
                named = {t[0]: [t[1], t[2]] for t in await ev('window.__texts') if 'scene-canvas' in t[3] and t[0] in SHAPES}
                check('Geosphere' in named and 'Well' not in named, 'cut, the names painted are %s' % sorted(named))
                for name, (tx, ty) in named.items():
                    await mouse('mouseMoved', x + tx, y + ty)
                    said = (await strip(VIEW))['readout']
                    check(said.startswith(name + ':'), 'cut, the name %s is painted at %s, where the strip says %r' % (name, [round(tx), round(ty)], said))
                await away()

            # Whoever looks at the app moves the cut: the strip's Cut starts as the part cuts the picture, its slider takes
            # the cut through the scene, Seen whole and a level are theirs to choose, and Reset view brings the part's back --
            # which stays as the designer left it. Beside the slider the place on its own, the list saying across what; the
            # slider says both to whoever hears it, and seen whole it stays, idle, the place blank.
            CUT = VIEW + ".querySelector('.holdings-cut')"
            CUT_AT = VIEW + ".querySelector('.scene-cut-at')"

            async def cut_now():
                # And how tall the Cut is on the strip: its list, slider and place together, the Scale list beside it, and their row.
                return json.loads(await ev("""(() => { const v = %s; const box = v.querySelector('.holdings-cut');
                  const at = v.querySelector('.scene-cut-at'); const text = v.querySelector('.scene-cut-text');
                  const tall = (e) => e ? Math.round(e.getBoundingClientRect().height * 10) / 10 : null;
                  return JSON.stringify({ way: box ? box.value : null, ways: box ? [...box.options].map((o) => [o.value, o.textContent]) : [],
                    slider: at && !at.hidden ? Number(at.value) : null, idle: at ? at.disabled : null, said: at ? at.getAttribute('aria-valuetext') : null,
                    text: text && !text.hidden ? text.textContent : null,
                    tall: [tall(box?.parentElement), tall(v.querySelector('.holdings-scale')), tall(box?.closest('.holdings-row'))] }); })()""" % VIEW))

            await settled()
            cut_first = await seen(VIEW)
            got = await cut_now()
            check(got['way'] == 'y' and got['ways'] == [['', 'Seen whole'], ['z', 'Cut at a level'], ['y', 'Cut north'], ['x', 'Cut east']]
                  and got['slider'] is not None and not got['idle'] and got['text'] == '0 m' and got['said'] == '0 m north',
                  'the strip’s cut, as the part cuts it: %s' % got)
            # The Cut is no taller than the strip's lists: the row it is on stands as high as they do.
            check(None not in got['tall'] and got['tall'][0] <= got['tall'][1] and got['tall'][2] == got['tall'][1],
                  'the strip’s Cut, the Scale list and their row are %s px tall' % got['tall'])
            # The slider three quarters of the way north.
            await ev("(() => { const r = %s; r.value = '750'; r.dispatchEvent(new Event('input', { bubbles: true })); })()" % CUT_AT)
            await frames(3)
            await away()
            await settled()
            got = await cut_now()
            moved_cut = await strip(VIEW)
            check(got['slider'] == 750 and (got['text'] or '').endswith(' m') and got['text'] != '0 m' and got['said'] == '%s north' % got['text']
                  and ('cut %s north' % got['text']) in moved_cut['caption'] and (await seen(VIEW))['hash'] != cut_first['hash'],
                  'moved three quarters north, the strip says %s and the picture %r' % (got, moved_cut['caption']))
            # Seen whole; and cut at a level, through the middle of the scene.
            await choose(CUT, '')
            await away()
            await settled()
            got = await cut_now()
            whole = await strip(VIEW)
            check(got['way'] == '' and got['slider'] == 750 and got['idle'] and got['said'] is None and got['text'] == '' and ', cut' not in whole['caption'],
                  'seen whole, the strip says %s and the picture %r' % (got, whole['caption']))
            await choose(CUT, 'z')
            await away()
            await settled()
            got = await cut_now()
            check(got['way'] == 'z' and got['slider'] == 500 and not got['idle'] and (got['text'] or '').endswith(' m') and got['said'] == '%s up' % got['text']
                  and ('cut %s up' % got['text']) in (await strip(VIEW))['caption'], 'cut at a level, the strip says %s' % got)
            # Reset view: the part's cut, the picture as it opened; and the part as the designer left it.
            await click(VIEW + ".querySelector('.scene-home')")
            await away()
            await settled()
            got = await cut_now()
            check(got['way'] == 'y' and got['text'] == '0 m' and got['said'] == '0 m north' and (await seen(VIEW))['hash'] == cut_first['hash']
                  and (await strip(VIEW))['caption'] == s['caption'], 'Reset view does not bring the part’s cut back: %s' % got)
            part = part_of(await model_now())
            check(part.get('cut_axis') == 'y' and part.get('cut') == 0,
                  'moving the cut on the app changed the part: %s' % {k: part.get(k) for k in ('cut', 'cut_axis')})

            # The card's surface taken away under the app: said in the picture's place, nothing saved, and back with it.
            await settled()
            before = await seen(VIEW)
            told = await ev("""(async () => { const card = await import('/kompartment/src/ui/scene3d.js'); const r = card.renderer();
              window.__ext = r.gl.getExtension('WEBGL_lose_context');
              const lost = new Promise((done) => r.canvas.addEventListener('webglcontextlost', () => done(true), { once: true }));
              window.__ext.loseContext();
              return Promise.race([lost, new Promise((done) => setTimeout(() => done(false), 5000))]); })()""")
            check(told, 'the page is not told that the card’s surface is gone')
            await ev('window.__texts.length = 0')
            gx, gy = middle(spots['Geosphere'])
            await mouse('mouseMoved', x + gx, y + gy)
            await away()
            note = ' '.join(t[0] for t in await ev('window.__texts') if 'scene-canvas' in t[3])
            await ev("""(() => { window.__made = URL.createObjectURL; window.__press = HTMLAnchorElement.prototype.click; window.__blob = null;
              URL.createObjectURL = (b) => { window.__blob = b; return window.__made.call(URL, b); };
              HTMLAnchorElement.prototype.click = function () {}; })()""")
            await click(VIEW + ".querySelector('.scene-save')")
            await click("[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.trim() === 'PNG')")
            await asyncio.sleep(0.6)
            nothing = await ev('window.__blob === null')
            check('The graphics card has stopped drawing for a moment.' in note and 'comes back' in note and nothing,
                  'with the card’s surface gone the picture says %r, and a file is made of it: %s' % (note, not nothing))
            # Nor is a moving picture made of the saying: the strip says why. The scene's own files ask nothing of the card.
            await click(VIEW + ".querySelector('.scene-save')")
            await click(PICK % json.dumps('Animation (GIF)'))
            await asyncio.sleep(0.8)
            await away()
            gone = json.loads(await ev("JSON.stringify([window.__blob === null, %s.querySelector('.scene-readout').textContent, %s.classList.contains('is-saving')])" % (VIEW, VIEW)))
            await click(VIEW + ".querySelector('.scene-save')")
            await click(PICK % json.dumps('For Tecplot'))
            made = await until('!!window.__blob', 60)
            kept = await ev("(() => { const b = window.__blob; URL.createObjectURL = window.__made; HTMLAnchorElement.prototype.click = window.__press; return b ? [b.type, b.size > 100000] : null; })()")
            check(gone[0] and gone[1].startswith('The graphics card has stopped drawing for a moment.') and not gone[2] and made and kept == ['text/plain', True],
                  'with the card’s surface gone a moving picture is made: %s, the strip says %r; and a file for Tecplot: %s' % (not gone[0], gone[1], kept))
            told = await ev("""(async () => { const card = await import('/kompartment/src/ui/scene3d.js'); const r = card.renderer();
              const back = new Promise((done) => r.canvas.addEventListener('webglcontextrestored', () => done(true), { once: true }));
              window.__ext.restoreContext();
              return Promise.race([back, new Promise((done) => setTimeout(() => done(false), 5000))]); })()""")
            check(told, 'the page is not told that the card’s surface is back')
            await away()
            await settled()
            check((await seen(VIEW))['hash'] == before['hash'], 'the surface given back, the picture is not as it was')

            # --- in the designer: the page's colours, dark and light --------------------------------------
            await edit_app()
            await click("[...document.querySelectorAll('#panel-app .appd-pages:not(.appd-scenes) .appd-page')].find((b) => b.textContent.trim() === 'Section')")
            await away()
            await settled()
            theme = await ev('document.documentElement.dataset.theme ?? null')
            one = await strip(DRAWN)
            one_seen = await seen(DRAWN)
            clicks = 0
            wanted = 'light' if rgb(one['surface'])[0] < 128 else 'dark'
            while clicks < 3 and await ev('document.documentElement.dataset.theme ?? null') != wanted:
                await click("document.querySelector('#theme')")
                clicks += 1
            await away()
            await settled()
            two = await strip(DRAWN)
            two_seen = await seen(DRAWN)
            check(one['space'] and two['surface'] != one['surface'] and one_seen['ground'] == rgb(one['surface']) and two_seen['ground'] == rgb(two['surface'])
                  and one_seen['n'] > 5000 and two_seen['n'] > 5000,
                  'the page %s then %s: the picture’s ground %s then %s, the page’s %s then %s' % (theme, wanted, one_seen['ground'], two_seen['ground'], one['surface'], two['surface']))
            while clicks % 3:
                await click("document.querySelector('#theme')")
                clicks += 1
            check((await ev('document.documentElement.dataset.theme ?? null')) == theme, 'the page’s theme is not put back')

            # --- the scene's own tab: a fourth view ---------------------------------------------------------
            await click(IN % '.appd-scene-tab[data-scene="Section"]')
            await until('!!%s' % (IN % '.scene-editor'), 5)
            await click(IN % '.scene-views .appd-page[data-view="3d"]')
            await asyncio.sleep(0.5)
            await frames(2)

            async def editor():
                return json.loads(await ev("""JSON.stringify((() => { const q = (s) => document.querySelector('#panel-app ' + s);
                  const all = (s) => [...document.querySelectorAll('#panel-app ' + s)];
                  const r = q('.scene-edit-canvas').getBoundingClientRect();
                  return { view: all('.scene-views .appd-page.is-on').map((b) => b.dataset.view)[0] ?? null,
                    views: all('.scene-views .appd-page').map((b) => b.textContent.trim()),
                    hint: q('.scene-edit-hint')?.textContent ?? null, where: q('.scene-edit-where')?.textContent ?? null,
                    cursor: q('.scene-edit-canvas').style.cursor, box: [r.x, r.y, r.width, r.height],
                    axis: q('.scene-cut-axis') ? [q('.scene-cut-axis').value, [...q('.scene-cut-axis').options].map((o) => o.textContent)] : null,
                    cut: q('.scene-cut') ? [q('.scene-cut').value, q('.scene-cut').placeholder] : null,
                    on: all('.scene-shape-row.is-on').map((b) => b.textContent.trim()),
                    rows: all('.scene-shape-row').map((b) => b.textContent.trim()),
                    focused: document.activeElement === q('.scene-edit-canvas') }; })())"""))

            async def editor_scan(step=8):
                return json.loads(await ev("""JSON.stringify((() => { const c = %s; const r = c.getBoundingClientRect(); const out = {};
                  const where = document.querySelector('#panel-app .scene-edit-where');
                  for (let j = 4; j < r.height - 4; j += %d) for (let i = 4; i < r.width - 4; i += %d) {
                    c.dispatchEvent(new PointerEvent('pointermove', { clientX: r.x + i, clientY: r.y + j, bubbles: true }));
                    const said = where.textContent; (out[said] ??= []).push([i, j]); }
                  return out; })())""" % (CANVAS, step, step)))

            e = await editor()
            check(e['view'] == '3d' and e['views'] == ['Plan', 'From the south', 'From the east', '3D'] and e['cursor'] == 'grab'
                  and (e['hint'] or '').startswith('Drag to turn the scene, shift-drag to move it; the wheel zooms. Click a shape to select it.'),
                  'the scene’s tab in 3D: %s' % {k: e[k] for k in ('view', 'views', 'cursor', 'hint')})
            check(e['axis'] == ['z', ['Cut at level', 'Cut north at', 'Cut east at']] and e['cut'] and e['cut'][0] == '', 'its cut: %s, %s' % (e['axis'], e['cut']))
            ex, ey, ew, eh = e['box']
            corner = [ex + 6, ey + 6]
            found = await editor_scan()
            names = {k: v for k, v in found.items() if not k.startswith('seen ')}
            ground = next((v for k, v in found.items() if k.startswith('seen ')), [])
            check(sorted(names) == ['Geosphere', 'Soil', 'Well'] and 'seen from the south-east, 30° up' in found and len(ground) > 50,
                  'under the pointer the scene’s tab has %s' % sorted(found))
            if 'Geosphere' in names and 'Soil' in names and ground:
                await press(ex + middle(names['Geosphere'])[0], ey + middle(names['Geosphere'])[1])
                one_on = (await editor())['on']
                await press(ex + middle(names['Soil'])[0], ey + middle(names['Soil'])[1], modifiers=8)
                two_on = (await editor())['on']
                await press(*corner)
                none_on = (await editor())['on']
                check(one_on == ['Geosphere'] and sorted(two_on) == ['Geosphere', 'Soil'] and none_on == [],
                      'a click selects %s, shift-click %s, a click on nothing %s' % (one_on, two_on, none_on))
                # A drag turns it, the arrow keys turn it a step, and a double click puts it back.
                gx, gy = middle(names['Geosphere'])
                await drag(ex + gx, ey + gy, ex + gx - 150, ey + gy)
                await mouse('mouseMoved', *corner)
                dragged = (await editor())
                await ev('window.__keys.length = 0')
                await key('ArrowUp')
                await settled()
                await mouse('mouseMoved', corner[0] + 1, corner[1])
                keyed = (await editor())
                keys = [k for k in await ev('window.__keys')]
                check(dragged['where'] == 'seen from the east, 30° up' and dragged['on'] == [] and keyed['where'] == 'seen from the east, 45° up'
                      and [(k['key'], k['taken']) for k in keys] == [('ArrowUp', True)],
                      'dragged 150 pixels left: %r (selected %s); then an arrow up: %r, the key %s' % (dragged['where'], dragged['on'], keyed['where'], keys))
                await press(*corner, clicks=2)
                await settled()
                await mouse('mouseMoved', corner[0] + 1, corner[1])
                check((await editor())['where'] == 'seen from the south-east, 30° up', 'a double click leaves the scene %r' % (await editor())['where'])
                # Cut across north, the repository is there to be clicked.
                await choose(IN % '.scene-cut-axis', 'y')
                await typed(IN % '.scene-cut', '0')
                await frames(3)
                e = await editor()
                found = await editor_scan()
                check(e['axis'] and e['axis'][0] == 'y' and e['cut'][0] == '0' and 'Repository' in found, 'cut north at 0 the scene’s tab has %s (%s, %s)' % (sorted(found), e['axis'], e['cut']))
                if 'Repository' in found:
                    await press(ex + middle(found['Repository'])[0], ey + middle(found['Repository'])[1])
                    check((await editor())['on'] == ['Repository'], 'a click on the repository’s cut face selects %s' % (await editor())['on'])

            # What the test edited is the page's own model and no file: nothing of it is kept past the browser.
            keys = await ev('window.__keys')
            left = [k for k in keys if k['key'] in ('Enter', 'Escape', 'Delete') and not k['taken']]
            check(not left, 'keys the page acted on and did not take: %s' % left)
            errors = await ev('window.__errors')
            check(not errors, 'the page raised: %s' % errors)
            await cmd('Target.closeTarget', {'targetId': target})

        # ---------------------------------------------------------------------------------------------
        async def without_card():
            nonlocal session
            target, session = await open_tab(WATCH + '\n' + NO_WEBGL)
            await load()
            # The model an earlier page of this browser left is offered again: the example as it comes is wanted.
            await ev("[...document.querySelectorAll('#draft-offer button')].find((b) => b.textContent.trim() === 'Discard')?.click()")
            await asyncio.sleep(0.4)
            can = json.loads(await ev("""(async () => { const space = await import('/kompartment/src/ui/scenespace.js');
              return JSON.stringify([space.SpacePicture.can(), space.SpacePicture.drawing(), space.spaceTrouble() === space.NO_SPACE, space.NO_SPACE]); })()"""))
            check(can[:3] == [False, False, True], 'a browser with no WebGL 2: can draw %s, is drawing %s, says so %s' % tuple(can[:3]))
            sentence = can[3]
            await tab('app')
            await to_part()
            DRAWN = IN % '.scene-view'
            VIEW = RUN % '.scene-view'
            await away()
            await frames(3)
            # The flat view with a run on it, to compare what is drawn at the end with.
            check(await run_app(), 'with no WebGL 2 the run did not arrive on the flat scene')
            await edit_app()
            await to_part()
            await away()
            await frames(3)
            flat = await seen(DRAWN)
            await choose(PROP % '"view"', '3d')
            await ev('window.__texts.length = 0')
            check(await run_app(), 'with no WebGL 2 the run did not arrive on the scene')
            s = await strip(VIEW)
            await mouse('mouseMoved', s['box'][0] + 40, s['box'][1] + 40)
            await away()
            note = ' '.join(t[0] for t in await ev('window.__texts') if 'scene-canvas' in t[3])
            s = await strip(VIEW)
            check(s['space'] and sentence in note and s['readout'] == '', 'with no WebGL 2 the part says %r, and its strip %r' % (note, s['readout']))
            await ev("""(() => { window.__made = URL.createObjectURL; window.__press = HTMLAnchorElement.prototype.click; window.__blob = null;
              URL.createObjectURL = (b) => { window.__blob = b; return window.__made.call(URL, b); };
              HTMLAnchorElement.prototype.click = function () {}; })()""")
            await click(VIEW + ".querySelector('.scene-save')")
            menu = json.loads(await ev(MENU))
            await click(PICK % json.dumps('PNG'))
            await asyncio.sleep(0.6)
            nothing = await ev('window.__blob === null')
            check(menu and menu['items'] == [[k, False, ''] for k in ('PNG', 'JPEG', 'Copy as picture', 'Animation (GIF)', 'For ParaView', 'For Tecplot')] and nothing,
                  'with no WebGL 2 Save offers %s and makes a file of the picture: %s' % (menu, not nothing))
            # No moving picture of a picture that cannot be drawn: the strip says so. The scene's own files are made as ever.
            await click(VIEW + ".querySelector('.scene-save')")
            await click(PICK % json.dumps('Animation (GIF)'))
            await asyncio.sleep(0.8)
            await away()
            gone = json.loads(await ev("JSON.stringify([window.__blob === null, %s.querySelector('.scene-readout').textContent, %s.classList.contains('is-saving')])" % (VIEW, VIEW)))
            await click(VIEW + ".querySelector('.scene-save')")
            await click(PICK % json.dumps('For ParaView'))
            made = await until('!!window.__blob', 180)
            kept = await ev("(() => { const b = window.__blob; URL.createObjectURL = window.__made; HTMLAnchorElement.prototype.click = window.__press; return b ? [b.type, b.size > 100000] : null; })()")
            check(gone[0] and gone[1] == sentence and not gone[2] and made and kept == ['application/zip', True],
                  'with no WebGL 2 a moving picture is made: %s, the strip says %r; and an archive for ParaView: %s' % (not gone[0], gone[1], kept))
            # The flat view is there as before.
            await edit_app()
            await to_part()
            await choose(PROP % '"view"', 'front')
            await typed(PROP % '"cut"', '0')
            await away()
            await frames(3)
            again = await seen(DRAWN)
            check(flat['box'] and again['hash'] == flat['hash'] and again['n'] > 2000, 'the flat view again: %s; it was %s' % (again, flat))
            # And the scene's own tab says the same in its hint.
            await click(IN % '.appd-scene-tab[data-scene="Section"]')
            await until('!!%s' % (IN % '.scene-editor'), 5)
            await ev('window.__texts.length = 0')
            await click(IN % '.scene-views .appd-page[data-view="3d"]')
            await asyncio.sleep(0.5)
            await frames(2)
            hint = await ev((IN % '.scene-edit-hint') + '.textContent')
            note = ' '.join(t[0] for t in await ev('window.__texts') if 'scene-edit-canvas' in t[3])
            check(hint == sentence and sentence in note, 'with no WebGL 2 the scene’s tab says %r under the drawing and %r on it' % (hint, note))
            await click(IN % '.scene-views .appd-page[data-view="plan"]')
            await asyncio.sleep(0.4)
            plan = await ev("""(() => { const c = %s; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const seen = new Set();
              for (let i = 0; i < d.length; i += 4 * 97) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return seen.size; })()""" % CANVAS)
            check(plan >= 3, 'the plan of the scene’s tab is drawn in %s colours' % plan)
            errors = await ev('window.__errors')
            check(not errors, 'with no WebGL 2 the page raised: %s' % errors)
            await cmd('Target.closeTarget', {'targetId': target})

        # A check that meets a page it did not expect says so; what was found before it is still said.
        for part in (with_card, without_card):
            try:
                await part()
            except Exception as error:  # noqa: BLE001
                failures.append('%s stopped: %s: %s' % (part.__name__, type(error).__name__, error))

        # The browser's own word on the page: a fault of the card's is logged there and nowhere else.
        pages = [t['url'] for t in (await cmd('Target.getTargets'))['result']['targetInfos'] if t['url'].startswith('chrome://settings')]
        check(not pages, 'a key was left to the browser, which opened %s' % pages)
        faults = [line for line in logged if 'WebGL' in line or 'GL_' in line or line.startswith('console error')]
        expected = [line for line in faults if 'CONTEXT_LOST_WEBGL' in line]
        check(len(faults) == len(expected), 'the browser logged: %s' % [line for line in faults if line not in expected][:6])

        total = passed[0] + len(failures)
        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], total))
        return 1 if failures else 0


def main():
    def stopped(*_):
        raise SystemExit(143)
    signal.signal(signal.SIGTERM, stopped)
    httpd, http_port = start_server()
    profile = tempfile.mkdtemp(prefix='kvot-scenes-3d-')
    proc = None
    try:
        proc, cdp_port = start_chrome(profile)
        return asyncio.run(run(http_port, cdp_port))
    finally:
        if proc:
            proc.terminate()
            try:
                proc.wait(10)
            except subprocess.TimeoutExpired:
                proc.kill()
        httpd.shutdown()
        httpd.server_close()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(main())
