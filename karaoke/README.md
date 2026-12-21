# Karaoke

A karaoke stage for any music video on YouTube, and for a music file of one's
own. A song is picked by its link (from YouTube or YouTube Music) or by a
search, or its file is opened; the page finds the song's words, shows them in
time with the music, the line to sing filling word by word, and lets the
singer change the words, line by line or all at once, to sing something else.
In a music file the singer's voice can be turned down, or off. The page is in
English and Swedish.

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

**A music file of one's own.** "Open a music file…", or a file dropped on the
page, plays a file that the browser can read (MP3, M4A, FLAC, WAV, Ogg) in
the page itself. The song is named by what the file says of itself in its
tags (ID3v2, the atoms of an MP4, the comments of FLAC and Ogg), or else by
its name without a track's number, and its words are looked up as a video's
are, by that name and the file's own length. In the video's place there is a
low strip with the song's name and the music's own bars, so the words have
the room. A file is told from any other by a number worked out from its
bytes (`karaoke.html#v=file-<sixteen digits>`): the same file opened again
is the same song, with its words as they were left. Everything else is as
for a video.

**The singer of a music file, turned down.** The page has a file's sound in
its own hands, so here it can do what it cannot do to a video. "Turn the
singer down…" tells the singer's voice from the music: a worker fetches a
trained model (Spleeter's, for two stems; 94 MB with the engine that runs
it, fetched once and then kept by the browser), runs it on the song in the
browser, and answers with the voice alone. The song goes nowhere. The page
then plays two tracks in step, the voice as loud as the slider beside the
volume says, and the file less the voice, so that with the slider at its top
the two are the file again, to the sample. The work goes on while the song is
sung, and while another is: about twelve seconds of music are done in each
second on a fast laptop (a song of four minutes in 18 s, in Chrome on an
Apple M1 Max); a phone, which none has been tried on, will take longer. What
comes of it is good, not perfect: a trace of the voice may stay, and the model looks
at the sound under 11 kHz only (above that the voice is given the share it
has between 7 and 11 kHz). Whoever has the same recording without its singer
as a second file, as karaoke shops sell them, can open that instead: the
page finds by how many samples the two are apart, and the slider moves from
the one to the other.

**What is kept**, in the browser and nowhere else: the songs sung (80 at the
most) with their words as found and as changed, the volume, the size of the
words and the language, in the browser's storage; a music file's bytes, the
voice told from it and a second file, in the browser's database (600 MB at
the most: beyond that the songs sung longest ago lose their music, stay in
the list and ask for their file when picked); and the model, in the
browser's cache. A song saved as a file holds its words and the video's
address or the music file's name, never the music. A song kept by this
page's first version (one song, in Swedish) is taken over the first time,
and a file saved by it opens as a song.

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
- **A music file** is the visitor's own. It is read in the browser, kept
  there, and sent nowhere; of it, the lyrics database is asked for the
  song's name and performer.
