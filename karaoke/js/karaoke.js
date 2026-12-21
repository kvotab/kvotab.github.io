/* ==========================================================================
   KARAOKE - the page (karaoke.js)

   A song is a video on YouTube, played in YouTube's own player, or a music
   file of the visitor's own, played by the page itself; and its words, shown
   under it in time with it. The words come from the lyrics database LRCLIB,
   found by the video's title or by what the file says of itself; the page
   keeps each song in this browser (localStorage 'karaoke.v2'), with
   whatever its singer has changed. What needs no browser is in
   karaoke-model.js.

   A music file's sound is in the page's hands, as a video's is not. The
   page can so tell the singer's voice from the music (a trained model, run
   in a worker: karaoke-split-worker.js) and play the two as loud as each is
   set. The file's bytes and the voice told from them are kept in the
   browser's database (IndexedDB 'karaoke'), and sent nowhere.

   Three things YouTube asks of a page with its player decide much here:
   nothing of the page's may lie over any part of the player (so the words
   are under it, the editor beside it, and a dialog pauses the video and
   takes the player out of sight); the player's sound and picture may not be
   taken apart or changed (so "without the singer" is another video, not a
   filter); and the player plays one video, in sight.

     KA.init()       start the page
     KA.inspect()    what the page is doing, for the tests
     KA.test         the tests' handles: YT (a stand-in for YouTube's
                     player), fetch (a stand-in for the network), onSave,
                     split (a stand-in for the worker), hear (what sounds)
   ========================================================================== */

