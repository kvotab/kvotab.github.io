# Karaoke

A karaoke stage for any music video on YouTube, and for a music file of one's
own. A song is picked by its link (from YouTube or YouTube Music) or by a
search, or its file is opened; the page finds the song's words, shows them in
time with the music, the line to sing filling word by word, and lets the
singer change the words, line by line or all at once, to sing something else.
A song can be slowed down and some of its lines repeated. In a music file the
singer's voice can be turned down, or off, and the song moved to another key.
When several want to sing, a list says who sings what, one after the other,
and the guests can put songs on it from their own phones.
The page is in English and Swedish.

**Page:** [`karaoke.html`](../karaoke.html) · **On the web:** <https://kvotab.se/karaoke.html>

## How it works

**A song is picked** in the foyer: a link pasted is a song picked at once, and
anything else typed is searched for. The search asks Wikidata for songs that
have a music video, the best known first, and always offers YouTube's own
search beside what it found (in a new tab: the link of the video wanted is
then pasted here). A page cannot search YouTube itself without a key from
Google that each visitor would have to bring. The songs sung before are listed
under the search, and while something is being typed, those that it is in;
from six songs on they can be ordered by name or by performer. A link pasted
with the keyboard in no field, or dropped on the page from another window, is
picked as if it had been pasted in the field; while somebody sings the page
asks first.

**The words** are looked up by the video's title: YouTube is asked what the
video is called, the title is taken apart into a performer and a song, and
[LRCLIB](https://lrclib.net/), an open database of song lyrics with times, is
asked for that song. The times say when each line begins, and for many songs
when each word does. A line after a silence is counted in with three dots.
Words found without times are shown whole and roll by with the song, until
somebody scrolls them; that nothing says when they are sung, or that no words
were found at all, is said with the ways on: search the database by hand, or
write the words and time them.

**A time for each word.** Of some recordings the database has the words in a
format of its own as well, a small YAML file (its "lyricsfile") with a time
for each word: of 42 in a hundred of the 479 recordings looked at for this
page, and for 16 of 24 well-known songs. The page reads as much of YAML as
such a file has in it. Each word then fills from its own time to the next
one's, or for as long as its syllables take where the next one is further
off. Of recordings that fit a song alike, the one with such times is taken,
"Other words…" says which have them, and so does the line under the controls.
Where there are none a line's words share its time by their syllables. A song
in the list that says nothing of it is asked about once, by the number that
its words have in the database; words that somebody has changed or moved are
left as they are.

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
the database answered all the same, for somebody to choose from. A song goes
by the name that the database has, or the file's tags, without a bracket that
only says the name again. On records of songs from films a track is called by
the song and the film, as in "Mamma Mia (Mamma Mia)" or "Grease (From
"Grease")"; a bracket that says more, such as "(Live)", stays.

**The words against the video's own time.** The database often has a song in
several recordings, the record's and the video's among them, and a video with
a minute of film before the song has every line a minute later than the record
has. Of the database's answers the page therefore takes the one whose length
is the video's. YouTube's player tells a video's length only some time after
it was handed the video, which may be after the words were taken (on a slow
line): the answers are then ranked again, and where the words are still as the
page took them, with nothing chosen, changed or moved by anybody, those of the
recording that is as long as the video take their place. "Other words…" lists
every recording with its length and the time of its first line, the one of the
video's length first and marked. Where no recording fits, the line under the
controls says by how much the one taken is shorter or longer than the video,
and "First line now" puts it right: pressed at the moment the first line is
sung, it moves every line by as much as that line has to move, and can be
undone for a quarter of a minute. The − and + beside it move the words a tenth
of a second at a press, and go on for as long as they are held.

