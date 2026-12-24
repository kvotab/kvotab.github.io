/* A page's sound that is heard nowhere, for the two browsers that stand in Chrome's place here (webkit.py, firefox.py):
   put before the page's own scripts. Its time is the clock's, and its microphone hums. It runs from when the browser would
   let sound start: WHEN stands for isActive (a press just now) or hasBeenActive (one at any time). */
(() => {
  class Nowhere extends EventTarget {
    constructor(o) { super(); this.sampleRate = (o && o.sampleRate) || 48000; this.state = 'suspended'; this.destination = { channelCount: 2 }; this.t0 = performance.now(); this.timers = new Set(); this.waits = []; setTimeout(() => this.resume()); }
    get currentTime() { return (performance.now() - this.t0) / 1000; }
    resume() {
      return new Promise((r) => {
        this.waits.push(r);
        if (this.state === 'closed' || (this.state !== 'running' && !navigator.userActivation.WHEN)) return;
        this.state = 'running';
        for (const w of this.waits.splice(0)) w();
      });
    }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; for (const t of this.timers) clearInterval(t); return Promise.resolve(); }
    createBuffer(numberOfChannels, length, sampleRate) { return new AudioBuffer({ numberOfChannels, length, sampleRate }); }
    createBufferSource() {
      let timer = 0;
      const node = { buffer: null, onended: null, connect() {}, disconnect() {} };
      const end = () => { clearTimeout(timer); if (timer !== null) { timer = null; if (node.onended) node.onended(); } };
      node.start = () => { timer = setTimeout(end, node.buffer.duration * 1000); };
      node.stop = () => { setTimeout(end); };
      return node;
    }
    createMediaStreamSource() { return { connect(to) { if (to.hear) to.hear(); }, disconnect() {} }; }
    createScriptProcessor(length, numberOfChannels) {
      const ctx = this;
      let timer = 0, at = 0;
      return {
        onaudioprocess: null, connect() {}, disconnect() { clearInterval(timer); },
        hear() {
          timer = setInterval(() => {
            const inputBuffer = new AudioBuffer({ numberOfChannels, length, sampleRate: ctx.sampleRate });
            for (let c = 0; c < numberOfChannels; c++) { const d = inputBuffer.getChannelData(c); for (let i = 0; i < length; i++) d[i] = 0.3 * Math.sin((at + i) * 2764.6 / ctx.sampleRate); }
            at += length;
            if (this.onaudioprocess) this.onaudioprocess({ inputBuffer });
          }, length / ctx.sampleRate * 1000);
          ctx.timers.add(timer);
        },
      };
    }
  }
  for (const name of ['AudioContext', 'webkitAudioContext']) if (name in window) Object.defineProperty(window, name, { value: Nowhere, writable: false, configurable: false });
})();
