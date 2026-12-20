# Premiär

A party game of film trailers, or of music videos, for 1 to 10 players. A
trailer plays on the big screen, and the player on turn puts the film where it
belongs in their line of films, by the year it came out. The first to a full
line wins. With music videos chosen in Settings the lines are of songs, placed
by the year the song came out. The players use their phones as remote
controls, or the mouse and keyboard at the big screen. The phones join by QR
code. They talk to the big screen directly over the Wi-Fi, with no server,
or, where the site has its relay set up
([../cyklar/relay/](../cyklar/relay/README.md)), through it: by a room code
of four letters, from any network, a phone that loses contact finding its
way back by itself.

**Page:** [`premiar.html`](../premiar.html) · **On the web:** <https://kvotab.se/premiar.html>,
or shorter, as a phone is told to type it, <https://kvotab.se/premiar>

## How it is played

Everyone starts with one film. On your turn a trailer plays (its first part,
never its last seconds, where the date often is), and you point at a place in
your line: before, between or after the films there. Then the title and the
year are shown. Right, and the film joins your line; wrong, and it is gone.
The game ends when a line is full (ten films, unless changed) and the round
has been played to its end; the longest line wins.

Tickets (two each at the start, five at most): on your turn one buys another
trailer; a film's year named exactly wins one; and when someone else has
placed a film, one lets you doubt it, by pointing at the place where you think
it belongs. If they were wrong and you right, the film goes into your line.

## How it looks

A game of films is dressed as a cinema: the bar at the top is the sign over
the door, with a row of bulbs that run (faster for a film placed right, and
standing still, red, for one placed wrong); the picture has a house around it,
a pelmet above, a gathered curtain at each side and the edge of the stage
below; a curtain is drawn over the picture until a trailer plays, and parts
for it; the players are ticket stubs, the films in a line are frames of film,
and paper falls over the end of a game in the winners' colours. A game of
music videos has the same house as a stage, in blue velvet and neon, its
songs as cassette labels. The site's light theme is the house with the lights
up, its dark theme with them down. The look follows the choice in Settings at
once, on the phones too.

It is all in `css/premiar.css`, as colours the page's own boxes take in place
of the site's (the site's header and footer keep theirs) and as pictures made
of gradients: no image is fetched. A window no more than 900 px wide or
520 px high gets the picture without the house, which would take room from
it. Someone who
has asked their device for less movement gets bulbs that stand still, a
curtain that does not slide and no paper.

## Where the films and trailers come from

Nothing of a trailer is in this repository, and the page keeps nothing of
one: `js/premiar-deck.js` says where each trailer is, and the browser plays
it from there as the players watch.