**Getting about in a song.** Where a song begins with nine seconds of music or
more, the words' screen says what is to be sung and whose song it is, and as
long a silence in the middle of it is shown as a break. Either is counted
down, and "Skip to the singing", or the key S, goes to three seconds before
the next line. A press on a line goes to it, and the arrows up and down to the
line before or after. Under the bar that moves in the song a thinner one shows
where there is singing, and the bar pointed at, or dragged, says what is sung
there. "Repeat from here", or the key R, pressed at one line and again at
another, plays the lines from the one to the other over and over, for whoever
is practising; a line that the song ends before is not among them. While a song
plays the browser is asked to leave the screen lit
(the Screen Wake Lock API, where there is one).

**The player's time and the page's.** YouTube's player tells its time a few
times a second, and between the tellings the page counts on by itself, so
that a line fills evenly. What the player is asked to do it does a moment
later, and until then it goes on telling the time it had: for ten to thirty
milliseconds while it plays, for a tenth of a second and up to more than one
while it is paused. Then it stands at the new place and loads, for up to a
second and a half, before it plays on; and handed another video to lay ready,
it tells for a tenth of a second of the one before. Until it has answered (for
two and a half seconds at the most) the page therefore takes the song to be
where the player was asked to be, it counts nothing while the video loads, and
it takes no other video's length for a song's. So a line gone to is the only
one drawn from the press on, the last line of those repeated is followed by
the first and by nothing between them, the bar stays where it is let go, and
three presses on → are fifteen seconds.

**Tempo and key.** Of a video, YouTube's player sets the tempo, and the page
asks it for the one chosen: from half the song's own to one and a half times
that, in steps of five per cent. A tempo chosen in the player's own menu is
followed. It has no setting for the key. Of a music file the page sets both,
the key by as much as six semitones up or down. The sound then goes through an
audio worklet written here (`js/karaoke-shift.js`): for another tempo the file
is played faster or slower, which moves its pitch as well, and the worklet, a
phase vocoder, moves the pitch to where it is to be. It turns each peak of the
spectrum together with what surrounds it, and both channels alike, and lets a
drum's stroke through as it is, in its place. What comes out is a fifth of a
second late, which the page reckons with, so that the words stay in time with
what is heard; the work takes about one and a half per cent of the time that
the music lasts, on an Apple M1 Max. A song in its own key and tempo does not
go through it. Each song keeps what was chosen for it.

**Tonight's list.** The button with a plus at a song puts it on a list of who
sings what, and the one beside the field does the same with a link. The list
is in the foyer and, while somebody sings, in a column beside the show, with
the same field and songs: there a press on a song puts it on the list, and the
one that is on goes on. When a song is over the page says whose turn it is,
and one press starts it; a turn leaves the list when it is taken. Another's
turn pressed while a song plays is asked about first. The names are offered
again as they are written, until the list is cleared.

**The guests' phones.** "The guests' phones…" shows a square code and four
letters. A phone that reads the square, or goes to kvotab.se/karaoke and
writes the letters under "Join with a code", gets a page of its own: the
guest's name, the same field, tonight's list, and the songs of the page that
plays. What is pressed there is put on the list, at the end; a guest can take
their own songs back, and sees when their turn is next. Nothing is played on
the phone. On the page that plays, a song that comes in is said in the bar at
the top and nothing else moves: a name being written there is written on. At a
song's end the address and the code are shown again. A phone may have ten
songs waiting. The page loaded anew has the same room, and the phones come
back to it by themselves; "Close it" ends it. The two talk through the party
games' relay (`cyklar/relay/`), which keeps no message, and which takes pages
at `https://kvotab.se` only: at any other address the button is not shown. A
page can name another relay before its scripts, as the tests do
(`window.__kvotRelay = 'ws://127.0.0.1:8787'`, with
`node cyklar/tests/relay-local.mjs`). Of a music file a phone sees the name;
the music stays where it is.