const KA = (() => {
  'use strict';
  const M = KA_MODEL;

  const STORE = 'karaoke.v2';
  const OLD_STORE = 'kvot:karaoke-editor:v1';   // what this page's first version kept
  const KEEP = 80;                               // songs kept in the list
  const YT_API = 'https://www.youtube.com/iframe_api';
  const YT_HOST = 'https://www.youtube-nocookie.com';   // the player's address that sets no cookie before a video plays
  const OEMBED = 'https://www.youtube.com/oembed';
  const LRCLIB = 'https://lrclib.net/api/search';
  const WIKIDATA = 'https://www.wikidata.org/w/api.php';
  const YT_SEARCH = 'https://www.youtube.com/results?search_query=';
  const YT_WATCH = 'https://www.youtube.com/watch?v=';
  const PLAYER_MS = 5000;     // how long the player is given to say what its video is called, when YouTube did not answer about the link
  const BLOCK_MS = 2500;      // a video neither started nor refused aloud by then: the browser wants a press first
  const NET_MS = 12000;

  // A music file of one's own
  const RATE = 44100;                 // the samples a second that a file's sound is kept at here
  const MAX_SECS = 20 * 60;           // a file longer than this is no song for this page
  const MAX_BYTES = 400e6;
  const DB = 'karaoke';
  const KEEP_BYTES = 600e6;           // the sound kept in the browser, in all: beyond it the songs sung longest ago lose theirs
  // What tells the singer from the music: the worker, and the files it fetches, each with the bytes it must
  // have (a file that has others is not used). ONNX Runtime Web from its npm package, as jsDelivr serves it;
  // Spleeter's two networks as the sherpa-onnx project exported them, at one commit of their repository.
  const SPLIT_WORKER = './karaoke/js/karaoke-split-worker.js?v=20261221d';
  const ORT_AT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
  const MODEL_AT = 'https://huggingface.co/csukuangfj/sherpa-onnx-spleeter-2stems/resolve/7001ba316a615cacddb3f9ef3ec416661a277e26/';
  const SPLIT_FILES = {
    ort: { url: ORT_AT + 'ort.wasm.bundle.min.mjs', sha256: '51bd7168175767324ab0acfcfc4ca94a096a3826e3ebac9ccc4f195eb865f8dd', size: 77024 },
    wasm: { url: ORT_AT + 'ort-wasm-simd-threaded.wasm', sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d', size: 14848852 },
    vocals: { url: MODEL_AT + 'vocals.onnx', sha256: 'bdc16ab6bf6117ddd4842c19e80e40e2be188fc555295064d424616b0224ac97', size: 39318336 },
    accompaniment: { url: MODEL_AT + 'accompaniment.onnx', sha256: '671ace17acd3720674a2bc14de32ac6292453dec20d9eb0ba4255d4ad8e3d8c0', size: 39318343 },
  };
  // Demucs, for whoever chooses it, and fetched for nobody else: ONNX Runtime Web's build for the graphics
  // processor (WebGPU), which runs in WebAssembly as well, and the model htdemucs as exported to ONNX, at
  // one commit of its repository. (Its code is under the MIT license; of the trained model its author
  // writes that its license is not clear. The dialog and Help say so.)
  const DEMUCS_AT = 'https://huggingface.co/Ghilda/htdemucs-onnx/resolve/850cd89461d0817276337061c29e6abceb86d75f/';
  const DEMUCS_FILES = {
    ort: { url: ORT_AT + 'ort.webgpu.bundle.min.mjs', sha256: 'c90275ffcd0e74e8929f527840ce9339399bfd45f11a74887e4b81a893907b70', size: 122491 },
    wasm: { url: ORT_AT + 'ort-wasm-simd-threaded.asyncify.wasm', sha256: 'ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec', size: 28747738 },
    model: { url: DEMUCS_AT + 'htdemucs.onnx', sha256: 'e528a932a7d091e15938369135569884b62c2193fb11044c3d4a0d4c7b9221af', size: 174266088 },
  };
  const MODELS = { spleeter: 'Spleeter', demucs: 'Demucs' };

  const test = { YT: null, fetch: null, onSave: null, blockMs: 0, lengthMs: 0, split: null, splitFiles: null, demucsFiles: null, splitWorker: '', splitEngine: '', splitWait: 0, keepBytes: 0, maxSecs: 0, maxBytes: 0, missed: [] };

  const WORDS = {
    en: {
      title: 'Karaoke', signOpen: 'open mic tonight', otherLang: 'Svenska',
      lead: 'Pick a song',
      qLabel: 'Paste a link from YouTube or YouTube Music, or type a song to search for',
      qPh: 'https://youtu.be/…  or  a song’s name', qGo: 'Sing',
      qEmpty: 'Paste a link or type a song’s name first.',
      searching: 'Searching…',
      resultsFor: 'Music videos for “{q}”',
      noResults: 'No music video found for “{q}”',
      noResultsText: 'The search knows the songs that Wikidata has a video for. Any other video opens by its link.',
      searchFailed: 'The search did not answer. A link always works: find the video on YouTube and paste its link here.',
      ytSearch: 'Search YouTube for “{q}”',
      ytSearchHint: 'It opens in a new tab: copy the link of the video you want and paste it here.',
      mine: 'Your songs', openFile: 'Open a song file…',
      openMusic: 'Open a music file…',
      openMusicHint: 'A file of your own (MP3, M4A, FLAC, WAV…) plays here, and its singer can be turned down. It stays in this browser.',
      creditFiles: 'A music file you open is sent nowhere.',
      reading: 'Reading the file…', aFile: 'music file', reopen: 'Open the file…',
      fileNoMusic: 'That file is no music that this browser can play.',
      fileTooLong: 'That file is longer than {m} minutes: too long for a song here.',
      fileTooBig: 'That file is too big for this page.',
      failedFile: 'This file cannot be played by this browser.',
      failedKept: 'The music of this song is not kept in this browser any more. Open its file again: {name}',
      failedKeptNoName: 'The music of this song is not in this browser. Open its file.',
      failedSound: 'This browser lets the page play no sound.',
      wordsNoneFile: 'No words were found for this song.',
      fitShorterFile: 'They are timed to a recording {d} shorter than this file: if they come at the wrong moment, press “First line now” as the first line is sung.',
      fitLongerFile: 'They are timed to a recording {d} longer than this file: if they come at the wrong moment, press “First line now” as the first line is sung.',
      fitTagFile: 'the file’s length',
      singer: 'The singer’s voice', singerBtn: 'Turn the singer down…', singerMore: 'The singer’s voice: more', singerVal: 'Singer {p} %',
      singerFetch: 'Fetching… {p} %', singerBusy: 'Taking the voice out… {p} %',
      singerTitle: 'The singer’s voice',
      singerLead: 'The page can tell the singer’s voice from the music in this file, so that you can turn the singer down, or off. It is worked out here, on this device: the song is sent nowhere.',
      singerModels: 'Which model does it',
      modelSpleeter: 'Quick and small. 94 MB are fetched the first time; a song then takes from some twenty seconds on a fast computer to a few minutes on a phone.',
      modelDemucs: 'Cleaner: less of the voice stays in the music. 203 MB are fetched the first time. A song takes about half a minute where the browser lets the page use the graphics processor, and longer than the song itself where it does not. Its makers write that the licence of its trained model is not clear, some of the music it learnt from having been for research only: the page fetches it only if you choose it.',
      singerLead2: 'What a model needs is kept in this browser once it is fetched, and you can sing while it works. What comes of it is good, not perfect: a trace of the voice may stay.',
      singerSlow: 'This browser gives the page no graphics processor to work with, so Demucs is slow here. Stop, and Spleeter does it in a fraction of the time.',
      singerAgain: 'Do it again with {model}',
      singerGo: 'Take the voice out',
      singerOr: 'Or, where you have the same recording without its singer as a file of its own (the two versions a karaoke shop sells, an instrumental from the same record), open that: the slider then moves between the two.',
      singerPair: 'Open the version without the singer…',
      singerFetching: 'Fetching what the page needs: {a} of {b} MB', singerWorking: 'Telling the voice from the music: {p} %', singerLeft: 'About {t} left.', singerStop: 'Stop',
      singerDone: 'The singer’s voice has been told from the music by {model}: the slider beside the volume turns it down, or up.',
      singerPairDone: 'The slider beside the volume moves between this file and “{name}”, the version without the singer.',
      singerReady: 'The singer can be turned down now.',
      singerCredit: 'The voice is told from the music by Spleeter, a model from Deezer Research, or by Demucs, a model from Meta, run here by ONNX Runtime. The one you choose is fetched from huggingface.co and cdn.jsdelivr.net when you ask for it.',
      splitFetch: 'What the page needs for this could not be fetched. Check the connection, and whether something blocks cdn.jsdelivr.net or huggingface.co.',
      splitChanged: 'A file fetched for this was not the one this page was written for, and was not used.',
      splitEngine: 'This browser could not run it.', splitMemory: 'This device had not the memory for it.',
      splitBusy: 'The page is at work on “{name}”. One song at a time.',
      pairSame: 'That is the same file.',
      pairShorter: 'That file is {d} shorter than the song, so it is another recording. Open it as a song of its own.',
      pairLonger: 'That file is {d} longer than the song, so it is another recording. Open it as a song of its own.',
      fileNone: 'That file is no song of this page’s, and holds no words.',
      fileAsk: 'Replace “{name}” in your list?', fileAskText: 'The song is in your list already, with other words. The file’s take their place.', fileYes: 'Replace it',
      fileWordsOnly: 'That file holds words but no video. Pick the song first, then open the file under “Change the words”.',
      removeSong: 'Take “{name}” off the list',
      removeAsk: 'Take “{name}” off your list?', removeText: 'Its words, as you have changed them, go with it.', removeYes: 'Take it off', removeNo: 'Keep it',
      creditYt: 'The videos are played in YouTube’s own player:', ytTerms: 'YouTube’s Terms of Service', ytAnd: 'and', ytPrivacy: 'Google’s Privacy Policy', ytApply: 'apply to it.',
      creditWords: 'The words are fetched from', creditSearch: ', and the search asks Wikidata.',
      another: 'Another song', help: 'How it works', close: 'Close', cancel: 'Cancel',
      fullscreen: 'Full screen', leaveFullscreen: 'Leave full screen',
      play: 'Play', pause: 'Pause', again: 'From the start', seek: 'Where in the song', volume: 'The music’s volume',
      voiceGroup: 'The singer', voiceOn: 'With the singer', voiceOff: 'Without',
      shiftGroup: 'When the words come', sooner: 'The words sooner', later: 'The words later', shiftVal: 'Words {s} s',
      syncNow: 'First line now', syncTitle: 'Press as the first line is sung: all the words move to fit',
      syncDone: 'The words now start at {at}.', undo: 'Undo',
      fitShorter: 'They are timed to a recording {d} shorter than this video: if they come at the wrong moment, press “First line now” as the first line is sung.',
      fitLonger: 'They are timed to a recording {d} longer than this video: if they come at the wrong moment, press “First line now” as the first line is sung.',
      firstAt: 'first line at {t}', fitTag: 'the video’s length',
      bigWords: 'Bigger words', edit: 'Change the words',
      looking: 'Looking for the words…',
      wordsNone: 'No words were found for this video.',
      wordsFailed: 'The words could not be fetched: the lyrics database did not answer.',
      wordsPlain: 'The words are here, but nothing says when each line is sung.',
      findWords: 'Search for the words', ownWords: 'Write your own', tryAgain: 'Try again', timeThem: 'Time the lines',
      wordsBy: 'Words: {track} · {artist}, from LRCLIB', wordsByNoArtist: 'Words: {track}, from LRCLIB', wordsChanged: '(changed by you)', wordsOwn: 'Your own words', otherWords: 'Other words…',
      blocked: 'Press play to start.',
      failed: 'This video cannot be played here.',
      failedEmbed: 'This video cannot be played here: its owner does not let it play outside YouTube. Another upload of the song may work.',
      failedGone: 'This video is not there: it may be private, or removed.',
      failedPlayer: 'YouTube’s player did not load. Check the connection, and whether something blocks youtube.com.',
      openOnYt: 'Open it on YouTube',
      bravo: 'Bravo!', encoreAgain: 'Once more',
      editTitle: 'The words', songName: 'Song', songBy: 'By',
      tap: 'Time the lines', tapStop: 'Done timing',
      tapNote: 'The song plays. Press Space, or the button, the moment each line begins. Esc ends.',
      tapNow: 'Now', tapEnd: 'Every line has its time.',
      newWords: 'New words…', findOther: 'Find the words…', original: 'The original words',
      save: 'Save…', saveSong: 'The song', saveSongHint: 'Video, words and times, to open here again (.json)', saveSongHintFile: 'Words and times, to open here again with the music file (.json)', saveLrc: 'The words', saveLrcHint: 'The words and their times, as other players read them (.lrc)',
      saveMusic: 'The music without the singer', saveMusicHint: 'What the model left of the song, to play anywhere or open here again (.wav, about 10 MB a minute)',
      singerSave: 'Save the music without the singer', saveNoRoom: 'The file could not be written: this device had not the memory for it.',
      openWords: 'Open a file…', addLine: 'Add a line',
      rowGo: 'Play from line {n}', rowTime: 'When line {n} begins', rowText: 'The words of line {n}', rowNow: 'Line {n} begins now', rowAdd: 'Add a line after line {n}', rowDel: 'Remove line {n}',
      noTime: 'no time', badTime: 'A time is written like 1:23.45.',
      untimed1: '1 line has no time yet, and is not shown until it has.', untimed: '{n} lines have no time yet, and are not shown until they have.',
      originalAsk: 'Go back to the original words?', originalText: 'What you have changed in the words and their times is dropped.', originalYes: 'Go back', originalNo: 'Keep mine',
      replaceAsk: 'Replace the words you have changed?', replaceText: 'The words on the stage are replaced by the ones you chose.', replaceYes: 'Replace them', replaceNo: 'Keep mine',
      pasteTitle: 'New words',
      pasteLead: 'Write or paste the words, one line of the song on each line. With as many lines as the song has now, each line keeps its time. With more or fewer, the lines are timed again: you press Space as each one is sung.',
      pasteCount: '{n} lines; the song has {m}.', pasteCountSame: '{n} lines, as the song has: each keeps its time.', pasteCountTimed: '{n} lines, with their own times.', pasteOk: 'Use these words',
      pickTitle: 'Find the words', pickLabel: 'The song’s name, and who sings it', pickGo: 'Search',
      pickNone: 'Nothing found. Try the song’s name alone, or write the words yourself.', pickFailed: 'The lyrics database did not answer.',
      timed: 'timed', untimedTag: 'no times', pickOwn: 'Write your own instead',
      altTitle: 'Without the singer',
      altLead: 'This page cannot turn the voice down in a video: YouTube’s player hands a page all of the sound or none of it, and YouTube’s terms let nobody take it apart. What does work is another video of the same song with no voice in it, an instrumental or a karaoke version.',
      altLead2: 'Paste the link to one here. The switch “Without” then plays that video, with the same words.',
      altLabel: 'A link to a version without the voice', altUse: 'Use it', altFind: 'Look for one on YouTube',
      altNote: 'A karaoke version is often another recording. If the words come early or late with it, move them with − and +: each version keeps its own.',
      altRemove: 'Go without it', altBad: 'That is no link to a video on YouTube.', altSame: 'That is the video with the singer.',
      helpBody: [
        ['Pick a song', ['Paste a link to a video on YouTube or YouTube Music, or type a song’s name and choose among the music videos found. The search knows the songs that Wikidata has a video for; any other video opens by its link.',
          'Or open a music file of your own, an MP3, M4A, FLAC or WAV or whatever else your browser plays, by “Open a music file…” or by dropping it on the page. The page plays it itself, and sends it nowhere.',
          'A song you have sung is kept in “Your songs”, in this browser, with the words as you left them. A music file is kept with its song, so that the song opens again; when the files kept come to more than 600 MB, the songs sung longest ago ask for theirs anew.']],
        ['The words', ['The page looks the words up in LRCLIB, a free database of song lyrics timed line by line, by the video’s title, or by what a music file says it is called (its name, where it says no more). They are shown under the video: the line to sing in the middle, filling with colour as it is sung, the next ones under it. Three dots count you in after a silence.',
          'When the words come early or late, move them with − and +; held down, they go on. A video often begins with something the recording did not have, and then every line is out by as much: press “First line now” at the moment the first line is sung, and all the words move to fit.',
          'The database often has a song in several recordings. The page takes the one that is as long as the video; “Other words…” lists them all, with how long each is and when its first line comes. When the words are of another song, or none are found, choose “Other words…” or “Search for the words”. A music file that names no performer gets words only where its name is a song’s and the file is as long as the song’s recording; named “Performer - Song”, it is found most surely.',
          'How a line’s time is shared between its words is the page’s own estimate, by their syllables: the database times lines, not words.']],
        ['Sing something else', ['“Change the words” opens the words beside the video. Write over any line: it keeps its time. “New words…” takes a whole text at once.',
          'To set the times yourself, choose “Time the lines”: the song plays, and you press Space as each line begins. A line’s time can also be typed, as 1:23.45.',
          '“Save…” writes the song to a file, which opens here again on any computer.']],
        ['Without the singer', ['A page cannot turn the voice down in YouTube’s player: it is handed all of the sound or none, and YouTube’s terms let nobody take a video’s sound apart. Many songs do have a video without the voice, an instrumental or a karaoke version: give the page its link once, and the switch “With the singer / Without” moves between the two.',
          'A music file of your own is another matter, since the page plays it itself. “Turn the singer down…” tells the singer’s voice from the music with a trained model, on your own device. After that a slider sets how much of the singer is heard. It is good, not perfect: a trace of the voice may stay.',
          'There are two models to choose between. Spleeter, from Deezer Research, is the quick and small one: 94 MB are fetched the first time, and a song takes from some twenty seconds to a few minutes. Demucs, from Meta, leaves less of the voice in the music: 203 MB are fetched, and a song takes about half a minute where the browser lets the page use the graphics processor (WebGPU), and longer than the song itself where it does not. Spleeter’s trained model is free for anyone to use. Of Demucs’s, its makers write that the licence is not clear, since some of the music it learnt from was for research only; the page fetches it only if you choose it. A song done with the one can be done again with the other.',
          'If you have the same recording without its singer as a second file, open that there instead: the slider then moves between the two files.',
          'What a model leaves of a song, the music without its singer, can be saved as a file of its own: by “Save the music without the singer”, in the dialog that the “…” beside the slider opens, or by “Save…” where the words are changed. It is a WAV file, about 10 MB a minute, and plays anywhere. Opened here by itself it is the song with nobody singing; opened as the second file of the song it was made from, it gives that song its slider back with nothing to work out.',
          'The slider with the loudspeaker turns the music down or up.']],
        ['The video', ['The video plays in YouTube’s own player, with its own controls and, sometimes, its advertisements. This page has turned off the player’s own full-screen button, since the words would not be seen with it: use the page’s, top right. YouTube’s Terms of Service (youtube.com/t/terms) and Google’s Privacy Policy (policies.google.com/privacy) apply to the player.',
          'Some videos cannot be played outside YouTube: their owners have said so. Another upload of the same song usually can.']],
        ['Keys', ['Space plays and pauses. The arrows left and right move five seconds.']],
      ],
    },
    sv: {
      title: 'Karaoke', signOpen: 'öppen scen i kväll', otherLang: 'English',
      lead: 'Välj en låt',
      qLabel: 'Klistra in en länk från YouTube eller YouTube Music, eller skriv en låt att söka efter',
      qPh: 'https://youtu.be/…  eller  en låts namn', qGo: 'Sjung',
      qEmpty: 'Klistra in en länk eller skriv en låts namn först.',
      searching: 'Söker…',
      resultsFor: 'Musikvideor för ”{q}”',
      noResults: 'Ingen musikvideo hittades för ”{q}”',
      noResultsText: 'Sökningen känner till de låtar som Wikidata har en video för. Alla andra videor öppnas med sin länk.',
      searchFailed: 'Sökningen svarade inte. En länk fungerar alltid: leta upp videon på YouTube och klistra in dess länk här.',
      ytSearch: 'Sök på YouTube efter ”{q}”',
      ytSearchHint: 'Det öppnas i en ny flik: kopiera länken till videon du vill ha och klistra in den här.',
      mine: 'Dina låtar', openFile: 'Öppna en låtfil…',
      openMusic: 'Öppna en musikfil…',
      openMusicHint: 'En egen fil (MP3, M4A, FLAC, WAV…) spelas här, och sångaren kan sänkas. Den stannar i den här webbläsaren.',
      creditFiles: 'En musikfil du öppnar skickas ingenstans.',
      reading: 'Läser filen…', aFile: 'musikfil', reopen: 'Öppna filen…',
      fileNoMusic: 'Den filen är ingen musik som den här webbläsaren kan spela.',
      fileTooLong: 'Den filen är längre än {m} minuter: för lång för en låt här.',
      fileTooBig: 'Den filen är för stor för den här sidan.',
      failedFile: 'Den här filen kan inte spelas av den här webbläsaren.',
      failedKept: 'Musiken till den här låten finns inte kvar i den här webbläsaren. Öppna filen igen: {name}',
      failedKeptNoName: 'Musiken till den här låten finns inte i den här webbläsaren. Öppna dess fil.',
      failedSound: 'Den här webbläsaren låter inte sidan spela något ljud.',
      wordsNoneFile: 'Ingen text hittades för den här låten.',
      fitShorterFile: 'Den är tidsatt efter en inspelning som är {d} kortare än den här filen: kommer den vid fel tillfälle, tryck på ”Första raden nu” när första raden sjungs.',
      fitLongerFile: 'Den är tidsatt efter en inspelning som är {d} längre än den här filen: kommer den vid fel tillfälle, tryck på ”Första raden nu” när första raden sjungs.',
      fitTagFile: 'filens längd',
      singer: 'Sångarens röst', singerBtn: 'Sänk sångaren…', singerMore: 'Sångarens röst: mer', singerVal: 'Sångare {p} %',
      singerFetch: 'Hämtar… {p} %', singerBusy: 'Tar bort rösten… {p} %',
      singerTitle: 'Sångarens röst',
      singerLead: 'Sidan kan skilja sångarens röst från musiken i den här filen, så att du kan sänka sångaren eller stänga av den helt. Det räknas ut här, på den här enheten: låten skickas ingenstans.',
      singerModels: 'Vilken modell som gör det',
      modelSpleeter: 'Snabb och liten. 94 MB hämtas första gången; en låt tar sedan från ett tjugotal sekunder på en snabb dator till några minuter på en telefon.',
      modelDemucs: 'Renare: mindre av rösten blir kvar i musiken. 203 MB hämtas första gången. En låt tar ungefär en halv minut där webbläsaren låter sidan använda grafikprocessorn, och längre än låten själv där den inte gör det. De som har gjort den skriver att licensen för den tränade modellen är oklar, eftersom en del av musiken den lärde sig av bara var till för forskning: sidan hämtar den bara om du väljer den.',
      singerLead2: 'Det en modell behöver sparas i den här webbläsaren när det väl är hämtat, och du kan sjunga medan den arbetar. Resultatet är bra men inte perfekt: ett spår av rösten kan finnas kvar.',
      singerSlow: 'Den här webbläsaren ger sidan ingen grafikprocessor att arbeta med, så Demucs går långsamt här. Avbryt, så gör Spleeter det på en bråkdel av tiden.',
      singerAgain: 'Gör om det med {model}',
      singerGo: 'Ta bort rösten',
      singerOr: 'Eller, om du har samma inspelning utan sångare som en egen fil (de två versioner som en karaokebutik säljer, en instrumental version från samma skiva), öppna den: reglaget rör sig då mellan de två.',
      singerPair: 'Öppna versionen utan sångare…',
      singerFetching: 'Hämtar det sidan behöver: {a} av {b} MB', singerWorking: 'Skiljer rösten från musiken: {p} %', singerLeft: 'Ungefär {t} kvar.', singerStop: 'Avbryt',
      singerDone: 'Sångarens röst är skild från musiken av {model}: reglaget bredvid volymen sänker den, eller höjer den.',
      singerPairDone: 'Reglaget bredvid volymen rör sig mellan den här filen och ”{name}”, versionen utan sångare.',
      singerReady: 'Nu kan sångaren sänkas.',
      singerCredit: 'Rösten skiljs från musiken av Spleeter, en modell från Deezer Research, eller av Demucs, en modell från Meta, som körs här av ONNX Runtime. Den du väljer hämtas från huggingface.co och cdn.jsdelivr.net när du ber om det.',
      splitFetch: 'Det sidan behöver för det här kunde inte hämtas. Kontrollera anslutningen, och om något blockerar cdn.jsdelivr.net eller huggingface.co.',
      splitChanged: 'En fil som hämtades för det här var inte den som sidan är skriven för, och användes inte.',
      splitEngine: 'Den här webbläsaren kunde inte köra det.', splitMemory: 'Den här enheten hade inte minne nog för det.',
      splitBusy: 'Sidan arbetar med ”{name}”. En låt i taget.',
      pairSame: 'Det är samma fil.',
      pairShorter: 'Den filen är {d} kortare än låten, så den är en annan inspelning. Öppna den som en egen låt.',
      pairLonger: 'Den filen är {d} längre än låten, så den är en annan inspelning. Öppna den som en egen låt.',
      fileNone: 'Den filen är ingen låt från den här sidan, och innehåller ingen text.',
      fileAsk: 'Ersätta ”{name}” i din lista?', fileAskText: 'Låten finns redan i din lista, med en annan text. Filens text tar dess plats.', fileYes: 'Ersätt den',
      fileWordsOnly: 'Den filen innehåller text men ingen video. Välj låten först och öppna sedan filen under ”Ändra texten”.',
      removeSong: 'Ta bort ”{name}” från listan',
      removeAsk: 'Ta bort ”{name}” från din lista?', removeText: 'Texten, så som du har ändrat den, försvinner med den.', removeYes: 'Ta bort', removeNo: 'Behåll',
      creditYt: 'Videorna spelas i YouTubes egen spelare:', ytTerms: 'YouTubes användarvillkor', ytAnd: 'och', ytPrivacy: 'Googles integritetspolicy', ytApply: 'gäller för den.',
      creditWords: 'Texterna hämtas från', creditSearch: ', och sökningen frågar Wikidata.',
      another: 'En annan låt', help: 'Så fungerar det', close: 'Stäng', cancel: 'Avbryt',
      fullscreen: 'Helskärm', leaveFullscreen: 'Lämna helskärm',
      play: 'Spela', pause: 'Pausa', again: 'Från början', seek: 'Var i låten', volume: 'Musikens volym',
      voiceGroup: 'Sångaren', voiceOn: 'Med sångaren', voiceOff: 'Utan',
      shiftGroup: 'När texten kommer', sooner: 'Texten tidigare', later: 'Texten senare', shiftVal: 'Text {s} s',
      syncNow: 'Första raden nu', syncTitle: 'Tryck när första raden sjungs: hela texten flyttas så att den stämmer',
      syncDone: 'Texten börjar nu vid {at}.', undo: 'Ångra',
      fitShorter: 'Den är tidsatt efter en inspelning som är {d} kortare än den här videon: kommer den vid fel tillfälle, tryck på ”Första raden nu” när första raden sjungs.',
      fitLonger: 'Den är tidsatt efter en inspelning som är {d} längre än den här videon: kommer den vid fel tillfälle, tryck på ”Första raden nu” när första raden sjungs.',
      firstAt: 'första raden vid {t}', fitTag: 'videons längd',
      bigWords: 'Större text', edit: 'Ändra texten',
      looking: 'Letar efter texten…',
      wordsNone: 'Ingen text hittades för den här videon.',
      wordsFailed: 'Texten kunde inte hämtas: textdatabasen svarade inte.',
      wordsPlain: 'Texten finns, men inget säger när varje rad sjungs.',
      findWords: 'Sök efter texten', ownWords: 'Skriv din egen', tryAgain: 'Försök igen', timeThem: 'Tidsätt raderna',
      wordsBy: 'Text: {track} · {artist}, från LRCLIB', wordsByNoArtist: 'Text: {track}, från LRCLIB', wordsChanged: '(ändrad av dig)', wordsOwn: 'Din egen text', otherWords: 'En annan text…',
      blocked: 'Tryck på spela för att börja.',
      failed: 'Den här videon kan inte spelas här.',
      failedEmbed: 'Den här videon kan inte spelas här: dess ägare låter den inte spelas utanför YouTube. En annan uppladdning av låten kan fungera.',
      failedGone: 'Den här videon finns inte: den kan vara privat eller borttagen.',
      failedPlayer: 'YouTubes spelare laddades inte. Kontrollera anslutningen, och om något blockerar youtube.com.',
      openOnYt: 'Öppna den på YouTube',
      bravo: 'Bravo!', encoreAgain: 'En gång till',
      editTitle: 'Texten', songName: 'Låt', songBy: 'Av',
      tap: 'Tidsätt raderna', tapStop: 'Klar med tiderna',
      tapNote: 'Låten spelas. Tryck på mellanslag, eller på knappen, i samma stund som varje rad börjar. Esc avslutar.',
      tapNow: 'Nu', tapEnd: 'Varje rad har sin tid.',
      newWords: 'Ny text…', findOther: 'Hitta texten…', original: 'Originaltexten',
      save: 'Spara…', saveSong: 'Låten', saveSongHint: 'Video, text och tider, att öppna här igen (.json)', saveSongHintFile: 'Text och tider, att öppna här igen med musikfilen (.json)', saveLrc: 'Texten', saveLrcHint: 'Texten och dess tider, så som andra spelare läser dem (.lrc)',
      saveMusic: 'Musiken utan sångaren', saveMusicHint: 'Det som modellen lämnade kvar av låten, att spela var som helst eller öppna här igen (.wav, omkring 10 MB per minut)',
      singerSave: 'Spara musiken utan sångaren', saveNoRoom: 'Filen kunde inte skrivas: enheten hade inte minne nog för den.',
      openWords: 'Öppna en fil…', addLine: 'Lägg till en rad',
      rowGo: 'Spela från rad {n}', rowTime: 'När rad {n} börjar', rowText: 'Texten på rad {n}', rowNow: 'Rad {n} börjar nu', rowAdd: 'Lägg till en rad efter rad {n}', rowDel: 'Ta bort rad {n}',
      noTime: 'ingen tid', badTime: 'En tid skrivs som 1:23,45.',
      untimed1: '1 rad har ingen tid än, och visas inte förrän den har det.', untimed: '{n} rader har ingen tid än, och visas inte förrän de har det.',
      originalAsk: 'Gå tillbaka till originaltexten?', originalText: 'Det du har ändrat i texten och dess tider försvinner.', originalYes: 'Gå tillbaka', originalNo: 'Behåll min',
      replaceAsk: 'Ersätta texten du har ändrat?', replaceText: 'Texten på scenen ersätts av den du valde.', replaceYes: 'Ersätt den', replaceNo: 'Behåll min',
      pasteTitle: 'Ny text',
      pasteLead: 'Skriv eller klistra in texten, en rad av låten på varje rad. Med lika många rader som låten har nu behåller varje rad sin tid. Med fler eller färre tidsätts raderna på nytt: du trycker på mellanslag när varje rad sjungs.',
      pasteCount: '{n} rader; låten har {m}.', pasteCountSame: '{n} rader, som låten har: var och en behåller sin tid.', pasteCountTimed: '{n} rader, med egna tider.', pasteOk: 'Använd den här texten',
      pickTitle: 'Hitta texten', pickLabel: 'Låtens namn, och vem som sjunger den', pickGo: 'Sök',
      pickNone: 'Inget hittades. Försök med bara låtens namn, eller skriv texten själv.', pickFailed: 'Textdatabasen svarade inte.',
      timed: 'tidsatt', untimedTag: 'utan tider', pickOwn: 'Skriv din egen i stället',
      altTitle: 'Utan sångaren',
      altLead: 'Den här sidan kan inte sänka rösten i en video: YouTubes spelare ger en sida allt ljud eller inget, och YouTubes villkor låter ingen plocka isär det. Det som fungerar är en annan video av samma låt utan röst, en instrumental version eller en karaokeversion.',
      altLead2: 'Klistra in länken till en sådan här. Omkopplaren ”Utan” spelar då den videon, med samma text.',
      altLabel: 'En länk till en version utan rösten', altUse: 'Använd den', altFind: 'Leta efter en på YouTube',
      altNote: 'En karaokeversion är ofta en annan inspelning. Om texten kommer för tidigt eller för sent med den flyttar du den med − och +: varje version behåller sin egen.',
      altRemove: 'Klara dig utan den', altBad: 'Det är ingen länk till en video på YouTube.', altSame: 'Det är videon med sångaren.',
      helpBody: [
        ['Välj en låt', ['Klistra in en länk till en video på YouTube eller YouTube Music, eller skriv en låts namn och välj bland musikvideorna som hittas. Sökningen känner till de låtar som Wikidata har en video för; alla andra videor öppnas med sin länk.',
          'Eller öppna en egen musikfil, en MP3, M4A, FLAC eller WAV eller vad din webbläsare annars spelar, med ”Öppna en musikfil…” eller genom att släppa den på sidan. Sidan spelar den själv och skickar den ingenstans.',
          'En låt du har sjungit sparas under ”Dina låtar”, i den här webbläsaren, med texten så som du lämnade den. En musikfil sparas med sin låt, så att låten går att öppna igen; när de sparade filerna blir mer än 600 MB ber de låtar som sjöngs för längst sedan om sin fil på nytt.']],
        ['Texten', ['Sidan slår upp texten i LRCLIB, en fri databas med låttexter tidsatta rad för rad, med hjälp av videons titel, eller av vad en musikfil säger att den heter (dess namn, där den inte säger mer). Texten visas under videon: raden att sjunga i mitten, som fylls med färg medan den sjungs, och de nästa under den. Tre prickar räknar in dig efter en tystnad.',
          'När texten kommer för tidigt eller för sent flyttar du den med − och +; håll knappen nere så fortsätter den. En video börjar ofta med något som inspelningen inte hade, och då ligger varje rad lika mycket fel: tryck på ”Första raden nu” i samma ögonblick som första raden sjungs, så flyttas hela texten så att den stämmer.',
          'Databasen har ofta en låt i flera inspelningar. Sidan tar den som är lika lång som videon; ”En annan text…” visar alla, med hur lång var och en är och när dess första rad kommer. När texten hör till en annan låt, eller ingen hittas, väljer du ”En annan text…” eller ”Sök efter texten”. En musikfil som inte nämner någon artist får text bara där dess namn är en låts och filen är lika lång som låtens inspelning; heter den ”Artist - Låt” hittas texten säkrast.',
          'Hur en rads tid delas mellan dess ord är sidans egen uppskattning, efter stavelserna: databasen tidsätter rader, inte ord.']],
        ['Sjung något annat', ['”Ändra texten” öppnar texten bredvid videon. Skriv över vilken rad som helst: den behåller sin tid. ”Ny text…” tar en hel text på en gång.',
          'För att sätta tiderna själv väljer du ”Tidsätt raderna”: låten spelas, och du trycker på mellanslag när varje rad börjar. En rads tid kan också skrivas in, som 1:23,45.',
          '”Spara…” skriver låten till en fil, som öppnas här igen på vilken dator som helst.']],
        ['Utan sångaren', ['En sida kan inte sänka rösten i YouTubes spelare: den får allt ljud eller inget, och YouTubes villkor låter ingen plocka isär en videos ljud. Många låtar har däremot en video utan rösten, en instrumental version eller en karaokeversion: ge sidan dess länk en gång, så växlar omkopplaren ”Med sångaren / Utan” mellan de två.',
          'En egen musikfil är en annan sak, eftersom sidan spelar den själv. ”Sänk sångaren…” skiljer sångarens röst från musiken med en tränad modell, på din egen enhet. Därefter bestämmer ett reglage hur mycket av sångaren som hörs. Det blir bra men inte perfekt: ett spår av rösten kan finnas kvar.',
          'Det finns två modeller att välja mellan. Spleeter, från Deezer Research, är den snabba och lilla: 94 MB hämtas första gången, och en låt tar från ett tjugotal sekunder till några minuter. Demucs, från Meta, lämnar mindre av rösten kvar i musiken: 203 MB hämtas, och en låt tar ungefär en halv minut där webbläsaren låter sidan använda grafikprocessorn (WebGPU), och längre än låten själv där den inte gör det. Spleeters tränade modell är fri för vem som helst att använda. Om Demucs skriver de som har gjort den att licensen är oklar, eftersom en del av musiken den lärde sig av bara var till för forskning; sidan hämtar den bara om du väljer den. En låt som är gjord med den ena kan göras om med den andra.',
          'Har du samma inspelning utan sångare som en andra fil öppnar du den där i stället: reglaget rör sig då mellan de två filerna.',
          'Det som en modell lämnar kvar av en låt, musiken utan sin sångare, kan sparas som en egen fil: med ”Spara musiken utan sångaren”, i dialogrutan som ”…” bredvid reglaget öppnar, eller med ”Spara…” där texten ändras. Det är en WAV-fil, omkring 10 MB per minut, som går att spela var som helst. Öppnad här för sig är den låten utan att någon sjunger; öppnad som den andra filen till låten den gjordes av ger den låten dess reglage tillbaka utan att något behöver räknas ut.',
          'Reglaget med högtalaren sänker eller höjer musiken.']],
        ['Videon', ['Videon spelas i YouTubes egen spelare, med dess egna reglage och, ibland, dess reklam. Den här sidan har stängt av spelarens egen helskärmsknapp, eftersom texten inte skulle synas med den: använd sidans, uppe till höger. YouTubes användarvillkor (youtube.com/t/terms) och Googles integritetspolicy (policies.google.com/privacy) gäller för spelaren.',
          'Vissa videor kan inte spelas utanför YouTube: deras ägare har bestämt det. En annan uppladdning av samma låt går oftast bra.']],
        ['Tangenter', ['Mellanslag spelar och pausar. Pilarna vänster och höger flyttar fem sekunder.']],
      ],
    },
  };

  // ── What the page keeps, and what is going on ────────────────────────────
  let lang = 'en';
  let store = { lang: '', vol: 100, big: false, old: false, model: 'spleeter', songs: [] };
  const st = {
    view: 'start',
    song: null,           // the song on the stage
    rows: [],             // its lines as they are sung (KA_MODEL.compile)
    words: 'none',        // 'looking' | 'ok' | 'plain' (words with no times) | 'none' | 'failed'
    play: 'idle',         // 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'blocked' | 'failed'
    fail: 0,              // why a video failed: YouTube's number, or -1 for a player that did not load
    edit: false, tap: false, tapAt: -1, tapLast: -1, sel: -1,
    found: [],            // the database's answers at the last lookup
    auto: [],             // those of the page's own lookup for this song (found may be a search's, in "Other words")
    synced: null,         // "First line now" a moment ago: {was, alt, at}, to be undone
    results: null,        // a search's hits
    query: '', busy: false, note: '',
  };
  const view = { focus: -2, state: '', count: -1, fillRow: -1, fillTo: 0, lineEls: [], wordEls: [], clock: '', dur: '', seekHeld: false, editRow: -1 };
  let lookup = 0;         // which lookup of words is the latest
  let asked = null;       // what the page's own question does on yes
  let raf = 0;

  const byId = (id) => document.getElementById(id);
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function t(key, vars) {
    let s = WORDS[lang][key];
    if (s === undefined) s = WORDS.en[key];
    if (s === undefined) { if (!test.missed.includes(key)) test.missed.push(key); return key; }
    return vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : vars[k])) : s;
  }

  function applyWords() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t(e.dataset.t); });
    document.querySelectorAll('[data-t-label]').forEach((e) => { const s = t(e.dataset.tLabel); e.setAttribute('aria-label', s); if (e.hasAttribute('title')) e.title = s; });
    document.querySelectorAll('[data-t-title]').forEach((e) => { e.title = t(e.dataset.tTitle); });
    document.querySelectorAll('[data-t-ph]').forEach((e) => { e.placeholder = t(e.dataset.tPh); });
    const other = byId('ka-langbtn');
    other.textContent = t('otherLang');
    other.lang = lang === 'sv' ? 'en' : 'sv';
    renderHelp();
  }

  function loadStore() {
    let o = null;
    try { o = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { o = null; }
    if (!o || typeof o !== 'object') o = {};
    store = {
      lang: o.lang === 'sv' || o.lang === 'en' ? o.lang : '',
      vol: Number.isFinite(Number(o.vol)) ? Math.min(100, Math.max(0, Math.round(Number(o.vol)))) : 100,
      big: !!o.big, old: !!o.old,
      model: o.model === 'demucs' ? 'demucs' : 'spleeter',       // the model last chosen to tell a singer from the music
      songs: (Array.isArray(o.songs) ? o.songs : []).map(M.song).filter(Boolean).slice(0, KEEP),
    };
    // the song that this page's first version kept, taken over once
    if (!store.old) {
      store.old = true;
      try {
        const was = M.fromOld(JSON.parse(localStorage.getItem(OLD_STORE) || 'null'));
        if (was && !store.songs.some((s) => s.v === was.v)) { was.at = Date.now(); store.songs.push(was); }
      } catch (e) { /* nothing kept, or nothing to read */ }
      saveStore();
    }
  }
  function saveStore() {
    clearTimeout(saveStore.timer);
    saveStore.timer = 0;
    try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* for this visit only */ }
  }
  function saveSoon() {
    if (!saveStore.timer) saveStore.timer = setTimeout(saveStore, 400);
  }

  const songOf = (v) => store.songs.find((s) => s.v === v) || null;
  const announce = (s) => { const box = byId('ka-say'); box.textContent = ''; box.textContent = s; };      // to those who listen to the page
  // What plays the song on the stage: YouTube's player, or the page's own for a music file.
  const player = () => (M.isFile(st.song) ? deck : tube);
  // A text that speaks of "this video" has one for a music file beside it.
  const tk = (key, vars) => t(M.isFile(st.song) && WORDS.en[key + 'File'] !== undefined ? key + 'File' : key, vars);
  const nameOf = (sg) => sg.name || sg.title || sg.v;
  const byOf = (sg) => sg.artist || M.channelName(sg.by) || '';
  const edited = (sg) => !!sg.orig && JSON.stringify(sg.orig) !== JSON.stringify(sg.lines);
  const vidNow = () => (st.song ? (st.song.useAlt && st.song.alt ? st.song.alt.v : st.song.v) : null);
  const shiftNow = () => (st.song ? (st.song.useAlt && st.song.alt ? st.song.alt.shift : st.song.shift) : 0);
  const setShift = (sg, s) => { if (sg.useAlt && sg.alt) sg.alt.shift = s; else sg.shift = s; };
  const HOLD_AFTER_MS = 350, HOLD_EVERY_MS = 60, UNDO_MS = 15000;
  let syncTimer = 0;
  // What "First line now" did can no longer be undone: the line under the controls says whose words they are again.
  function unsync() {
    clearTimeout(syncTimer);
    st.synced = null;
  }
  // The first line is being sung now: every line moves by as much as that one has to. A video with an
  // introduction that the recording did not have is out by the introduction's length, which no step of a
  // tenth of a second is for. What it did stays to be undone for a while.
  function syncFirst() {
    const sg = st.song;
    const first = sg ? M.firstSung(sg.lines) : null;
    if (first === null || byId('ka-syncbtn').disabled) return;
    const was = shiftNow();
    const s = Math.max(-600, Math.min(600, Math.round((songTime() - first) * 10) / 10));
    unsync();
    setShift(sg, s);
    st.synced = { was, alt: !!(sg.useAlt && sg.alt), at: Math.max(0, first + s) };
    syncTimer = setTimeout(() => { st.synced = null; renderWords(); }, UNDO_MS);
    wordsChanged(false);
    renderShift();
  }
  const round2 = (x) => Math.round(x * 100) / 100;

  // ── The network ──────────────────────────────────────────────────────────
  async function getJson(url) {
    if (test.fetch) return test.fetch(url);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), NET_MS);
    try {
      const r = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally {
      clearTimeout(timer);
    }
  }
  const query = (base, params) => base + '?' + new URLSearchParams(params).toString();

  // A video's title and channel: from YouTube's own answer about a link,
  // or else from the player, which knows them once it has the video (a few
  // seconds at the most).
  async function videoMeta(v) {
    try {
      const o = await getJson(query(OEMBED, { format: 'json', url: YT_WATCH + v }));
      if (o && o.title) return { title: String(o.title), author: String(o.author_name || '') };
    } catch (e) { /* the player may know */ }
    return new Promise((done) => {
      const end = performance.now() + PLAYER_MS;
      (function look() {
        let d = null;
        try { d = tube.v === v && tube.player && tube.player.getVideoData ? tube.player.getVideoData() : null; } catch (e) { d = null; }
        if (d && d.title && d.video_id === v) done({ title: String(d.title), author: String(d.author || '') });
        else if (performance.now() >= end || tube.v !== v) done({ title: '', author: '' });     // nobody knows, or another video is on
        else setTimeout(look, 150);
      })();
    });
  }

  // Music videos by a song's name: Wikidata's search, among the entries with
  // a video on YouTube and a performer; then those entries, then the
  // performers' names.
  async function searchSongs(q) {
    const words = String(q).replace(/["\\:()]/g, ' ').replace(/\s+/g, ' ').trim();
    const a = await getJson(query(WIKIDATA, { action: 'query', list: 'search', srsearch: 'haswbstatement:P1651 haswbstatement:P175 ' + words, srnamespace: '0', srlimit: '14', srprop: '', format: 'json', origin: '*' }));
    const ids = ((a && a.query && a.query.search) || []).map((h) => String(h.title)).filter((x) => /^Q\d+$/.test(x));
    if (!ids.length) return [];
    const b = await getJson(query(WIKIDATA, { action: 'wbgetentities', ids: ids.join('|'), props: 'labels|descriptions|claims|sitelinks', languages: 'en|mul|sv', format: 'json', origin: '*' }));
    const hits = M.wikidataHits(ids, b && b.entities);
    const who = [...new Set(hits.flatMap((h) => h.by))].slice(0, 50);
    let names = {};
    if (who.length) {
      try {
        const c = await getJson(query(WIKIDATA, { action: 'wbgetentities', ids: who.join('|'), props: 'labels', languages: 'en|mul|sv', format: 'json', origin: '*' }));
        names = M.wikidataNames(c && c.entities);
      } catch (e) { /* the songs are shown without who sings them */ }
    }
    return hits.map((h) => ({ v: h.v, name: h.name, artist: h.by.map((id) => names[id]).filter(Boolean).join(', '), year: h.year, note: h.note }));
  }

  // ── YouTube's player ─────────────────────────────────────────────────────
  const tube = {
    player: null,
    ready: null,          // a promise: the player is in the page and answers
    v: null,              // the video it was last handed
    resume: false,        // paused because a dialog came over it: to play on when that is gone
    pending: null,        // a video to hand over once no dialog is in the way
    blockTimer: 0,

    // The player, made once. test.YT stands in for YouTube's own script.
    ensure() {
      if (tube.ready) return tube.ready;
      tube.ready = new Promise((done, fail) => {
        const make = (YT) => {
          tube.player = new YT.Player('ka-yt', {
            host: YT_HOST,
            width: '100%',
            height: '100%',
            playerVars: { playsinline: 1, rel: 0, iv_load_policy: 3, fs: 0, hl: lang, origin: location.origin },
            events: {
              onReady: () => done(),
              onStateChange: (e) => tube.told(e.data),
              onError: (e) => { st.fail = Number(e && e.data) || 1; setPlay('failed'); },
              onAutoplayBlocked: () => { if (st.play === 'loading') setPlay('blocked'); },
            },
          });
        };
        if (test.YT) { make(test.YT); return; }
        if (window.YT && window.YT.Player) { make(window.YT); return; }
        const before = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => {
          if (typeof before === 'function') before();
          make(window.YT);
        };
        const s = document.createElement('script');
        s.src = YT_API;
        s.onerror = () => { tube.ready = null; s.remove(); fail(new Error('YouTube’s player did not load')); };
        document.head.append(s);
      });
      return tube.ready;
    },
    live() { return !!(tube.player && tube.v && tube.player.getCurrentTime); },
    told(s) {
      if (st.view !== 'stage' || !tube.v) return;
      if (s === 1) {
        setPlay('playing');
        if (covered()) { tube.resume = true; tube.player.pauseVideo(); }
      } else if (s === 2) setPlay('paused');
      else if (s === 0) setPlay('ended');
      else if (s === 5) { if (st.play !== 'failed' && st.play !== 'blocked') setPlay('idle'); }
      else if (s === 3) { if (st.play === 'idle' || st.play === 'blocked' || st.play === 'ended') setPlay('loading'); }
    },
    // Hands the player a video: to play at once (after a press on the page),
    // or to wait, ready, for one.
    load(v, at, play) {
      tube.v = v;
      tube.resume = false;
      clearTimeout(tube.blockTimer);
      st.fail = 0;
      setPlay(play ? 'loading' : 'idle');
      tube.pending = null;
      // The player is handed a video only in sight: under a dialog the video
      // waits until the dialog is gone (coverChanged hands it over then).
      const hand = () => {
        if (tube.v !== v || st.view !== 'stage') return;
        if (covered()) { tube.pending = hand; return; }
        byId('ka-ytbox').classList.remove('is-away');     // a dialog shut a moment ago may not have said so yet
        byId('ka-veil').hidden = true;
        tube.volume(store.vol);
        const what = { videoId: v, startSeconds: Math.max(0, at || 0) };
        if (!play) { tube.player.cueVideoById(what); return; }
        tube.player.loadVideoById(what);
        tube.blockTimer = setTimeout(() => {
          // neither started nor refused aloud: a browser that wants a press first
          const s = tube.player.getPlayerState ? tube.player.getPlayerState() : null;
          if (tube.v === v && st.play === 'loading' && (s === -1 || s === 5)) setPlay('blocked');
        }, test.blockMs || BLOCK_MS);
      };
      tube.ensure().then(hand, () => { if (tube.v === v) { st.fail = -1; setPlay('failed'); } });
    },
    play() {
      if (!tube.live()) { if (st.play === 'failed' && st.fail === -1 && st.song) tube.load(vidNow(), 0, true); return; }
      if (st.play === 'ended') tube.player.seekTo(0, true);
      if (st.play === 'blocked' || st.play === 'idle' || st.play === 'ended') setPlay('loading');
      tube.player.playVideo();
    },
    pause() { if (tube.live()) tube.player.pauseVideo(); },
    seek(s) {
      if (!tube.live()) return;
      tube.player.seekTo(Math.max(0, s), true);
      anchor.raw = -1;
      if (st.play === 'ended') setPlay('paused');
    },
    stop() {
      clearTimeout(tube.blockTimer);
      if (tube.player && tube.v) { try { tube.player.stopVideo(); } catch (e) { /* nothing playing */ } }
      tube.v = null;
      tube.resume = false;
      tube.pending = null;
    },
    time() { return tube.live() ? Number(tube.player.getCurrentTime()) || 0 : 0; },
    duration() { return tube.live() && tube.player.getDuration ? Number(tube.player.getDuration()) || 0 : 0; },
    volume(v) {
      if (!tube.player || !tube.player.setVolume) return;
      tube.player.setVolume(v);
      if (v > 0 && tube.player.unMute) tube.player.unMute();
      if (v <= 0 && tube.player.mute) tube.player.mute();
    },
  };

  // ── A music file: what is kept of it ─────────────────────────────────────
  // A song's sound is far more than localStorage holds: the file's bytes, the
  // singer's voice told from them and a second file are kept in the
  // browser's database (IndexedDB), under the song's id. 'meta' says how
  // many bytes each song has there and when it was last sung, so that the
  // oldest can go when there is more than KEEP_BYTES. A browser that keeps
  // nothing (a private window) plays the song all the same, this once.
  const vault = {
    opening: null,
    kept: new Map(),      // song id -> {id, at, file, voice, pair}: the bytes kept of each
    open() {
      if (vault.opening) return vault.opening;
      vault.opening = new Promise((done) => {
        let req;
        try { req = indexedDB.open(DB, 1); } catch (e) { done(null); return; }
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio');
          if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
        };
        req.onsuccess = () => done(req.result);
        req.onerror = () => done(null);
        req.onblocked = () => done(null);
      });
      return vault.opening;
    },
    // One transaction: work(t, set) asks, and what set() was handed is the answer once all of it is done (null where it is not).
    async tx(stores, mode, work) {
      const db = await vault.open();
      if (!db) return null;
      return new Promise((done) => {
        let out = null, t;
        try { t = db.transaction(stores, mode); } catch (e) { done(null); return; }
        t.oncomplete = () => done(out);
        t.onabort = () => done(null);
        t.onerror = () => done(null);
        try { work(t, (v) => { out = v; }); } catch (e) { try { t.abort(); } catch (x) { /* done with already */ } }
      });
    },
    async load() {
      const all = await vault.tx('meta', 'readonly', (t, set) => { const r = t.objectStore('meta').getAll(); r.onsuccess = () => set(r.result); });
      vault.kept = new Map((all || []).filter((m) => m && M.FILE_ID.test(String(m.id))).map((m) => [m.id, m]));
    },
    has(id) { const m = vault.kept.get(id); return !!(m && m.file > 0); },
    read(id, part) {
      return vault.tx('audio', 'readonly', (t, set) => { const r = t.objectStore('audio').get(id + '/' + part); r.onsuccess = () => set(r.result || null); });
    },
    // part: 'file' {bytes, name}, 'voice' {l, r} (16 bits a sample, 44.1 kHz) or 'pair' {bytes, name}
    async keep(id, part, value, bytes) {
      const m = Object.assign({ id, at: 0, file: 0, voice: 0, pair: 0 }, vault.kept.get(id));
      m[part] = bytes;
      m.at = Date.now();
      const ok = await vault.tx(['audio', 'meta'], 'readwrite', (t, set) => {
        t.objectStore('audio').put(value, id + '/' + part);
        t.objectStore('meta').put(m);
        set(true);
      });
      if (!ok) return false;
      vault.kept.set(id, m);
      await vault.trim(id);
      return true;
    },
    async drop(id, part) {
      const m = vault.kept.get(id);
      const parts = part ? [part] : ['file', 'voice', 'pair'];
      const left = m && part ? Object.assign({}, m, { [part]: 0 }) : null;
      await vault.tx(['audio', 'meta'], 'readwrite', (t) => {
        for (const p of parts) t.objectStore('audio').delete(id + '/' + p);
        if (left) t.objectStore('meta').put(left); else t.objectStore('meta').delete(id);
      });
      if (left) vault.kept.set(id, left); else vault.kept.delete(id);
    },
    touch(id) {
      const m = vault.kept.get(id);
      if (!m) return;
      m.at = Date.now();
      vault.tx('meta', 'readwrite', (t) => { t.objectStore('meta').put(m); });
    },
    // No more than KEEP_BYTES in all: the songs sung longest ago lose their sound first, never the one named.
    async trim(keepId) {
      const size = (m) => (m.file || 0) + (m.voice || 0) + (m.pair || 0);
      let total = 0;
      for (const m of vault.kept.values()) total += size(m);
      const old = [...vault.kept.values()].filter((m) => m.id !== keepId).sort((a, b) => a.at - b.at);
      while (total > (test.keepBytes || KEEP_BYTES) && old.length) {
        const m = old.shift();
        total -= size(m);
        await vault.drop(m.id);
      }
    },
    // The sound of songs that are in the list no more.
    async sweep() {
      for (const id of [...vault.kept.keys()]) if (!songOf(id)) await vault.drop(id);
    },
  };

  // A music file's bytes as sound: two channels at 44.1 kHz, whatever the file has.
  function decode(bytes) {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OC) return Promise.reject(new Error('no Web Audio'));
    const ctx = new OC(2, 1, RATE);
    return new Promise((done, fail) => {
      const p = ctx.decodeAudioData(bytes.slice(0), done, fail);      // a copy: the decoder keeps what it is handed
      if (p && p.then) p.then(done, fail);
    }).then((a) => {
      if (!a || !(a.length > 0)) throw new Error('no sound');
      if (a.numberOfChannels === 2 && a.sampleRate === RATE) return a;
      const out = ctx.createBuffer(2, a.length, a.sampleRate);
      out.copyToChannel(a.getChannelData(0), 0);
      out.copyToChannel(a.getChannelData(a.numberOfChannels > 1 ? 1 : 0), 1);
      return out;
    });
  }

  // By how many samples a second file begins later than the first, where the two are the same recording: the
  // shift at which their sound agrees best, sought over three quarters of a second either way, first roughly
  // (one sample in 32), then to the sample. 0 where they agree nowhere.
  function lagOf(a, b) {
    const mono = (buf, from, n, step) => {
      const l = buf.getChannelData(0), r = buf.getChannelData(1);
      const out = new Float32Array(Math.max(0, Math.floor(n / step)));
      for (let i = 0; i < out.length; i++) {
        let s = 0;
        const at = from + i * step;
        for (let k = 0; k < step; k++) { const j = at + k; if (j >= 0 && j < l.length) s += l[j] + r[j]; }
        out[i] = s / (2 * step);
      }
      return out;
    };
    const best = (x, y, lo, hi) => {      // the d in lo..hi for which y[i + d] is most like x[i]
      let top = -Infinity, at = 0;
      for (let d = lo; d <= hi; d++) {
        let xy = 0, yy = 0;
        for (let i = Math.max(0, -d); i < x.length && i + d < y.length; i++) { xy += x[i] * y[i + d]; yy += y[i + d] * y[i + d]; }
        const c = yy > 0 ? xy / Math.sqrt(yy) : -Infinity;
        if (c > top) { top = c; at = d; }
      }
      let xx = 0;
      for (let i = 0; i < x.length; i++) xx += x[i] * x[i];
      return { at, like: xx > 0 && Number.isFinite(top) ? top / Math.sqrt(xx) : 0 };
    };
    const n = Math.min(a.length, b.length);
    const span = Math.min(n, 30 * RATE);
    const from = Math.floor((n - span) / 2);
    const STEP = 32, reach = Math.round(0.75 * RATE / STEP);
    const rough = best(mono(a, from, span, STEP), mono(b, from - reach * STEP, span + 2 * reach * STEP, STEP), 0, 2 * reach);
    if (rough.like < 0.3) return 0;
    const near = (rough.at - reach) * STEP;
    const fine = Math.min(n, 5 * RATE), mid = Math.floor((n - fine) / 2), pad = 2 * STEP;
    const exact = best(mono(a, mid, fine, 1), mono(b, mid + near - pad, fine + 2 * pad, 1), 0, 2 * pad);
    return exact.like < 0.3 ? 0 : near + exact.at - pad;
  }

  // ── A music file's own player ────────────────────────────────────────────
  // A song from a file is played by the page itself (Web Audio), which so has
  // the sound in hand: one or two tracks in step, each as loud as it is set.
  // With the singer told from the music the tracks are the music without
  // the voice (the file less the voice, worked out here once) and the voice;
  // with a second file, the file and the song without its singer; else the
  // file alone. Tracks are begun at the same moment from the same place, so
  // they stay in step to the sample.
  const deck = {
    ctx: null, bus: null, out: null, meter: null,
    id: null,             // the song whose sound is in hand
    mix: null,            // the file's sound
    voice: null, rest: null,     // the singer alone, and the file without the singer
    second: null,         // a second file: the song without its singer
    nodes: [],            // what sounds now: [{src, gain}]
    on: false, t0: 0, from: 0, run: 0, asked: 0, blockTimer: 0,

    // The sound's way out. Made, and started, at a press: a browser lets a page make no sound before one.
    wake() {
      if (!deck.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        try { deck.ctx = new AC({ latencyHint: 'playback' }); } catch (e) { try { deck.ctx = new AC(); } catch (x) { return false; } }
        deck.bus = deck.ctx.createGain();
        deck.meter = deck.ctx.createAnalyser();
        deck.meter.fftSize = 2048;
        deck.meter.smoothingTimeConstant = 0.78;
        deck.out = deck.ctx.createGain();
        deck.bus.connect(deck.meter);
        deck.meter.connect(deck.out);
        deck.out.connect(deck.ctx.destination);
        deck.volume(store.vol);
        // a phone's switch for silence is for its ringing, not for a song somebody has asked for (Safari on a phone: a page's
        // sound made this way is else silent with it)
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* as it was */ }
      }
      if (deck.ctx.state !== 'running') { try { const p = deck.ctx.resume(); if (p && p.catch) p.catch(() => { /* not yet: a press will */ }); } catch (e) { /* the same */ } }
      return true;
    },
    live() { return !!(deck.mix && st.song && st.song.v === deck.id); },
    tracks(sg) {
      const level = sg.singer / 100;
      if (sg.voice === 'split' && deck.voice && deck.rest) return [{ buf: deck.rest, gain: 1, lag: 0 }, { buf: deck.voice, gain: level, lag: 0 }];
      if (sg.voice === 'file' && deck.second) return [{ buf: deck.mix, gain: level, lag: 0 }, { buf: deck.second, gain: 1 - level, lag: sg.pair ? sg.pair.lag : 0 }];
      return [{ buf: deck.mix, gain: 1, lag: 0 }];
    },
    hasVoice(sg) { return !!sg && ((sg.voice === 'split' && !!deck.voice) || (sg.voice === 'file' && !!deck.second)) && deck.id === sg.v; },
    duration() { return deck.live() ? deck.mix.duration : 0; },
    // Where the tracks have got to, and where the ear has: what is begun now is heard a moment later.
    pos() { return deck.on ? Math.min(deck.mix.duration, deck.from + Math.max(0, deck.ctx.currentTime - deck.t0)) : deck.from; },
    delay() {
      const d = (Number(deck.ctx.outputLatency) || 0) + (Number(deck.ctx.baseLatency) || 0);
      return d > 0 && d < 0.6 ? d : 0;
    },
    time() {
      if (!deck.live()) return 0;
      return deck.on ? Math.max(0, deck.pos() - deck.delay()) : deck.from;
    },
    halt() {
      deck.run++;
      for (const n of deck.nodes) {
        n.src.onended = null;
        try { n.src.stop(); } catch (e) { /* never begun */ }
        try { n.src.disconnect(); n.gain.disconnect(); } catch (e) { /* gone already */ }
      }
      deck.nodes = [];
      deck.on = false;
    },
    // The tracks from where the song is, in step.
    start() {
      const sg = st.song;
      deck.halt();
      if (deck.from >= deck.mix.duration - 0.02) { deck.ended(); return; }
      const run = deck.run;
      const when = deck.ctx.currentTime + 0.04;
      deck.nodes = deck.tracks(sg).map((tr, k) => {
        const src = deck.ctx.createBufferSource(), gain = deck.ctx.createGain();
        src.buffer = tr.buf;
        gain.gain.value = tr.gain;
        src.connect(gain);
        gain.connect(deck.bus);
        const at = deck.from + tr.lag / RATE;
        if (at < 0) src.start(when - at, 0);
        else if (at < tr.buf.duration) src.start(when, at);
        if (k === 0) src.onended = () => { if (run === deck.run && deck.on) deck.ended(); };
        return { src, gain };
      });
      deck.t0 = when;
      deck.on = true;
    },
    ended() {
      deck.halt();
      deck.from = deck.mix.duration;
      setPlay('ended');
    },
    play() {
      const sg = st.song;
      if (!deck.live()) { if (st.play === 'failed' && sg && st.fail === -2) deck.load(sg, 0, true); return; }
      if (!deck.wake()) { st.fail = -4; setPlay('failed'); return; }
      if (st.play === 'ended' || deck.from >= deck.mix.duration - 0.05) deck.from = 0;
      const mine = ++deck.asked;
      const go = () => {
        if (mine !== deck.asked || st.song !== sg || !deck.live()) return;
        deck.start();
        if (deck.on) setPlay('playing');
      };
      if (deck.ctx.state === 'running') { go(); return; }
      // the browser has not let the sound out yet: it may in a moment, and does at a press
      setPlay('loading');
      deck.ctx.resume().then(() => { if (st.play === 'loading') go(); }, () => { /* the timer says so */ });
      clearTimeout(deck.blockTimer);
      deck.blockTimer = setTimeout(() => { if (mine === deck.asked && st.play === 'loading' && deck.ctx.state !== 'running') setPlay('blocked'); }, test.blockMs || 1200);
    },
    pause() {
      if (!deck.live()) return;
      deck.asked++;
      if (deck.on) { deck.from = deck.time(); deck.halt(); }
      setPlay('paused');
    },
    seek(s) {
      if (!deck.live()) return;
      const was = deck.on;
      deck.from = Math.max(0, Math.min(deck.mix.duration, Number(s) || 0));
      anchor.raw = -1;
      if (was) deck.start();
      else if (st.play === 'ended') setPlay('paused');
    },
    stop() {
      deck.asked++;
      clearTimeout(deck.blockTimer);
      deck.halt();
      deck.from = 0;
    },
    volume(v) {
      if (deck.out) deck.out.gain.value = Math.pow(Math.min(100, Math.max(0, v)) / 100, 2);      // as the ear hears it: half way is a quarter of the power's root
    },
    // The singer's level has been moved: the tracks that sound follow, without a click.
    level() {
      const sg = st.song;
      if (!sg || !deck.on) return;
      const tr = deck.tracks(sg);
      deck.nodes.forEach((n, k) => { if (tr[k]) n.gain.gain.setTargetAtTime(tr[k].gain, deck.ctx.currentTime, 0.02); });
    },
    // The tracks are others than they were (the singer told from the music, a second file, neither any more):
    // what sounds is put together anew, where the song is.
    retrack() {
      if (!deck.on) return;
      deck.from = deck.pos();
      deck.start();
    },
    // The singer's voice (16 bits a sample), and the file less it.
    setVoice(l, r) {
      const n = deck.mix.length;
      const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 1, RATE);
      const voice = ctx.createBuffer(2, n, RATE), rest = ctx.createBuffer(2, n, RATE);
      [l, r].forEach((q, c) => {
        const all = deck.mix.getChannelData(c), v = voice.getChannelData(c), x = rest.getChannelData(c);
        for (let i = 0; i < n; i++) { const s = q[i] / 32767; v[i] = s; x[i] = all[i] - s; }
      });
      deck.voice = voice;
      deck.rest = rest;
      deck.second = null;
    },
    // A song's sound is taken in hand as it was just read from its file.
    take(id, buf) {
      deck.stop();
      deck.id = id;
      deck.mix = buf;
      deck.voice = null; deck.rest = null; deck.second = null;
    },
    // A song takes the stage: its sound from what is in hand or what is kept, then what it has beside its file.
    async load(sg, at, play) {
      const id = sg.v;
      deck.stop();
      st.fail = 0;
      deck.from = Math.max(0, at || 0);
      setPlay('loading');
      if (deck.id !== id || !deck.mix) {
        deck.id = null;
        deck.mix = null; deck.voice = null; deck.rest = null; deck.second = null;
        const kept = await vault.read(id, 'file');
        if (st.song !== sg) return;
        if (!kept || !kept.bytes) { st.fail = -3; setPlay('failed'); return; }
        let buf = null;
        try { buf = await decode(kept.bytes); } catch (e) { buf = null; }
        if (st.song !== sg) return;
        if (!buf) { st.fail = -2; setPlay('failed'); return; }
        deck.id = id;
        deck.mix = buf;
        vault.touch(id);
      }
      await deck.dress(sg);
      if (st.song !== sg || deck.id !== id) return;
      renderSinger();
      paint();
      if (play) deck.play(); else setPlay('idle');
    },
    // What a song has beside its file, from what is kept. What is not there any more is no longer the song's.
    async dress(sg) {
      const id = sg.v;
      if (sg.voice === 'split' && !deck.voice) {
        const v = await vault.read(id, 'voice');
        if (deck.id !== id) return;
        const l = v && v.l ? new Int16Array(v.l) : null, r = v && v.r ? new Int16Array(v.r) : null;
        if (l && r && l.length === deck.mix.length && r.length === l.length) deck.setVoice(l, r);
        else { sg.voice = ''; saveSoon(); }
      } else if (sg.voice === 'file' && !deck.second) {
        const p = await vault.read(id, 'pair');
        let buf = null;
        if (p && p.bytes) { try { buf = await decode(p.bytes); } catch (e) { buf = null; } }
        if (deck.id !== id) return;
        if (buf) { deck.second = buf; deck.voice = null; deck.rest = null; } else { sg.voice = ''; sg.pair = null; saveSoon(); }
      }
    },
    // How loud each of the lowest frequencies sounds now, in decibels: what the bars are drawn from, and what the tests listen by.
    hear() {
      if (!deck.meter) return null;
      const a = new Float32Array(deck.meter.frequencyBinCount);
      deck.meter.getFloatFrequencyData(a);
      return { hz: deck.ctx.sampleRate / deck.meter.fftSize, db: a };
    },
  };

  // ── The singer told from the music ───────────────────────────────────────
  // The work is a worker's (karaoke-split-worker.js): it fetches a trained
  // model, checks it, and answers with the voice. One song at a time; it
  // goes on while another song is sung, and what comes of it is the song's
  // to keep. There are two models: Spleeter's, and Demucs's for whoever
  // chooses it.
  const splitter = {
    worker: null, sg: null, token: 0,
    model: '',            // 'spleeter' | 'demucs': the one at work
    engine: '',           // 'webgpu' | 'wasm', once the worker has said what runs the model
    phase: '',            // 'fetch' (the model on its way) | 'work'
    loaded: 0, total: 0, done: 0, of: 0, began: 0,
    at: 0,                // when the part last done was done
    error: '', errorFor: null,
    start(sg, model) {
      if (splitter.sg || !deck.live() || deck.id !== sg.v) return;
      const by = model === 'demucs' ? 'demucs' : 'spleeter';
      const files = by === 'demucs' ? test.demucsFiles || DEMUCS_FILES : test.splitFiles || SPLIT_FILES;
      Object.assign(splitter, { sg, model: by, engine: '', phase: 'fetch', loaded: 0, total: Object.values(files).reduce((n, f) => n + f.size, 0), done: 0, of: 0, began: 0, at: 0, error: '', errorFor: null });
      const token = ++splitter.token;
      const left = deck.mix.getChannelData(0).slice(), right = deck.mix.getChannelData(1).slice();
      const told = (m) => { if (token === splitter.token) splitter.told(m); };
      if (test.split) {
        test.split(left, right, told, by).then((v) => told({ type: 'done', left: v.left, right: v.right }), (e) => told({ type: 'error', kind: (e && e.kind) || 'engine' }));
      } else {
        try {
          const w = new Worker(test.splitWorker || SPLIT_WORKER, { type: 'module' });
          splitter.worker = w;
          w.onmessage = (e) => told(e.data || {});
          w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); told({ type: 'error', kind: 'engine' }); };
          w.postMessage({ type: 'split', model: by, files, left, right, high: 'band', engine: test.splitEngine || '', wait: test.splitWait || 0 }, [left.buffer, right.buffer]);
        } catch (e) { told({ type: 'error', kind: 'engine' }); return; }
      }
      renderSinger();
    },
    told(m) {
      const sg = splitter.sg;
      if (!sg) return;
      if (m.type === 'fetch') { splitter.loaded = m.loaded; splitter.total = m.total || splitter.total; }
      else if (m.type === 'ready') splitter.engine = m.engine === 'webgpu' ? 'webgpu' : 'wasm';
      else if (m.type === 'progress') {
        if (splitter.phase !== 'work') { splitter.phase = 'work'; splitter.began = performance.now(); }
        splitter.done = m.done; splitter.of = m.of; splitter.at = performance.now();
      } else if (m.type === 'done') { const by = splitter.model; splitter.end(); voiceTold(sg, m.left, m.right, by); return; }
      else if (m.type === 'error') { splitter.end(); splitter.error = m.kind || 'engine'; splitter.errorFor = sg; }
      renderSinger();
    },
    end() {
      splitter.token++;
      if (splitter.worker) { try { splitter.worker.terminate(); } catch (e) { /* gone */ } }
      splitter.worker = null;
      splitter.sg = null;
      splitter.phase = '';
    },
    stop() {
      splitter.end();
      splitter.error = '';
      renderSinger();
    },
    // How far it has come, of 1; and how long is left, in seconds, once that can be said.
    part() {
      if (splitter.phase === 'fetch') return splitter.total > 0 ? Math.min(1, splitter.loaded / splitter.total) : 0;
      return splitter.of > 0 ? splitter.done / splitter.of : 0;
    },
    // (What is left is what the parts not done will take at the pace of those done, less the time
    // gone since the last of them: where a part takes long, it counts down meanwhile and not up.)
    left() {
      if (splitter.phase !== 'work' || splitter.done < 1 || splitter.done >= splitter.of) return null;
      const each = (splitter.at - splitter.began) / splitter.done;
      return Math.max(0, each * (splitter.of - splitter.done) - (performance.now() - splitter.at)) / 1000;
    },
  };

  // The voice has been told from the music: it is the song's from now on, kept with it, and the singer is
  // turned off (that is what was asked for; the slider brings the voice back).
  function voiceTold(sg, l, r, by) {
    if (!(l instanceof Int16Array) || !(r instanceof Int16Array) || l.length !== r.length || !l.length) {
      splitter.error = 'engine'; splitter.errorFor = sg;
      renderSinger();
      return;
    }
    sg.voice = 'split';
    sg.model = by === 'demucs' ? 'demucs' : 'spleeter';
    sg.pair = null;
    sg.singer = 0;
    saveSoon();
    vault.keep(sg.v, 'voice', { l: l.buffer.slice(0), r: r.buffer.slice(0) }, l.byteLength + r.byteLength).then(() => vault.drop(sg.v, 'pair'));
    if (deck.id === sg.v && deck.mix && deck.mix.length === l.length) {
      deck.setVoice(l, r);
      if (st.song === sg) deck.retrack();
    }
    if (st.song === sg) announce(t('singerReady'));
    renderSinger();
    if (st.view === 'start') renderStart();
  }

  // A second file: the same recording without its singer. The slider then moves between the two.
  async function openPair(file) {
    const sg = st.song;
    const note = (s) => { byId('ka-singernote').textContent = s; };
    if (!sg || !M.isFile(sg) || !deck.live()) return;
    note(t('reading'));
    let bytes = null, buf = null;
    try { bytes = await file.arrayBuffer(); buf = await decode(bytes); } catch (e) { buf = null; }
    if (st.song !== sg || !deck.live()) return;
    if (!buf) { note(t('fileNoMusic')); return; }
    if (M.fileId(new Uint8Array(bytes)) === sg.v) { note(t('pairSame')); return; }
    const off = buf.duration - deck.mix.duration;
    if (Math.abs(off) > 1) { note(t(off < 0 ? 'pairShorter' : 'pairLonger', { d: M.clock(Math.abs(off)) })); return; }
    if (splitter.sg === sg) splitter.stop();
    if (splitter.errorFor === sg) splitter.error = '';
    sg.voice = 'file';
    sg.model = '';
    sg.pair = { name: String(file.name || '').slice(0, 200), lag: lagOf(deck.mix, buf) };
    sg.singer = 0;
    saveSoon();
    vault.keep(sg.v, 'pair', { bytes, name: sg.pair.name }, bytes.byteLength).then(() => vault.drop(sg.v, 'voice'));
    deck.second = buf;
    deck.voice = null; deck.rest = null;
    deck.retrack();
    note('');
    announce(t('singerReady'));
    renderSinger();
  }

  // The song goes without what turned its singer down: the file alone again.
  function dropVoice() {
    const sg = st.song;
    if (!sg || !M.isFile(sg)) return;
    if (splitter.errorFor === sg) splitter.error = '';
    sg.voice = '';
    sg.model = '';
    sg.pair = null;
    sg.singer = 100;
    saveSoon();
    vault.drop(sg.v, 'voice').then(() => vault.drop(sg.v, 'pair'));
    if (deck.id === sg.v) { deck.voice = null; deck.rest = null; deck.second = null; deck.retrack(); }
    renderSinger();
  }

  // A music file is opened: read, told from any other by what is in it, and on the stage.
  async function openMusic(file) {
    const note = (s) => { st.note = s; if (st.view === 'start') renderStart(); };
    if (!file) return;
    if (file.size > (test.maxBytes || MAX_BYTES)) { note(t('fileTooBig')); return; }
    deck.wake();
    const mine = ++reading;
    st.busy = true;
    note(t('reading'));
    let bytes = null, buf = null;
    try { bytes = await file.arrayBuffer(); buf = await decode(bytes); } catch (e) { buf = null; }
    if (mine !== reading) return;
    st.busy = false;
    if (!buf) { note(t('fileNoMusic')); return; }
    if (buf.duration > (test.maxSecs || MAX_SECS)) { note(t('fileTooLong', { m: Math.round(MAX_SECS / 60) })); return; }
    const u8 = new Uint8Array(bytes);
    const id = M.fileId(u8);
    let sg = songOf(id);
    if (!sg) {
      const tags = M.audioTags(u8);
      sg = M.song({ v: id, title: tags.title || M.fileTitle(file.name), by: tags.artist, file: { name: file.name, size: file.size } });
      if (tags.title && tags.artist) { sg.name = tags.title; sg.artist = tags.artist; }
    } else if (!sg.file.name) sg.file = { name: String(file.name || '').slice(0, 200), size: file.size };
    st.note = '';
    st.results = null;
    deck.take(id, buf);
    vault.keep(id, 'file', { bytes, name: sg.file.name }, bytes.byteLength).then(() => { if (st.view === 'start') renderStart(); });
    openSong(id, { play: true, song: sg });
  }
  let reading = 0;

  // A file handed to the page, by a button or dropped on it: a song of this page's or words (text), or music.
  function takeFile(f) {
    if (!f) return;
    const text = /\.(json|lrc|txt)$/i.test(f.name || '') || /^(text\/|application\/json)/.test(f.type || '');
    if (text) f.text().then(opened, () => opened(''));
    else openMusic(f);
  }

  // The music's own bars, in the screen's place. Answers whether they are still on their way down: the
  // song paused, they sink to rest, and the drawing goes on until they have.
  const bars = { n: 40, level: null, ink: null };
  function drawBars() {
    const cv = byId('ka-bars');
    if (!cv || byId('ka-deck').hidden) return;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); bars.ink = null; }
    const g = cv.getContext('2d');
    if (!g) return;
    if (!bars.level) bars.level = new Float32Array(bars.n);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const heard = deck.on && !still ? deck.hear() : null;
    for (let k = 0; k < bars.n; k++) {
      let want = 0.06;
      if (heard) {
        // forty bars from 50 Hz to 12 kHz, each the loudest of its frequencies
        const lo = 50 * Math.pow(240, k / bars.n), hi = 50 * Math.pow(240, (k + 1) / bars.n);
        let top = -140;
        for (let b = Math.max(1, Math.floor(lo / heard.hz)); b <= Math.min(heard.db.length - 1, Math.ceil(hi / heard.hz)); b++) if (heard.db[b] > top) top = heard.db[b];
        want = Math.max(0.06, Math.min(1, (top + 92) / 72));
      }
      bars.level[k] = want > bars.level[k] ? want : Math.max(want, bars.level[k] - 0.035);
    }
    if (!bars.ink) {
      bars.ink = g.createLinearGradient(0, cv.height, 0, 0);
      bars.ink.addColorStop(0, '#ff4fd8');
      bars.ink.addColorStop(0.55, '#b79bff');
      bars.ink.addColorStop(1, '#3ce6ff');
    }
    g.clearRect(0, 0, cv.width, cv.height);
    g.fillStyle = bars.ink;
    g.globalAlpha = 0.5;
    const step = cv.width / bars.n, wide = Math.max(1, step * 0.62);
    for (let k = 0; k < bars.n; k++) {
      const hh = Math.max(2 * dpr, bars.level[k] * cv.height * 0.92);
      g.fillRect(k * step + (step - wide) / 2, cv.height - hh, wide, hh);
    }
    g.globalAlpha = 1;
    return !heard && bars.level.some((v) => v > 0.0601);
  }

  // The player tells its time a few times a second: between the tellings the
  // page counts on by its own clock, so that a line fills smoothly. A telling
  // far from the count (somebody moved in the song, or the video stalled)
  // sets the count; one near it only nudges it.
  const anchor = { t: 0, at: 0, raw: -1 };
  function songTime() {
    const raw = player().time();
    const now = performance.now();
    if (st.play !== 'playing') {
      anchor.t = raw; anchor.at = now; anchor.raw = raw;
      return raw;
    }
    const est = anchor.t + (now - anchor.at) / 1000;
    if (raw !== anchor.raw) {
      const far = anchor.raw < 0 || Math.abs(raw - est) > 0.35;
      anchor.t = far ? raw : est + (raw - est) * 0.3;
      anchor.at = now;
      anchor.raw = raw;
      return anchor.t;
    }
    return Math.min(est, raw + 0.6);
  }

  // Whether something of the page's lies over the stage: a dialog, or the
  // save menu in a window too low for it to open clear of the player. The video
  // is then paused and the player out of sight, and plays on when it is gone.
  let menuOver = false;
  function covered() {
    return menuOver || !!document.querySelector('dialog[open]');
  }
  // Whether a box shares any room with what is in sight of the player (the stage scrolls, and cuts it).
  function overPlayer(el) {
    const f = byId('ka-ytbox').getBoundingClientRect(), s = byId('ka-stage').getBoundingClientRect(), m = el.getBoundingClientRect();
    const top = Math.max(f.top, s.top), bottom = Math.min(f.bottom, s.bottom);
    return bottom > top && m.left < f.right + 2 && f.left - 2 < m.right && m.top < bottom + 2 && top - 2 < m.bottom;
  }
  function coverChanged() {
    const c = covered();
    byId('ka-ytbox').classList.toggle('is-away', c);
    byId('ka-veil').hidden = !c || M.isFile(st.song);
    if (!c && tube.pending) { const hand = tube.pending; tube.pending = null; hand(); }      // a video that waited for the dialog to go
    if (st.view !== 'stage' || M.isFile(st.song)) return;      // a music file plays on under a dialog: nothing of YouTube's is covered
    if (c) {
      if (st.play === 'playing' || st.play === 'loading') { tube.resume = true; tube.pause(); }
    } else if (tube.resume) {
      tube.resume = false;
      if (st.play === 'paused' || st.play === 'loading') tube.play();
    }
  }
  function openDialog(d) {
    if (d.open) return;
    d.showModal();
    coverChanged();
  }

  function setPlay(s) {
    st.play = s;
    if (s !== 'loading') { clearTimeout(tube.blockTimer); clearTimeout(deck.blockTimer); }
    renderPlay();
    kick();
  }

  // ── The views ────────────────────────────────────────────────────────────
  function showView(v) {
    st.view = v;
    byId('ka').dataset.view = v;
    byId('ka-start').hidden = v !== 'start';
    byId('ka-stage').hidden = v !== 'stage';
    byId('ka-songsbtn').hidden = v !== 'stage';
  }

  function setHash(v) {
    const want = v ? '#v=' + v : '';
    if (location.hash === want) return;
    try { history.pushState(null, '', want || location.pathname + location.search); } catch (e) { /* a page with no history to write: it stays */ }
  }
  function route() {
    const m = location.hash.match(/^#v=([A-Za-z0-9_-]{11}|file-[0-9a-f]{16})$/);
    // a music file's song opens by its address only where the song is in the list here
    if (m && (m[1].length === 11 || songOf(m[1]))) { if (!st.song || st.song.v !== m[1]) openSong(m[1], { play: false }); }
    else if (st.view !== 'start') showStart(true);
  }

  function showStart(quiet) {
    tube.stop();
    deck.stop();
    reading++;
    st.busy = false;
    st.song = null;
    st.rows = [];
    st.edit = false;
    st.tap = false;
    lookup++;
    setPlay('idle');
    if (!quiet) setHash('');
    showView('start');
    byId('ka-now').textContent = '';
    renderStart();
  }

  // A song takes the stage: one sung before with its words as they were
  // left, a new one with its words still to be found.
  function openSong(v, opts) {
    const o = opts || {};
    let sg = songOf(v);
    if (!sg) sg = o.song || M.song({ v });
    if (o.hint && !sg.name) { sg.name = o.hint.name || ''; sg.artist = o.hint.artist || ''; }
    sg.at = Date.now();
    store.songs = [sg].concat(store.songs.filter((s) => s.v !== v)).slice(0, KEEP);
    saveSoon();
    st.song = sg;
    st.edit = false; st.tap = false; st.sel = -1; st.found = []; st.auto = []; st.note = ''; st.words = 'none';
    unsync();
    lookup++;
    setHash(v);
    showView('stage');
    wordsChanged(true);
    renderStage();
    if (M.isFile(sg)) { tube.stop(); deck.load(sg, 0, !!o.play); }
    else { deck.stop(); tube.load(vidNow(), 0, !!o.play); }
    if (!sg.lines.length) findWords(sg, o.hint);
  }

  // ── The words: found ─────────────────────────────────────────────────────
  // The video's length, once the player knows it (a few seconds at the most).
  function knownDuration(ms) {
    return new Promise((done) => {
      const end = performance.now() + ms;
      (function look() {
        const d = player().duration();
        if (d > 0 || performance.now() >= end || st.view !== 'stage') done(d);
        else setTimeout(look, 120);
      })();
    });
  }

  function rankFor(answers, guesses, dur) {
    const best = new Map();
    for (const g of guesses.slice(0, 3)) {
      for (const r of M.rank(answers, { track: g.track, artist: g.artist, dur })) {
        const had = best.get(r.id);
        if (!had || r.score > had.score) best.set(r.id, r);
      }
    }
    return [...best.values()].sort((a, b) => b.score - a.score);
  }

  // Which of the answers the page takes unasked: one that is the song, with timed words before plain
  // ones. A music file that names no performer is taken for a song of its name only where the
  // recording is as long as the file, within ten seconds: a name alone is too little to go by, and a
  // file called after nothing at all would get the words of whatever song is called something like it.
  // (A video's length says less: many a video has more than the song in it.)
  const near = (sg, r) => !(M.isFile(sg) && r.blind) || (r.off !== null && r.off <= 10);
  function pickOf(sg, ranked) {
    return ranked.find((r) => r.good && near(sg, r)) || ranked.find((r) => r.timed && r.fits && near(sg, r)) || ranked.find((r) => r.fits && near(sg, r));
  }

  async function findWords(sg, hint) {
    const mine = ++lookup;
    const stale = () => mine !== lookup || st.song !== sg;
    st.words = 'looking';
    st.found = [];
    st.auto = [];
    renderWords();
    // a music file has said what it is called (its tags, or its name); a video is asked about
    const meta = M.isFile(sg) ? { title: '', author: '' } : await videoMeta(sg.v);
    // what the video is called is the song's to keep, whoever is on the stage by now:
    // a song left at once is in the list by its name, not by its link's letters
    if (meta.title) { sg.title = meta.title; sg.by = meta.author; saveSoon(); }
    if (stale()) {
      if (meta.title && st.view === 'start' && !byId('ka-minelist').contains(document.activeElement)) renderStart();
      return;
    }
    if (meta.title) renderNow();
    const guesses = [];
    if (hint && hint.name) guesses.push({ artist: hint.artist || '', track: hint.name });
    else if (sg.name) guesses.push({ artist: sg.artist || '', track: sg.name });
    for (const g of M.guessSong(sg.title, sg.by)) guesses.push(g);
    if (!guesses.length) { st.words = 'none'; renderWords(); return; }
    // a video that waits for a press tells no length yet; one sung before has told it
    const dur = sg.dur > 0 ? sg.dur : sg.useAlt ? 0 : await knownDuration(st.play === 'idle' && !M.isFile(sg) ? 500 : (test.lengthMs || 3000));
    if (stale()) return;
    let all = [], asks = 0, fails = 0, ranked = [];
    for (const q of M.lyricQueries(guesses, sg.title)) {
      asks++;
      try {
        const ans = await getJson(query(LRCLIB, q));
        if (Array.isArray(ans)) all = all.concat(ans);
      } catch (e) { fails++; }
      if (stale()) return;
      ranked = rankFor(all, guesses, sg.dur > 0 ? sg.dur : dur);      // the length may have come while the database was asked
      if (ranked[0] && ranked[0].good) break;
    }
    st.found = ranked;
    st.auto = ranked;
    const pick = pickOf(sg, ranked);
    if (pick) { useAnswer(sg, pick); return; }
    st.words = asks && fails === asks ? 'failed' : 'none';
    renderWords();
  }

  // One of the database's answers becomes the song's words.
  function useAnswer(sg, hit, chosen) {
    const p = M.parseLrc(hit.text);
    sg.lines = M.linesOf(p.lines);
    sg.orig = M.linesOf(p.lines);
    sg.src = { from: 'lrclib', id: hit.id, track: hit.track, artist: hit.artist, dur: hit.dur || 0, chosen: !!chosen };
    unsync();
    if (!sg.name) { sg.name = hit.track; sg.artist = hit.artist; }
    st.tap = false;
    wordsChanged(true);
    renderEdit();
    renderNow();
  }

  // The video's length has come to be known. Words taken before it was (a
  // video that waits for a press tells none, and a slow one tells it late) may
  // be those of a recording of another length, whose lines come at other
  // times: the answers are ranked again, and where the words are still as the
  // page took them and another recording is as long as the video, that one is
  // taken. Words that somebody chose, changed or moved are left alone.
  function lengthKnown(sg) {
    if (!st.auto.length) return;
    const same = st.found === st.auto;
    st.auto = M.fit(st.auto, sg.dur);
    if (same) st.found = st.auto;
    const src = sg.src;
    if (!src || src.from !== 'lrclib') return;
    const cur = st.auto.find((r) => r.id === src.id);
    if (!cur) return;
    if (!src.dur) src.dur = cur.dur;
    // the answer the page would have taken, had it known the length: taken now where it is as long as the
    // video (within five seconds) and the words in use are of a recording clearly further from it
    const best = st.auto.find((r) => r.good);
    const theirs = src.chosen || edited(sg) || sg.shift !== 0 || st.edit || st.tap;
    const nearer = !!best && best.id !== cur.id && best.off !== null && best.off <= 5 && (cur.off === null || cur.off - best.off > 2);
    if (!theirs && nearer) useAnswer(sg, best);
    else renderWords();
  }
  // Whether the words are timed to a recording of another length than the video's, and nobody has moved them
  // by more than a step or two (which mends nothing of the kind).
  function misfit(sg) {
    return !!(sg && sg.src && sg.src.from === 'lrclib' && sg.src.dur > 0 && sg.dur > 0 && !sg.useAlt && Math.abs(sg.shift) < 5
      && st.words === 'ok' && Math.abs(sg.dur - sg.src.dur) > 10);
  }

  // ── The words: shown ─────────────────────────────────────────────────────
  // The lines have changed: the rows are worked out again and drawn.
  function wordsChanged(rebuild) {
    const sg = st.song;
    if (!sg) return;
    st.rows = M.compile(sg.lines, { shift: shiftNow(), dur: sg.useAlt ? 0 : sg.dur });
    // with no line at all, what the lookup said stays said: still looking, or no answer
    const bare = st.words === 'looking' || st.words === 'failed' ? st.words : 'none';
    st.words = st.rows.length ? 'ok' : (sg.lines.some((l) => l.text) ? 'plain' : bare);
    if (rebuild !== false) buildLines();
    renderWords();
    renderEditNote();
    saveSoon();
    paint();
  }

  function buildLines() {
    const box = byId('ka-lines');
    box.textContent = '';
    view.lineEls = [];
    view.wordEls = [];
    view.focus = -2; view.state = ''; view.count = -1; view.fillRow = -1; view.fillTo = 0;
    st.rows.forEach((row) => {
      const line = el('p', 'ka-line');
      const words = [];
      if (row.kind === 'break') {
        line.classList.add('ka-line-break');
        line.setAttribute('aria-hidden', 'true');
        line.append(el('span', 'ka-note-1', '♪'), ' ', el('span', 'ka-note-2', '♪'), ' ', el('span', 'ka-note-3', '♪'));
      } else {
        const dots = el('span', 'ka-dots');
        dots.setAttribute('aria-hidden', 'true');
        dots.append(el('i'), el('i'), el('i'));
        line.append(dots);
        row.words.forEach((w, k) => {
          const s = el('span', 'ka-w', w.text);
          words.push(s);
          if (k) line.append(' ');
          line.append(s);
        });
      }
      box.append(line);
      view.lineEls.push(line);
      view.wordEls.push(words);
    });
  }

  // The line to look at is in the middle of its box.
  function centre() {
    const box = byId('ka-lyrics');
    const lines = byId('ka-lines');
    const line = view.lineEls[view.focus];
    if (!line) { lines.style.transform = ''; return; }
    lines.style.transform = 'translateY(' + Math.round(box.clientHeight / 2 - (line.offsetTop + line.offsetHeight / 2)) + 'px)';
  }

  function setFocus(f) {
    const old = view.wordEls[view.focus];
    if (old) old.forEach((w) => { w.classList.remove('is-sung'); w.style.removeProperty('--p'); });
    view.focus = f;
    view.state = '';
    view.count = -1;
    view.fillRow = -1;
    view.fillTo = 0;
    view.lineEls.forEach((line, i) => {
      line.classList.toggle('is-focus', i === f);
      line.classList.toggle('is-past', i < f);
      line.classList.toggle('is-next', i > f);
      line.dataset.far = String(Math.min(3, Math.abs(i - f)));
      if (i !== f) { delete line.dataset.state; delete line.dataset.count; }
    });
    centre();
  }

  // How much of the line in focus is sung: the words before the one being
  // sung are full, that one is filled as far as it has come.
  function fill(a) {
    const ws = view.wordEls[a.focus];
    if (!ws) return;
    const upto = a.state === 'done' ? ws.length : a.state === 'now' ? a.word : 0;
    if (view.fillRow !== a.focus || upto < view.fillTo) {
      ws.forEach((w) => { w.classList.remove('is-sung'); w.style.removeProperty('--p'); });
      view.fillRow = a.focus;
      view.fillTo = 0;
    }
    for (let k = view.fillTo; k < upto; k++) { ws[k].classList.add('is-sung'); ws[k].style.removeProperty('--p'); }
    view.fillTo = upto;
    if (a.state === 'now' && ws[a.word]) ws[a.word].style.setProperty('--p', (a.wfrac * 100).toFixed(1) + '%');
    else if (ws[upto]) ws[upto].style.removeProperty('--p');
  }

  function paint() {
    if (st.view !== 'stage' || !st.song) return;
    const sg = st.song;
    const tm = songTime();
    const dur = player().duration();
    if (dur > 0 && !sg.useAlt && Math.abs(dur - sg.dur) > 0.5) {
      sg.dur = round2(dur);
      st.rows = M.compile(sg.lines, { shift: shiftNow(), dur: sg.dur });   // the last line's end is the video's
      saveSoon();
      lengthKnown(sg);
    }
    const c = M.clock(tm), d = M.clock(dur);
    if (c !== view.clock) { byId('ka-time').textContent = c; view.clock = c; }
    if (d !== view.dur) { byId('ka-dur').textContent = d; view.dur = d; }
    const seek = byId('ka-seek');
    const part = dur > 0 ? Math.min(1, tm / dur) : 0;
    if (!view.seekHeld) seek.value = String(Math.round(part * 1000));
    seek.style.setProperty('--p', (part * 100).toFixed(2) + '%');

    const a = M.at(st.rows, tm);
    if (a.focus !== view.focus) setFocus(a.focus);
    const line = view.lineEls[a.focus];
    if (line) {
      if (a.state !== view.state) { line.dataset.state = a.state; view.state = a.state; }
      if (a.count !== view.count) { if (a.count) line.dataset.count = String(a.count); else delete line.dataset.count; view.count = a.count; }
      fill(a);
    }
    // the line being sung, in the editor
    if (st.edit) {
      const i = a.focus >= 0 && st.rows[a.focus] ? st.rows[a.focus].i : -1;
      if (i !== view.editRow) {
        const list = byId('ka-rows');
        if (list.children[view.editRow]) list.children[view.editRow].classList.remove('is-now');
        view.editRow = i;
        const li = list.children[i];
        if (li) {
          li.classList.add('is-now');
          if (!st.tap && !list.contains(document.activeElement)) li.scrollIntoView({ block: 'nearest' });
        }
      }
    }
  }

  function frame() {
    raf = 0;
    paint();
    const sinking = M.isFile(st.song) && drawBars() === true;
    if (st.view === 'stage' && (st.play === 'playing' || sinking)) raf = requestAnimationFrame(frame);
  }
  function kick() {
    if (!raf) raf = requestAnimationFrame(frame);
  }

  // ── The stage, drawn ─────────────────────────────────────────────────────
  function renderNow() {
    const sg = st.song;
    byId('ka-now').textContent = sg ? [nameOf(sg), byOf(sg)].filter(Boolean).join(' · ') : '';
    if (M.isFile(sg)) { byId('ka-deck-name').textContent = nameOf(sg); byId('ka-deck-by').textContent = byOf(sg); }
  }

  function renderPlay() {
    const main = byId('ka');
    main.dataset.play = st.play;
    const playing = st.play === 'playing' || st.play === 'loading';
    const btn = byId('ka-playbtn');
    btn.dataset.tLabel = playing ? 'pause' : 'play';
    btn.setAttribute('aria-label', t(btn.dataset.tLabel));
    btn.title = t(btn.dataset.tLabel);
    btn.classList.toggle('is-playing', playing);
    renderWords();
  }

  // What the box under the video shows: the words, or what there is to say
  // in their place.
  function renderWords() {
    const sg = st.song;
    const msg = byId('ka-wordsmsg'), text = byId('ka-wordsmsg-text');
    const show = (id, on) => { byId(id).hidden = !on; };
    let say = '';
    let btns = [];
    if (st.play === 'failed' && M.isFile(sg)) {
      // a music file: the browser cannot read it, its sound is kept here no more, or the browser plays no sound
      const name = sg.file && sg.file.name;
      say = st.fail === -3 ? (name ? t('failedKept', { name }) : t('failedKeptNoName')) : st.fail === -4 ? t('failedSound') : t('failedFile');
      btns = st.fail === -4 ? [] : ['ka-msg-reopen'];
    } else if (st.play === 'failed') {
      say = st.fail === -1 ? t('failedPlayer') : st.fail === 101 || st.fail === 150 ? t('failedEmbed') : st.fail === 100 ? t('failedGone') : t('failed');
      btns = st.fail === -1 ? ['ka-msg-retry'] : ['ka-msg-yt'];
    } else if (st.words === 'looking') say = t('looking');
    else if (st.words === 'none') { say = tk('wordsNone'); btns = ['ka-msg-find', 'ka-msg-own']; }
    else if (st.words === 'failed') { say = t('wordsFailed'); btns = ['ka-msg-retry', 'ka-msg-own']; }
    else if (st.words === 'plain' && !st.tap) { say = t('wordsPlain'); btns = ['ka-msg-time', 'ka-msg-find']; }
    const ended = st.play === 'ended' && !say;
    msg.hidden = !say;
    msg.dataset.kind = st.play === 'failed' ? 'failed' : st.words;
    text.textContent = say;
    for (const id of ['ka-msg-time', 'ka-msg-retry', 'ka-msg-reopen', 'ka-msg-find', 'ka-msg-own', 'ka-msg-yt']) show(id, btns.includes(id));
    if (sg && !M.isFile(sg)) byId('ka-msg-yt').href = YT_WATCH + vidNow();
    byId('ka-lyrics').hidden = !!say || ended;
    const encore = byId('ka-encore');
    if (ended && encore.hidden) confetti();
    encore.hidden = !ended;
    byId('ka-blocked').hidden = st.play !== 'blocked';
    // whose words they are
    const by = byId('ka-wordsby-text');
    let whose = '';
    if (sg && sg.lines.length) {
      if (sg.src && sg.src.from === 'lrclib') {
        whose = sg.src.artist ? t('wordsBy', { track: sg.src.track, artist: sg.src.artist }) : t('wordsByNoArtist', { track: sg.src.track });
        if (edited(sg)) whose += ' ' + t('wordsChanged');
        else if (misfit(sg)) whose += '. ' + tk(sg.src.dur < sg.dur ? 'fitShorter' : 'fitLonger', { d: M.clock(Math.abs(sg.dur - sg.src.dur)) });
      } else whose = t('wordsOwn');
    }
    // "First line now" a moment ago: what it did, and a way back, in that line's place
    const moved = !!(sg && st.synced);
    by.textContent = moved ? t('syncDone', { at: M.clock(st.synced.at) }) : whose;
    byId('ka-undo').hidden = !moved;
    byId('ka-otherwords').hidden = moved || !(sg && sg.lines.length);
    byId('ka-syncbtn').disabled = !(sg && st.words === 'ok' && !st.tap && (st.play === 'playing' || st.play === 'paused') && M.firstSung(sg.lines) !== null);
  }

  function renderShift() {
    const s = shiftNow();
    byId('ka-shiftval').textContent = t('shiftVal', { s: (s > 0 ? '+' : s < 0 ? '−' : '±') + Math.abs(s).toFixed(1).replace('.', lang === 'sv' ? ',' : '.') });
  }

  function renderVoice() {
    const sg = st.song;
    const without = !!(sg && sg.useAlt && sg.alt);
    byId('ka-voice-on').setAttribute('aria-pressed', String(!without));
    byId('ka-voice-off').setAttribute('aria-pressed', String(without));
  }

  function renderStage() {
    renderDeck();
    renderNow();
    renderPlay();
    renderShift();
    renderVoice();
    renderSinger();
    byId('ka-vol').value = String(store.vol);
    byId('ka-vol').style.setProperty('--p', store.vol + '%');
    byId('ka-stage').classList.toggle('is-big', store.big);
    byId('ka-sizebtn').setAttribute('aria-pressed', String(store.big));
    byId('ka-stage').classList.toggle('is-editing', st.edit);
    byId('ka-edit').hidden = !st.edit;
    byId('ka-editbtn').setAttribute('aria-pressed', String(st.edit));
    renderEdit();
    view.clock = ''; view.dur = '';
    paint();
    centre();
  }

  function confetti() {
    const box = byId('ka-confetti');
    box.textContent = '';
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let i = 0; i < 36; i++) {
      const p = el('i');
      p.style.setProperty('--x', (Math.random() * 100).toFixed(1) + '%');
      p.style.setProperty('--d', (Math.random() * 0.9).toFixed(2) + 's');
      p.style.setProperty('--r', Math.round(Math.random() * 360) + 'deg');
      p.dataset.c = String(i % 4);
      box.append(p);
    }
  }

  // ── A music file's song, drawn ───────────────────────────────────────────
  // The screen's place: YouTube's player for a video, the deck (the song's name and the music's bars) for a file.
  function renderDeck() {
    const sg = st.song;
    const file = M.isFile(sg);
    byId('ka-stage').classList.toggle('is-file', file);
    byId('ka-ytbox').hidden = file;
    byId('ka-deck').hidden = !file;
    byId('ka-save-song').querySelector('span').textContent = tk('saveSongHint');      // what a saved song holds: a video's address, or a file's name
    if (!file) return;
    byId('ka-veil').hidden = true;
    byId('ka-deck-name').textContent = nameOf(sg);
    byId('ka-deck-by').textContent = byOf(sg);
    drawBars();
  }

  // The singer's control: the switch between two videos for a video; for a file the way to tell the voice
  // from the music, how far that has come, and then the slider.
  function renderSinger() {
    const sg = st.song;
    const file = M.isFile(sg);
    byId('ka-voice').hidden = file;
    byId('ka-singer').hidden = !file;
    byId('ka-save-music').hidden = !canSaveMusic(sg);
    if (!file) return;
    const has = deck.hasVoice(sg);
    const working = splitter.sg === sg;
    const range = byId('ka-singerlevel'), val = byId('ka-singerval'), btn = byId('ka-singerbtn');
    byId('ka-singerbox').hidden = !has;
    val.hidden = !has;
    range.value = String(sg.singer);
    range.style.setProperty('--p', sg.singer + '%');
    val.textContent = t('singerVal', { p: sg.singer });
    btn.hidden = has;
    byId('ka-singermore').hidden = !has;
    const p = Math.floor(splitter.part() * 100);
    btn.textContent = working ? t(splitter.phase === 'fetch' ? 'singerFetch' : 'singerBusy', { p }) : t('singerBtn');
    btn.classList.toggle('is-busy', working);
    btn.disabled = !deck.live();
    renderSingerDialog();
  }

  function renderSingerDialog() {
    const sg = st.song;
    if (!byId('ka-singerdlg').open || !sg) return;
    const has = deck.hasVoice(sg);
    const working = splitter.sg === sg;
    byId('ka-singer-none').hidden = has || working;
    byId('ka-singer-busy').hidden = !working;
    byId('ka-singer-done').hidden = !has || working;
    const other = splitter.sg && splitter.sg !== sg ? splitter.sg : null;
    byId('ka-singer-go').disabled = !!other || !deck.live();
    byId('ka-singer-pair').disabled = !deck.live();
    for (const pick of byId('ka-singer-models').querySelectorAll('input')) pick.checked = pick.value === store.model;
    if (working) {
      const part = splitter.part();
      const mb = (n) => (n / 1e6).toFixed(0);
      byId('ka-singer-busytext').textContent = splitter.phase === 'fetch'
        ? t('singerFetching', { a: mb(splitter.loaded), b: mb(splitter.total) }) : t('singerWorking', { p: Math.floor(part * 100) });
      byId('ka-singer-progress').value = part;
      const left = splitter.left();
      byId('ka-singer-left').textContent = left === null ? '' : t('singerLeft', { t: M.clock(Math.ceil(left)) });
    }
    // Demucs with no graphics processor to run on is many times slower: said, with the way out
    byId('ka-singer-slow').hidden = !(working && splitter.model === 'demucs' && splitter.engine === 'wasm');
    // a voice that a model told from the music can be told anew by the other model
    const split = has && sg.voice === 'split';
    const again = byId('ka-singer-again');
    again.hidden = !split;
    byId('ka-singer-save').hidden = !canSaveMusic(sg);
    if (split) {
      again.dataset.model = sg.model === 'demucs' ? 'spleeter' : 'demucs';
      again.textContent = t('singerAgain', { model: MODELS[again.dataset.model] });
      again.disabled = !!other || !deck.live();
    }
    if (has) byId('ka-singer-donetext').textContent = sg.voice === 'file' ? t('singerPairDone', { name: sg.pair ? sg.pair.name : '' }) : t('singerDone', { model: MODELS[sg.model] || MODELS.spleeter });
    const err = splitter.error && splitter.errorFor === sg && !working ? splitter.error : '';
    const kinds = { fetch: 'splitFetch', changed: 'splitChanged', memory: 'splitMemory' };
    const note = byId('ka-singernote');
    if (err) { note.textContent = t(kinds[err] || 'splitEngine'); note.dataset.kind = 'error'; }
    else if (other && (!has || split)) { note.textContent = t('splitBusy', { name: nameOf(other) }); note.dataset.kind = 'busy'; }
    else if (note.dataset.kind) { note.textContent = ''; delete note.dataset.kind; }
  }

  function openSinger() {
    const sg = st.song;
    if (!sg || !M.isFile(sg)) return;
    const note = byId('ka-singernote');
    note.textContent = '';
    delete note.dataset.kind;
    openDialog(byId('ka-singerdlg'));
    renderSingerDialog();
  }

  // ── The foyer, drawn ─────────────────────────────────────────────────────
  function songRow(sg, how) {
    const li = el('li', 'ka-song');
    const go = el('button', 'ka-song-go');
    go.type = 'button';
    go.dataset.v = sg.v;
    const file = M.isFile(sg);
    go.append(el('span', 'ka-disc' + (file ? ' is-file' : '')), el('span', 'ka-song-name', sg.name || sg.title || (file ? sg.file.name : '') || sg.v));
    // a music file's song says that it is one; where its music is not kept here, its file's name, to open it by
    const sub = how === 'hit' ? [sg.artist, sg.year || ''].filter(Boolean).join(' · ') || sg.note || ''
      : file ? [byOf(sg), t('aFile'), vault.has(sg.v) || deck.id === sg.v ? '' : sg.file.name].filter(Boolean).join(' · ') : byOf(sg);
    if (sub) go.append(el('span', 'ka-song-by', sub));
    li.append(go);
    if (how === 'mine') {
      const rm = el('button', 'ka-iconbtn ka-song-rm', '✕');
      rm.type = 'button';
      rm.dataset.rm = sg.v;
      rm.setAttribute('aria-label', t('removeSong', { name: nameOf(sg) }));
      rm.title = rm.getAttribute('aria-label');
      li.append(rm);
    }
    return li;
  }

  function renderStart() {
    const mine = byId('ka-minelist');
    mine.textContent = '';
    store.songs.forEach((sg) => mine.append(songRow(sg, 'mine')));
    byId('ka-mine').hidden = !store.songs.length;
    const res = byId('ka-results');
    const list = byId('ka-reslist');
    list.textContent = '';
    res.hidden = st.results === null;
    if (st.results !== null) {
      byId('ka-results-h').textContent = st.results.length ? t('resultsFor', { q: st.query }) : t('noResults', { q: st.query });
      st.results.forEach((h) => list.append(songRow(h, 'hit')));
      const a = byId('ka-ytsearch');
      a.textContent = t('ytSearch', { q: st.query });
      a.href = YT_SEARCH + encodeURIComponent(st.query);
    }
    byId('ka-qnote').textContent = st.note;
    byId('ka-qgo').disabled = st.busy;
  }

  async function pick(textIn) {
    const q = String(textIn || '').trim();
    if (st.busy) return;
    if (!q) { st.note = t('qEmpty'); renderStart(); return; }
    const v = M.videoId(q);
    if (v) {
      byId('ka-q').value = '';
      st.note = ''; st.results = null;
      openSong(v, { play: true });
      return;
    }
    st.busy = true; st.query = q; st.note = t('searching');
    renderStart();
    let hits = null;
    try { hits = await searchSongs(q); } catch (e) { hits = null; }
    st.busy = false;
    if (st.view !== 'start') return;
    if (hits === null) { st.results = []; st.note = t('searchFailed'); }
    else { st.results = hits; st.note = hits.length ? '' : t('noResultsText'); }
    renderStart();
  }

  // ── The page's own question ──────────────────────────────────────────────
  function ask(title, text, yes, no, then) {
    byId('ka-ask-title').textContent = title;
    byId('ka-ask-text').textContent = text;
    byId('ka-ask-yes').textContent = yes;
    byId('ka-ask-no').textContent = no;
    asked = then;
    openDialog(byId('ka-ask'));
    byId('ka-ask-no').focus();
  }

  // ── The words: changed ───────────────────────────────────────────────────
  const SVG_PLAY = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="currentColor"><path d="M4.5 2.5l9 5.5-9 5.5z"/></svg>';
  const SVG_NOW = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="9" r="5.2"/><path d="M8 6v3.2l2 1.2M6.3 1.8h3.4"/></svg>';

  function rowEl(i) {
    const l = st.song.lines[i];
    const n = i + 1;
    const li = el('li', 'ka-row');
    li.dataset.i = String(i);
    if (l.t === null) li.classList.add('is-untimed');
    const btn = (cls, what, label, html, text) => {
      const b = el('button', 'ka-rowbtn ' + cls, text);
      b.type = 'button';
      b.dataset.do = what;
      b.setAttribute('aria-label', label);
      b.title = label;
      if (html) b.innerHTML = html;      // one of the two drawings above, never anything read from outside
      return b;
    };
    const time = el('input', 'ka-field ka-row-t');
    time.type = 'text';
    time.value = l.t === null ? '' : M.shortStamp(l.t);
    time.placeholder = t('noTime');
    time.setAttribute('aria-label', t('rowTime', { n }));
    time.autocomplete = 'off';
    time.spellcheck = false;
    const words = el('input', 'ka-field ka-row-text');
    words.type = 'text';
    words.value = l.text;
    words.maxLength = 300;
    words.setAttribute('aria-label', t('rowText', { n }));
    words.autocomplete = 'off';
    li.append(btn('ka-row-go', 'go', t('rowGo', { n }), SVG_PLAY), time, words,
      btn('ka-row-now', 'now', t('rowNow', { n }), SVG_NOW), btn('ka-row-add', 'add', t('rowAdd', { n }), '', '+'), btn('ka-row-del', 'del', t('rowDel', { n }), '', '✕'));
    return li;
  }

  function renderEditNote() {
    const sg = st.song;
    if (!sg) return;
    const n = sg.lines.filter((l) => l.t === null && l.text).length;
    byId('ka-editnote').textContent = n === 1 ? t('untimed1') : n > 1 ? t('untimed', { n }) : '';
    byId('ka-origbtn').hidden = !edited(sg);
  }

  function renderEdit() {
    const sg = st.song;
    if (!sg) return;
    const list = byId('ka-rows');
    list.textContent = '';
    view.editRow = -1;
    if (st.edit) {
      byId('ka-name').value = sg.name;
      byId('ka-artist').value = sg.artist;
      sg.lines.forEach((l, i) => list.append(rowEl(i)));
    }
    renderEditNote();
    renderTap();
  }

  function setEdit(on) {
    st.edit = on;
    if (!on && st.tap) tapStop();
    byId('ka-stage').classList.toggle('is-editing', on);
    byId('ka-edit').hidden = !on;
    byId('ka-editbtn').setAttribute('aria-pressed', String(on));
    renderEdit();
    centre();
    paint();
  }

  // The lines in order of time. A line with no time stays after the timed
  // line it follows.
  function sortLines() {
    const groups = [];
    for (const l of st.song.lines) {
      if (l.t !== null || !groups.length) groups.push({ t: l.t === null ? -1 : l.t, lines: [l] });
      else groups[groups.length - 1].lines.push(l);
    }
    groups.forEach((g, i) => { g.n = i; });
    groups.sort((a, b) => a.t - b.t || a.n - b.n);
    st.song.lines = groups.flatMap((g) => g.lines);
  }

  function linesEdited(focus) {
    wordsChanged(true);
    renderEdit();
    if (focus) {
      const li = byId('ka-rows').children[st.song.lines.indexOf(focus.line)];
      const f = li && li.querySelector(focus.what);
      if (f) f.focus();
    }
  }

  function rowDo(what, i) {
    const sg = st.song;
    const l = sg.lines[i];
    if (!l) return;
    if (what === 'go') {
      if (l.t === null) return;
      player().seek(Math.max(0, l.t + shiftNow() - 0.6));
      player().play();
    } else if (what === 'now') {
      l.t = round2(Math.max(0, songTime() - shiftNow()));
      sortLines();
      linesEdited({ line: l, what: '.ka-row-text' });
    } else if (what === 'add') {
      const after = sg.lines.slice(i + 1).find((x) => x.t !== null);
      const made = { t: l.t === null ? null : round2(after ? (l.t + after.t) / 2 : l.t + 2), text: '' };
      sg.lines.splice(i + 1, 0, made);
      linesEdited({ line: made, what: '.ka-row-text' });
    } else if (what === 'del') {
      sg.lines.splice(i, 1);
      linesEdited(null);
    }
  }

  // Timing by ear: the song plays, and each press says "this line begins now".
  function tapStart() {
    const sg = st.song;
    if (!sg || !sg.lines.some((l) => l.text)) return;
    let from = sg.lines.findIndex((l) => l.t === null && l.text);
    if (from < 0) from = st.sel >= 0 && st.sel < sg.lines.length ? st.sel : 0;
    // the marks of where the singing stops are of the old times: from here on they go
    const first = sg.lines[from];
    sg.lines = sg.lines.filter((l, k) => k < from || l.text);
    from = Math.max(0, sg.lines.indexOf(first));
    while (from < sg.lines.length && !sg.lines[from].text) from++;
    st.tap = true;
    st.tapAt = from;
    st.tapLast = -1;
    wordsChanged(true);
    setEdit(true);
    const before = sg.lines.slice(0, from).reverse().find((l) => l.t !== null);
    player().seek(before ? Math.max(0, before.t + shiftNow() - 4) : 0);
    player().play();
    byId('ka-tapnow').focus();
  }

  function tapStamp() {
    const sg = st.song;
    if (!st.tap || !sg) return;
    const l = sg.lines[st.tapAt];
    if (!l) { tapStop(); return; }
    l.t = round2(Math.max(0, songTime() - shiftNow()));
    st.tapLast = st.tapAt;
    const li = byId('ka-rows').children[st.tapAt];
    if (li) {
      li.classList.remove('is-untimed');
      li.querySelector('.ka-row-t').value = M.shortStamp(l.t);
    }
    let next = st.tapAt + 1;
    while (next < sg.lines.length && !sg.lines[next].text) next++;
    st.tapAt = next;
    wordsChanged(true);
    if (next >= sg.lines.length) tapStop(); else renderTap();
  }

  function tapStop() {
    const sg = st.song;
    if (!st.tap) return;
    st.tap = false;
    // a line further on that begins before the last one timed has a time of the old ones: it has none now
    if (sg && st.tapLast >= 0) {
      const last = sg.lines[st.tapLast].t;
      sg.lines.forEach((l, k) => { if (k > st.tapLast && l.t !== null && l.t <= last) l.t = null; });
      sortLines();
    }
    st.tapAt = -1;
    wordsChanged(true);
    renderEdit();
  }

  function renderTap() {
    const sg = st.song;
    const box = byId('ka-tap');
    const btn = byId('ka-tapbtn');
    box.hidden = !st.tap;
    btn.textContent = t(st.tap ? 'tapStop' : 'tap');
    btn.setAttribute('aria-pressed', String(st.tap));
    byId('ka-stage').classList.toggle('is-tapping', st.tap);
    const list = byId('ka-rows');
    [...list.children].forEach((li, k) => li.classList.toggle('is-tap', st.tap && k === st.tapAt));
    if (!st.tap || !sg) return;
    const l = sg.lines[st.tapAt];
    byId('ka-tap-note').textContent = t('tapNote');
    const now = byId('ka-tapnow');
    now.textContent = '';
    now.append(el('b', '', t('tapNow')), el('span', '', l ? l.text : ''));
    const li = list.children[st.tapAt];
    if (li) li.scrollIntoView({ block: 'center' });
  }

  // New words, written or pasted.
  function openPaste(fresh) {
    const sg = st.song;
    if (!sg) return;
    byId('ka-pastetext').value = fresh ? '' : sg.lines.filter((l) => l.text).map((l) => l.text).join('\n');
    pasteCount();
    openDialog(byId('ka-paste'));
    byId('ka-pastetext').focus();
  }
  function pasteCount() {
    const sg = st.song;
    const p = M.parseLrc(byId('ka-pastetext').value);
    const n = p.lines.filter((l) => l.text).length;
    const m = sg ? sg.lines.filter((l) => l.text).length : 0;
    byId('ka-pastecount').textContent = !n ? '' : p.timed ? t('pasteCountTimed', { n }) : n === m ? t('pasteCountSame', { n }) : t('pasteCount', { n, m });
    byId('ka-paste-ok').disabled = !n;
  }
  function usePasted() {
    const sg = st.song;
    const p = M.parseLrc(byId('ka-pastetext').value);
    if (!sg || !p.lines.length) return;
    takeWords(p);
    byId('ka-paste').close();
  }
  // Words from a text or a file: with times of their own, or to lie on the
  // times there are, or to be timed.
  function takeWords(p) {
    const sg = st.song;
    if (p.timed) sg.lines = M.linesOf(p.lines);
    else {
      const texts = p.lines.map((l) => l.text).filter(Boolean);
      const have = sg.lines.filter((l) => l.text);
      if (have.length === texts.length) have.forEach((l, k) => { l.text = M.linesOf([{ text: texts[k] }])[0].text; });
      else sg.lines = M.linesOf(texts.map((text) => ({ t: null, text })));
    }
    if (!sg.src) sg.src = { from: 'own', id: 0, track: '', artist: '' };
    st.tap = false;
    wordsChanged(true);
    renderEdit();
  }

  // The database, asked by hand.
  function renderPick(note) {
    const sg = st.song;
    const list = byId('ka-wlist');
    list.textContent = '';
    st.found.forEach((r, k) => {
      const li = el('li', 'ka-song');
      const go = el('button', 'ka-song-go');
      go.type = 'button';
      go.dataset.k = String(k);
      const first = r.timed ? M.firstSung(M.parseLrc(r.text).lines) : null;
      const fits = r.timed && sg && sg.dur > 0 && r.dur > 0 && Math.abs(r.dur - sg.dur) <= 5;
      const fitWord = tk('fitTag');
      // the length and the first line's time before the names: a narrow row cuts its end off
      go.append(el('span', 'ka-disc'), el('span', 'ka-song-name', r.track),
        el('span', 'ka-song-by', [r.dur ? M.clock(r.dur) : '', first !== null ? t('firstAt', { t: M.clock(first) }) : '', r.artist, r.album].filter(Boolean).join(' · ')),
        el('span', 'ka-tag' + (r.timed ? ' is-timed' : '') + (fits ? ' is-fit' : ''), fits ? fitWord : t(r.timed ? 'timed' : 'untimedTag')));
      li.append(go);
      list.append(li);
    });
    byId('ka-wqnote').textContent = note || '';
  }
  function openPick() {
    const sg = st.song;
    if (!sg) return;
    const g = M.guessSong(sg.title, sg.by)[0];
    byId('ka-wq').value = sg.name ? [sg.name, sg.artist].filter(Boolean).join(' ') : g ? [g.track, g.artist].filter(Boolean).join(' ') : '';
    renderPick('');
    openDialog(byId('ka-pick'));
    byId('ka-wq').focus();
    if (!st.found.length && byId('ka-wq').value) pickSearch();
  }
  async function pickSearch() {
    const q = byId('ka-wq').value.trim();
    const sg = st.song;
    if (!q || !sg) return;
    byId('ka-wqgo').disabled = true;
    renderPick(t('searching'));
    let ans = null;
    try { ans = await getJson(query(LRCLIB, { q })); } catch (e) { ans = null; }
    byId('ka-wqgo').disabled = false;
    if (st.song !== sg) return;
    if (!Array.isArray(ans)) { renderPick(t('pickFailed')); return; }
    st.found = M.rank(ans, { track: q, artist: '', dur: sg.dur });
    renderPick(st.found.length ? '' : t('pickNone'));
  }
  function pickUse(k) {
    const sg = st.song, hit = st.found[k];
    if (!sg || !hit) return;
    const use = () => {
      lookup++;
      // a recording as long as the video is timed to the video itself: what the words before it were moved by is not its to keep
      if (hit.timed && hit.off !== null && hit.off <= 5) sg.shift = 0;
      useAnswer(sg, hit, true);
      renderShift();
    };
    byId('ka-pick').close();
    if (edited(sg) || (sg.lines.length && (!sg.src || sg.src.from !== 'lrclib'))) ask(t('replaceAsk'), t('replaceText'), t('replaceYes'), t('replaceNo'), use);
    else use();
  }

  // ── Without the singer ───────────────────────────────────────────────────
  function openAlt() {
    const sg = st.song;
    if (!sg) return;
    byId('ka-altq').value = sg.alt ? YT_WATCH + sg.alt.v : '';
    byId('ka-altnote').textContent = '';
    byId('ka-alt-remove').hidden = !sg.alt;
    byId('ka-altsearch').href = YT_SEARCH + encodeURIComponent([byOf(sg), nameOf(sg), 'karaoke'].filter(Boolean).join(' '));
    openDialog(byId('ka-alt'));
    byId('ka-altq').focus();
  }
  // The other video takes over where this one is, playing if this one was.
  function swapVideo(was) {
    unsync();
    const at = st.play === 'ended' ? 0 : tube.time();
    tube.load(vidNow(), at, was);
    wordsChanged(true);
    renderVoice();
    renderShift();
    saveSoon();
  }
  const wasPlaying = () => st.play === 'playing' || st.play === 'loading' || tube.resume;
  // A dialog shut by the page, with the player back in sight at once: a video may be handed to it next.
  function shut(d) {
    tube.resume = false;
    d.close();
    coverChanged();
  }
  function setVoice(without) {
    const sg = st.song;
    if (!sg) return;
    if (without && !sg.alt) { openAlt(); return; }
    if (without && sg.useAlt) { openAlt(); return; }      // pressed again: to change the version, or go without it
    if (sg.useAlt === without) return;
    sg.useAlt = without;
    swapVideo(wasPlaying());
  }
  function useAlt() {
    const sg = st.song;
    if (!sg) return;
    const v = M.videoId(byId('ka-altq').value);
    if (!v) { byId('ka-altnote').textContent = t('altBad'); return; }
    if (v === sg.v) { byId('ka-altnote').textContent = t('altSame'); return; }
    const same = sg.alt && sg.alt.v === v;
    if (!same) sg.alt = { v, title: '', shift: 0 };
    const change = !same || !sg.useAlt;
    const was = wasPlaying();
    sg.useAlt = true;
    shut(byId('ka-alt'));
    if (change) swapVideo(was); else if (was) tube.play();
  }
  function dropAlt() {
    const sg = st.song;
    if (!sg) return;
    const used = sg.useAlt, was = wasPlaying();
    sg.alt = null;
    sg.useAlt = false;
    shut(byId('ka-alt'));
    if (used) swapVideo(was); else { renderVoice(); saveSoon(); if (was) tube.play(); }
  }

  // ── Files ────────────────────────────────────────────────────────────────
  // data: a text, or the pieces of a file that is no text (sound).
  function save(name, data, type) {
    const blob = new Blob(Array.isArray(data) ? data : [data], { type });
    if (test.onSave) { test.onSave(name, Array.isArray(data) ? blob : data); return; }
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), blob.size > 1e6 ? 60000 : 2000);      // a song is not written in a moment by every browser
  }
  const fileName = (sg) => (M.fold([byOf(sg), nameOf(sg)].filter(Boolean).join(' ')).replace(/ /g, '-').slice(0, 60) || 'karaoke');

  // The music without the singer, as a file of its own: what is left of a music file's song when the voice that a
  // model told from it is taken away, the singer at nought wherever the slider stands. Only where that sound is in
  // hand: the song on the stage, its voice told by a model (a second file opened as the song without its singer is
  // a file already).
  const canSaveMusic = (sg) => M.isFile(sg) && sg.voice === 'split' && deck.hasVoice(sg) && !!deck.rest;
  function saveMusic() {
    const sg = st.song;
    if (!canSaveMusic(sg)) return;
    const inDialog = byId('ka-singerdlg').open;
    const note = byId(inDialog ? 'ka-singernote' : 'ka-editnote');
    let said = '';
    try {
      save(M.voicelessName(byOf(sg), nameOf(sg)), M.wav([deck.rest.getChannelData(0), deck.rest.getChannelData(1)], RATE), 'audio/wav');
    } catch (e) {
      said = t('saveNoRoom');      // the file is as much memory again as the song: a device that has not got it says so, where the file was asked for
    }
    if (said || note.textContent === t('saveNoRoom')) {
      note.textContent = said;
      if (inDialog) { if (said) note.dataset.kind = 'error'; else delete note.dataset.kind; }
    }
  }

  function opened(text) {
    const f = M.fromFile(text);
    const note = (s) => { if (st.view === 'start') { st.note = s; renderStart(); } else byId('ka-editnote').textContent = s; };
    if (!f) { note(t('fileNone')); return; }
    if (f.kind === 'song') {
      const sg = f.song;
      const take = () => {
        store.songs = [sg].concat(store.songs.filter((s) => s.v !== sg.v)).slice(0, KEEP);
        st.note = '';
        openSong(sg.v, { play: false });
      };
      // a song in the list already, with other words: they are somebody's work, and not written over unasked
      const had = songOf(sg.v);
      if (had && had.lines.length && JSON.stringify(had.lines) !== JSON.stringify(sg.lines)) ask(t('fileAsk', { name: nameOf(had) }), t('fileAskText'), t('fileYes'), t('replaceNo'), take);
      else take();
      return;
    }
    if (!st.song) { note(t('fileWordsOnly')); return; }
    takeWords({ lines: f.lines, timed: f.timed });
  }

  // ── Help ─────────────────────────────────────────────────────────────────
  function renderHelp() {
    const body = byId('ka-help-body');
    body.textContent = '';
    for (const [head, paras] of t('helpBody')) {
      body.append(el('h3', '', head));
      for (const p of paras) body.append(el('p', '', p));
    }
  }

  // ── What is pressed ──────────────────────────────────────────────────────
  function wire() {
    byId('ka-pickform').addEventListener('submit', (e) => { e.preventDefault(); pick(byId('ka-q').value); });
    byId('ka-q').addEventListener('paste', () => {
      // a link pasted is a song picked: no second press
      setTimeout(() => { if (st.view === 'start' && M.videoId(byId('ka-q').value)) pick(byId('ka-q').value); }, 0);
    });
    byId('ka-start').addEventListener('click', (e) => {
      const go = e.target.closest('.ka-song-go');
      if (go && go.dataset.v) {
        const hit = st.results && st.results.find((h) => h.v === go.dataset.v);
        openSong(go.dataset.v, { play: true, hint: go.closest('#ka-reslist') && hit ? { name: hit.name, artist: hit.artist } : null });
        return;
      }
      const rm = e.target.closest('[data-rm]');
      if (rm) {
        const sg = songOf(rm.dataset.rm);
        if (!sg) return;
        ask(t('removeAsk', { name: nameOf(sg) }), t('removeText'), t('removeYes'), t('removeNo'), () => {
          store.songs = store.songs.filter((s) => s.v !== sg.v);
          saveStore();
          if (M.isFile(sg)) {
            // its music goes with it, and whatever was being worked out of it
            if (splitter.sg === sg) splitter.stop();
            if (deck.id === sg.v) deck.take(null, null);
            vault.drop(sg.v);
          }
          renderStart();
        });
      }
    });
    byId('ka-openfile').addEventListener('click', () => byId('ka-file').click());
    byId('ka-openwords').addEventListener('click', () => byId('ka-file').click());
    byId('ka-file').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f) f.text().then(opened, () => opened(''));
    });
    // A music file. The sound's way out is made at the press that asks for the file, which is when a browser lets it be.
    const askMusic = () => { deck.wake(); byId('ka-audiofile').click(); };
    byId('ka-openmusic').addEventListener('click', askMusic);
    byId('ka-msg-reopen').addEventListener('click', askMusic);
    byId('ka-audiofile').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      takeFile(f);
    });
    // a file dropped anywhere on the page is opened as one chosen is (not while a dialog asks something else)
    const dragsFile = (e) => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
    document.addEventListener('dragover', (e) => { if (dragsFile(e)) { e.preventDefault(); e.dataTransfer.dropEffect = covered() ? 'none' : 'copy'; } });
    document.addEventListener('drop', (e) => {
      if (!dragsFile(e)) return;
      e.preventDefault();
      if (!covered()) takeFile(e.dataTransfer.files && e.dataTransfer.files[0]);
    });

    // the singer's voice in a music file
    byId('ka-singerbtn').addEventListener('click', openSinger);
    byId('ka-singermore').addEventListener('click', openSinger);
    byId('ka-singerlevel').addEventListener('input', (e) => {
      const sg = st.song;
      if (!sg || !M.isFile(sg)) return;
      sg.singer = Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0)));
      e.target.style.setProperty('--p', sg.singer + '%');
      byId('ka-singerval').textContent = t('singerVal', { p: sg.singer });
      deck.level();
      saveSoon();
    });
    byId('ka-singer-go').addEventListener('click', () => { if (st.song) splitter.start(st.song, store.model); });
    byId('ka-singer-again').addEventListener('click', (e) => { if (st.song && st.song.voice === 'split') splitter.start(st.song, e.currentTarget.dataset.model); });
    byId('ka-singer-models').addEventListener('change', (e) => {
      if (!e.target || e.target.name !== 'ka-model') return;
      store.model = e.target.value === 'demucs' ? 'demucs' : 'spleeter';
      saveStore();
      renderSingerDialog();
    });
    byId('ka-singer-stop').addEventListener('click', () => splitter.stop());
    byId('ka-singer-remove').addEventListener('click', dropVoice);
    byId('ka-singer-save').addEventListener('click', saveMusic);
    byId('ka-singer-pair').addEventListener('click', () => byId('ka-pairfile').click());
    byId('ka-pairfile').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f) openPair(f);
    });

    byId('ka-songsbtn').addEventListener('click', () => showStart());
    byId('ka-helpbtn').addEventListener('click', () => openDialog(byId('ka-help')));
    byId('ka-langbtn').addEventListener('click', () => setLang(lang === 'sv' ? 'en' : 'sv'));
    const fs = byId('ka-fsbtn');
    if (document.fullscreenEnabled) {
      fs.hidden = false;
      fs.addEventListener('click', () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => { /* not allowed here: the window stays as it is */ });
      });
      document.addEventListener('fullscreenchange', () => {
        const on = !!document.fullscreenElement;
        document.documentElement.classList.toggle('ka-fs', on);
        fs.dataset.tLabel = on ? 'leaveFullscreen' : 'fullscreen';
        fs.setAttribute('aria-label', t(fs.dataset.tLabel));
        fs.title = t(fs.dataset.tLabel);
      });
    }

    byId('ka-playbtn').addEventListener('click', () => { if (st.play === 'playing' || st.play === 'loading') player().pause(); else player().play(); });
    byId('ka-blocked').addEventListener('click', () => player().play());
    byId('ka-againbtn').addEventListener('click', () => { player().seek(0); player().play(); });
    const seek = byId('ka-seek');
    seek.addEventListener('input', () => { view.seekHeld = true; });
    seek.addEventListener('change', () => {
      const d = player().duration();
      view.seekHeld = false;
      if (d > 0) player().seek(Number(seek.value) / 1000 * d);
      paint();
    });
    byId('ka-vol').addEventListener('input', (e) => {
      store.vol = Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0)));
      e.target.style.setProperty('--p', store.vol + '%');
      tube.volume(store.vol);
      deck.volume(store.vol);
      saveSoon();
    });
    byId('ka-voice-on').addEventListener('click', () => setVoice(false));
    byId('ka-voice-off').addEventListener('click', () => setVoice(true));
    const nudge = (by) => {
      const sg = st.song;
      if (!sg) return;
      const s = Math.round((shiftNow() + by) * 10) / 10;
      if (Math.abs(s) > 600) return;
      unsync();
      setShift(sg, s);
      wordsChanged(false);
      renderShift();
    };
    // A press is a tenth of a second; a button held goes on, a tenth at a time, for as long as it is held.
    const stepper = (btn, by) => {
      let wait = 0, going = 0, held = false;
      const stop = () => {
        clearTimeout(wait); clearInterval(going); wait = 0; going = 0;
        if (held) setTimeout(() => { held = false; }, 80);      // a hold that no press follows (a finger that slid off) swallows no later one
      };
      btn.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        stop();
        held = false;
        wait = setTimeout(() => { held = true; nudge(by); going = setInterval(() => nudge(by), HOLD_EVERY_MS); }, HOLD_AFTER_MS);
      });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) btn.addEventListener(ev, stop);
      btn.addEventListener('contextmenu', (e) => { e.preventDefault(); });      // a finger held on a button is no request for a menu
      btn.addEventListener('click', () => {
        if (held) { held = false; return; }      // the press that ends a hold has moved the words already
        nudge(by);
      });
    };
    stepper(byId('ka-sooner'), -0.1);
    stepper(byId('ka-later'), 0.1);
    byId('ka-syncbtn').addEventListener('click', syncFirst);
    byId('ka-undo').addEventListener('click', () => {
      const sg = st.song, was = st.synced;
      if (!sg || !was) return;
      unsync();
      if (was.alt === !!(sg.useAlt && sg.alt)) setShift(sg, was.was);
      wordsChanged(false);
      renderShift();
    });
    byId('ka-sizebtn').addEventListener('click', () => {
      store.big = !store.big;
      byId('ka-stage').classList.toggle('is-big', store.big);
      byId('ka-sizebtn').setAttribute('aria-pressed', String(store.big));
      saveSoon();
      centre();
    });
    byId('ka-editbtn').addEventListener('click', () => setEdit(!st.edit));
    byId('ka-edit-close').addEventListener('click', () => setEdit(false));
    byId('ka-otherwords').addEventListener('click', openPick);
    byId('ka-msg-find').addEventListener('click', openPick);
    byId('ka-msg-own').addEventListener('click', () => openPaste(true));
    byId('ka-msg-time').addEventListener('click', tapStart);
    byId('ka-msg-retry').addEventListener('click', () => {
      if (!st.song) return;
      if (st.play === 'failed' && !M.isFile(st.song)) tube.load(vidNow(), 0, true);
      else findWords(st.song, null);
    });
    byId('ka-encore-again').addEventListener('click', () => { player().seek(0); player().play(); });
    byId('ka-encore-other').addEventListener('click', () => showStart());

    // the editor
    const rows = byId('ka-rows');
    rows.addEventListener('click', (e) => {
      const b = e.target.closest('[data-do]');
      const li = e.target.closest('.ka-row');
      if (b && li) rowDo(b.dataset.do, Number(li.dataset.i));
    });
    rows.addEventListener('focusin', (e) => {
      const li = e.target.closest('.ka-row');
      if (li) st.sel = Number(li.dataset.i);
    });
    rows.addEventListener('input', (e) => {
      // the words follow each key; a time is read when it has been written
      const li = e.target.closest('.ka-row');
      if (!li || !e.target.classList.contains('ka-row-text')) return;
      st.song.lines[Number(li.dataset.i)].text = e.target.value.replace(/\s+/g, ' ').trimStart();
      wordsChanged(true);
    });
    rows.addEventListener('change', (e) => {
      const li = e.target.closest('.ka-row');
      if (!li) return;
      const l = st.song.lines[Number(li.dataset.i)];
      if (e.target.classList.contains('ka-row-text')) { l.text = e.target.value.replace(/\s+/g, ' ').trim(); e.target.value = l.text; wordsChanged(true); return; }
      if (!e.target.classList.contains('ka-row-t')) return;
      const raw = e.target.value.trim();
      const tm = raw ? M.parseTime(raw) : null;
      if (raw && tm === null) {
        e.target.setAttribute('aria-invalid', 'true');
        byId('ka-editnote').textContent = t('badTime');
        return;
      }
      e.target.removeAttribute('aria-invalid');
      l.t = tm === null ? null : round2(tm);
      sortLines();
      linesEdited(document.activeElement === e.target ? { line: l, what: '.ka-row-t' } : null);
    });
    byId('ka-name').addEventListener('input', (e) => { st.song.name = e.target.value.trim(); renderNow(); saveSoon(); });
    byId('ka-artist').addEventListener('input', (e) => { st.song.artist = e.target.value.trim(); renderNow(); saveSoon(); });
    byId('ka-addrow').addEventListener('click', () => {
      const sg = st.song;
      const last = sg.lines.slice().reverse().find((l) => l.t !== null);
      const made = { t: last && !sg.lines.some((l) => l.t === null) ? round2(last.t + 3) : null, text: '' };
      sg.lines.push(made);
      linesEdited({ line: made, what: '.ka-row-text' });
    });
    byId('ka-tapbtn').addEventListener('click', () => { if (st.tap) tapStop(); else tapStart(); });
    byId('ka-tapnow').addEventListener('click', tapStamp);
    byId('ka-pastebtn').addEventListener('click', () => openPaste(false));
    byId('ka-pickbtn').addEventListener('click', openPick);
    byId('ka-origbtn').addEventListener('click', () => {
      ask(t('originalAsk'), t('originalText'), t('originalYes'), t('originalNo'), () => {
        st.song.lines = M.linesOf(st.song.orig);
        st.tap = false;
        wordsChanged(true);
        renderEdit();
      });
    });
    // The save menu opens under its button, or above it where the window ends
    // too soon, and never over the player: where neither place is clear of it
    // (a phone on its side) the menu counts as a dialog does, the video paused
    // and the player out of sight until the menu is gone.
    const menu = byId('ka-savemenu');
    menu.addEventListener('beforetoggle', (e) => {
      if (e.newState === 'open') menu.style.visibility = 'hidden';      // not seen before it has its place
      else if (menuOver) { menuOver = false; coverChanged(); }
    });
    menu.addEventListener('toggle', (e) => {
      if (e.newState !== 'open') return;
      const r = byId('ka-savebtn').getBoundingClientRect();
      const h = menu.offsetHeight;
      menu.style.left = Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + 'px';
      const tops = [r.bottom + 4, r.top - 4 - h].filter((y) => y >= 8 && y + h <= innerHeight - 8);
      tops.push(Math.max(8, Math.min(r.bottom + 4, innerHeight - h - 8)));
      for (const y of tops) {
        menu.style.top = y + 'px';
        if (!overPlayer(menu)) break;
      }
      menuOver = st.view === 'stage' && overPlayer(menu);
      if (menuOver) coverChanged();
      menu.style.visibility = '';
    });
    const hide = () => { try { menu.hidePopover(); } catch (e) { /* not open */ } };
    byId('ka-stage').addEventListener('scroll', hide, { passive: true });      // the player moves under a menu that stays where it is
    window.addEventListener('resize', hide);
    byId('ka-save-song').addEventListener('click', () => { hide(); save(fileName(st.song) + '.json', M.toFile(st.song), 'application/json'); });
    byId('ka-save-lrc').addEventListener('click', () => { hide(); save(fileName(st.song) + '.lrc', M.toLrc(Object.assign({}, st.song, { name: nameOf(st.song), artist: byOf(st.song) })), 'text/plain'); });
    byId('ka-save-music').addEventListener('click', () => { hide(); saveMusic(); });

    // the dialogs
    document.querySelectorAll('.ka-dialog').forEach((d) => {
      d.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]') || e.target === d) d.close();
      });
      d.addEventListener('close', coverChanged);
    });
    byId('ka-ask-yes').addEventListener('click', () => {
      const then = asked;
      asked = null;
      byId('ka-ask').close();
      coverChanged();       // at once, not when the dialog says that it has closed: what was asked about may hand the player a video
      if (then) then();
    });
    byId('ka-ask').addEventListener('close', () => { asked = null; });
    byId('ka-wordsform').addEventListener('submit', (e) => { e.preventDefault(); pickSearch(); });
    byId('ka-wlist').addEventListener('click', (e) => {
      const go = e.target.closest('.ka-song-go');
      if (go) pickUse(Number(go.dataset.k));
    });
    byId('ka-pick-own').addEventListener('click', () => { byId('ka-pick').close(); openPaste(true); });
    byId('ka-pastetext').addEventListener('input', pasteCount);
    byId('ka-paste-ok').addEventListener('click', usePasted);
    byId('ka-altform').addEventListener('submit', (e) => { e.preventDefault(); useAlt(); });
    byId('ka-alt-remove').addEventListener('click', dropAlt);

    document.addEventListener('keydown', (e) => {
      if (st.view !== 'stage' || covered() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape' && st.tap) { e.preventDefault(); tapStop(); return; }
      const on = e.target;
      const typing = on && on.closest && on.closest('input, textarea, select, [contenteditable]');
      if (typing) return;
      const pressing = on && on.closest && on.closest('button, a, summary');
      if (e.key === ' ' || e.key === 'Spacebar') {
        if (st.tap) { e.preventDefault(); if (!e.repeat) tapStamp(); return; }
        if (pressing) return;                // the button under the keyboard takes it
        e.preventDefault();
        if (st.play === 'playing' || st.play === 'loading') player().pause(); else player().play();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        player().seek(player().time() + (e.key === 'ArrowLeft' ? -5 : 5));
        paint();
      }
    });

    window.addEventListener('popstate', route);
    window.addEventListener('hashchange', route);
    window.addEventListener('pagehide', saveStore);
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveStore(); else kick(); });
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => centre()).observe(byId('ka-lyrics'));
    else window.addEventListener('resize', centre);
    window.addEventListener('resize', () => { if (M.isFile(st.song)) drawBars(); });
    // between the frames, and when no frame is drawn (a window out of sight): the clock and the line still follow
    setInterval(() => {
      if (st.view !== 'stage') return;
      paint();
      if (splitter.sg) renderSinger();      // how far the voice has come out of the music, and how long is left
    }, 200);
  }

  function setLang(l) {
    lang = l === 'sv' ? 'sv' : 'en';
    store.lang = lang;
    saveStore();
    applyWords();
    if (st.view === 'stage') renderStage(); else renderStart();
  }

  function init() {
    // the tests' stand-ins, handed over before the page starts (a song named in the address is opened at once)
    if (window.__kaTest && typeof window.__kaTest === 'object') Object.assign(test, window.__kaTest);
    loadStore();
    lang = store.lang || (document.documentElement.lang === 'sv' ? 'sv' : 'en');
    applyWords();
    wire();
    showView('start');
    renderStart();
    renderPlay();
    // what is kept of music files: known before a song named in the address is opened
    vault.load().then(() => vault.sweep()).then(() => { if (st.view === 'start') renderStart(); });
    route();
  }

  function inspect() {
    const sg = st.song;
    const a = sg ? M.at(st.rows, player().time()) : null;
    const file = M.isFile(sg);
    return {
      view: st.view, lang, play: st.play, fail: st.fail, words: st.words,
      v: sg ? sg.v : null, on: vidNow(), name: sg ? nameOf(sg) : '', by: sg ? byOf(sg) : '',
      time: player().time(), dur: player().duration(), rows: st.rows.length, lines: sg ? sg.lines.length : 0,
      file, voice: file ? sg.voice : '', model: file ? sg.model : '', choice: store.model, singer: file ? sg.singer : 100, hasVoice: file && deck.hasVoice(sg),
      gains: deck.nodes.map((n) => Math.round(n.gain.gain.value * 1000) / 1000), tracks: file && deck.live() ? deck.tracks(sg).length : 0, sounding: deck.on,
      loud: deck.out ? Math.round(deck.out.gain.value * 1000) / 1000 : null,
      split: { on: !!splitter.sg, mine: !!sg && splitter.sg === sg, model: splitter.model, engine: splitter.engine, phase: splitter.phase, done: splitter.done, of: splitter.of, error: splitter.error },
      kept: [...vault.kept.values()].map((m) => ({ id: m.id, file: m.file, voice: m.voice, pair: m.pair })),
      focus: a ? a.focus : -1, state: a ? a.state : '', count: a ? a.count : 0, word: a ? a.word : -1,
      shift: shiftNow(), alt: sg && sg.alt ? sg.alt.v : null, useAlt: !!(sg && sg.useAlt), edited: !!(sg && edited(sg)),
      vol: store.vol, big: store.big, edit: st.edit, tap: st.tap, tapAt: st.tapAt,
      songs: store.songs.map((s) => s.v), found: st.found.length, results: st.results ? st.results.map((h) => h.v) : null,
      busy: st.busy, note: st.note, covered: covered(),
    };
  }

  test.hear = () => deck.hear();
  test.told = () => (deck.voice ? [deck.voice.getChannelData(0), deck.voice.getChannelData(1)] : null);      // the voice on the stage, as it was told from the music
  test.lagOf = lagOf;
  test.pinned = SPLIT_FILES;
  test.pinnedDemucs = DEMUCS_FILES;
  return { init, inspect, test, words: WORDS, song: () => st.song, rowsNow: () => st.rows };
})();
