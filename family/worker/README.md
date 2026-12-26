# The family link's server

Keeps what a family's devices share, so that one can get it when another has
been switched off. It is a Cloudflare Worker with one Durable Object for each
family. The site stays where it is, on GitHub Pages; only what
[the family link](../README.md) sends goes here.

| File | What it is |
|---|---|
| `family.mjs` | the rules: what is asked and answered, what is kept, all the limits. Its head says what goes over the line |
| `worker.js` | the Worker, which lets the pages in, and the Durable Objects that the rules run in at Cloudflare |
| `wrangler.toml` | the Worker's name, the pages that may use it and where the families are kept |

The same `family.mjs` runs in the tests' own server,
[`../tests/server-local.mjs`](../tests/server-local.mjs), which needs Node alone.

## What it knows and keeps

Of a family it keeps its place (a random text), a digest of what the devices show
to be let in, the day it was last asked for, and the boxes: bytes that the
devices have locked. It has neither the key nor the names of the people or the
games; what it could see is how many boxes a family has, how large they are,
when they change, and how much is taken out of one, which a device says with a
number. Each box is kept as it is now, and from each of the last seven days that
it was changed: as it was in the end, and as it was before the three times that
the most was taken out of it.

A family is deleted when somebody in it asks for it, at once and with all of its
boxes, or when nobody has asked for it in 400 days; one that nobody has put
anything in after two days, since every real one has its first box at once. A
code to type waits for a quarter of an hour, and what waits is the family's
secret, locked with that code.

IP addresses are in its memory while it counts how many families and codes come
from one, and are never stored. (A home with IPv6 has more addresses than can be
counted, so there it is the home's network that counts.) It writes no log, and
`wrangler.toml` turns off the one that Cloudflare otherwise makes of every
request. Cloudflare itself, like any host, sees the IP addresses that connect to
it and when.

`JURISDICTION = "eu"` has the families kept in the European Union
([Cloudflare's description](https://developers.cloudflare.com/durable-objects/reference/data-location/)).
It has to stand there from the first deploy: a family that was made without it
is not found with it.

## The limits

They are at the top of `family.mjs`. A box is 1 MB at the most, a family 80 boxes
and 4 MB with its earlier days; when there is no more room the earliest days go
first. There may be 800 families, so that all of them together stay within what
the free plan keeps (5 GB), 100 new ones in a day and 20 from one address. A
family may ask 4,000 times in a day. Whoever types a code that is none 30 times
has to wait a quarter of an hour.

What is counted by address, and a family's questions, are in memory only.
Cloudflare puts an object away when nobody has asked it anything for some ten
seconds, and then those counts begin anew. They keep somebody who hammers at the
server from getting far; they are no lock. What is a lock is the secret, and a
code of ten letters, of which there are ten million millions and never more than
200 waiting.

Somebody who wants to do harm can still make 100 empty families a day, which are
gone after two, or put something in them and have used up the 800 places in eight
days; and can ask until the day's allowance is used up. Families that are there
lose nothing by it: they share again the next day.

Anybody who opens one of the games can make a family. When there are 800 the page
says that no more can be made right now. Put `families` up if that is too few; on
the free plan 5 GB is all there is, and the games' relay and the proxy for
addresses, in the same account, share it.

## Setting it up

It takes a Cloudflare account (the free plan is enough, and the one that has the
[games' relay](../../cyklar/relay/README.md) will do) and Node, for `wrangler`,
Cloudflare's command line tool:

```sh
cd family/worker
npx wrangler login      # opens a browser, where the account lets wrangler in
npx wrangler deploy     # puts the Worker there, and prints its address
```

The address printed is like
`https://kvot-family.<the account's subdomain>.workers.dev`; the site's own is
<https://kvot-family.kvotab.workers.dev>. Opened in a browser it says in one line
what it is. Whether it does what the pages need, this says, from the repository's
top folder:

```sh
node family/tests/test-server.mjs --at https://kvot-family.kvotab.workers.dev
```

It asks as a page of the site would: a family is made there, used and taken away
again. That the families can be kept in the European Union is tried there for the
first time, since there is no such choice on this computer. Give a new Worker a
minute first: until its objects are in place at Cloudflare no family can be made,
and the test fails from there on.

A change to the files here does nothing until they are deployed again, by the
same command. What is kept stays.

### Telling the pages

The pages know the server by two lines in [`../js/family.js`](../js/family.js):

```js
const SERVER = 'https://kvot-family.kvotab.workers.dev';
const PAGES = ['https://kvotab.se'];
```

The first is the Worker's address, without a slash at the end; where it is empty
the pages show nothing of the family link. The second says which pages are given
it, the same as `ORIGINS` in `wrangler.toml` (the test checks that they agree). A
page served from anywhere else would be turned away by the Worker, so it has none.

A change to them needs a new `?v=` for `family.js` in every page that loads it:

```sh
git grep -l 'family/js/family.js'
```

To put it away for a while, empty `SERVER`: the games go on, each browser by
itself, and share again when it is back. `npx wrangler delete` takes the server
away and everything that is kept there with it. What has been done in the games
is in the browsers all the same.

## What it costs

Nothing on Cloudflare's free plan, within its allowances for a day (as Cloudflare
gave them in December 2026): 100,000 requests, and for the Durable Objects
100,000 more, 13,000 GB-s of time, 5 million rows read and 100,000 rows written.
The account's other Workers use the same allowances.

A change is one request to the Worker and one to the family's object. In a family
with nineteen boxes it reads some twenty rows and writes one; a question that
brings nothing new reads one. A page that somebody plays at sends some twice a
minute for each box, and one that somebody only sits at asks every other minute
whether there is anything new. So four people who play for an hour each are some
500 requests in a game with one box, and two or three times that in one where a
person has several. The objects sleep in between. Past a day's allowance
Cloudflare answers with errors until midnight UTC; the pages then say that there
is no connection and try again later, and nothing is lost.

## Trying it on this computer

From the repository's top folder:

```sh
node family/tests/test-server.mjs                 # in Node, about a second
node family/tests/test-server.mjs --cloudflare    # in Cloudflare's own runtime too, about 5 s
```

The second runs the Worker by `wrangler dev`, which takes no account; run it
before a change is deployed. There is no choice of where things are kept on this
computer, so it runs with `JURISDICTION` empty.
[`../tests/README.md`](../tests/README.md) says what is checked, and how the games
themselves are tried with the Worker, in a browser.
