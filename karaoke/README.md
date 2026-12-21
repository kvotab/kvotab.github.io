# Karaoke

A karaoke stage for any music video on YouTube. A song is picked by its link
(from YouTube or YouTube Music) or by a search; the page finds the song's
words, shows them under the video in time with it, the line to sing filling
word by word, and lets the singer change the words, line by line or all at
once, to sing something else. The page is in English and Swedish.

**Page:** [`karaoke.html`](../karaoke.html) · **On the web:** <https://kvotab.se/karaoke.html>

## How it works

**A song is picked** in the foyer: a link pasted is a song picked at once, and
anything else typed is searched for. The search asks Wikidata for songs that
have a music video, the best known first, and always offers YouTube's own
search beside what it found (in a new tab: the link of the video wanted is
then pasted here). A page cannot search YouTube itself without a key from
Google that each visitor would have to bring. The songs sung before are listed
under the search, and a song can be given to somebody else as a link
(`karaoke.html#v=<the video's id>`) or as a file.

**The words** are looked up by the video's title: YouTube is asked what the
video is called, the title is taken apart into a performer and a song, and
[LRCLIB](https://lrclib.net/), an open database of song lyrics with times, is
asked for that song. The times say when each line begins; the page spreads a
line's words over its time by their syllables, which is what fills the line. A
line after a silence is counted in with three dots, and a long silence is
shown as a break. Words found without times, or not found at all, are said to
be so, with the ways on: search the database by hand, or write the words and
time them.

**The words against the video's own time.** The database often has a song in
several recordings, the record's and the video's among them, and a video with
a minute of film before the song has every line a minute later than the
record has. Of the database's answers the page therefore takes the one whose
length is the video's. YouTube's player tells a video's length only once the
video plays, which may be after the words were taken (a browser that lets
nothing play before a press, a slow line): the answers are then ranked again,
and where the words are still as the page took them, with nothing chosen,
changed or moved by anybody, those of the recording that is as long as the
video take their place. "Other words…" lists every recording with its length
and the time of its first line, the one of the video's length first and
marked. Where no recording fits, the line under the controls says by how much
the one taken is shorter or longer than the video, and "First line now" puts
it right: pressed at the moment the first line is sung, it moves every line by
as much as that line has to move, and can be undone for a quarter of a
minute. The − and + beside it move the words a tenth of a second at a press,
and go on for as long as they are held.

**Other words** are written under "Change the words": each line has its time
and its text; a line can be written over, moved in time, added or removed;
"New words…" takes a whole text at once (with as many lines as the song has,
each keeps its time); "Time the lines" plays the song while Space is pressed
at the start of each line; and the original words are a press away. A song
with its words can be saved as a file and opened again, and the words alone as
an `.lrc` file, which other karaoke programs read too.

**Without the singer.** A page cannot take the voice out of a YouTube video:
the sound plays inside YouTube's player, where a page cannot reach it, and
YouTube's terms for the player do not allow a page to change it. What the page
can do: turn the music down, and keep for each song a second video, such as an
instrumental or karaoke upload of it, to switch to with "Without". The words
follow either video, with a shift of their own for the second.

**What is kept**, in the browser's own storage and nowhere else: the songs
sung (80 at the most) with their words as found and as changed, the volume,
the size of the words and the language. A song kept by this page's first
version (one song, in Swedish) is taken over the first time, and a file saved
by it opens as a song.

## Where it all comes from

Nothing of a song is in this repository, and the page fetches nothing until a
song is picked or searched for.

- **The videos** are played by YouTube's own player (its IFrame Player API),
  at the address that sets no cookie before a video plays
  (`youtube-nocookie.com`). YouTube's Terms of Service and Google's Privacy
  Policy apply to it; the foyer and Help link to both, and so do the site's
  terms and privacy pages.
- **A video's title and channel** are asked of YouTube's oEmbed address, and
  of the player where that does not answer.
- **The words and their times** are from [LRCLIB](https://lrclib.net/), asked
  as the song is picked. They are kept in the visitor's browser with the song,
  and are not in this repository.
- **The search** asks [Wikidata](https://www.wikidata.org/) (CC0) for entries
  with a YouTube video and a performer whose words match what was typed.

What YouTube asks of a page that shows its player, and how the page meets it:

- Nothing of the page's is laid over the player, and the player is not cut or
  rounded: the neon frame is a shadow around it, the words are on a screen of
  their own under it (or beside it), and the words to change are beside or
  under the show. While a dialog is open the video is paused and the player
  out of sight, and it plays on when the dialog is gone. The save menu opens
  under its button, or above it, clear of the player; where a window leaves it
  no such place it counts as a dialog does, and the stage scrolled under it
  shuts it.
- The player is never smaller than 200 by 200 (in a window too narrow for
  that at 16 to 9 it is the taller), there is one, and it is in sight when it
  is handed a video.
- A video is started by a press on the page. A song named in the address
  waits for one.
- The player keeps its own controls. Its full-screen button is turned off,
  since the words are outside it: the page's own button puts the whole stage
  on the full screen, and Help says that this is the page's doing.
- The sound is YouTube's, untouched: see "Without the singer" above.

## The files

| Path | What it is |
| --- | --- |
| `js/karaoke-model.js` | What can be worked out without a page: a video's id from a link, a title taken apart into performer and song, the database's answers ranked, LRC read and written, a line's words spread over its time, which line is on at a moment, a song tidied from anything a file or the storage may hold, Wikidata's answers read. Runs in Node too. |
| `js/karaoke.js` | The page: the two languages' texts, the storage, the requests, YouTube's player, the foyer, the stage and its clock, the editor, the dialogs. `KA.inspect()` tells the tests what is on. |
| `css/karaoke.css` | The look: a karaoke bar at night, with a neon sign on a brick wall, a mirror ball, a neon frame around the video and a dark screen for the words. The site's light theme is the bar with the lights up. No image is fetched; less movement where the device asks for it. |
| `karaoke-editor-state-femman.json` | A song saved by the page's first version. The page opens such a file, and a test reads this one. |
| `tests/test-model.js` | Node: the model, on made-up songs. |
| `tests/test-ui.py` | The page in Chrome, with stand-ins for YouTube's player and for the network. |

## Running it

`karaoke.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared files from `resources/`. To run it from a copy of the repository, serve
the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/karaoke.html>. Many music videos refuse to play
in a page at a bare address such as `127.0.0.1` (the page then says that the
video's owner does not let it play outside YouTube); they play once the page
is on a site with a name.

## Tests

```sh
node karaoke/tests/test-model.js
python3 karaoke/tests/test-ui.py
```

`test-model.js` needs Node only. `test-ui.py` needs the `websockets` package, a
server on the repository's top folder and a headless Chrome started with
`--mute-audio`; its own text says how to start both, and on which ports.
Nothing outside is asked for by either: the browser test hands the page a
stand-in for YouTube's player, whose clock the test sets, and one for the
network, with a handful of songs made up for it. Its sections: the foyer, the
words in time, words found or not, the words against the video's own time
(which recording is taken, with a length told late; "First line now"), the
words changed, a version without the singer, YouTube's rules (nothing over
the player at nine window sizes and in
every state, measured and probed, and at each size a box laid over the player
by the test itself, to see that the search finds one), the layouts from a small
phone to a television, the two languages, the look (every text against its
ground, less movement), and what is kept.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set karaoke resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## Licence

The page's code is under the site's MIT licence: see [LICENSE](../LICENSE). The
videos are played by YouTube's player, under YouTube's terms; the words are
LRCLIB's contributors' and the songs' owners', and are fetched, not kept here.
