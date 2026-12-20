# The relay

A small server for the party games ([Ute och cyklar](../README.md) and
[Premiär](../../premiar/README.md)). It passes messages between a game and its
players' phones, so that they need not find each other on a Wi-Fi. A game
opens a room under a code of four letters; a phone comes in by the code,
scanned or typed, in one step; and a phone or a game that loses its connection
finds its way back by itself.

The pages work without it. With no relay named (see *Telling the pages*
below), on a copy of the site served from another address, or with the relay
out of reach, the phones join over the Wi-Fi: two codes, and a WebRTC channel
straight between the devices.

## What it is

A Cloudflare Worker with one Durable Object for each room. The site stays
where it is, on GitHub Pages; only a game's WebSocket connections go to the
Worker.

| File | What it is |
|---|---|
| `room.mjs` | a room's rules: who may come in, what is passed on and to whom, when a room ends. Its head says what goes over a connection |
| `worker.js` | the Worker, and the Durable Object that the rules run in at Cloudflare |
| `wrangler.toml` | the Worker's name, its Durable Object, and the pages that may use it |

The same `room.mjs` runs in the tests' own relay,
[`../tests/relay-local.mjs`](../tests/relay-local.mjs): a Node program that
needs nothing installed.

## What it knows and keeps

A message is passed on and not kept. Of a room the relay keeps its key, by
which the game that opened it is known when it comes back, and when it was
made; both are gone when the room ends, which is when the game closes it or
ten minutes after the game's connection was lost. It has no accounts and
writes no log of its own. Cloudflare, like any host, sees the IP addresses
that connect to it and when.

What passes through is what a game and a phone say to each other: names, drawn
lines, votes, places and years. The relay reads none of it. Only pages at the
addresses in `ORIGINS` (`wrangler.toml`) are let in, a room takes sixteen
phones, and a message is 131,072 characters at most.

## Setting it up

It takes a Cloudflare account (the free plan is enough) and Node, for
`wrangler`, Cloudflare's command line tool:

```sh
cd cyklar/relay
npx wrangler login      # opens a browser, where the account lets wrangler in
npx wrangler deploy     # puts the Worker there, and prints its address
```

The address printed is like
`https://kvot-game-relay.<the account's subdomain>.workers.dev`; the site's
own is <https://kvot-game-relay.kvotab.workers.dev>. Opened in a browser it
says in one line what it is. The relay's own test can be run against it (it
opens rooms, sends a few messages and closes them; from the repository's top
folder):

```sh
RELAY_URL=wss://kvot-game-relay.kvotab.workers.dev RELAY_ORIGIN=https://kvotab.se \
  node cyklar/tests/test-relay.mjs
```

### Telling the pages

The pages know the relay by two lines in
[`../js/cyklar-net.js`](../js/cyklar-net.js):

```js
const RELAY = 'wss://kvot-game-relay.kvotab.workers.dev';
const RELAY_PAGES = ['https://kvotab.se'];
```

The first is the Worker's address, with `wss://` in place of `https://`; left
empty, the pages have no relay and show nothing of a room. The second says
which pages are given the relay: those the Worker takes (`ORIGINS` in
`wrangler.toml`; the relay's test checks that the two agree). A page served
from anywhere else, such as a copy of the site on this computer, would be
turned away by the Worker, so it has no relay and asks nothing of it. After a
change to either line, give `cyklar-net.js` a new `?v=` in `cyklar.html` and
`premiar.html`.

A copy of the site at another address must be named in both `ORIGINS` and
`RELAY_PAGES`, and the Worker deployed again.

## What it costs

Nothing on Cloudflare's free plan, within its allowances for a day (as
Cloudflare gave them in December 2026): 100,000 requests, and 13,000 GB-s of
time for the Durable Objects. A connection is one request, and a message that
comes in is one request at the most (when Cloudflare bills, it counts twenty
as one). A phone says that it is there every five seconds, so six phones for
two hours are about 9,000 messages, and the game's own come on top. A room is
counted for time only while it handles a message: between messages it sleeps
(its WebSockets are the hibernating kind), and the `~p` that each connection
sends every five seconds is answered without waking it. Past a day's allowance
Cloudflare answers with errors until midnight UTC; the games then let the
phones in over the Wi-Fi.

## Trying it on this computer

`wrangler dev` runs the Worker in Cloudflare's own runtime on this computer,
with no account:

```sh
cd cyklar/relay
npx wrangler dev --port 8787 --var "ORIGINS:https://kvotab.se,http://127.0.0.1:*"
RELAY_URL=ws://127.0.0.1:8787 node cyklar/tests/test-relay.mjs    # from the repository's top folder
```

The tests' own relay needs Node alone:

```sh
node cyklar/tests/relay-local.mjs 8972
```

A page is told which relay to use, in place of the one in `cyklar-net.js`, by
`window.__kvotRelay` set before its scripts run (`''` for none): that is how
the browser tests give their pages a relay, or none.
[`../tests/README.md`](../tests/README.md) says what the tests check.
