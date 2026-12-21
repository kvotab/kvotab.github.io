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

**Which answer is the song.** The database answers a question with songs
that are only something like what was asked for, and the page takes words
unasked only where an answer is the song. Where the performer is known (a
video's title or channel, a music file's tags, a file named "Performer -
Song"), the answer's name and its performer both have to be like what is
wanted; one name in another counts by whole words ("Rain" is not in
"Train"). Where nothing says who the performer is, an answer has to name
three quarters or more of what the song is called, its performer and its
name together, with half or more of its own name there; or its performer
and its name both have to be there whole and be half of it or more, as in a
video called by more words than the song's. A music file that names no
performer is, besides, taken for a song of its name only where the
database's recording is as long as the file, within ten seconds: a file
called after nothing at all, or by a word that some song has in its name,
gets no words rather than another song's. "Search for the words" lists what
the database answered all the same, for somebody to choose from.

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

**Two models.** The dialog has two to choose between, and the page remembers
which. Spleeter's is the one above, small and quick, and the one chosen
until somebody chooses otherwise. Demucs's (the model htdemucs; 203 MB with
the engine that runs it) leaves less of the voice in the music and takes
less of the music with it: on a made-up song with the Mac's speech voice for
a singer, the voice it tells is about 13 dB above what is left of the music
in it, against Spleeter's 10 dB, and a twentieth of the voice stays in the
music, against an eighth. It runs on the graphics processor (WebGPU) where
the browser has one for a page: nine seconds of music in each second there
(a song of four minutes in 26 s, in Chrome on an Apple M1 Max). Where there
is none it runs in WebAssembly, and far slower: 0.6 s of music in each
second on the same machine, a song of four minutes in about seven, which
the dialog says while it works, with Spleeter as the way out. A graphics
processor that fails at the model or at the first piece of a song, or that
has not answered in a minute and a half, is given up for WebAssembly. A song
done with the one model can be done again with the other, and keeps the
voice it has until the new one is told. Of Demucs's trained model its author
writes that its licence is not clear (see below): it is no part of this
repository, it is fetched only for a visitor who chooses it, and the dialog
and Help say what its author says.

**The music, saved.** What a model has left of a song, the file less the
voice, can be saved as a file of its own: by "Save the music without the
singer" in the singer's dialog, or by "Save…" under "Change the words". It
is a WAV file of two channels, 16 bits a sample at 44.1 kHz (about 10 MB a
minute), written by the page itself (`KA_MODEL.wav`) and always with the
singer at nought, wherever the slider stands. It is called "Performer - Song
(instrumental).wav": a name that the page reads back as that song when the
file is opened here, so that its words are found again. Opened by itself it
is the song with nobody singing; opened as the second file of the song it
was made from, it gives that song its slider back with nothing fetched or
worked out. A second file opened in the singer's place is a file already,
and of such a song the page offers to save no music; nor of a video, whose
sound is not the page's. The file is as much memory again as the song
(writing a song of four minutes takes a fifth of a second in Chrome on an
Apple M1 Max, one of twenty minutes nine tenths): where a device has not got
it, the page says so where the file was asked for.

