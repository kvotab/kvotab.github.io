# The proxy for addresses

A small server that asks OpenStreetMap for the street addresses that visitors
look up in [Swedish Coordinate Conversions](../README.md). The page can ask by
itself, and does where it has no proxy. What it cannot do is take turns: the
server that it asks, the OpenStreetMap Foundation's Nominatim, allows a site
[one question a second at most](https://operations.osmfoundation.org/policies/nominatim/),
by all of its visitors together, and a browser knows of its own questions only.
The same policy wants a proxy that keeps the answers, "if at all possible".

## What it is

A Cloudflare Worker with one Durable Object, which every question goes through.
The site stays where it is, on GitHub Pages; only the search for addresses goes
to the Worker.

| File | What it is |
|---|---|
| `addresses.mjs` | the rules: who waits for whom, what is kept, and when nothing is asked |
| `worker.js` | the Worker, which lets the page in, and the Durable Object that the rules run in at Cloudflare |
| `wrangler.toml` | the Worker's name, the pages that may use it, the server that it asks, and how it says there whose it is |

What it does with a question:

- **One at a time.** The next is sent 1.1 seconds after the last was answered.
  Six can be waiting or on their way; a seventh is refused at once, since the
  page waits no more than twelve seconds.
- **Nothing twice.** An answer is kept for 30 days, and that nothing was found
  for one day. Whoever asks the same is given it at once.
- **Quiet when it is told to be.** When Nominatim refuses (HTTP 403, 429, 503 or
  509), nothing is asked for as long as it says, or for an hour if it does not
  say. What is kept is still given.
- **A limit.** 1,000 questions to Nominatim in a day (UTC), and 60 in ten
  minutes for one visitor. The policy does not want addresses looked up in bulk
  and forbids doing it systematically, and a program could do either in the
  site's name: it can say that it is the page, and the proxy cannot tell.

These numbers are at the top of `addresses.mjs`. When the proxy cannot answer,
the page says that the search for addresses does not answer right now. It does
not turn to Nominatim itself then: that would be a way around the limit.

## What it knows and keeps

It keeps OpenStreetMap's answers. What was typed is not stored, only a digest
of it (SHA-256), by which the answer is found again; nor is who asked. A
visitor's IP address is in its memory while their questions are counted, and is
never stored. It writes no log, and `wrangler.toml` turns off the one that
Cloudflare otherwise makes of every request. Nominatim is sent the question and
whose proxy it is, and nothing about the visitor: what a Worker asks of others
can carry the visitor's IP address in a header of Cloudflare's
([`CF-Connecting-IP`](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip-in-worker-subrequests)),
so the Worker puts the address there that Cloudflare has for Workers.
Cloudflare itself, like any host, sees the IP addresses that connect to it and
when.

## Setting it up

It takes a Cloudflare account (the free plan is enough, and the one that has the
[games' relay](../../cyklar/relay/README.md) will do) and Node, for `wrangler`,
Cloudflare's command line tool:

```sh
cd proj/proxy
npx wrangler login      # opens a browser, where the account lets wrangler in
npx wrangler deploy     # puts the Worker there, and prints its address
```

The address printed is like
`https://kvot-address-search.<the account's subdomain>.workers.dev`. Opened in a
browser it says in one line what it is. Then ask it for an address, as the page
would:

```sh
curl -iG -H 'Origin: https://kvotab.se' -d countrycodes=se \
  --data-urlencode 'q=Stortorget 1, Malmö' https://kvot-address-search.kvotab.workers.dev/search
```

- `200` and a list: it works, and the page can be told.
- `503`, *Nominatim has refused*: the question got there, and was turned away.
  Workers share their IP addresses with others who use Cloudflare, so this can
  be for what somebody else did. Try again after the time it gives. If it goes
  on, the page is better off asking by itself: do not tell it of the proxy.

A change to the files here does nothing until they are deployed again, by the
same command. What the proxy has kept stays.

### Telling the page

The page knows the proxy by two lines in
[`../js/proj-places.js`](../js/proj-places.js):

```js
var ADDRESS_PROXY = 'https://kvot-address-search.kvotab.workers.dev/search';
var ADDRESS_PROXY_FOR = 'https://kvotab.se';
```

The first is the Worker's address with `/search` after it; left empty, the page
asks Nominatim itself. The second is the site whose page is given the proxy,
the same as `ORIGINS` in `wrangler.toml` (the test checks that they agree). A
copy of the page at another address, such as one on this computer, would be
turned away by the Worker, so it asks Nominatim itself.

A change to them needs a new `?v=` for `proj-places.js` in
[`proj.html`](../../proj.html). And three texts say that an address goes by way
of the proxy, which must no longer say so if it is taken away: *What is sent* in
[`../js/proj-info.js`](../js/proj-info.js) (with a new `?v=` too), *What is
sent* at the foot of `proj.html`, and [`privacy.html`](../../privacy.html).

### Asking another server

The policy asks that a site can change to another server at any time, without a
change to its pages. Set `NOMINATIM` in `wrangler.toml` to a Nominatim server of
your own, or to a paid service that answers as Nominatim does, and run
`npx wrangler deploy` again. `npx wrangler delete` takes the proxy away; empty
`ADDRESS_PROXY` first.

## What it costs

Nothing on Cloudflare's free plan, within its allowances for a day (as
Cloudflare gave them in December 2026): 100,000 requests, and for the Durable
Objects 100,000 more, 13,000 GB-s of time and 100,000 rows written. The
account's other Workers, such as the games' relay, use the same allowances. An
address looked up is one request to the Worker and one to its object, and about
five rows. The object is counted for time only while it waits for its turn or
for an answer: at its own limit of 1,000 new addresses in a day, about 200 GB-s.
Past a day's allowance Cloudflare answers with errors until midnight UTC.

## Trying it on this computer

From the repository's top folder:

```sh
node proj/tests/test-proxy.mjs                 # in Node, about 5 s
node proj/tests/test-proxy.mjs --cloudflare    # in Cloudflare's own runtime, about 20 s
```

The second runs the Worker by `wrangler dev`, which takes no account; run it
before a change is deployed. In both a server of the test's own answers in
Nominatim's place. [`../tests/README.md`](../tests/README.md) says what is
checked.