- **The films, their years and titles** are from [Wikidata](https://www.wikidata.org/)
  (CC0): films with an article in at least 20 language editions of Wikipedia.
  A film's year is that of its first showing.
- **The trailers** are played from the Internet Archive's collection of film
  trailers (`archive.org/details/movie_trailers`), and, for some 130 mostly
  older films, from [Wikimedia Commons](https://commons.wikimedia.org/),
  whose trailer files are free.

`scripts/build-deck.py` makes the deck: it asks Wikidata for the films, the
Archive for its trailer items and Commons for its files, puts a film and a
trailer together when their titles are the same and the trailer's year is one
of the film's, and writes the list. `python3 premiar/scripts/build-deck.py
--cache <folder> --fetch` makes it anew (an hour or so the first time: the
Archive is asked about some 7,000 items, eight at a time; what is fetched is
kept in the folder for the next time).

A trailer that does not play (taken down, or a kind of file the browser does
not know) is passed over at no cost to anyone.

## Where the songs and music videos come from

Nothing of a music video is in this repository either: `js/premiar-music.js`
holds each video's id on YouTube, and the page plays it in YouTube's own
player (its IFrame Player API), which it asks YouTube for when a game of music
videos shows its first video, and not before.

- **The songs, their performers, years and video ids** are from Wikidata
  (CC0): songs with an article in at least 8 language editions of Wikipedia,
  a date, a performer and a YouTube video. A song's year is the earliest date
  Wikidata has for it. Wikidata lists everybody who has recorded a song; a
  card names those the video names.
- **The videos** are played from YouTube, at its address that sets no cookie
  before a video plays (`youtube-nocookie.com`). YouTube's Terms of Service
  and Google's Privacy Policy apply to its player; the waiting room and Help
  link to both when music videos are chosen, and so do the site's terms and
  privacy pages.

`scripts/build-music.py` makes the list. It asks Wikidata for the songs;
YouTube's oEmbed address for each video's title and channel, taking a video
whose title names the song and a performer, says no year, and is no live,
lyric or sound-only version; Wikidata again for when each performer was born
or formed, leaving out a video of somebody who was not there yet in the song's
year (a later recording, which the year on the card would not fit); and then
YouTube's player itself, in a Chrome it
drives, whether the video plays in a page other than YouTube's and how long it
is. The script's own text says how to start that Chrome: many music videos
refuse a page at a bare address such as `127.0.0.1`, so the asking page is
opened under a host name. For the same reason a game of music videos cannot be
tried out from `http://127.0.0.1`: most videos are refused there, and play
once the page is on a site with a name.

A year on a card is the song's, and a video can be of a later recording of it.
The script tells that only where the performer was not born or formed yet. A
later recording by somebody who was already there, such as Céline Dion's *All
by Myself* of 1996 under Eric Carmen's 1975, it cannot tell: the few found so
far are listed in the script (`LATER`), and one that turns up in a game is
added there. Songs from before 1950 are left out, since what YouTube has for
them is seldom a film of their time.

What YouTube asks of a page that shows its player, and how the page meets it:

- Nothing is laid over the player. The words the page shows over a trailer
  (that it is loading, stopped, or failed) are shown for a music video only
  while the player is out of sight, and the answer and the page's buttons are
  in a strip under the picture, not on it. The house around the stage is
  beside the player, each part in room of its own, and the curtain's two
  halves, which part for a trailer, are not there at all while the player is
  in sight: they are drawn where the player is not shown, and gone at once
  when it is.
- The player is in sight before it is asked to play, there is only one, and it
  is never smaller than 200 by 200.
- The page stops a video after the time set in Settings until the song is
  placed. Help says that this is the game's doing, not YouTube's.
- The player keeps its own controls and its title. YouTube's player shows a
  video's title and channel when it starts, under the pointer and when it is
  paused, with its controls or without them; no setting of the player takes
  that away, and a page may neither cover any part of the player nor play a
  video's sound without its picture. So who sings is no secret in this game,
  and the year is: a video whose title on YouTube says a year is not in the
  list.

A video that YouTube will not play (taken down, or not allowed where the
players are) is passed over at no cost to anyone, as a trailer is.

## Running it

`premiar.html` stays at the top of the repository. It loads its own files from
this folder, the connection and QR code scripts from `../cyklar/js/` (the
drawing game they were written for, whose folder also has the relay), and
the site's shared files from `resources/` and `vendors/`. To run it from a copy of the repository, serve
the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/premiar.html>. Players at the screen can play
at once. Phones need the page on an address they can reach: the code on the
screen leads to the site's address when the page is opened from this computer
only.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set premiar cyklar resources vendors
```

That fetches this folder, the drawing game's folder (for the connection and QR
code scripts, and the program the Safari test builds) and the site's shared
`resources/` and `vendors/`, with the pages at the top of the repository but
not the history (drop `--depth 1` to have it). Serve it as above. The other
pages come along, but each needs its own folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/premiar-game.js` | the rules: the waiting room, the lines, a turn, the tickets, the doubts, the end, and what each phone is told |
| `js/premiar-deck.js` | the films: year, title, Swedish title, where the trailer is. Made by `scripts/build-deck.py` |
| `js/premiar-music.js` | the songs: year, title, performer, the video's id on YouTube. Made by `scripts/build-music.py` |
| `js/premiar.js` | the page, in each of its roles: the big screen (the trailer or music video, and the game) or a phone |
| `css/premiar.css` | the page's looks: a cinema for films and a stage for music, each with the lights up and down, on the big screen and on a phone |
| `index.html` | answers at `kvotab.se/premiar/` and sends whoever opens it on to `premiar.html`, with a room's or a phone's code if the address has one. The short address itself, `kvotab.se/premiar` with no `/` after it, GitHub Pages answers with `premiar.html` as it is; a server that does not do that sends it to this page |
| `scripts/build-deck.py` | makes `js/premiar-deck.js` |
| `scripts/build-music.py` | makes `js/premiar-music.js` |
| `tests/` | the tests |

Where a browser cannot read QR codes itself, the page reads them with jsQR,
served from `../vendors/js/`.

## Tests

```sh
node premiar/tests/test-game.js             # the rules, the films and the songs, under a second
python3 premiar/tests/test-build-music.py   # the rules the list of songs is made by
python3 premiar/tests/test-ui.py            # needs a server and a headless Chrome
```

`test-webkit.py` plays a phone and the big screen in Safari's engine as well.
[tests/README.md](tests/README.md) says what each test checks, and how to
start the server and the headless Chrome that the browser tests drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The game, its rules and its texts are written for this page. The films' and
the songs' data is Wikidata's (CC0). The trailers and the music videos belong
to whoever holds the rights in them; the page plays them from where they are
published and holds no copy.
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