- **What tells the voice from the music** is
  [Spleeter](https://github.com/deezer/spleeter)'s model for two stems
  (Deezer Research; R. Hennequin, A. Khlif, F. Voituret and M. Moussallam,
  "Spleeter: a fast and efficient music source separation tool with
  pre-trained models", Journal of Open Source Software 5(50), 2154, 2020;
  its code and trained models are under the MIT licence), its two networks
  as the [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) project
  exported them to ONNX, fetched from that export's repository at Hugging
  Face at one commit. They are run by
  [ONNX Runtime Web](https://onnxruntime.ai/) 1.31.1 (Microsoft, MIT) in
  WebAssembly, fetched from its npm package at jsDelivr. The page names each
  of the four files with the SHA-256 it must have, and a file that has
  another is not used. None of them is in this repository, and none is
  fetched before somebody asks for a singer to be turned down. The steps
  around the networks (the sound into its frequencies and back, the voice's
  share in each) are written here, after Spleeter's own.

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
| `js/karaoke-model.js` | What can be worked out without a page: a video's id from a link, a title taken apart into performer and song, the database's answers ranked, LRC read and written, a line's words spread over its time, which line is on at a moment, a song tidied from anything a file or the storage may hold, Wikidata's answers read; and of a music file its id, the title in its name, and its tags. Runs in Node too. |
| `js/karaoke.js` | The page: the two languages' texts, the storage, the requests, YouTube's player, a music file's own player with its tracks and what is kept of it, the foyer, the stage and its clock, the editor, the dialogs. `KA.inspect()` tells the tests what is on. |
| `js/karaoke-split-worker.js` | A worker that tells the singer's voice from the music of a song: it fetches the model and its engine, checks each file against the SHA-256 the page names, and does Spleeter's steps around the two networks. |
| `css/karaoke.css` | The look: a karaoke bar at night, with a neon sign on a brick wall, a mirror ball, a neon frame around the video (or around a music file's strip) and a dark screen for the words. The site's light theme is the bar with the lights up. No image is fetched; less movement where the device asks for it. |
| `karaoke-editor-state-femman.json` | A song saved by the page's first version. The page opens such a file, and a test reads this one. |
| `tests/test-model.js` | Node: the model, on made-up songs and on music files made byte by byte. |
| `tests/test-ui.py` | The page in Chrome, with stand-ins for YouTube's player, for the network and for the work of telling a voice from its music; the music files are tones and noise that the test makes. |
| `tests/test-webkit.py` | A music file in Safari's engine (macOS): the file read, its song on the stage on a phone's screen, and, by name only, the real model run there. |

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
is on a site with a name. A music file plays at any address; telling its
singer from the music needs a page that the browser takes for a safe one
(`https`, or `127.0.0.1` as here), since the files fetched for it are checked
with the browser's own SHA-256.

## Tests

```sh
node karaoke/tests/test-model.js
python3 karaoke/tests/test-ui.py
python3 karaoke/tests/test-webkit.py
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

Three sections are a music file's. The test makes its music itself: a tone
of 440 Hz for a song's music and one of 1320 Hz for its singer (and a third
in the second half of the long song, which tells where in the song the sound
is), written as WAV files in a folder of the test's own, so that what the
page plays can be told apart by the page's own meter, which the test reads.
`files`: a file opened by the button and dropped on the page, named by its
name and by a tag, its words by the file's length, played, paused, moved in,
heard to its end and started over, kept by the browser and found again,
opened again where its music is kept no longer, and the room there is for
music (that of the songs sung longest ago goes first). `singer`: the work of
telling the voice from the music, with a stand-in that answers with the
singer's tone and, by mistake, half of the music's (its fetching and its
progress said, stopped, begun anew without the stopped work's answer, failed
in each way, done while another song is sung), then the slider (the singer
gone at nought, as loud as in the file at its top, 6 dB down half way, the
music whole again at the top, which it is only with the two tracks in step),
what is kept, and a second file in the singer's place, found a hundredth of
a second late to the sample and played that much later (noise that the two
files share is as loud with half of each as in the one alone). `deck`: the
layouts of a music file's song at the nine window sizes, its look in both
themes, the bars at rest when the song is paused, and less movement.

A fourth, `real`, runs by name only (`python3 karaoke/tests/test-ui.py real`),
since it asks the network as the page does: the model and its engine are
fetched from their own hosts, checked and run on a song of noise, a second
song is done from what the browser kept, and a file with other bytes than the
page names, or one that is not there, is not used.

`test-webkit.py` is a music file in Safari's engine, on macOS (it needs
`swiftc`, and the same server; no Chrome): the page in a window off every
screen that does what it is told, as in the drawing game's tests, whose
program it builds. A scripted call counts as a press in that engine, which
has no switch for silence, so the test first shuts the page's way out for
sound; no sound is made. Its section `real`, by name only, runs the real
model there.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set karaoke cyklar resources vendors
```

That fetches this folder, the drawing game's (`cyklar/`, whose tests have the
program that `test-webkit.py` builds) and the site's shared `resources/` and
`vendors/`, with the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## Licence

The page's code is under the site's MIT licence: see [LICENSE](../LICENSE). The
videos are played by YouTube's player, under YouTube's terms; the words are
LRCLIB's contributors' and the songs' owners', and are fetched, not kept here.
Spleeter's model and ONNX Runtime Web are each under the MIT licence, and are
fetched by the visitor's browser from their publishers, not kept here. A
music file is its owner's, and whoever opens one needs the right to.