**Other words** are written under "Change the words": each line has its time
and its text; a line can be written over, moved in time, added or removed;
"New words…" takes a whole text at once (with as many lines as the song has,
each keeps its time); "Time the lines" plays the song while Space is pressed
at the start of each line, and "Back a line", or Backspace, takes a press at
the wrong moment back; and the original words are a press away. Enter and the
arrows go from line to line. Whatever is done to the words can be undone and
done again (the two arrows at the top, or Ctrl-Z and Ctrl-Shift-Z), a hundred
steps back, for as long as the song is on the stage: what is typed in one line
is one step, and so is one timing of the lines. Words written while the page
is still looking for some are not written over by what it finds.

**A song given to somebody else.** "Save or send…", under "Change the words",
has a link to the song as it stands
(`karaoke.html#v=<the video's id>&w=<the song>`). The song is in the part of
the address that a browser does not send when it asks for the page. Words
that are as the database gave them are in the link only by their number
there; words that somebody has changed or written are in it line by line,
deflated (`js/karaoke-link.js`). A check of what it holds goes with it: a
link that has lost something on the way is told from a whole one, and the
page says so, as it does where the browser is too old to unpack one (Safari
before 16.4). Where the song is in the list already with other words, the
page asks before the link's take their place, and lets go of those that are
there only when it has the link's. A music file has no link, since
the music is only with its owner. The song can also be written to a file, to
be opened here again, or its words alone to an `.lrc` file, which other
karaoke programs read too: with a time for each line, or for each word where
there are such times. "Save all your songs in a file", in the foyer, writes
the whole list to one file; opened, it adds the songs that are not in the
list there and leaves the others alone, as several saved songs do that are
dropped on the page together.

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
are, by that name and the file's own length. Of a file with more than two
channels, as a film's sound has, those in the middle and behind are mixed into
the two, since the singer is as a rule in the one in the middle. In the video's
place there is a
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

**Several music files at once**, chosen or dropped together, are read one
after the other and put in "Your songs", with their music kept; none of them
is played before it is pressed. What could not be read, and what there was no
room to keep, is said. Of a single file too the page says when the browser
does not keep it.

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
singer" in the singer's dialog, or by "Save or send…" under "Change the
words". It is a WAV file of two channels, 16 bits a sample at 44.1 kHz (about
10 MB a minute), written by the page itself (`KA_MODEL.wav`) and always with
the singer at nought, wherever the slider stands. It is called "Performer -
Song (instrumental).wav": a name that the page reads back as that song when
the file is opened here, so that its words are found again. Opened by itself it
is the song with nobody singing; opened as the second file of the song it
was made from, it gives that song its slider back with nothing fetched or
worked out. A second file opened in the singer's place is a file already,
and of such a song the page offers to save no music; nor of a video, whose
sound is not the page's. The file is as much memory again as the song
(writing a song of four minutes takes a fifth of a second in Chrome on an
Apple M1 Max, one of twenty minutes nine tenths): where a device has not got
it, the page says so where the file was asked for.

**What is kept**, in the browser and nowhere else: the songs sung (200 at the
most; of too many the one sung longest ago goes first, those whose words
somebody has changed or written after all others, and none that is on
tonight's list) with their words as found and as
changed and the tempo and key chosen for each, tonight's list and the names
written on it until it is cleared, the volume, the size of the words, the
language and the model chosen for the singer, in the browser's storage; a
music file's bytes, the voice told from it and a second file, in the
browser's database (600 MB at the most: beyond that the songs sung longest
ago lose their music, stay in the list and ask for their file when picked);
and the models fetched, in the browser's cache. A song saved as a file holds
its words and the video's address or the music file's name, never the music
(the music without its singer is saved as a file of its own, as above). A
song kept by this page's first version (one song, in Swedish) is taken over
the first time, and a file saved by it opens as a song. "What is kept
here…", under the songs, says how much there is of each kind, saves the songs
in a file, removes one kind or everything, and can ask the browser not to
clear it by itself when the device runs short of room.

**Two tabs** of the page have one list between them: what is done in one is
seen in the other, and where both have changed something neither writes over
the other (`KA_MODEL.merged`). The song on the stage is left as it is.

