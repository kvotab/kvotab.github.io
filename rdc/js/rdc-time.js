/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): THE TIME THE CIRCLES SHOW

   The circles are filled to the members' shares at one time: the start, or
   the time the slider under the chain stands at. It runs to the chart's time
   horizon, by powers of ten as a logarithmic time axis does, and can play
   the way there; the chart has a line at the same time. While the pointer is
   over the chart's plot, the slider and the circles are at the time under it
   (rdc-chart.js). The slider is there while a member of the chain has an
   initial inventory. The map of the page's scripts is in rdc.js.
   ========================================================================== */

/* The time, in years; 0 is the start. */
var shownTime = 0;
var TIME_SLIDER = document.getElementById('timeSlider');
var TIME_STEPS_SHOWN = 1000;
var PLAY_SECONDS = 15;

/* The slider's end in years: the chart's time horizon, or the last there was
   while the field holds none. */
var lastHorizon = 1;
function timeEnd() {
    var horizon = readNumber(document.getElementById('timeinput').value);
    if (horizon > 0) lastHorizon = horizon * yearsIn(document.getElementById('timeunit').value);
    return lastHorizon;
}

/* The time at a step of the slider and back: none at 0, and from there to the
   end by equal parts of the time axis's scale, as the chart's points are. */
function timeAtStep(step) {
    if (!(step > 0)) return 0;
    if (XAXISTYPE === 'linear') return timeEnd() * step / TIME_STEPS_SHOWN;
    return timeEnd() * Math.pow(10, -CHART_DECADES * (TIME_STEPS_SHOWN - step) / (TIME_STEPS_SHOWN - 1));
}
function stepAtTime(time) {
    if (!(time > 0)) return 0;
    var part = time / timeEnd();
    var step = XAXISTYPE === 'linear' ? part * TIME_STEPS_SHOWN : TIME_STEPS_SHOWN + Math.log10(part) / CHART_DECADES * (TIME_STEPS_SHOWN - 1);
    return Math.max(1, Math.min(TIME_STEPS_SHOWN, Math.round(step)));
}

/* What the members have at the time shown, in the quantity chosen: {names,
   values, time}. Kept until something it was worked out from is another. */
var nowKept = null;
function valuesNow() {
    var system = systemShown(), unit = document.getElementById('chartunit').value;
    var start = startActivities(system);
    var time = Math.min(shownTime, timeEnd());
    var same = nowKept && nowKept.system === system && nowKept.time === time && start.every(function (v, i) { return v === nowKept.start[i]; });
    if (!same) nowKept = Object.assign({ system: system, time: time, start: start }, decayTo(system, start, time));
    var names = chainMembers();
    return {
        names: names, time: time,
        values: names.map(function (name) {
            var i = system.at.get(name);
            return quantityOf(system.records[i], unit, nowKept.A[i], nowKept.mol[i]);
        }),
    };
}

/** Hold the circles at a time, in years. */
function setShownTime(years) {
    shownTime = years > 0 ? Math.min(years, timeEnd()) : 0;
    updateLevel('IC');
    renderTimeStrip();
    refreshCard();
    placeTimeMark();
}

function renderTimeStrip() {
    var given = inventoryGiven();
    document.getElementById('timeStrip').hidden = !given;
    if (!given) { stopPlaying(); shownTime = 0; return; }
    shownTime = Math.min(shownTime, timeEnd());
    var time = chartTime === null ? shownTime : chartTime;
    var text = time > 0 ? timeText(time) : 'Start';
    TIME_SLIDER.value = stepAtTime(time);
    TIME_SLIDER.setAttribute('aria-valuetext', time > 0 ? text : 'at the start');
    document.getElementById('timeShown').textContent = text;
}

/* The line across the chart at the time shown. */
function placeTimeMark() {
    var mark = document.getElementById('chartTimeMark'), layout = CHARTDIALOG[0]._fullLayout;
    var x = NaN;
    if (chartRun && shownTime > 0 && chartTab === 'chart' && (CHARTDIALOG[0].data || []).length && layout && layout.xaxis && layout.xaxis._length > 0) {
        x = layout.xaxis.d2p(shownTime / yearsIn(chartRun.timeunit));
    }
    mark.hidden = !(x >= 0 && x <= layout.xaxis._length);
    if (mark.hidden) return;
    mark.style.left = (layout.xaxis._offset + x) + 'px';
    mark.style.top = layout.yaxis._offset + 'px';
    mark.style.height = layout.yaxis._length + 'px';
}

// ── Playing ──────────────────────────────────────────────────────────────────
var playFrame = 0;
var playFrom = null;   // {at, step}: when it started, and where

function stopPlaying() {
    if (playFrame) cancelAnimationFrame(playFrame);
    playFrame = 0;
    renderPlay();
}
function renderPlay() {
    var button = document.getElementById('timePlay');
    button.classList.toggle('is-playing', !!playFrame);
    button.setAttribute('aria-label', playFrame ? 'Pause' : 'Play the decay');
    button.title = playFrame ? 'Pause' : 'Play the decay';
}
function startPlaying() {
    placeChanged();
    var step = stepAtTime(shownTime);
    playFrom = { at: null, step: step >= TIME_STEPS_SHOWN ? 0 : step };
    playFrame = requestAnimationFrame(playOn);
    renderPlay();
}
function playOn(now) {
    if (playFrom.at === null) playFrom.at = now;
    var step = playFrom.step + (now - playFrom.at) / 1000 / PLAY_SECONDS * TIME_STEPS_SHOWN;
    playFrame = step < TIME_STEPS_SHOWN ? requestAnimationFrame(playOn) : 0;
    setShownTime(timeAtStep(Math.min(TIME_STEPS_SHOWN, step)));
    if (!playFrame) renderPlay();
}
document.getElementById('timePlay').addEventListener('click', function () { if (playFrame) stopPlaying(); else startPlaying(); });
TIME_SLIDER.addEventListener('input', function () {
    stopPlaying();
    placeChanged();
    setShownTime(timeAtStep(Number(TIME_SLIDER.value)));
});
