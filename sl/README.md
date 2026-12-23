# SL departure boards

Live departures for SL commuter trains between Solna and Uppsala C, one page
for each direction, for somebody who takes the train between the two.

**Pages:** [`solna.html`](../solna.html), [`uppsala.html`](../uppsala.html) · **On the web:** <https://kvotab.se/solna.html> and <https://kvotab.se/uppsala.html>

## What a board shows

- **The next trains.** The first one large, counted down by the second in its
  last two minutes, and the ones after it a line each: when each goes and when
  it is at the other end, the platform, and whether it is late, cancelled or
  leaves from another platform than planned. *Later trains* lists three more
  at a time.
- **One train.** Press a train for its stops, when it is at each, where it is
  among them, how full it is expected to be and what SL says about it. *Copy
  link*, or *Send this train* on a phone, gives the address of that very train.
- **When to leave.** Told once how long the way to the station is (behind the
  gear), the board says when to leave for each train. *Remind me*, on an opened
  train, comes at that time with a sound and a notification. It follows the
  train when it is late, and says so at once when it is cancelled.
- **Another time.** The direct trains after a time, or there by one, on any day
  of the next two weeks.
- **Another way.** Trips with changes that are there before the next direct
  train, when that is an hour off or more or cancelled: at night, the buses.
- **The line.** Where the trains are right now, by their own positions or, where
  there is none, by SL's forecasts. A late train is ringed red. Press one to
  open it.
- **What is wrong.** SL's notices about the line: what disturbs the trains now in
  a box under the list, the rest behind one line at the bottom.

Every time is Swedish time and is counted down to from the true time, whatever
zone and clock the device has.

## Where it comes from

| Service | What it gives | Asked, while somebody is looking |
|---|---|---|
| SL Transport | the next departures from the board's own station, and from the others on the line, which is how a train without a position is placed | the own station every 10 seconds, each of the others every 30 |
| SL Journey-planner | when a train is at the other end, its stops, the trains after the three that SL Transport lists, other times, other ways | once a minute and when the list changes; the rest when it is asked for |
| SL Deviations | SL's notices about line 40 | every two minutes |
| Trafikverket's train positions, through the Worker below | where the trains are | every 3 seconds |

SL's three services are open and need no key. Trafikverket's does, and has it in
the Worker, never in a page.

A board asks for nothing while its tab is out of sight, while it is scrolled out
of the window, or when nobody has touched the page for a quarter of an hour
(*Keep the screen on* lifts that last rule); it says that it has paused, and why,
and asks at once when it is looked at again. With a reminder set it goes on
asking about its own station, once a minute.

SL refuses a request now and then, and when it has too much to do it may also
answer with an empty list where there are trains. Neither is taken for news: the
last times stand, with when they are from once they are older than half a minute,
and the board asks again after 2 seconds, then 4, 8 and so on up to a minute. That
there are no trains it says only when it knows of none and has been told so five
times in a row. Until one of the line's other stations has answered, a train that
only it lists is missing from the line. So such a station is asked again after 2
seconds too, one station at a time, with longer waits up to the half minute in
which each has its turn.

What a visitor has set (the way to the station, the screen kept on, the last
*Another time*) is kept in their browser and sent nowhere. So is the last answer
from SL, which is shown for as long as the first new one takes: for ten minutes
at the most, the notices for thirty.

## Running it

`solna.html` and `uppsala.html` stay at the top of the repository, so that
their addresses on the site do not change. They load their own files from this
folder and the site's shared ones from `resources/` and `vendors/`. To run them
from a copy of the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/solna.html> or
<http://127.0.0.1:8000/uppsala.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set sl resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

The two pages differ only in what they hand the board: which station it is
about, which of its trains go to the other end, and which stations make up the
line drawn under the list.

| Path | What it is |
|---|---|
| `js/sl-board.js` | the board: decides when to ask and when not to, and hands what comes to the others |
| `js/sl-time.js` | Swedish time from any device, and the true time from one whose clock is wrong |
| `js/sl-data.js` | asks SL's departures and its journey planner, and makes a departure of what either answers |
| `js/sl-plan.js` | what the journey planner has said: when a train is at the other end, later trains, one train again |
| `js/sl-list.js` | the list: its words, and the painting, which writes only what has changed |
| `js/sl-leave.js` | when to leave for a train, the reminder, the screen kept on |
| `js/sl-other.js` | the trains at another time, and the trips with changes |
| `js/sl-trip.js` | one train opened: its stops and where it is among them |
| `js/sl-track.js` | the line and the trains on it: where each is, and the drawing |
| `js/sl-notices.js` | SL's notices about the line, and which of them concern the board |
| `css/sl-board.css` | the style of the page and the list, from the site's theme |
| `css/sl-trip.css`, `css/sl-track.css`, `css/sl-notices.css` | the style of a train opened, of the line and of the notices |
| `workers/sl-vehicles.js` | a Cloudflare Worker that hands the boards Trafikverket's train positions; it keeps the API key, which a static page could not keep secret |
| `workers/wrangler.toml` | deploying the Worker from the command line |

Without the Worker the boards run on the departure forecasts alone.

## Tests

The boards' tests are among the site's tests in `../resources/tests/site/`
(`test-sl-*.js` in Node, `test-chrome-sl-*.py` in a browser); its README,
[resources/tests/site/README.md](../resources/tests/site/README.md), says how
to run them. The browser tests run the pages in a made-up world with a
timetable of its own, and ask nothing of SL.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The departure, trip and notice data are Trafiklab's (CC BY) and the positions
Trafikverket's, and they are credited on the pages. Everything the site uses
from others is listed in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