**When something goes wrong** the page says so where it matters. A browser that
takes no more to keep, and a connection that is gone, are said in a row under
the bar until they are over or somebody shuts it; when the connection is back,
words and a video that could not be fetched are asked for again. What there is
to say of a file opened while a song is on stands in the same row, for twenty
seconds. YouTube's player is given up when it has not answered in twenty
seconds (a blocked script says nothing), and "Try again" makes a new one. Where
the worklet that moves the key does not come, the song sounds on as it is, and
the next press asks for it again. The browser's database is given fifteen
seconds to answer, and is opened again when the browser has shut it; what the
page is writing as it is left is taken back and written when the page is shown
again, since in Safari the next page would otherwise wait for it without an
end. A video that its owner lets nobody show elsewhere has YouTube's search for
another upload of the song beside it. Sound that the device takes away, as for
a phone call, pauses the song where it was. What is in the storage and cannot
be read is put aside under another name before anything is written.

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
  as the song is picked, by the song's name and performer, or by the number
  that its words have there where a link or the song itself says it. They are
  kept in the visitor's browser with the song, and are not in this repository.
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
- The sound is YouTube's, untouched: see "Without the singer" above. The
  tempo is a setting of the player's own, asked for as its API lets a page
  ask.

## The files

| Path | What it is |
| --- | --- |
| `js/karaoke-model.js` | What can be worked out without a page: a video's id from a link, a title taken apart into performer and song, the database's answers ranked, LRC read and written, the database's file with a time for each word read, a line's words spread over its time, which line is on at a moment and where in the song there is singing, a song tidied from anything a file, a link or the storage may hold, all the songs in one file, tonight's list, Wikidata's answers read; of a music file its id, the title in its name, and its tags; and sound written as a WAV file, with what to call it. Runs in Node too. |
| `js/karaoke.js` | The page: the two languages' texts, the storage, the requests, YouTube's player, a music file's own player with its tracks and what is kept of it, the foyer, the stage and its clock, the editor, the dialogs. `KA.inspect()` tells the tests what is on. |
| `js/karaoke-link.js` | A song in a link: packed, and read back with its check. Runs in Node too. |
| `js/karaoke-room.js` | What the page that plays and the guests' phones say to each other: both ends of it, over the party games' relay (`cyklar/js/cyklar-net.js`), with nothing of the page in it. Runs in Node too. |
| `js/karaoke-shift.js` | An audio worklet that moves a music file's key, or keeps it where the tempo is another: a phase vocoder. Runs in Node too. |
| `js/karaoke-split-worker.js` | A worker that tells the singer's voice from the music of a song: it fetches the model asked for and its engine, checks each file against the SHA-256 the page names, and does Spleeter's steps around its two networks, or Demucs's around its one. |
| `css/karaoke.css` | The look: a karaoke bar at night, with a neon sign on a brick wall, a mirror ball, a neon frame around the video (or around a music file's strip) and a dark screen for the words. The site's light theme is the bar with the lights up. No image is fetched; less movement where the device asks for it. |
| `index.html` | The short address, kvotab.se/karaoke: sends whoever opens it on to the page. |
| `karaoke-editor-state-femman.json` | A song saved by the page's first version. The page opens such a file, and a test reads this one. |
| `tests/test-model.js` | Node: the model, on made-up songs and on music files made byte by byte. |
| `tests/test-link.js` | Node: a song into a link and out of it again, held against Node's own zlib, and links that are not whole. |
| `tests/test-room.mjs` | Node: both ends of the guests' phones, through the relay's own rules run on this machine. |
| `tests/test-shift.js` | Node: what comes out of the worklet for tones, noise and drums made there: the pitch, the loudness, the time, both channels. |
| `tests/test-ui.py` | The page in Chrome, with stand-ins for YouTube's player, for the network and for the work of telling a voice from its music; the music files are tones and noise that the test makes. |
| `tests/test-webkit.py` | The page in Safari's engine (macOS), on a phone's screen: a video's song, with the stand-ins of `test-ui.py`, a music file, a guest's phone and, by name only, the two real models run there. |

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
node karaoke/tests/test-link.js
node karaoke/tests/test-room.mjs
node karaoke/tests/test-shift.js
python3 karaoke/tests/test-ui.py
python3 karaoke/tests/test-webkit.py
```

The first four need Node only. `test-ui.py` needs the `websockets` package, a
server on the repository's top folder and a headless Chrome started with
`--mute-audio`; its own text says how to start both, and on which ports.
Nothing outside is asked for by any of them: the browser test hands the page a
stand-in for YouTube's player, whose clock the test sets, and one for the
network, with a handful of songs made up for it. Its sections: the foyer, the
words in time, words found or not (a video called by the song's name alone
among them, and a song whose name the database says twice), the words
against the video's own time (which recording is taken,
with a length told late; "First line now"), the words changed, a version
without the singer, YouTube's rules (nothing over the player at nine window
sizes and in every state, measured and probed, and at each size a box laid
over the player by the test itself, to see that the search finds one), the
layouts from a small phone to a television, the two languages, the look (every
text against its ground, less movement), the letters (`letters`: no ring,
accent or hook of one cut off, told from pictures of the lines), what is kept,
the words' own times (`byword`), the wait, the lines gone to, the bar and the
screen kept lit (`about`), lines repeated (`repeat`), what is drawn, frame by
frame, when the player answers as late as YouTube's does (`late`), words with
no times (`roll`), the tempo of a video, asked of the player, and a browser
that has no audio worklet for a music file's (`tune`), tonight's list
(`tonight`), and links and the file of all the songs, with the menu they are
in as an older browser has it (`send`), the editor's undoing (`undo`), what
may go wrong (`safe`: two tabs, no room, a store that cannot be read, no
connection, a player that never answers, answers that come late, the sound
taken away), several files, links, the order, the help and what is kept
(`ways`), the guests' phones, with a relay on this machine (`guests`), and
the faults found in January 2027, each met the way it was found (`mended`, and
`mended-files` for those of music files);
`about-sizes` and `tonight-sizes` are
the same at the nine window sizes. It takes ten minutes or more in one
browser, and a section at a time can be run by name, in several browsers at
once.

Four sections are a music file's. The test makes its music itself: a tone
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
song is paused, and less movement. `key`: a song's key and tempo, by the
tones that the meter hears: the pitch asked for, at the pace asked for, with
no gap and no jump where they are changed, the pace and what makes up for it
in the pitch both at one moment of the sound's own clock; that the third tone
is heard when the page's clock says so, in every key and at every tempo tried;
paused, played on, heard to its end, kept; and with the singer turned down.

A fifth, `real`, runs by name only (`python3 karaoke/tests/test-ui.py real`),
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

`test-webkit.py` is the page in Safari's engine, on macOS (it needs
`swiftc`, and the same server; no Chrome): a window off every screen that
does what it is told, as in the drawing game's tests, whose program it
builds. Its section `song` is a video's song on a phone's screen, with the
stand-ins of `test-ui.py`: the words filled by their own times, the wait and
the way past it, a line gone to, the bar and its tip, lines repeated, a link
packed and read there and one that was packed elsewhere, tonight's list, and
the worklet that moves the key, given a tone and rendered to memory. `file`
is a music file, from the reading of it to the saving of its music without
the singer; `guests` a guest's phone at a page, both in that engine; and
`mended` a page left by a link while it keeps a music file, which that engine
keeps with what it was writing, and a time written in the editor. A scripted
call counts as a press in that engine, which has no
switch for silence, so the test first shuts the page's way out for sound; no
sound is made. `real`, by name only, runs the two real models there (Demucs
on the graphics processor, on the Mac it was tried on).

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