**What is kept**, in the browser and nowhere else: the songs sung (80 at the
most) with their words as found and as changed, the volume, the size of the
words, the language and the model chosen for the singer, in the browser's
storage; a music file's bytes, the
voice told from it and a second file, in the browser's database (600 MB at
the most: beyond that the songs sung longest ago lose their music, stay in
the list and ask for their file when picked); and the models fetched, in the
browser's cache. A song saved as a file holds its words and the video's
address or the music file's name, never the music (the music without its
singer is saved as a file of its own, as above). A song kept by this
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
- **The other model for that**, for whoever chooses it, is
  [Demucs](https://github.com/adefossez/demucs)'s htdemucs (Meta; S. Rouard,
  F. Massa and A. Défossez, "Hybrid Transformers for Music Source
  Separation", ICASSP 2023), as exported to ONNX with the sound's
  frequencies left to the page
  ([Ghilda/htdemucs-onnx](https://huggingface.co/Ghilda/htdemucs-onnx) at
  Hugging Face, at one commit), run by ONNX Runtime Web 1.31.1's build for
  WebGPU, which runs in WebAssembly as well. Three files, 203 MB, each named
  with the SHA-256 it must have, as the others are; none is fetched before
  somebody chooses Demucs and asks for a singer to be turned down. Demucs's
  code is under the MIT licence. Of the trained model its author writes, in
  the project's README: "The license of the weights is not clear: MusDB
  contains some data that were only usable for research purpose." The
  export's page marks it MIT. So it is not what the page uses unless told
  to, and the dialog says what its author says. The steps around the model
  (the song made as loud as the model expects, cut into pieces of 7.8 s that
  overlap by a quarter, each piece's frequencies, the model's two answers
  added and the pieces joined, the middle of each counting for most) are
  written here, after Demucs's own.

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
| `js/karaoke-model.js` | What can be worked out without a page: a video's id from a link, a title taken apart into performer and song, the database's answers ranked, LRC read and written, a line's words spread over its time, which line is on at a moment, a song tidied from anything a file or the storage may hold, Wikidata's answers read; of a music file its id, the title in its name, and its tags; and sound written as a WAV file, with what to call it. Runs in Node too. |
| `js/karaoke.js` | The page: the two languages' texts, the storage, the requests, YouTube's player, a music file's own player with its tracks and what is kept of it, the foyer, the stage and its clock, the editor, the dialogs. `KA.inspect()` tells the tests what is on. |
| `js/karaoke-split-worker.js` | A worker that tells the singer's voice from the music of a song: it fetches the model asked for and its engine, checks each file against the SHA-256 the page names, and does Spleeter's steps around its two networks, or Demucs's around its one. |
| `css/karaoke.css` | The look: a karaoke bar at night, with a neon sign on a brick wall, a mirror ball, a neon frame around the video (or around a music file's strip) and a dark screen for the words. The site's light theme is the bar with the lights up. No image is fetched; less movement where the device asks for it. |
| `karaoke-editor-state-femman.json` | A song saved by the page's first version. The page opens such a file, and a test reads this one. |
| `tests/test-model.js` | Node: the model, on made-up songs and on music files made byte by byte. |
| `tests/test-ui.py` | The page in Chrome, with stand-ins for YouTube's player, for the network and for the work of telling a voice from its music; the music files are tones and noise that the test makes. |
| `tests/test-webkit.py` | A music file in Safari's engine (macOS): the file read, its song on the stage on a phone's screen, and, by name only, the two real models run there. |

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
words in time, words found or not (a video called by the song's name alone
among them), the words against the video's own time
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
name and by a tag, its words by the file's length, a file that names no
performer (called by a word of one song and a word of another, called after
a song but of no recording's length, or after one whose recording has no
known length: no words unasked, and the song's found by hand; called after a
song and as long as its recording: that song's words), played, paused, moved in,
heard to its end and started over, kept by the browser and found again,
opened again where its music is kept no longer, and the room there is for
music (that of the songs sung longest ago goes first). `singer`: the work of
telling the voice from the music, with a stand-in that answers with the
singer's tone and, by mistake, half of the music's (its fetching and its
progress said, stopped, begun anew without the stopped work's answer, failed
in each way, done while another song is sung), the two models (Demucs
chosen and remembered, the work handed to it, what the dialog says where
there is no graphics processor, a song done again with the other model,
stopped and failed with the voice it had kept), then the slider (the singer
gone at nought, as loud as in the file at its top, 6 dB down half way, the
music whole again at the top, which it is only with the two tracks in step),
what is kept, and a second file in the singer's place, found a hundredth of
a second late to the sample and played that much later (noise that the two
files share is as loud with half of each as in the one alone); and the music
without the singer saved, by the dialog and by the menu (the same file
wherever the slider stands), read by Python's own WAV reader (as long as the
song to the sample; the noise that went into the song's file, to the sample,
and nothing of the singer's tone), written to the disk as the browser saves
a file, and opened in the page again: by itself, where it is a song of its
own that is found by the name it was given, and as the second file of the
song it was made from, begun at the same sample; and a write that fails for
want of memory, said where the file was asked for. `deck`: the layouts of a
music file's song at the nine window sizes, the singer's dialog with its two
models there and its three buttons when the voice is told, the save menu
with its three choices, the look in both themes, the bars at rest when the
song is paused, and less movement.

A fourth, `real`, runs by name only (`python3 karaoke/tests/test-ui.py real`),
since it asks the network as the page does: Spleeter's model and its engine
are fetched from their own hosts, checked and run on a song of noise, and a
second song is done from what the browser kept; that song is then done again
with Demucs, fetched and checked likewise, on the graphics processor where
the test's Chrome has one for a page and then in WebAssembly alone (a Chrome
started with `--disable-gpu`, as the test's own text has it, has none, and
runs Demucs in WebAssembly only: the section says which it saw); and for
each model a file with other bytes than the page names, or one that is not
there, is not used. On macOS the section also makes a song whose singer is
known to the sample, the system's speech (written to a file by `say`, never
spoken aloud) over a band of the test's own making, and measures what each
model answers with against that voice: Spleeter's must be 6 dB above what is
wrong in it, Demucs's 9 dB and 2 dB above Spleeter's, each as loud as the
voice was (no less than 0.8 of it in Spleeter's answer and 0.85 in Demucs's,
no more than 1.1), and Demucs's the same in WebAssembly as on the graphics
processor. Demucs must have done the song in pieces that share a quarter
with each other, and must give the same voice, its sides changed over, for
the same song with its two sides changed over (the one 30 dB or more above
what the two differ by). The worker is also given a graphics processor that
answers by name and fails when the model is put on it, and must then do the
song in WebAssembly, with the same voice for an answer.

`test-webkit.py` is a music file in Safari's engine, on macOS (it needs
`swiftc`, and the same server; no Chrome): the page in a window off every
screen that does what it is told, as in the drawing game's tests, whose
program it builds. A scripted call counts as a press in that engine, which
has no switch for silence, so the test first shuts the page's way out for
sound; no sound is made. Its section `real`, by name only, runs the two real
models there (Demucs on the graphics processor, on the Mac it was tried on).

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
fetched by the visitor's browser from their publishers, not kept here.
Demucs's code is under the MIT licence too; the licence of its trained model
is, in its author's words, not clear, and that model is fetched by the
browser of a visitor who chooses it, from its publisher, and is not kept
here either. A
music file is its owner's, and whoever opens one needs the right to.
