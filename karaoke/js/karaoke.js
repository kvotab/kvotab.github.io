/* ==========================================================================
   KARAOKE - the page (karaoke.js)

   A song is a video on YouTube, played in YouTube's own player, or a music
   file of the visitor's own, played by the page itself; and its words, shown
   under it in time with it. The words come from the lyrics database LRCLIB,
   found by the video's title or by what the file says of itself; the page
   keeps each song in this browser (localStorage 'karaoke.v2'), with
   whatever its singer has changed, and beside the songs the evening's list:
   who sings what, one after the other. The guests can put songs on it from
   phones of their own: the page is then also what such a phone shows (the
   view 'guest'). What needs no browser is in karaoke-model.js; what a link
   to a song holds, in karaoke-link.js; what the page and the guests' phones
   say to each other, in karaoke-room.js.

   A music file's sound is in the page's hands, as a video's is not. The
   page can so tell the singer's voice from the music (a trained model, run
   in a worker: karaoke-split-worker.js) and play the two as loud as each is
   set; and it can play the song in another key, or slower or faster in its
   own (an audio worklet: karaoke-shift.js), where of a video YouTube's
   player sets the pace and nothing else. The file's bytes and the voice told
   from them are kept in the browser's database (IndexedDB 'karaoke'), and
   sent nowhere.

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
                     split (a stand-in for the worker), shiftWorklet (another
                     address for the worklet), hear (what sounds)
   ========================================================================== */

const KA = (() => {
  'use strict';
  const M = KA_MODEL;

  const STORE = 'karaoke.v2';
  const OLD_STORE = 'kvot:karaoke-editor:v1';   // what this page's first version kept
  const KEEP = 200;                              // songs kept in the list
  const NAMES = 40;                              // singers' names kept, to be offered again
  const YT_API = 'https://www.youtube.com/iframe_api';
  const YT_HOST = 'https://www.youtube-nocookie.com';   // the player's address that sets no cookie before a video plays
  const OEMBED = 'https://www.youtube.com/oembed';
  const LRCLIB = 'https://lrclib.net/api/search';
  const LRCLIB_ONE = 'https://lrclib.net/api/get/';     // one recording, by its number
  const WIKIDATA = 'https://www.wikidata.org/w/api.php';
  const YT_SEARCH = 'https://www.youtube.com/results?search_query=';
  const YT_WATCH = 'https://www.youtube.com/watch?v=';
  const PLAYER_MS = 5000;     // how long the player is given to say what its video is called, when YouTube did not answer about the link
  const BLOCK_MS = 2500;      // a video neither started nor refused aloud by then: the browser wants a press first
  const LATE_MS = 2500;       // a player that has not told by then that it is where it was asked to be is taken at its word
  const NET_MS = 12000;
  const READY_MS = 20000;     // YouTube's player not in the page and answering by then: something keeps it out
  // The guests' phones: the connection and the square code are the party games', fetched when somebody asks for them, and
  // the pages that the relay takes (RELAY_PAGES in cyklar-net.js; tests/test-room.mjs sees that the two say the same).
  const RELAY_PAGES = ['https://kvotab.se'];
  const ROOM_SCRIPTS = ['./cyklar/js/cyklar-net.js?v=20270102', './cyklar/js/cyklar-qr.js?v=20261208'];
  const ROOM_KEPT = 'karaoke.room';       // in the tab's own storage: the room, for the page loaded anew
  const VOICE_CACHE = 'karaoke-split-1';  // where the worker keeps the models it has fetched

  // A music file of one's own
  const RATE = 44100;                 // the samples a second that a file's sound is kept at here
  const MAX_SECS = 20 * 60;           // a file longer than this is no song for this page
  const MAX_BYTES = 400e6;
  const DB = 'karaoke';
  const ANSWER_SECS = 15;             // so long the browser's database is given to answer
  const PEACE_MS = 30000;             // and is then not asked for so long; twice as long after the next time
  const KEEP_BYTES = 600e6;           // the sound kept in the browser, in all: beyond it the songs sung longest ago lose theirs
  // What tells the singer from the music: the worker, and the files it fetches, each with the bytes it must
  // have (a file that has others is not used). ONNX Runtime Web from its npm package, as jsDelivr serves it;
  // Spleeter's two networks as the sherpa-onnx project exported them, at one commit of their repository.
  const SPLIT_WORKER = './karaoke/js/karaoke-split-worker.js?v=20261221d';
  const SHIFT_WORKLET = './karaoke/js/karaoke-shift.js?v=20261222';      // what moves a music file's key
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

  const test = { YT: null, fetch: null, onSave: null, blockMs: 0, lengthMs: 0, split: null, splitFiles: null, demucsFiles: null, splitWorker: '', splitEngine: '', splitWait: 0, shiftWorklet: '', shiftMs: 0, readyMs: 0, secondMs: 0, toldMs: 0, keepBytes: 0, maxSecs: 0, maxBytes: 0, missed: [] };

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
      mine: 'Your songs', openFile: 'Open a song file…', saveAll: 'Save all your songs in a file', allName: 'Karaoke songs {day}',
      allOpened: 'Songs added: {n}. Here already, and left as they are: {had}.', allFull: 'The list holds {n} songs, and is full.',
      saveLink: 'A link to it', saveLinkHint: 'Whoever opens it gets the video with these words: to send to somebody to sing with', linkCopied: 'The link is copied: paste it in a message. Whoever opens it gets the video with these words.', linkHere: 'The browser did not let the page copy it. Here is the link:',
      linkBroken: 'The link is not whole: something of it was lost on the way, and the words with it. The video is in the field here; for the words, ask for the link again.',
      linkOld: 'This browser is too old to read the words in the link: open it in a newer one to get them. The video is in the field here.',
      linkAsk: 'Other words to {name}', linkText: 'The song is in your list with other words than the link has. Take the link’s in their place?', linkYes: 'Take the link’s', linkNo: 'Keep mine', linkLost: 'The link’s words could not be fetched. Yours are as they were: open the link again to try once more.', wordsLink: 'Words from a link',
      openMusic: 'Open a music file…',
      openMusicHint: 'A file of your own (MP3, M4A, FLAC, WAV…) plays here, and its singer can be turned down. Several can be opened at once. They stay in this browser.',
      creditFiles: 'A music file you open is sent nowhere.',
      reading: 'Reading the file…', aFile: 'music file', reopen: 'Open the file…',
      fileNoMusic: 'That file is no music that this browser can play.',
      fileTooLong: 'That file is longer than {m} minutes: too long for a song here.',
      fileTooBig: 'That file is too big for this page.',
      failedFile: 'This file cannot be played by this browser.',
      failedKept: 'The music of this song is not kept in this browser. Open its file again: {name}',
      failedSilent: 'This browser’s storage, where the music is kept, gives no answer. Closing the browser and opening it again puts that right. Or open the song’s file: {name}',
      notKept: 'The browser does not keep this music (there may be no room for it): next time the song asks for its file.', voiceNotKept: 'The browser does not keep the singer’s voice (there may be no room for it): next time it has to be told from the music again.',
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
      musicGroup: 'The music', wordsGroup: 'The words',
      keyGroup: 'The key', keyVal: 'Key {k}', keyDown: 'Lower by a semitone', keyUp: 'Higher by a semitone', keyOwn: 'Back to the song’s own key',
      tempoGroup: 'The tempo', tempoVal: 'Tempo {p} %', tempoDown: 'Slower', tempoUp: 'Faster', tempoOwn: 'Back to the song’s own tempo',
      tuneNone: 'This browser cannot change the key or the tempo of a music file.',
      tuneLost: 'The key and the tempo could not be changed: a part of the page did not come. Press again to try once more.',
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
      wordsNoName: 'The words could not be looked for: YouTube did not say what the video is called.',
      wordsPlain: 'The words are here, but nothing says when each line is sung.',
      findWords: 'Search for the words', ownWords: 'Write your own', tryAgain: 'Try again', timeThem: 'Time the lines',
      wordsBy: 'Words: {track} · {artist}, from LRCLIB', wordsByNoArtist: 'Words: {track}, from LRCLIB', wordsByWord: ', timed word by word', wordsChanged: '(changed by you)', wordsOwn: 'Your own words', otherWords: 'Other words…',
      tonight: 'Tonight’s list', tonightClear: 'Clear the list', tonightNone: 'Nobody is on it yet. Look for a song, or press one of your own, and it is put here.', tonightHint: 'Several who want to sing? The button with a plus at a song puts it on tonight’s list: who sings what, one after the other.',
      tonightFull: 'The list is full: {n} songs.', lineUp: 'Put {name} on tonight’s list', linedUp: '{name} is number {n} on tonight’s list. Who sings it?', turnMoved: '{name} is number {n} now.', aVideo: 'A video',
      whoPh: 'Who sings?', whoLabel: 'Who sings {name}', turnGo: 'Sing {name} now', turnUp: 'Earlier: {name}', turnDown: 'Later: {name}', turnOff: 'Take {name} off the list',
      clearAsk: 'Clear tonight’s list?', clearText: 'Everybody is taken off it, and the names written on it are forgotten. The songs you have sung stay in “Your songs”.', clearYes: 'Clear it', clearNo: 'Keep it',
      stopAsk: 'Stop {name}?', stopText: 'It is not over yet. {name} would begin at once.', stopYes: 'Stop it', stopNo: 'Let it play',
      next: 'Next: {name}', nextWho: 'Next: {who}, {name}', bravoWho: 'Bravo, {who}!', sungBy: 'sung tonight by {who}',
      qAdd: 'Add', qAddTitle: 'Put it on tonight’s list', qLabelAdd: 'A song to put on the list: its name, or a link from YouTube', qWhich: 'Sing it now, or put it on tonight’s list with the button to the right?',
      skip: 'Skip to the singing', roll: 'Roll with the song',
      repeatFrom: 'Repeat from here', repeatTo: 'Repeat to here', repeatStop: 'Stop repeating',
      repeatFromTitle: 'Some lines over and over: from the one that is sung now', repeatToTitle: 'To the line that is sung now',
      blocked: 'Press play to start.', blockedThere: 'Press the video itself to start it.',
      failed: 'This video cannot be played here.',
      failedEmbed: 'This video cannot be played here: its owner does not let it play outside YouTube. Another upload of the song may work.',
      failedGone: 'This video is not there: it may be private, or removed.',
      failedPlayer: 'YouTube’s player did not load. Check the connection, and whether something blocks youtube.com.',
      openOnYt: 'Open it on YouTube',
      bravo: 'Bravo!', encoreAgain: 'Once more',
      editTitle: 'The words', songName: 'Song', songBy: 'By',
      tap: 'Time the lines', tapStop: 'Done timing',
      tapNote: 'The song plays. Press Space, or the button, the moment each line begins. Backspace goes back a line, Esc ends.',
      tapNow: 'Now',
      newWords: 'New words…', findOther: 'Find the words…', original: 'The original words',
      save: 'Save or send…', saveSong: 'The song', saveSongHint: 'Video, words and times, to open here again (.json)', saveSongHintFile: 'Words and times, to open here again with the music file (.json)', saveLrc: 'The words', saveLrcHint: 'The words and their times, as other players read them (.lrc)',
      saveLrcw: 'The words, word by word', saveLrcwHint: 'With a time for each word too, for players that fill the words one by one (.lrc)',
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
      timed: 'timed', byWord: 'word by word', untimedTag: 'no times', pickOwn: 'Write your own instead',
      altTitle: 'Without the singer',
      altLead: 'This page cannot turn the voice down in a video: YouTube’s player hands a page all of the sound or none of it, and YouTube’s terms let nobody take it apart. What does work is another video of the same song with no voice in it, an instrumental or a karaoke version.',
      altLead2: 'Paste the link to one here. The switch “Without” then plays that video, with the same words.',
      altLabel: 'A link to a version without the voice', altUse: 'Use it', altFind: 'Look for one on YouTube',
      altNote: 'A karaoke version is often another recording. If the words come early or late with it, move them with − and +: each version keeps its own.',
      altRemove: 'Go without it', altBad: 'That is no link to a video on YouTube.', altSame: 'That is the video with the singer.',
      otherUpload: 'Look for another upload',
      unsaved: 'What you do now is not kept: this browser has no room left for your songs, or keeps nothing for this page. Save them in a file before you close it.',
      offline: 'No connection to the internet. Music files kept here play as usual; videos, searches and new words have to wait.',
      several: 'Reading file {i} of {n}…', severalDone: 'Music files put in “Your songs”: {n}.', severalBad: 'No music that this browser can play: {n}.', severalRoom: 'There was no room to keep the music of {n} of your songs: they ask for their file when they are picked.', textsBad: 'Not opened, since they hold no song of this page’s: {n}.',
      sort: 'Order', sortAt: 'Sung last first', sortName: 'By name', sortBy: 'By performer',
      undoEdit: 'Undo the last change', redoEdit: 'Do it again', undone: 'The change is undone.', redone: 'The change is made again.', tapBack: 'Back a line',
      phones: 'The guests’ phones…', phonesHint: 'Everybody puts songs on tonight’s list from a phone of their own.', joinHere: 'Join with a code',
      roomTitle: 'Put your songs up from your phone', roomClose: 'Close it', roomHow: 'Point your phone’s camera at the square, or go to {at} and write the four letters.', roomQr: 'The way in for a phone: {url}',
      roomWait: 'Opening the way in…', roomLost: 'No contact with the relay that the phones go by. Trying again…', roomFailed: 'The way in for the phones could not be opened. Check the connection, and try again.', roomTaken: 'Another tab has the phones now.',
      roomNone: 'No phone has come in yet.', roomOne: '1 phone is here.', roomSome: '{n} phones are here.', roomEncore: 'Your turn to pick? {at}, code {code}',
      phonePut: '{who} puts up {name}', phonePutNobody: 'Put up from a phone: {name}',
      guestTitle: 'Put a song on the list', guestLeave: 'Leave', guestWho: 'Your name', guestNone: 'Nobody is on it yet. Be the first.', guestMine: 'Songs that are there already',
      codeLabel: 'The four letters beside the code on the screen', codeGo: 'Join', codeBad: 'The code is four letters, as they stand on the screen.',
      guestJoining: 'Looking for the party…', guestIn: 'You are in: {code}. Look for a song, or press one below, and it is on the list.', guestAway: 'The screen with the songs is away for the moment. You are still in.', guestLost: 'No contact. Trying again…',
      goneNo: 'There is no party under {code}. Look at the letters once more.', goneOut: 'The way in has been closed.', goneFull: 'Sixteen phones are in already, and there is no room for more.', goneContact: 'No contact with the party. Check the connection, and try again.', goneLoad: 'The page could not fetch what it needs. Check the connection, and try again.',
      guestNoName: 'Write your name first, so that everybody knows whose turn it is.', guestSending: '{name} is on its way…', guestPut: '{name} is on the list, as number {n}.', guestFull: 'The list is full. Try again when somebody has sung.', guestMany: 'You have {n} songs on the list already. Sing one first.', guestBad: '{name} cannot be put on the list.',
      guestNow: 'Now: {name}', guestNowWho: 'Now: {who}, {name}', guestYou: 'It is your turn now: {name}', guestNext: 'You are next: {name}', guestOff: 'Take back {name}', guestAdd: 'Put {name} on the list',
      kept: 'What is kept here…', keptTitle: 'What is kept here', keptLead: 'All of this is in this browser, on this device, and nowhere else.',
      keptSongs: 'Songs, with their words', keptMusic: 'Music from your files, and voices told from it', keptModels: 'What tells a singer from the music', keptNames: 'Names of those who sing',
      keptN: '{n}', keptMb: '{a} MB', keptMbOf: '{a} of {b} MB at the most', keptNothing: 'nothing',
      keptSave: 'Save in a file', keptDrop: 'Remove', keptForget: 'Forget',
      keptMayGo: 'When the device runs short of room the browser may clear this by itself.', keptAskSafe: 'Ask it not to', keptSafe: 'The browser has said that it will not clear this by itself.', keptNotSafe: 'The browser does not promise it. Save your songs in a file now and then.',
      keptMusicAsk: 'Remove the music?', keptMusicText: 'The songs stay in your list, with their words, and ask for their file when they are picked. Voices told from the music have to be worked out again.',
      keptModelsAsk: 'Remove what tells a singer from the music?', keptModelsText: 'It is fetched again the next time a singer is to be turned down.',
      keptAll: 'Remove everything', keptAllAsk: 'Remove everything this page has kept?', keptAllText: 'All your songs go, with every word you have changed, and so do the music, tonight’s list and the names. It cannot be undone.', keptYes: 'Remove', keptNo: 'Keep it', keptDone: 'Removed.',
      helpBody: [
        ['Pick a song', ['Paste a link to a video on YouTube or YouTube Music, or type a song’s name and choose among the music videos found. The search knows the songs that Wikidata has a video for; any other video opens by its link.',
          'Or open a music file of your own, an MP3, M4A, FLAC or WAV or whatever else your browser plays, by “Open a music file…” or by dropping it on the page. The page plays it itself, and sends it nowhere. Several files chosen or dropped at once are put in “Your songs”, to be sung when you like.',
          'A song you have sung is kept in “Your songs”, in this browser, with the words as you left them. A music file is kept with its song, so that the song opens again; when the files kept come to more than 600 MB, the songs sung longest ago ask for theirs anew.',
          'A name you type also picks out those of your own songs that it is in. “Save all your songs in a file” writes the whole list, with all the words, to one file, and “Open a song file…” takes it in again, here or in another browser: a song that is there already is left as it is.']],
        ['Tonight’s list', ['When several want to sing, the button with a plus at a song puts it on tonight’s list, and you write who sings it. The list is on the first page and, while somebody sings, behind “Tonight’s list” at the top: look for a song there, or paste a link, and it is put on the list while the one that is on goes on.',
          'When a song is over the page says whose turn it is, and one press starts the next. The arrows move somebody up or down the list, and a press on a song in it sings it at once. The names are kept in this browser, to be offered again, until you clear the list.']],
        ['The guests’ phones', ['“The guests’ phones…” opens a way in for everybody else’s phone: a square to point the camera at, and four letters to write for a phone that cannot. Whoever comes in writes their name, looks for a song and puts it on tonight’s list, and sees how long it is until their turn. They need nothing but their phone’s browser, and may be on any network.',
          'The songs and names go through a relay, a small program of this site’s that passes them on and keeps none of it. A phone can take back its own songs and nobody else’s. The way in is open until you close it or the page.']],
        ['The words', ['The page looks the words up in LRCLIB, a free database of song lyrics timed line by line, by the video’s title, or by what a music file says it is called (its name, where it says no more). They are shown under the video: the line to sing in the middle, filling with colour as it is sung, the next ones under it. Three dots count you in after a silence. A longer one, before the singing or in the middle of it, is counted down over the words, and “Skip to the singing” takes you past it.',
          'When the words come early or late, move them with − and +; held down, they go on. A video often begins with something the recording did not have, and then every line is out by as much: press “First line now” at the moment the first line is sung, and all the words move to fit.',
          'The database often has a song in several recordings. The page takes the one that is as long as the video; “Other words…” lists them all, with how long each is and when its first line comes. When the words are of another song, or none are found, choose “Other words…” or “Search for the words”. A music file that names no performer gets words only where its name is a song’s and the file is as long as the song’s recording; named “Performer - Song”, it is found most surely.',
          'For many songs the database has a time for each word, and the words then fill just as they are sung: the line under the controls says “timed word by word”. For the others, how a line’s time is shared between its words is the page’s own estimate, by their syllables.',
          'Words that nobody has timed are shown whole and roll by with the song. Scroll them yourself, and they stay where you put them until you press “Roll with the song”.']],
        ['About in the song', ['Press a line to go to it. Under the bar that shows how far the song has come, a thinner one shows where there is singing; point at the bar, or drag it, to see what is sung there.',
          '“Repeat from here” is for practising. Press it at the first line you want, and again, as “Repeat to here”, at the last: those lines are played over and over until you press “Stop repeating”.']],
        ['Tempo and key', ['− and + at Tempo make the song slower or faster by five per cent at a time, from half its own speed to one and a half times that. It keeps its key.',
          'A music file of your own can also be moved to another key, by as much as six semitones up or down, to suit whoever sings. A video cannot: YouTube’s player has no such setting. A song keeps what you chose for it, and a press on the value between the buttons brings its own back.']],
        ['Sing something else', ['“Change the words” opens the words beside the video. Write over any line: it keeps its time. “New words…” takes a whole text at once.',
          'To set the times yourself, choose “Time the lines”: the song plays, and you press Space as each line begins. Pressed at the wrong moment? “Back a line”, or Backspace, plays the last few seconds again. A line’s time can also be typed, as 1:23.45.',
          'The arrows at the top of the words undo and redo what you have changed, as Ctrl-Z and Ctrl-Shift-Z do (⌘ on a Mac). Enter goes to the next line.',
          '“Save or send…” writes the song to a file, which opens here again on any computer, or gives you a link to it: whoever opens the link gets the video with your words. They are in the link itself, and go to nobody but those you send it to. A music file has no link, since the music is only with you.']],
        ['Without the singer', ['A page cannot turn the voice down in YouTube’s player: it is handed all of the sound or none, and YouTube’s terms let nobody take a video’s sound apart. Many songs do have a video without the voice, an instrumental or a karaoke version: give the page its link once, and the switch “With the singer / Without” moves between the two.',
          'A music file of your own is another matter, since the page plays it itself. “Turn the singer down…” tells the singer’s voice from the music with a trained model, on your own device. After that a slider sets how much of the singer is heard. It is good, not perfect: a trace of the voice may stay.',
          'There are two models to choose between. Spleeter, from Deezer Research, is the quick and small one: 94 MB are fetched the first time, and a song takes from some twenty seconds to a few minutes. Demucs, from Meta, leaves less of the voice in the music: 203 MB are fetched, and a song takes about half a minute where the browser lets the page use the graphics processor (WebGPU), and longer than the song itself where it does not. Spleeter’s trained model is free for anyone to use. Of Demucs’s, its makers write that the licence is not clear, since some of the music it learnt from was for research only; the page fetches it only if you choose it. A song done with the one can be done again with the other.',
          'If you have the same recording without its singer as a second file, open that there instead: the slider then moves between the two files.',
          'What a model leaves of a song, the music without its singer, can be saved as a file of its own: by “Save the music without the singer”, in the dialog that the “…” beside the slider opens, or by “Save or send…” where the words are changed. It is a WAV file, about 10 MB a minute, and plays anywhere. Opened here by itself it is the song with nobody singing; opened as the second file of the song it was made from, it gives that song its slider back with nothing to work out.',
          'The slider with the loudspeaker turns the music down or up.']],
        ['The video', ['The video plays in YouTube’s own player, with its own controls and, sometimes, its advertisements. This page has turned off the player’s own full-screen button, since the words would not be seen with it: use the page’s, top right. YouTube’s Terms of Service (youtube.com/t/terms) and Google’s Privacy Policy (policies.google.com/privacy) apply to the player.',
          'Some videos cannot be played outside YouTube: their owners have said so. Another upload of the same song usually can.',
          'While a song is on, the page asks the browser not to let the screen go dark.']],
        ['What is kept here', ['Your songs, the words you have changed, tonight’s list and the music files you open are kept in this browser and nowhere else. “What is kept here…”, at the foot of the first page, says how much it is and removes it. Two hundred songs are kept; when there are more, those sung longest ago go first, but never one whose words you have changed while there is another to let go.',
          'Another browser or another device knows nothing of them. To move them, or to be safe, save all your songs in a file.']],
        ['When something goes wrong', ['The words are of another song, or come at the wrong moment: “Other words…” under the controls, or “First line now”.',
          'The video does not play: its owner may not let it play outside YouTube. “Look for another upload” opens YouTube’s search; copy the link of another video and paste it here. If no video plays at all, something in the browser, such as an ad blocker, may be stopping YouTube’s player.',
          'There is no sound: look at the slider with the loudspeaker and at the device’s own volume. After a phone call the song is paused; press play.',
          'A music file will not open: the browser cannot read every kind. MP3, M4A and WAV work in all of them.',
          'The connection went: a music file plays on, and words that were being looked for are looked for again when it is back.']],
        ['Keys', [['Space', 'Play or pause'], ['← →', 'Five seconds back or on'], ['↑ ↓', 'The line before or after'], ['S', 'Skip to the singing'], ['R', 'Repeat from here'], ['F', 'Full screen'], ['?', 'This help']]],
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
      mine: 'Dina låtar', openFile: 'Öppna en låtfil…', saveAll: 'Spara alla dina låtar i en fil', allName: 'Karaokelåtar {day}',
      allOpened: 'Låtar som lagts till: {n}. Fanns redan, och är som de var: {had}.', allFull: 'Listan rymmer {n} låtar och är full.',
      saveLink: 'En länk till den', saveLinkHint: 'Den som öppnar länken får videon med den här texten: att skicka till någon att sjunga med', linkCopied: 'Länken är kopierad: klistra in den i ett meddelande. Den som öppnar den får videon med den här texten.', linkHere: 'Webbläsaren lät inte sidan kopiera den. Här är länken:',
      linkBroken: 'Länken är inte hel: något av den har försvunnit på vägen, och texten med det. Videon står i fältet här; be om länken igen för att få texten.',
      linkOld: 'Den här webbläsaren är för gammal för att läsa texten i länken: öppna den i en nyare för att få den. Videon står i fältet här.',
      linkAsk: 'En annan text till {name}', linkText: 'Låten finns i din lista med en annan text än länkens. Ska länkens text ersätta den?', linkYes: 'Ta länkens', linkNo: 'Behåll min', linkLost: 'Länkens text kunde inte hämtas. Din är som den var: öppna länken igen för att försöka på nytt.', wordsLink: 'Text från en länk',
      openMusic: 'Öppna en musikfil…',
      openMusicHint: 'En egen fil (MP3, M4A, FLAC, WAV…) spelas här, och sångaren kan sänkas. Flera kan öppnas på en gång. De stannar i den här webbläsaren.',
      creditFiles: 'En musikfil du öppnar skickas ingenstans.',
      reading: 'Läser filen…', aFile: 'musikfil', reopen: 'Öppna filen…',
      fileNoMusic: 'Den filen är ingen musik som den här webbläsaren kan spela.',
      fileTooLong: 'Den filen är längre än {m} minuter: för lång för en låt här.',
      fileTooBig: 'Den filen är för stor för den här sidan.',
      failedFile: 'Den här filen kan inte spelas av den här webbläsaren.',
      failedKept: 'Musiken till den här låten finns inte i den här webbläsaren. Öppna filen igen: {name}',
      failedSilent: 'Webbläsarens lagring, där musiken finns, svarar inte. Det brukar hjälpa att stänga webbläsaren och öppna den igen. Eller öppna låtens fil: {name}',
      notKept: 'Webbläsaren sparar inte den här musiken (kanske saknas plats): nästa gång ber låten om sin fil.', voiceNotKept: 'Webbläsaren sparar inte sångrösten (kanske saknas plats): nästa gång måste den skiljas från musiken igen.',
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
      musicGroup: 'Musiken', wordsGroup: 'Texten',
      keyGroup: 'Tonarten', keyVal: 'Tonart {k}', keyDown: 'Ett halvt tonsteg lägre', keyUp: 'Ett halvt tonsteg högre', keyOwn: 'Tillbaka till låtens egen tonart',
      tempoGroup: 'Tempot', tempoVal: 'Tempo {p} %', tempoDown: 'Långsammare', tempoUp: 'Snabbare', tempoOwn: 'Tillbaka till låtens eget tempo',
      tuneNone: 'Den här webbläsaren kan inte ändra tonarten eller tempot i en musikfil.',
      tuneLost: 'Tonarten och tempot gick inte att ändra: en del av sidan kom inte fram. Tryck igen för att försöka på nytt.',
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
      wordsNoName: 'Texten gick inte att leta efter: YouTube sade inte vad videon heter.',
      wordsPlain: 'Texten finns, men inget säger när varje rad sjungs.',
      findWords: 'Sök efter texten', ownWords: 'Skriv din egen', tryAgain: 'Försök igen', timeThem: 'Tidsätt raderna',
      wordsBy: 'Text: {track} · {artist}, från LRCLIB', wordsByNoArtist: 'Text: {track}, från LRCLIB', wordsByWord: ', tidsatt ord för ord', wordsChanged: '(ändrad av dig)', wordsOwn: 'Din egen text', otherWords: 'En annan text…',
      tonight: 'Kvällens lista', tonightClear: 'Töm listan', tonightNone: 'Ingen står på den än. Sök efter en låt, eller tryck på en av dina egna, så sätts den upp här.', tonightHint: 'Är ni flera som vill sjunga? Knappen med ett plus vid en låt sätter upp den på kvällens lista: vem som sjunger vad, i tur och ordning.',
      tonightFull: 'Listan är full: {n} låtar.', lineUp: 'Sätt upp {name} på kvällens lista', linedUp: '{name} är nummer {n} på kvällens lista. Vem sjunger den?', turnMoved: '{name} är nummer {n} nu.', aVideo: 'En video',
      whoPh: 'Vem sjunger?', whoLabel: 'Vem som sjunger {name}', turnGo: 'Sjung {name} nu', turnUp: 'Tidigare: {name}', turnDown: 'Senare: {name}', turnOff: 'Ta bort {name} från listan',
      clearAsk: 'Tömma kvällens lista?', clearText: 'Alla stryks från den, och namnen som skrivits på den glöms. Låtarna du har sjungit finns kvar i ”Dina låtar”.', clearYes: 'Töm den', clearNo: 'Behåll den',
      stopAsk: 'Avbryta {name}?', stopText: 'Den är inte slut än. {name} skulle börja direkt.', stopYes: 'Avbryt den', stopNo: 'Låt den spela',
      next: 'Nästa: {name}', nextWho: 'Nästa: {who}, {name}', bravoWho: 'Bravo, {who}!', sungBy: 'sjungs i kväll av {who}',
      qAdd: 'Lägg till', qAddTitle: 'Sätt upp den på kvällens lista', qLabelAdd: 'En låt att sätta upp på listan: vad den heter, eller en länk från YouTube', qWhich: 'Sjunga den nu, eller sätta upp den på kvällens lista med knappen till höger?',
      skip: 'Hoppa till sången', roll: 'Rulla med låten',
      repeatFrom: 'Repetera härifrån', repeatTo: 'Repetera hit', repeatStop: 'Sluta repetera',
      repeatFromTitle: 'Några rader om och om igen: från den som sjungs nu', repeatToTitle: 'Till raden som sjungs nu',
      blocked: 'Tryck på spela för att börja.', blockedThere: 'Tryck på själva videon för att starta den.',
      failed: 'Den här videon kan inte spelas här.',
      failedEmbed: 'Den här videon kan inte spelas här: dess ägare låter den inte spelas utanför YouTube. En annan uppladdning av låten kan fungera.',
      failedGone: 'Den här videon finns inte: den kan vara privat eller borttagen.',
      failedPlayer: 'YouTubes spelare laddades inte. Kontrollera anslutningen, och om något blockerar youtube.com.',
      openOnYt: 'Öppna den på YouTube',
      bravo: 'Bravo!', encoreAgain: 'En gång till',
      editTitle: 'Texten', songName: 'Låt', songBy: 'Av',
      tap: 'Tidsätt raderna', tapStop: 'Klar med tiderna',
      tapNote: 'Låten spelas. Tryck på mellanslag, eller på knappen, i samma stund som varje rad börjar. Backsteg går tillbaka en rad, Esc avslutar.',
      tapNow: 'Nu',
      newWords: 'Ny text…', findOther: 'Hitta texten…', original: 'Originaltexten',
      save: 'Spara eller skicka…', saveSong: 'Låten', saveSongHint: 'Video, text och tider, att öppna här igen (.json)', saveSongHintFile: 'Text och tider, att öppna här igen med musikfilen (.json)', saveLrc: 'Texten', saveLrcHint: 'Texten och dess tider, så som andra spelare läser dem (.lrc)',
      saveLrcw: 'Texten, ord för ord', saveLrcwHint: 'Med en tid för varje ord också, för spelare som fyller orden ett i taget (.lrc)',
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
      timed: 'tidsatt', byWord: 'ord för ord', untimedTag: 'utan tider', pickOwn: 'Skriv din egen i stället',
      altTitle: 'Utan sångaren',
      altLead: 'Den här sidan kan inte sänka rösten i en video: YouTubes spelare ger en sida allt ljud eller inget, och YouTubes villkor låter ingen plocka isär det. Det som fungerar är en annan video av samma låt utan röst, en instrumental version eller en karaokeversion.',
      altLead2: 'Klistra in länken till en sådan här. Omkopplaren ”Utan” spelar då den videon, med samma text.',
      altLabel: 'En länk till en version utan rösten', altUse: 'Använd den', altFind: 'Leta efter en på YouTube',
      altNote: 'En karaokeversion är ofta en annan inspelning. Om texten kommer för tidigt eller för sent med den flyttar du den med − och +: varje version behåller sin egen.',
      altRemove: 'Klara dig utan den', altBad: 'Det är ingen länk till en video på YouTube.', altSame: 'Det är videon med sångaren.',
      otherUpload: 'Leta efter en annan uppladdning',
      unsaved: 'Det du gör nu sparas inte: webbläsaren har inte plats för fler låtar, eller sparar inget åt den här sidan. Spara dem i en fil innan du stänger den.',
      offline: 'Ingen anslutning till internet. Musikfiler som finns här spelas som vanligt; videor, sökningar och nya texter får vänta.',
      several: 'Läser fil {i} av {n}…', severalDone: 'Musikfiler som lagts bland ”Dina låtar”: {n}.', severalBad: 'Ingen musik som webbläsaren kan spela: {n}.', severalRoom: 'Musiken till {n} av dina låtar fick inte plats: de ber om sin fil när de väljs.', textsBad: 'Inte öppnade, eftersom de inte innehåller någon låt från den här sidan: {n}.',
      sort: 'Ordning', sortAt: 'Senast sjungna först', sortName: 'Efter namn', sortBy: 'Efter artist',
      undoEdit: 'Ångra den senaste ändringen', redoEdit: 'Gör om den', undone: 'Ändringen är ångrad.', redone: 'Ändringen är gjord igen.', tapBack: 'Tillbaka en rad',
      phones: 'Gästernas telefoner…', phonesHint: 'Var och en sätter upp låtar på kvällens lista från sin egen telefon.', joinHere: 'Gå med med en kod',
      roomTitle: 'Sätt upp dina låtar från telefonen', roomClose: 'Stäng den', roomHow: 'Rikta telefonens kamera mot rutan, eller gå till {at} och skriv de fyra bokstäverna.', roomQr: 'Vägen in för en telefon: {url}',
      roomWait: 'Öppnar vägen in…', roomLost: 'Ingen kontakt med det relä som telefonerna går genom. Försöker igen…', roomFailed: 'Vägen in för telefonerna kunde inte öppnas. Kontrollera anslutningen och försök igen.', roomTaken: 'En annan flik har telefonerna nu.',
      roomNone: 'Ingen telefon har kommit in än.', roomOne: '1 telefon är här.', roomSome: '{n} telefoner är här.', roomEncore: 'Din tur att välja? {at}, kod {code}',
      phonePut: '{who} sätter upp {name}', phonePutNobody: 'Uppsatt från en telefon: {name}',
      guestTitle: 'Sätt upp en låt på listan', guestLeave: 'Lämna', guestWho: 'Ditt namn', guestNone: 'Ingen står på den än. Bli den första.', guestMine: 'Låtar som redan finns där',
      codeLabel: 'De fyra bokstäverna bredvid koden på skärmen', codeGo: 'Gå med', codeBad: 'Koden är fyra bokstäver, så som de står på skärmen.',
      guestJoining: 'Letar efter festen…', guestIn: 'Du är med: {code}. Sök efter en låt, eller tryck på en här nedanför, så står den på listan.', guestAway: 'Skärmen med låtarna är borta för tillfället. Du är fortfarande med.', guestLost: 'Ingen kontakt. Försöker igen…',
      goneNo: 'Det finns ingen fest under {code}. Titta på bokstäverna en gång till.', goneOut: 'Vägen in har stängts.', goneFull: 'Sexton telefoner är redan inne, och det finns inte plats för fler.', goneContact: 'Ingen kontakt med festen. Kontrollera anslutningen och försök igen.', goneLoad: 'Sidan kunde inte hämta det den behöver. Kontrollera anslutningen och försök igen.',
      guestNoName: 'Skriv ditt namn först, så att alla vet vems tur det är.', guestSending: '{name} är på väg…', guestPut: '{name} står på listan, som nummer {n}.', guestFull: 'Listan är full. Försök igen när någon har sjungit.', guestMany: 'Du har redan {n} låtar på listan. Sjung en först.', guestBad: '{name} går inte att sätta upp på listan.',
      guestNow: 'Nu: {name}', guestNowWho: 'Nu: {who}, {name}', guestYou: 'Nu är det din tur: {name}', guestNext: 'Du är näst på tur: {name}', guestOff: 'Ta tillbaka {name}', guestAdd: 'Sätt upp {name} på listan',
      kept: 'Det som sparas här…', keptTitle: 'Det som sparas här', keptLead: 'Allt det här finns i den här webbläsaren, på den här enheten, och ingen annanstans.',
      keptSongs: 'Låtar, med sina texter', keptMusic: 'Musik från dina filer, och röster som skilts från den', keptModels: 'Det som skiljer en sångare från musiken', keptNames: 'Namn på dem som sjunger',
      keptN: '{n}', keptMb: '{a} MB', keptMbOf: '{a} av högst {b} MB', keptNothing: 'inget',
      keptSave: 'Spara i en fil', keptDrop: 'Ta bort', keptForget: 'Glöm',
      keptMayGo: 'När enheten får ont om plats kan webbläsaren rensa bort det här av sig själv.', keptAskSafe: 'Be den låta bli', keptSafe: 'Webbläsaren har lovat att inte rensa bort det här av sig själv.', keptNotSafe: 'Webbläsaren lovar det inte. Spara dina låtar i en fil då och då.',
      keptMusicAsk: 'Ta bort musiken?', keptMusicText: 'Låtarna är kvar i din lista, med sina texter, och ber om sin fil när de väljs. Röster som skilts från musiken får räknas ut igen.',
      keptModelsAsk: 'Ta bort det som skiljer en sångare från musiken?', keptModelsText: 'Det hämtas igen nästa gång en sångare ska sänkas.',
      keptAll: 'Ta bort allt', keptAllAsk: 'Ta bort allt som sidan har sparat?', keptAllText: 'Alla dina låtar försvinner, med varje ord du har ändrat, och likaså musiken, kvällens lista och namnen. Det går inte att ångra.', keptYes: 'Ta bort', keptNo: 'Behåll', keptDone: 'Borttaget.',
      helpBody: [
        ['Välj en låt', ['Klistra in en länk till en video på YouTube eller YouTube Music, eller skriv en låts namn och välj bland musikvideorna som hittas. Sökningen känner till de låtar som Wikidata har en video för; alla andra videor öppnas med sin länk.',
          'Eller öppna en egen musikfil, en MP3, M4A, FLAC eller WAV eller vad din webbläsare annars spelar, med ”Öppna en musikfil…” eller genom att släppa den på sidan. Sidan spelar den själv och skickar den ingenstans. Flera filer som väljs eller släpps på en gång läggs bland ”Dina låtar”, att sjungas när du vill.',
          'En låt du har sjungit sparas under ”Dina låtar”, i den här webbläsaren, med texten så som du lämnade den. En musikfil sparas med sin låt, så att låten går att öppna igen; när de sparade filerna blir mer än 600 MB ber de låtar som sjöngs för längst sedan om sin fil på nytt.',
          'Ett namn du skriver plockar också fram de av dina egna låtar som det finns i. ”Spara alla dina låtar i en fil” skriver hela listan, med alla texter, till en fil, och ”Öppna en låtfil…” tar in den igen, här eller i en annan webbläsare: en låt som redan finns där lämnas som den är.']],
        ['Kvällens lista', ['När flera vill sjunga sätter knappen med ett plus vid en låt upp den på kvällens lista, och du skriver vem som sjunger den. Listan finns på första sidan och, medan någon sjunger, bakom ”Kvällens lista” högst upp: sök efter en låt där, eller klistra in en länk, så sätts den upp på listan medan den som sjunger sjunger vidare.',
          'När en låt är slut säger sidan vems tur det är, och ett tryck startar nästa. Pilarna flyttar någon uppåt eller nedåt i listan, och ett tryck på en låt i den sjunger den genast. Namnen sparas i den här webbläsaren, för att kunna föreslås igen, tills du tömmer listan.']],
        ['Gästernas telefoner', ['”Gästernas telefoner…” öppnar en väg in för alla andras telefoner: en ruta att rikta kameran mot, och fyra bokstäver att skriva för en telefon som inte kan det. Den som kommer in skriver sitt namn, söker efter en låt och sätter upp den på kvällens lista, och ser hur långt det är till sin tur. Det behövs inget annat än telefonens webbläsare, och telefonen får vara på vilket nät som helst.',
          'Låtarna och namnen går genom ett relä, ett litet program som hör till den här webbplatsen och som skickar dem vidare och inte sparar något av det. En telefon kan ta tillbaka sina egna låtar och ingen annans. Vägen in är öppen tills du stänger den, eller sidan.']],
        ['Texten', ['Sidan slår upp texten i LRCLIB, en fri databas med låttexter tidsatta rad för rad, med hjälp av videons titel, eller av vad en musikfil säger att den heter (dess namn, där den inte säger mer). Texten visas under videon: raden att sjunga i mitten, som fylls med färg medan den sjungs, och de nästa under den. Tre prickar räknar in dig efter en tystnad. En längre, före sången eller mitt i den, räknas ned ovanför texten, och ”Hoppa till sången” tar dig förbi den.',
          'När texten kommer för tidigt eller för sent flyttar du den med − och +; håll knappen nere så fortsätter den. En video börjar ofta med något som inspelningen inte hade, och då ligger varje rad lika mycket fel: tryck på ”Första raden nu” i samma ögonblick som första raden sjungs, så flyttas hela texten så att den stämmer.',
          'Databasen har ofta en låt i flera inspelningar. Sidan tar den som är lika lång som videon; ”En annan text…” visar alla, med hur lång var och en är och när dess första rad kommer. När texten hör till en annan låt, eller ingen hittas, väljer du ”En annan text…” eller ”Sök efter texten”. En musikfil som inte nämner någon artist får text bara där dess namn är en låts och filen är lika lång som låtens inspelning; heter den ”Artist - Låt” hittas texten säkrast.',
          'För många låtar har databasen en tid för varje ord, och orden fylls då precis när de sjungs: raden under reglagen säger ”tidsatt ord för ord”. För de andra är det sidans egen uppskattning, efter stavelserna, hur en rads tid delas mellan dess ord.',
          'En text som ingen har tidsatt visas hel och rullar med låten. Rullar du den själv stannar den där du ställer den, tills du trycker på ”Rulla med låten”.']],
        ['Hitta i låten', ['Tryck på en rad för att gå till den. Under strecket som visar hur långt låten har kommit visar ett smalare var det sjungs; peka på strecket, eller dra i det, för att se vad som sjungs där.',
          '”Repetera härifrån” är till för att öva. Tryck på den vid den första raden du vill ha, och en gång till, som ”Repetera hit”, vid den sista: de raderna spelas om och om igen tills du trycker på ”Sluta repetera”.']],
        ['Tempo och tonart', ['− och + vid Tempo gör låten långsammare eller snabbare med fem procent i taget, från halva dess egen fart till en och en halv gånger den. Den behåller sin tonart.',
          'En egen musikfil kan också flyttas till en annan tonart, med upp till sex halvtoner uppåt eller nedåt, så att den passar den som sjunger. En video kan inte det: YouTubes spelare har ingen sådan inställning. En låt behåller det du har valt för den, och ett tryck på värdet mellan knapparna ger tillbaka dess eget.']],
        ['Sjung något annat', ['”Ändra texten” öppnar texten bredvid videon. Skriv över vilken rad som helst: den behåller sin tid. ”Ny text…” tar en hel text på en gång.',
          'För att sätta tiderna själv väljer du ”Tidsätt raderna”: låten spelas, och du trycker på mellanslag när varje rad börjar. Tryckte du i fel ögonblick? ”Tillbaka en rad”, eller backsteg, spelar de senaste sekunderna igen. En rads tid kan också skrivas in, som 1:23,45.',
          'Pilarna högst upp vid texten ångrar det du har ändrat och gör om det, liksom Ctrl-Z och Ctrl-Skift-Z (⌘ på en Mac). Retur går till nästa rad.',
          '”Spara eller skicka…” skriver låten till en fil, som öppnas här igen på vilken dator som helst, eller ger dig en länk till den: den som öppnar länken får videon med din text. Texten står i själva länken och går inte till någon annan än dem du skickar den till. En musikfil har ingen länk, eftersom musiken bara finns hos dig.']],
        ['Utan sångaren', ['En sida kan inte sänka rösten i YouTubes spelare: den får allt ljud eller inget, och YouTubes villkor låter ingen plocka isär en videos ljud. Många låtar har däremot en video utan rösten, en instrumental version eller en karaokeversion: ge sidan dess länk en gång, så växlar omkopplaren ”Med sångaren / Utan” mellan de två.',
          'En egen musikfil är en annan sak, eftersom sidan spelar den själv. ”Sänk sångaren…” skiljer sångarens röst från musiken med en tränad modell, på din egen enhet. Därefter bestämmer ett reglage hur mycket av sångaren som hörs. Det blir bra men inte perfekt: ett spår av rösten kan finnas kvar.',
          'Det finns två modeller att välja mellan. Spleeter, från Deezer Research, är den snabba och lilla: 94 MB hämtas första gången, och en låt tar från ett tjugotal sekunder till några minuter. Demucs, från Meta, lämnar mindre av rösten kvar i musiken: 203 MB hämtas, och en låt tar ungefär en halv minut där webbläsaren låter sidan använda grafikprocessorn (WebGPU), och längre än låten själv där den inte gör det. Spleeters tränade modell är fri för vem som helst att använda. Om Demucs skriver de som har gjort den att licensen är oklar, eftersom en del av musiken den lärde sig av bara var till för forskning; sidan hämtar den bara om du väljer den. En låt som är gjord med den ena kan göras om med den andra.',
          'Har du samma inspelning utan sångare som en andra fil öppnar du den där i stället: reglaget rör sig då mellan de två filerna.',
          'Det som en modell lämnar kvar av en låt, musiken utan sin sångare, kan sparas som en egen fil: med ”Spara musiken utan sångaren”, i dialogrutan som ”…” bredvid reglaget öppnar, eller med ”Spara eller skicka…” där texten ändras. Det är en WAV-fil, omkring 10 MB per minut, som går att spela var som helst. Öppnad här för sig är den låten utan att någon sjunger; öppnad som den andra filen till låten den gjordes av ger den låten dess reglage tillbaka utan att något behöver räknas ut.',
          'Reglaget med högtalaren sänker eller höjer musiken.']],
        ['Videon', ['Videon spelas i YouTubes egen spelare, med dess egna reglage och, ibland, dess reklam. Den här sidan har stängt av spelarens egen helskärmsknapp, eftersom texten inte skulle synas med den: använd sidans, uppe till höger. YouTubes användarvillkor (youtube.com/t/terms) och Googles integritetspolicy (policies.google.com/privacy) gäller för spelaren.',
          'Vissa videor kan inte spelas utanför YouTube: deras ägare har bestämt det. En annan uppladdning av samma låt går oftast bra.',
          'Medan en låt spelas ber sidan webbläsaren att inte låta skärmen slockna.']],
        ['Det som sparas här', ['Dina låtar, texterna du har ändrat, kvällens lista och musikfilerna du öppnar sparas i den här webbläsaren och ingen annanstans. ”Det som sparas här…”, längst ned på första sidan, säger hur mycket det är och tar bort det. Tvåhundra låtar sparas; blir de fler försvinner de som sjöngs för längst sedan först, men aldrig en vars text du har ändrat så länge det finns någon annan att släppa.',
          'En annan webbläsare eller en annan enhet känner inte till dem. För att flytta dem, eller för säkerhets skull, sparar du alla dina låtar i en fil.']],
        ['När något går fel', ['Texten hör till en annan låt, eller kommer vid fel tillfälle: ”En annan text…” under reglagen, eller ”Första raden nu”.',
          'Videon spelas inte: dess ägare låter den kanske inte spelas utanför YouTube. ”Leta efter en annan uppladdning” öppnar YouTubes sökning; kopiera länken till en annan video och klistra in den här. Spelas ingen video alls kan något i webbläsaren, till exempel en annonsblockerare, stoppa YouTubes spelare.',
          'Det hörs inget: titta på reglaget med högtalaren och på enhetens egen volym. Efter ett telefonsamtal är låten pausad; tryck på spela.',
          'En musikfil går inte att öppna: webbläsaren kan inte läsa alla sorter. MP3, M4A och WAV fungerar i alla.',
          'Anslutningen försvann: en musikfil spelar vidare, och en text som söktes söks igen när anslutningen är tillbaka.']],
        ['Tangenter', [['Mellanslag', 'Spela eller pausa'], ['← →', 'Fem sekunder tillbaka eller framåt'], ['↑ ↓', 'Raden före eller efter'], ['S', 'Hoppa till sången'], ['R', 'Repetera härifrån'], ['F', 'Helskärm'], ['?', 'Den här hjälpen']]],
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
    fail: 0,              // why a video failed: YouTube's number, or -1 for a player that did not load; of a music file, -2 to -5 (renderWords)
    edit: false, tap: false, tapAt: -1, tapLast: -1, tapFrom: 0, sel: -1,
    found: [],            // the database's answers at the last lookup
    auto: [],             // those of the page's own lookup for this song (found may be a search's, in "Other words")
    goal: null,           // a line that somebody has just gone to: {row, till}, looked at before it begins
    loop: null,           // the lines that are repeated: {a, b}, the first and the last by their rows; b is -1 until it is chosen
    roll: true,           // words with no times roll with the song, until somebody scrolls them
    synced: null,         // "First line now" a moment ago: {was, alt, at}, to be undone
    list: false,          // the evening's list is open beside the show
    who: '',              // who sings the song on the stage, where it came from the list
    from: '',             // the song of one's own put on the list last: the keyboard goes back to it once the singer's name is written
    results: null,        // a search's hits
    query: '', busy: false, note: '',
    flash: '',            // said for a moment where the song's name stands
    unsaved: false,       // the browser did not take what was last to be kept
    told: '',             // what there is to say over the show for a while: of a file opened meanwhile, of what did not come
    offline: false, hushed: '',      // no connection; and what the page had to say of either that somebody has shut
  };
  const view = { focus: -2, state: '', count: -1, fillRow: -1, fillTo: 0, lineEls: [], wordEls: [], clock: '', dur: '', seekHeld: false, seekAt: 0, editRow: -1, wait: 0, mapFor: -1, shape: '' };
  let lookup = 0;         // which lookup of words is the latest
  let asked = null;       // what the page's own question does on yes
  let hunt = 0;           // which search for a song is the latest: an answer to an earlier one is nobody's
  let raf = 0;

  const TITLE = document.title;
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

  // What is written in the storage, read: whatever is there, as the page has it.
  function readStore(o) {
    if (!o || typeof o !== 'object') o = {};
    const me = o.me && typeof o.me === 'object' ? o.me : {};
    const got = {
      lang: o.lang === 'sv' || o.lang === 'en' ? o.lang : '',
      vol: Number.isFinite(Number(o.vol)) ? Math.min(100, Math.max(0, Math.round(Number(o.vol)))) : 100,
      big: !!o.big, old: !!o.old,
      model: o.model === 'demucs' ? 'demucs' : 'spleeter',       // the model last chosen to tell a singer from the music
      sort: o.sort === 'name' || o.sort === 'by' ? o.sort : 'at',      // the order the songs are listed in
      me: { id: /^[A-Za-z0-9_-]{8,24}$/.test(me.id) ? me.id : '', name: typeof me.name === 'string' ? me.name.slice(0, 60) : '' },      // who this is, as a guest at somebody else's party
      tonight: M.turns(o.tonight),                               // the evening's list: who sings what, in turn
      names: (Array.isArray(o.names) ? o.names : []).filter((x) => typeof x === 'string').map((x) => x.trim().slice(0, 60)).filter(Boolean).slice(0, NAMES),      // and the names written there, to be offered again
      songs: (Array.isArray(o.songs) ? o.songs : []).map(M.song).filter(Boolean),
    };
    got.songs = kept(got.songs, got.tonight);
    got.tonight = got.tonight.filter((x) => !M.isFile(x) || got.songs.some((sg) => sg.v === x.v));      // a music file's song is nowhere but in the list of songs
    return got;
  }
  let lastSeen = null;      // the storage as this tab last read or wrote it: anything else there is another tab's doing
  function loadStore() {
    let o = null, raw = null;
    try { raw = localStorage.getItem(STORE); } catch (e) { /* a browser that keeps nothing */ }
    lastSeen = raw;
    try { o = JSON.parse(raw || 'null'); } catch (e) {
      o = null;
      try { localStorage.setItem(STORE + '.broken', raw); } catch (x) { /* no room for it */ }      // not to be read, and not to be lost: the next writing takes its place
    }
    store = readStore(o);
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
    let ok = false;
    try {
      const raw = localStorage.getItem(STORE);
      if (raw !== lastSeen && raw !== null) adopt(raw);
      const text = JSON.stringify(Object.assign({}, store, { songs: store.songs.map(M.lean) }));
      localStorage.setItem(STORE, text);
      lastSeen = text;
      ok = true;
    } catch (e) { /* for this visit only: said, below */ }
    if (ok === st.unsaved) { st.unsaved = !ok; if (ok) st.hushed = ''; renderNotice(); }
    phones.changed();
  }
  // Another tab has written the storage (or this page comes back from where the browser had put it away): what it has
  // done to the lists since the two last had the same is done here too, or the next writing here would put back what
  // this tab knew before. The song on the stage, and one whose singer is being told from the music, stay as they are
  // in hand here.
  function adopt(raw) {
    if (raw === lastSeen || raw === null) return;
    let theirs = null, base = null;
    try { theirs = JSON.parse(raw); } catch (e) { return; }
    try { base = JSON.parse(lastSeen || 'null'); } catch (e) { base = null; }
    lastSeen = raw;
    theirs = readStore(theirs);
    base = readStore(base);
    const here = new Map(store.songs.map((sg) => [sg.v, sg]));
    const songs = M.merged(base.songs, store.songs, theirs.songs, (sg) => sg.v, (sg) => JSON.stringify(M.lean(sg))).map((sg) => {
      const had = here.get(sg.v);
      return !had || had === sg ? sg : had === st.song || had === splitter.sg ? had : Object.assign(had, sg);
    });
    if (st.song && !songs.includes(st.song)) songs.push(st.song);
    store.songs = songs;
    store.tonight = M.turns(M.merged(base.tonight, store.tonight, theirs.tonight, (x) => x.id + ' ' + x.v));
    store.names = M.merged(base.names, store.names, theirs.names, (x) => x).slice(0, NAMES);
    vault.load().then(() => { if (picking()) renderMine(); });
    if (st.view === 'guest') return;
    if (picking()) renderStart(); else renderTonight();
    phones.changed();
  }
  function saveSoon() {
    if (!saveStore.timer) saveStore.timer = setTimeout(saveStore, 400);
  }

  const songOf = (v) => store.songs.find((s) => s.v === v) || null;
  // As many songs as are kept, and whatever is on the evening's list besides.
  const kept = (songs, tonight) => M.keep(songs, KEEP, (sg) => (tonight || store.tonight).some((x) => x.v === sg.v));
  // A song goes first in the list.
  const keepSong = (sg) => { store.songs = kept([sg].concat(store.songs.filter((s) => s.v !== sg.v))); };
  // Said for a moment in the bar, where the song's name stands: nothing is moved by it, and nothing lies over the player.
  function flash(s) {
    clearTimeout(flash.timer);
    st.flash = s;
    renderNow();
    flash.timer = setTimeout(() => { st.flash = ''; renderNow(); }, 7000);
  }
  // What concerns the whole page: a row under the bar, until it is over or somebody shuts it.
  function renderNotice() {
    const what = st.told ? 'told' : st.unsaved ? 'unsaved' : st.offline ? 'offline' : '';
    const on = !!what && st.hushed !== what, text = !on ? '' : st.told || t(what);
    const box = byId('ka-notice');
    if (box.hidden === !on && (!on || box.dataset.what === what && byId('ka-notice-text').textContent === text)) return;
    box.hidden = !on;
    box.dataset.what = what;
    byId('ka-notice-text').textContent = text;
    byId('ka-notice-do').hidden = what !== 'unsaved' || !store.songs.length;
    centre();
  }
  // What a song that is on has to say of itself, or of a file somebody has opened meanwhile: in the same row, for as long as
  // it takes to read it. (The bar's own place for such things is not there in a narrow window.)
  function sayOver(s) {
    clearTimeout(sayOver.timer);
    st.told = s;
    renderNotice();
    if (s) sayOver.timer = setTimeout(() => sayOver(''), test.toldMs || 20000);
  }
  function online(on) {
    st.offline = !on;
    if (on && st.hushed === 'offline') st.hushed = '';
    renderNotice();
    if (!on || st.view !== 'stage' || !st.song) return;
    // the connection is back: what could not be fetched without it is asked for again
    if (st.words === 'failed') findWords(st.song, null);
    if (st.play === 'failed' && st.fail === -1 && !M.isFile(st.song)) tube.load(vidNow(), 0, false);
  }
  const announce = (s) => { const box = byId('ka-say'); box.textContent = ''; box.textContent = s; };      // to those who listen to the page
  // What plays the song on the stage: YouTube's player, or the page's own for a music file.
  const player = () => (M.isFile(st.song) ? deck : tube);
  // A text that speaks of "this video" has one for a music file beside it.
  const tk = (key, vars) => t(M.isFile(st.song) && WORDS.en[key + 'File'] !== undefined ? key + 'File' : key, vars);
  const nameOf = (sg) => sg.name || sg.title || sg.v;
  const byOf = (sg) => sg.artist || M.channelName(sg.by) || '';
  const edited = M.edited;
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
    let lost = false;
    try {
      const o = await getJson(query(OEMBED, { format: 'json', url: YT_WATCH + v }));
      if (o && o.title) return { title: String(o.title), author: String(o.author_name || '') };
    } catch (e) { lost = !/^HTTP 4/.test(String(e && e.message)); }      // the player may know
    return new Promise((done) => {
      const end = performance.now() + PLAYER_MS;
      (function look() {
        let d = null;
        try { d = tube.v === v && tube.player && tube.player.getVideoData ? tube.player.getVideoData() : null; } catch (e) { d = null; }
        if (d && d.title && d.video_id === v) done({ title: String(d.title), author: String(d.author || '') });
        else if (performance.now() >= end || tube.v !== v) done({ title: '', author: '', lost });     // nobody knows (lost: or YouTube was not reached), or another video is on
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
    id: null,             // the song that was for
    resume: false,        // paused because a dialog came over it: to play on when that is gone
    pending: null,        // a video to hand over once no dialog is in the way
    blockTimer: 0,
    pressed: false,       // asked to play by this page's own button
    rate: 1,              // how fast it plays, as it tells it itself
    asked: null,          // where it was asked to be, {to, from, at}, until it tells that it is there; from: the places it may still tell
    handed: 0,            // when it was handed its video

    // The player, made once. test.YT stands in for YouTube's own script. One that is not in the page and answering in
    // twenty seconds is given up (a script or a frame that something keeps out says nothing of it), and made anew when
    // it is asked for again.
    ensure() {
      if (tube.ready) return tube.ready;
      const mine = tube.ready = new Promise((done, fail) => {
        let over = false, script = null;
        const lose = (why) => {
          if (over) return;
          over = true;
          clearTimeout(timer);
          if (script) script.remove();
          if (window.YT && !window.YT.Player && window.YT.loading) { try { window.YT.loading = 0; } catch (e) { /* the script asks for its other half only once */ } }
          if (tube.ready === mine) tube.unmake();
          fail(new Error(why));
        };
        const timer = setTimeout(() => lose('YouTube’s player does not answer'), test.readyMs || READY_MS);
        const make = (YT) => {
          if (over) return;
          tube.player = new YT.Player('ka-yt', {
            host: YT_HOST,
            width: '100%',
            height: '100%',
            playerVars: { playsinline: 1, rel: 0, iv_load_policy: 3, fs: 0, hl: lang, origin: location.origin },
            events: {
              onReady: () => { if (over) return; over = true; clearTimeout(timer); done(); },
              onStateChange: (e) => tube.told(e.data),
              onError: (e) => { st.fail = Number(e && e.data) || 1; setPlay('failed'); },
              onAutoplayBlocked: () => { if (st.play === 'loading') setPlay('blocked'); },
              onPlaybackRateChange: (e) => tube.paced(Number(e && e.data) || 1),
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
        script = document.createElement('script');
        script.src = YT_API;
        script.onerror = () => lose('YouTube’s player did not load');
        document.head.append(script);
      });
      return tube.ready;
    },
    // The player is taken away, for another to be made in its place.
    unmake() {
      tube.ready = null;
      if (tube.player && tube.player.destroy) { try { tube.player.destroy(); } catch (e) { /* half made */ } }
      tube.player = null;
      const place = el('div');
      place.id = 'ka-yt';
      byId('ka-ytbox').replaceChildren(place);
    },
    // Whether it has the song's video in hand: what it tells until then is of the song before, whose length is nothing to this one.
    live() { return !!(tube.player && tube.v && st.song && st.song.v === tube.id && tube.player.getCurrentTime); },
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
      tube.id = st.song.v;
      tube.asked = { to: Math.max(0, at || 0), from: null, at: Infinity };
      tube.handed = Infinity;
      tube.resume = false;
      tube.pressed = false;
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
        tube.handed = performance.now();
        tube.asked = { to: what.startSeconds, from: null, at: tube.handed };
        if (!play) { tube.player.cueVideoById(what); tube.setPace(); return; }
        tube.player.loadVideoById(what);
        tube.setPace();
        tube.watch();
      };
      tube.ensure().then(hand, () => { if (tube.v === v) { st.fail = -1; setPlay('failed'); } });
    },
    play() {
      if (!tube.live()) { if (st.play === 'failed' && st.fail === -1 && st.song) tube.load(vidNow(), 0, true); return; }
      if (st.play === 'ended') tube.go(0);
      if (st.play === 'blocked' || st.play === 'idle' || st.play === 'ended') { tube.pressed = true; setPlay('loading'); }
      if (st.play === 'loading') tube.watch();
      tube.player.playVideo();
    },
    // Asked to play and in a while neither started nor refused aloud: a browser that wants a press first, or, where this
    // page's own button was pressed, one on the video itself.
    watch() {
      const v = tube.v;
      clearTimeout(tube.blockTimer);
      tube.blockTimer = setTimeout(() => {
        const s = tube.player && tube.player.getPlayerState ? tube.player.getPlayerState() : null;
        if (tube.v === v && st.play === 'loading' && [-1, 0, 2, 5].includes(s)) setPlay('blocked');
      }, test.blockMs || BLOCK_MS);
    },
    pause() { if (tube.live()) tube.player.pauseVideo(); },
    seek(s) {
      if (!tube.live()) return;
      tube.go(Math.max(0, s));
      anchor.raw = -1;
      if (st.play === 'ended') setPlay('paused');
    },
    go(to) {
      const a = tube.asked, told = Number(tube.player.getCurrentTime()) || 0;
      tube.asked = { to: Math.min(to, tube.duration() || to), from: !a ? [told] : a.from && [...a.from, a.to, told], at: performance.now() };
      tube.player.seekTo(to, true);
    },
    stop() {
      clearTimeout(tube.blockTimer);
      if (tube.player && tube.v) { try { tube.player.stopVideo(); } catch (e) { /* nothing playing */ } }
      tube.v = null;
      tube.resume = false;
      tube.pending = null;
    },
    // Asked to go somewhere, YouTube's player goes on for a moment telling the time it had (10 to 30 ms while it plays, a tenth of a
    // second or more while it is paused), and handed a video to lay ready it tells as long of the one before. Until it has
    // answered, the song is where the player was asked to be.
    time() {
      if (!tube.live()) return 0;
      const a = tube.asked, told = Number(tube.player.getCurrentTime()) || 0;
      if (!a) return told;
      const gone = performance.now() - a.at;
      // whether it tells of a place, or of as much further on as it has had time to play, at twice its pace at the most
      const at = (t0) => told > t0 - 0.25 && told < t0 + 0.25 + (st.play === 'playing' ? gone / 500 : 0);
      if (gone < LATE_MS && (!a.from || a.from.some(at)) && !at(a.to)) return a.to;
      tube.asked = null;
      return told;
    },
    duration() { return tube.live() && tube.player.getDuration && !tube.behind() ? Number(tube.player.getDuration()) || 0 : 0; },
    // Whether what it tells is still of the video before the one it was handed.
    behind() {
      if (performance.now() - tube.handed > LATE_MS) return false;
      let d = null;
      try { d = tube.player.getVideoData ? tube.player.getVideoData() : null; } catch (e) { /* it has nothing to tell yet */ }
      return !!(d && d.video_id) && d.video_id !== tube.v;
    },
    // Whether the video stands though it is to play: on its way to where it was asked to be, or loading.
    still() { return !!tube.asked || !!(tube.player && tube.player.getPlayerState) && tube.player.getPlayerState() === 3; },
    // The song's own pace, asked of the player; it keeps the last one it was given for every video after it.
    setPace() {
      const sg = st.song;
      if (sg && !M.isFile(sg) && tube.player && tube.player.setPlaybackRate) tube.player.setPlaybackRate(sg.tempo / 100);
    },
    // The player tells how fast it plays: as it was asked to, or as somebody chose in its own menu. The song goes by it.
    paced(r) {
      tube.rate = r;
      const sg = st.song, p = Math.round(r * 100);
      if (st.view !== 'stage' || !sg || M.isFile(sg) || sg.tempo === p || p < M.TEMPO_LEAST || p > M.TEMPO_MOST) return;
      sg.tempo = p;
      saveSoon();
      renderTune();
    },
    pace() { return tube.rate; },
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
  //
  // A page left by a link is kept by the browser as it stands, for the way back, and Safari keeps with it what it was
  // writing, half done: whatever the next page asks of the same database then waits for that, for as long as the first
  // is kept. So what is under way as the page goes is taken back, and is asked again should the page be shown once more.
  // And no answer is waited for for ever, whatever may be behind it.
  const vault = {
    opening: null,
    kept: new Map(),      // song id -> {id, at, file, voice, pair}: the bytes kept of each
    under: new Set(),     // what takes back each thing that is under way
    away: null,           // while the page is gone: {back, come}, the promise that it is shown again and what keeps it
    peace: 0,             // nothing is asked before this moment
    deaf: 0,              // how many questions in a row have had no answer
    // Something asked of the browser: {ok, value}, or {why}: 'left' (the page went), 'silent' (no answer), 'closed' (the
    // browser has shut the database) or 'refused'. The seconds are counted one by one, so that those a device sleeps
    // through are not among them. ask(end) begins it, and gives what undoes it.
    answered(ask) {
      return new Promise((done) => {
        let undo = null, over = false, waited = 0, clock = 0;
        const end = (did) => {
          if (over) return;
          over = true;
          clearInterval(clock);
          vault.under.delete(back);
          if (did.ok) vault.deaf = 0;
          done(did);
        };
        const give = (why) => { end({ ok: false, why }); try { if (undo) undo(); } catch (e) { /* it is over in the browser too */ } };
        const back = () => give('left');
        vault.under.add(back);
        clock = setInterval(() => {
          if (++waited < ANSWER_SECS) return;
          vault.peace = Date.now() + PEACE_MS * Math.pow(2, Math.min(5, vault.deaf++));
          give('silent');
        }, test.secondMs || 1000);
        undo = ask(end);
      });
    },
    open() {
      if (vault.opening) return vault.opening;
      const mine = vault.opening = vault.answered((end) => {
        let req, late = false;
        try { req = indexedDB.open(DB, 1); } catch (e) { end({ ok: false, why: 'refused' }); return null; }
        req.onupgradeneeded = () => {
          try {
            const db = req.result;
            if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio');
            if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
          } catch (e) { /* taken back before this was heard */ }
        };
        req.onsuccess = () => {
          const db = req.result;
          if (late) { db.close(); return; }
          db.onclose = () => { if (vault.opening === mine) vault.opening = null; };      // the browser has shut it itself
          db.onversionchange = () => { db.close(); db.onclose(); };                      // another page wants it gone
          end({ ok: true, value: db });
        };
        req.onerror = req.onblocked = () => end({ ok: false, why: 'refused' });
        return () => { late = true; if (req.transaction) req.transaction.abort(); };
      });
      mine.then((did) => { if (!did.ok && vault.opening === mine) vault.opening = null; });      // asked anew the next time
      return mine;
    },
    // One transaction: work(t, set) asks, and what set() was handed is the answer's value once all of it is done. Asked
    // again when the page is back, and once more where the browser had shut the database, as it may while a device sleeps.
    async tx(stores, mode, work) {
      for (let anew = false; ;) {
        while (vault.away) await vault.away.back;
        if (Date.now() < vault.peace) return { ok: false, why: 'silent' };
        const got = await vault.open();
        if (got.why === 'left' || vault.away) continue;
        if (!got.ok) return got;
        const did = await vault.answered((end) => {
          let value = null, t;
          try { t = got.value.transaction(stores, mode); } catch (e) { end({ ok: false, why: 'closed' }); return null; }
          t.oncomplete = () => end({ ok: true, value });
          t.onabort = t.onerror = () => end({ ok: false, why: 'refused' });
          try { work(t, (v) => { value = v; }); } catch (e) { try { t.abort(); } catch (x) { /* done with already */ } }
          return () => t.abort();
        });
        if (did.why === 'left') continue;
        if (did.why !== 'closed' || anew) return did;
        anew = true;
        vault.opening = null;
      }
    },
    leave(e) {
      if (!e.persisted || vault.away) return;      // one that is not kept stands in nobody's way
      vault.away = {};
      vault.away.back = new Promise((come) => { vault.away.come = come; });
      for (const back of [...vault.under]) back();
    },
    back() {
      const was = vault.away;
      vault.away = null;
      if (was) was.come();
    },
    async load() {
      const all = await vault.tx('meta', 'readonly', (t, set) => { const r = t.objectStore('meta').getAll(); r.onsuccess = () => set(r.result); });
      if (all.ok) vault.kept = new Map((all.value || []).filter((m) => m && M.FILE_ID.test(String(m.id))).map((m) => [m.id, m]));
    },
    has(id) { const m = vault.kept.get(id); return !!(m && m.file > 0); },
    read(id, part) {
      return vault.tx('audio', 'readonly', (t, set) => { const r = t.objectStore('audio').get(id + '/' + part); r.onsuccess = () => set(r.result || null); });
    },
    // Whether it was. part: 'file' {bytes, name}, 'voice' {l, r} (16 bits a sample, 44.1 kHz) or 'pair' {bytes, name}
    async keep(id, part, value, bytes) {
      const m = Object.assign({ id, at: 0, file: 0, voice: 0, pair: 0 }, vault.kept.get(id));
      m[part] = bytes;
      m.at = Date.now();
      const did = await vault.tx(['audio', 'meta'], 'readwrite', (t) => {
        t.objectStore('audio').put(value, id + '/' + part);
        t.objectStore('meta').put(m);
      });
      if (!did.ok) return false;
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

  // A music file's bytes as sound: two channels at 44.1 kHz, whatever the file has. A film's sound has more of them, and its
  // singer as a rule in the one in the middle: what each beyond the first two is for, the middle (c), the left (l), the
  // right (r), or the lowest notes alone (-), which small loudspeakers do without.
  const CHANNELS = { 3: 'c', 4: 'lr', 5: 'clr', 6: 'c-lr', 7: 'c-clr', 8: 'c-lrlr' };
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
      const n = a.numberOfChannels, own = [a.getChannelData(0), a.getChannelData(n > 1 ? 1 : 0)];
      const more = (CHANNELS[n] || '').split('').map((to, i) => [to, i + 2]).filter(([to]) => to !== '-').map(([to, i]) => [to, a.getChannelData(i)]);
      let top = 1;
      [0, 1].forEach((side) => {
        const x = out.getChannelData(side), from = more.filter(([to]) => to === 'c' || to === 'lr'[side]).map(([, d]) => d);
        x.set(own[side]);
        for (const d of from) for (let i = 0; i < x.length; i++) x[i] += d[i] * Math.SQRT1_2;
        if (from.length) for (let i = 0; i < x.length; i++) top = Math.max(top, Math.abs(x[i]));
      });
      if (top > 1) for (const side of [0, 1]) { const x = out.getChannelData(side); for (let i = 0; i < x.length; i++) x[i] /= top; }      // as loud as it can be without being cut off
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
  // In another key than its own, or at another pace, a song goes through an
  // audio worklet (karaoke-shift.js), from which the sound comes a fifth of a
  // second later: the tracks are played as fast as the pace asks, which moves
  // their pitch as well, and the worklet moves it to where the key is.
  const deck = {
    ctx: null, bus: null, out: null, meter: null,
    shift: null,          // the worklet's node, once a song has needed it
    late: 0,              // by how many seconds the sound comes later through it
    making: null,         // a promise of it
    noShift: false,       // this browser has none
    lost: false,          // it did not come, or did not answer: until somebody asks for it again, or picks a song
    script: 0,            // its script: how many times it has been asked for, or true once it is in
    through: false,       // what sounds now goes through it
    id: null,             // the song whose sound is in hand
    mix: null,            // the file's sound
    voice: null, rest: null,     // the singer alone, and the file without the singer
    second: null,         // a second file: the song without its singer
    nodes: [],            // what sounds now: [{src, gain}]
    going: [],            // what sounds until something else takes over in a moment
    from: 0,              // where in the song it stands while nothing sounds
    way: [],              // where in the song the sound is, while there is any: [{at, from, rate}], each from the moment at on
    on: false, run: 0, asked: 0, blockTimer: 0,
    turn: 0,              // the song being read: one picked anew while it is read is another turn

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
        // the device takes the sound away (a call comes, Siri is asked something): the song is paused where it was, and does not
        // stand as if it played
        deck.ctx.onstatechange = () => {
          if (!deck.on || deck.ctx.state === 'running' || !deck.live()) return;
          deck.asked++;
          deck.from = deck.time();
          deck.halt();
          setPlay('paused');
        };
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
    still() { return false; },
    // Whether a song is in another key than its own, or at another pace; and how it is played for it: how fast (rate),
    // and how many times higher the sound of that has to be made (ratio).
    moved(sg) { return !deck.noShift && !deck.lost && (sg.key !== 0 || sg.tempo !== 100); },
    tune(sg) {
      const rate = deck.moved(sg) ? sg.tempo / 100 : 1;
      return { rate, ratio: deck.moved(sg) ? Math.pow(2, sg.key / 12) / rate : 1 };
    },
    // What moves the key, made the first time a song needs it. Answers whether there is one.
    shifter() {
      if (deck.shift || deck.noShift) return Promise.resolve(!!deck.shift);
      if (!deck.making) {
        deck.making = (async () => {
          if (!deck.ctx.audioWorklet || typeof AudioWorkletNode !== 'function') throw new SyntaxError('no worklets');
          if (deck.script !== true) {
            // (a script that did not come is asked for by another address the next time: a browser may remember that it did not)
            const at = test.shiftWorklet || SHIFT_WORKLET, nth = deck.script++;
            await deck.ctx.audioWorklet.addModule(nth ? at + (at.includes('?') ? '&' : '?') + 'again=' + nth : at);
            deck.script = true;
          }
          const node = new AudioWorkletNode(deck.ctx, 'ka-shift', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
          await new Promise((done, fail) => {
            node.port.onmessage = (e) => { deck.late = Number(e.data && e.data.delay) / deck.ctx.sampleRate || 0; done(); };
            setTimeout(() => fail(new Error('the worklet does not answer')), test.shiftMs || 6000);
          });
          node.connect(deck.meter);
          deck.shift = node;
          return true;
        })().catch((e) => {
          deck.making = null;
          if (e && e.name === 'SyntaxError') deck.noShift = true;      // a browser that has none, or cannot read it
          else { deck.lost = true; if (M.isFile(st.song)) sayOver(t('tuneLost')); }
          renderTune();
          return false;
        });
      }
      return deck.making;
    },
    // Where in the song the sound is that leaves the page at a moment of its clock.
    place(t) {
      let w = deck.way[0];
      for (const x of deck.way) if (x.at <= t) w = x;
      return w ? Math.min(deck.mix.duration, w.from + Math.max(0, t - w.at) * w.rate) : deck.from;
    },
    // How fast the song goes now, as the ear hears it.
    pace() {
      let r = deck.on ? 0 : 1;      // begun, and nothing of it heard yet: it stands
      if (deck.on) for (const x of deck.way) if (x.at <= deck.ctx.currentTime - deck.delay()) r = x.rate;
      return r;
    },
    // The ear is behind that: what leaves the page now is heard a moment later.
    delay() {
      const d = (Number(deck.ctx.outputLatency) || 0) + (Number(deck.ctx.baseLatency) || 0);
      return d > 0 && d < 0.6 ? d : 0;
    },
    time() {
      if (!deck.live()) return 0;
      return deck.on ? deck.place(deck.ctx.currentTime - deck.delay()) : deck.from;
    },
    halt() {
      deck.run++;
      if (deck.through) deck.shift.port.postMessage({ flush: true });      // nor what is still on its way through
      deck.through = false;
      for (const n of deck.nodes.concat(deck.going)) {
        n.src.onended = null;
        try { n.src.stop(); } catch (e) { /* never begun */ }
        try { n.src.disconnect(); n.gain.disconnect(); } catch (e) { /* gone already */ }
      }
      deck.nodes = [];
      deck.going = [];
      deck.way = [];
      deck.on = false;
    },
    // The tracks, in step, begun at the moment when from one place in the song: straight out, or through what moves the key.
    sound(sg, from, when, rate, through) {
      const run = deck.run;
      return deck.tracks(sg).map((tr, k) => {
        const src = deck.ctx.createBufferSource(), gain = deck.ctx.createGain();
        src.buffer = tr.buf;
        src.playbackRate.value = rate;
        gain.gain.value = tr.gain;
        src.connect(gain);
        gain.connect(through ? deck.shift : deck.bus);
        const at = from + tr.lag / RATE;
        if (at < 0) src.start(when - at / rate, 0);
        else if (at < tr.buf.duration) src.start(when, at);
        const over = () => { if (run === deck.run && deck.on) deck.ended(); };
        if (k === 0) src.onended = () => { if (through) setTimeout(over, deck.late * 1000); else over(); };
        return { src, gain };
      });
    },
    start() {
      const sg = st.song;
      deck.halt();
      if (deck.from >= deck.mix.duration - 0.02) { deck.ended(); return; }
      const { rate, ratio } = deck.tune(sg);
      const through = deck.moved(sg) && !!deck.shift;
      const when = deck.ctx.currentTime + 0.04;
      if (through) deck.shift.port.postMessage({ flush: true, ratio });
      deck.nodes = deck.sound(sg, deck.from, when, rate, through);
      deck.through = through;
      deck.way = [{ at: when + (through ? deck.late : 0), from: deck.from, rate }];
      deck.on = true;
    },
    // The key or the pace has been changed: what sounds goes on in time, and in a moment as it is to be from now on.
    async retune() {
      const sg = st.song;
      if (!sg || !deck.live()) return;
      if (deck.moved(sg) && !deck.shift && (!deck.on || !(await deck.shifter()))) return;
      if (st.song !== sg || !deck.on || !deck.live()) return;
      const { rate, ratio } = deck.tune(sg);
      const now = deck.ctx.currentTime, block = 128 / deck.ctx.sampleRate;
      const when = (Math.ceil(now / block) + Math.ceil(0.03 / block)) * block;      // where a block of the browser's sound begins: the pace is changed there and nowhere else
      const at = when + deck.late;
      if (deck.through) {
        for (const n of deck.nodes) n.src.playbackRate.setValueAtTime(rate, when);
        deck.shift.port.postMessage({ ratio, at: Math.round(when * deck.ctx.sampleRate) });
        const from = deck.place(at);
        deck.way = deck.way.filter((w, i) => w.at < at && (i + 1 >= deck.way.length || deck.way[i + 1].at > now - 2));
        deck.way.push({ at, from, rate });
      } else if (deck.moved(sg)) {
        // straight out until now. The tracks are begun once more, through what moves the key and as far ahead in the song as
        // it is late; when they come out of it the ones that sound now are where those began, and leave off.
        const from = deck.place(at);
        if (from >= deck.mix.duration - 0.05) return;
        for (const n of deck.nodes) {
          n.src.onended = null;
          n.gain.gain.setValueAtTime(n.gain.gain.value, at - 0.004);
          n.gain.gain.linearRampToValueAtTime(0, at + 0.004);
          try { n.src.stop(at + 0.01); } catch (e) { /* never begun */ }
        }
        deck.shift.port.postMessage({ flush: true, ratio });
        deck.going = deck.nodes;
        deck.nodes = deck.sound(sg, from, when, rate, true);
        deck.through = true;
        deck.way.push({ at, from, rate });
      }
    },
    ended() {
      deck.halt();
      deck.from = deck.mix.duration;
      setPlay('ended');
    },
    play() {
      const sg = st.song;
      if (!deck.live()) { if (st.play === 'failed' && sg && (st.fail === -2 || st.fail === -5)) deck.again(); return; }
      if (!deck.wake()) { st.fail = -4; setPlay('failed'); return; }
      if (st.play === 'ended' || deck.from >= deck.mix.duration - 0.05) deck.from = 0;
      const mine = ++deck.asked;
      const go = () => {
        if (mine !== deck.asked || st.song !== sg || !deck.live()) return;
        if (deck.moved(sg) && !deck.shift) { setPlay('loading'); deck.shifter().then(go); return; }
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
      deck.from = deck.place(deck.ctx.currentTime);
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
      const id = sg.v, mine = ++deck.turn, over = () => mine !== deck.turn || st.song !== sg;
      deck.stop();
      deck.lost = false;
      st.fail = 0;
      deck.from = Math.max(0, at || 0);
      setPlay('loading');
      if (deck.id !== id || !deck.mix) {
        deck.id = null;
        deck.mix = null; deck.voice = null; deck.rest = null; deck.second = null;
        const got = await vault.read(id, 'file');
        if (over()) return;
        if (!got.value || !got.value.bytes) { st.fail = got.why === 'silent' ? -5 : -3; setPlay('failed'); return; }
        let buf = null;
        try { buf = await decode(got.value.bytes); } catch (e) { buf = null; }
        if (over()) return;
        if (!buf) { st.fail = -2; setPlay('failed'); return; }
        deck.id = id;
        deck.mix = buf;
        vault.touch(id);
      }
      await deck.dress(sg);
      if (over() || deck.id !== id) return;
      renderSinger();
      paint();
      if (play) deck.play(); else setPlay('idle');
    },
    // Asked for once more by somebody: the browser's database too, whether or not it is in peace.
    again() { vault.peace = 0; deck.load(st.song, 0, true); },
    // What a song has beside its file, from what is kept. What is not there any more is no longer the song's; but where
    // nothing could be asked, it is the song's still, and is there another time.
    async dress(sg) {
      const id = sg.v;
      if (sg.voice === 'split' && !deck.voice) {
        const got = await vault.read(id, 'voice'), v = got.value;
        if (deck.id !== id || !got.ok) return;
        const l = v && v.l ? new Int16Array(v.l) : null, r = v && v.r ? new Int16Array(v.r) : null;
        if (l && r && l.length === deck.mix.length && r.length === l.length) deck.setVoice(l, r);
        else { sg.voice = ''; saveSoon(); }
      } else if (sg.voice === 'file' && !deck.second) {
        const got = await vault.read(id, 'pair'), p = got.value;
        if (!got.ok) return;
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
    vault.keep(sg.v, 'voice', { l: l.buffer.slice(0), r: r.buffer.slice(0) }, l.byteLength + r.byteLength).then((ok) => { if (!ok && st.song === sg) sayOver(t('voiceNotKept')); return vault.drop(sg.v, 'pair'); });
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

  // The song of a music file that is new here: called what its tags say, or by its name.
  function fileSong(id, u8, file) {
    const tags = M.audioTags(u8);
    const title = M.songName(tags.title || M.fileTitle(file.name));
    const sg = M.song({ v: id, title, by: tags.artist, file: { name: file.name, size: file.size } });
    if (tags.title && tags.artist) { sg.name = title; sg.artist = tags.artist; }
    return sg;
  }

  // Said of a file that somebody has opened, where they look: under the field while a song is picked, or over the show.
  function tell(s) { if (picking()) { st.note = s; renderStart(); } else sayOver(s); }
  // And while it is read: in the bar over the show, where nothing is moved by it.
  function telling(s) { if (picking()) { st.note = s; byId('ka-qnote').textContent = s; } else flash(s); }

  // A music file is opened: read, told from any other by what is in it, and on the stage. also: what there is to say of
  // other files opened with it.
  async function openMusic(file, also) {
    if (!file) return;
    const no = (s) => tell([s, also].filter(Boolean).join(' '));
    if (file.size > (test.maxBytes || MAX_BYTES)) { no(t('fileTooBig')); return; }
    deck.wake();
    const mine = ++reading;
    hunt++;
    st.busy = true;
    telling(t('reading'));
    byId('ka-qgo').disabled = true;
    let bytes = null, buf = null;
    try { bytes = await file.arrayBuffer(); buf = await decode(bytes); } catch (e) { buf = null; }
    if (mine !== reading) return;
    st.busy = false;
    if (st.flash) flash('');
    if (!buf) { no(t('fileNoMusic')); return; }
    if (buf.duration > (test.maxSecs || MAX_SECS)) { no(t('fileTooLong', { m: Math.round(MAX_SECS / 60) })); return; }
    const u8 = new Uint8Array(bytes);
    const id = M.fileId(u8);
    let sg = songOf(id);
    if (!sg) sg = fileSong(id, u8, file);
    else if (!sg.file.name) sg.file = { name: String(file.name || '').slice(0, 200), size: file.size };
    st.note = '';
    st.results = null;
    deck.take(id, buf);
    vault.keep(id, 'file', { bytes, name: sg.file.name }, bytes.byteLength).then((ok) => {
      if (!ok) tell(t('notKept')); else if (st.view === 'start') renderStart();
    });
    openSong(id, { play: true, song: sg });
    if (also) sayOver(also);
  }
  let reading = 0;
  // Several at once: each is read, named and kept, and put among the songs to be sung when somebody likes. Nothing is begun.
  async function openSeveral(files, also) {
    const mine = ++reading;
    st.busy = true;
    byId('ka-qgo').disabled = true;
    const put = [];
    let bad = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      telling(t('several', { i: i + 1, n: files.length }));
      let bytes = null, secs = 0;
      try { if (f.size <= (test.maxBytes || MAX_BYTES)) { bytes = await f.arrayBuffer(); secs = (await decode(bytes)).duration; } } catch (e) { secs = 0; }
      if (mine !== reading) return;
      if (!secs || secs > (test.maxSecs || MAX_SECS)) { bad++; continue; }
      const u8 = new Uint8Array(bytes), id = M.fileId(u8);
      let sg = songOf(id);
      if (!sg) { sg = fileSong(id, u8, f); sg.dur = round2(secs); }
      sg.at = Date.now();
      keepSong(sg);
      put.push(id);
      await vault.keep(id, 'file', { bytes, name: f.name }, bytes.byteLength);
      saveSoon();
      if (st.view === 'start') renderMine();
      if (mine !== reading) return;
    }
    st.busy = false;
    if (st.flash) flash('');
    const out = put.filter((id) => !vault.has(id)).length;
    tell([put.length ? t('severalDone', { n: put.length }) : '', bad ? t('severalBad', { n: bad }) : '', out ? t('severalRoom', { n: out }) : '', also].filter(Boolean).join(' '));
  }

  // Files handed to the page together: the songs saved from this page are put in the list, and the music is opened.
  async function takeFiles(list) {
    const files = [...(list || [])];
    if (files.length < 2) { takeFile(files[0]); return; }
    const music = files.filter((f) => !isText(f));
    if (music.length) deck.wake();
    const said = music.length < files.length ? await openTexts(files.filter(isText)) : '';
    if (music.length > 1) openSeveral(music, said); else if (music.length) openMusic(music[0], said); else tell(said);
  }
  // Several texts at once: every song in them is put in the list. Answers what there is to say of it.
  async function openTexts(files) {
    const songs = [];
    let bad = 0;
    for (const f of files) {
      let got = null;
      try { got = M.fromFile(await f.text()); } catch (e) { got = null; }
      if (got && got.kind === 'songs') songs.push(...got.songs); else if (got && got.kind === 'song') songs.push(got.song); else bad++;
    }
    return [songs.length ? addSongs(songs) : '', bad ? t('textsBad', { n: bad }) : ''].filter(Boolean).join(' ');
  }
  // Songs from files are put after those in the list, and one that is there already stays as it is. Answers what there is to say of it.
  function addSongs(songs) {
    const here = store.songs.length, fresh = songs.filter((sg, i) => !songOf(sg.v) && songs.findIndex((x) => x.v === sg.v) === i);
    store.songs = kept(store.songs.concat(fresh));
    saveStore();
    const added = store.songs.length - here;
    return t('allOpened', { n: added, had: songs.length - fresh.length }) + (added < fresh.length ? ' ' + t('allFull', { n: KEEP }) : '');
  }
  const isText = (f) => /\.(json|lrc|txt)$/i.test(f.name || '') || /^(text\/|application\/json)/.test(f.type || '');

  // A file handed to the page, by a button or dropped on it: a song of this page's or words (text), or music.
  function takeFile(f) {
    if (!f) return;
    if (isText(f)) f.text().then(opened, () => opened(''));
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
  // sets the count; one near it only nudges it. While the video loads
  // nothing is counted.
  const anchor = { t: 0, at: 0, raw: -1 };
  function songTime() {
    const raw = player().time();
    const now = performance.now();
    if (st.play !== 'playing' || player().still()) {
      anchor.t = raw; anchor.at = now; anchor.raw = raw;
      return raw;
    }
    const est = anchor.t + (now - anchor.at) / 1000 * player().pace();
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
    awake.set(s === 'playing' || (s === 'ended' && store.tonight.length > 0));      // and while the next singer comes up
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
    byId('ka-guest').hidden = v !== 'guest';
    byId('ka-songsbtn').hidden = v !== 'stage';
    byId('ka-listbtn').hidden = v !== 'stage';
  }

  function setHash(v, other) {
    const want = v ? '#v=' + v : other ? '#' + other : '';
    if (location.hash === want) return;
    try { history.pushState(null, '', want || location.pathname + location.search); } catch (e) { /* a page with no history to write: it stays */ }
  }
  // A link that brings a song's words. Where the song is new here, or has no words yet, they are taken; where it
  // has other words, somebody's work may be in them, and the page asks. The address is then the song's own: opened
  // again it is the song as it stands in the list.
  async function fromLink() {
    const got = await KA_LINK.read(location.hash);
    const address = (hash) => { try { history.replaceState(null, '', location.pathname + location.search + hash); } catch (e) { /* the address stays as it is */ } };
    if (!got || !got.song) {
      address('');
      showStart(true);
      if (got) { st.note = t(got.old ? 'linkOld' : 'linkBroken'); byId('ka-q').value = YT_WATCH + got.v; renderStart(); }
      return;
    }
    address('#v=' + got.v);
    const bare = (sg) => JSON.stringify(sg.lines.map((l) => [l.t, l.text]));
    const had = songOf(got.v);
    const take = (answer) => { keepSong(got.song); openSong(got.v, { play: false, number: got.number, answer }); };
    if (!had || !had.lines.length) { take(); return; }
    // the link may name its words by their number in the database: they are here before one's own are let go
    const takeOver = async () => {
      if (!got.number) { take(); return; }
      let r = null;
      sayOver(t('looking'));
      try { r = await getJson(LRCLIB_ONE + got.number); } catch (e) { r = null; }
      if (st.song !== had) return;      // somebody has gone on to another song
      if (wordsOf(had, r)) take(r); else sayOver(t('linkLost'));
    };
    openSong(got.v, { play: false });
    const same = got.number ? !!had.src && had.src.id === got.number && !edited(had) : bare(had) === bare(got.song);
    if (!same) ask(t('linkAsk', { name: nameOf(had) }), t('linkText'), t('linkYes'), t('linkNo'), takeOver);
  }
  // Somebody goes back or forward in the browser with a box open: it is shut, for what it asks is about what is left, and an
  // answer would be taken for the song gone to. Words being written in it are there when it is opened for their song again.
  let draft = null;      // {v, text}
  function shutBoxes() {
    const text = byId('ka-pastetext').value;
    if (byId('ka-paste').open && st.song && text !== openPaste.was) draft = { v: st.song.v, text };
    tube.resume = false;
    tube.pending = null;
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    coverChanged();
  }
  function route() {
    const way = location.hash.match(/^#r=?([A-Za-z]*)$/);      // the way in to somebody's party
    if (way) { shutBoxes(); startGuest(way[1]); return; }
    if (/[#&]w=/.test(location.hash)) { shutBoxes(); fromLink(); return; }
    const m = location.hash.match(/^#v=([A-Za-z0-9_-]{11}|file-[0-9a-f]{16})$/);
    // a music file's song opens by its address only where the song is in the list here
    if (m && (m[1].length === 11 || songOf(m[1]))) { if (!st.song || st.song.v !== m[1]) { shutBoxes(); openSong(m[1], { play: false }); } }
    else if (st.view !== 'start') { shutBoxes(); showStart(true); }
  }

  function showStart(quiet) {
    if (st.view === 'guest') { st.note = ''; st.results = null; }      // what was said to a guest
    guest.stop();
    hideTip();
    tube.stop();
    deck.stop();
    reading++;
    hunt++;
    st.busy = false;
    st.song = null;
    st.rows = [];
    st.edit = false;
    st.list = false;
    st.tap = false;
    st.who = ''; st.whoFrom = '';
    sayOver('');
    lookup++;
    setPlay('idle');
    if (!quiet) setHash('');
    showView('start');
    renderNow();
    renderSide();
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
    keepSong(sg);
    saveSoon();
    guest.stop();
    hunt++;
    st.busy = false;
    st.song = sg;
    sayOver('');
    st.who = o.who || ''; st.whoFrom = o.from || '';
    histStart(sg);
    st.edit = false; st.list = false; st.tap = false; st.sel = -1; st.found = []; st.auto = []; st.note = ''; st.words = 'none';
    unsync();
    lookup++;
    setHash(v);
    showView('stage');
    wordsChanged(true);
    renderStage();
    if (M.isFile(sg)) { tube.stop(); deck.load(sg, 0, !!o.play); }
    else { deck.stop(); tube.load(vidNow(), 0, !!o.play); }
    if (sg.lines.length) askByWord(sg); else if (o.number) byNumber(sg, o.number, o.answer); else findWords(sg, o.hint);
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
      if (meta.title && picking() && !byId('ka-picker').contains(document.activeElement)) renderStart();
      return;
    }
    if (meta.title) renderNow();
    const guesses = [];
    if (hint && hint.name) guesses.push({ artist: hint.artist || '', track: hint.name });
    else if (sg.name) guesses.push({ artist: sg.artist || '', track: sg.name });
    for (const g of M.guessSong(sg.title, sg.by)) guesses.push(g);
    if (!guesses.length) { st.words = meta.lost ? 'failed' : 'none'; renderWords(); return; }      // one not reached is asked again when the connection is back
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

  // The words by their number in the database, as a link names them. Where it has no such words any more, they
  // are looked for as those of any other song are.
  const wordsOf = (sg, r) => (r ? M.rank([r], { track: r.trackName, artist: r.artistName, dur: sg.dur })[0] : null);
  async function byNumber(sg, id, answer) {
    const mine = ++lookup;
    st.words = 'looking';
    renderWords();
    let r = answer || null;
    if (!r) { try { r = await getJson(LRCLIB_ONE + id); } catch (e) { r = null; } }
    if (mine !== lookup || st.song !== sg) return;
    const hit = wordsOf(sg, r);
    if (hit) useAnswer(sg, hit, true); else findWords(sg, null);
  }

  // One of the database's answers becomes the song's words.
  function useAnswer(sg, hit, chosen) {
    const p = M.answerLines(hit);
    sg.lines = M.linesOf(p.lines);
    sg.orig = M.linesOf(p.lines);
    sg.src = { from: 'lrclib', id: hit.id, track: hit.track, artist: hit.artist, dur: hit.dur || 0, chosen: !!chosen, by: p.byWord ? 'word' : 'line' };
    unsync();
    if (!sg.name) { sg.name = hit.track; sg.artist = hit.artist; }
    st.tap = false;
    if (!chosen && st.song === sg) histStart(sg);      // the page's own doing: nothing to undo
    wordsChanged(true);
    renderEdit();
    renderNow();
  }

  // A song in the list whose words were taken before anybody asked whether the database has a time for each of
  // them: asked once, about the same recording. Where it has, and the words are still as they came, unchanged and
  // not moved, they are the song's from now on.
  async function askByWord(sg) {
    const src = sg.src;
    if (!src || src.from !== 'lrclib' || src.by || !src.id) return;
    let r = null;
    try { r = await getJson(LRCLIB_ONE + src.id); } catch (e) { return; }      // no answer: another time
    if (sg.src !== src || !r || typeof r !== 'object' || r.id !== src.id) return;
    const p = r.hasWordSync === true ? M.wordFile(r.lyricsfile) : null;
    src.by = p && p.byWord ? 'word' : 'line';
    const theirs = edited(sg) || sg.shift !== 0 || (sg.alt && sg.alt.shift !== 0) || (st.song === sg && (st.edit || st.tap));
    if (src.by === 'word') {
      if (theirs) src.by = 'line';
      else {
        sg.lines = M.linesOf(p.lines);
        sg.orig = M.linesOf(p.lines);
        if (st.song === sg) { histStart(sg); wordsChanged(true); }
      }
    }
    saveSoon();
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
  // What has been done to a song's words while it is on the stage, to be undone and done again: the words as they were
  // before each change. Whatever changes them ends in wordsChanged, and is noted there; what the page itself puts in
  // (words found, or timed better) is where it begins. The letters typed in one line are one change, and so are the
  // presses of one timing of the lines.
  const HIST_MOST = 100;
  const hist = { past: [], next: [], now: null, tag: '', last: '' };
  const snap = (sg) => ({ key: JSON.stringify([sg.lines, sg.orig, sg.src && [sg.src.from, sg.src.id]]), src: sg.src && Object.assign({}, sg.src) });
  function histStart(sg) {
    Object.assign(hist, { past: [], next: [], now: snap(sg), tag: '', last: '' });
    renderHist();
  }
  function histNote(sg) {
    const now = snap(sg), tag = hist.tag || (st.tap ? 'tap' : '');
    if (now.key === hist.now.key) return;
    if (!tag || tag !== hist.last || !hist.past.length) {
      hist.past.push(hist.now);
      if (hist.past.length > HIST_MOST) hist.past.shift();
    }
    hist.last = tag;
    hist.now = now;
    hist.next = [];
    // words somebody has written while the page was still looking for some are not to be written over by its answer
    if (sg.lines.some((l) => l.text)) lookup++;
    renderHist();
  }
  function histGo(by) {
    const sg = st.song;
    if (!sg || !st.edit) return;
    if (st.tap) tapStop();
    // where the keyboard was, it is afterwards. (A field is left before its row goes: taken away with letters just
    // typed in it, it tells of them as it goes, and they would be back in the line.)
    const at = document.activeElement, li = at && at.closest('.ka-row');
    const back = li ? [Number(li.dataset.i), at.classList.contains('ka-row-t') ? '.ka-row-t' : '.ka-row-text'] : null;
    if (li) at.blur();
    const from = by < 0 ? hist.past : hist.next, to = by < 0 ? hist.next : hist.past;
    if (!from.length) { if (back) at.focus(); return; }
    to.push(hist.now);
    hist.now = from.pop();
    hist.tag = hist.last = '';
    [sg.lines, sg.orig] = JSON.parse(hist.now.key);
    sg.src = hist.now.src && Object.assign({}, hist.now.src);
    unsync();
    wordsChanged(true);
    renderEdit();
    renderHist();
    const rows = byId('ka-rows').children;
    if (back && rows.length) rows[Math.min(back[0], rows.length - 1)].querySelector(back[1]).focus();
    announce(t(by < 0 ? 'undone' : 'redone'));
  }
  function renderHist() {
    const back = byId('ka-histundo'), on = byId('ka-histredo'), at = document.activeElement;
    back.disabled = !hist.past.length;
    on.disabled = !hist.next.length;
    // the keyboard does not fall off a button that has nothing left to do
    if (at === back && back.disabled) on.focus(); else if (at === on && on.disabled) back.focus();
  }

  // The lines have changed: the rows are worked out again and drawn.
  function wordsChanged(rebuild) {
    const sg = st.song;
    if (!sg) return;
    histNote(sg);
    st.rows = M.compile(sg.lines, { shift: shiftNow(), dur: sg.useAlt ? 0 : sg.dur });
    // moved in time, the lines are the same ones; but moved far enough the song begins with a silence, or no longer does
    const shape = st.rows.map((r) => (r.kind === 'break' ? '-' : r.i)).join(' ');
    const again = rebuild !== false || shape !== view.shape;
    view.shape = shape;
    if (again) { st.loop = null; st.goal = null; }      // they were by the rows there were
    // with no line at all, what the lookup said stays said: still looking, or no answer
    const bare = st.words === 'looking' || st.words === 'failed' ? st.words : 'none';
    st.words = st.rows.length ? 'ok' : (sg.lines.some((l) => l.text) ? 'plain' : bare);
    if (again) { buildLines(); buildPlain(); }
    renderMap();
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
        if (row === st.rows[0]) {
          // before the singing begins: what is to be sung, and whose song it is
          line.classList.add('ka-line-card');
          line.append(el('span', 'ka-card-name'), el('span', 'ka-card-by'), el('span', 'ka-card-who'));
        } else line.append(el('span', 'ka-note-1', '♪'), ' ', el('span', 'ka-note-2', '♪'), ' ', el('span', 'ka-note-3', '♪'));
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
    renderCard();
    renderLoop();
  }
  function renderCard() {
    const card = document.querySelector('.ka-line-card');
    if (!card || !st.song) return;                                 // the foyer: the lines of the song before are still there, unseen
    const say = [nameOf(st.song), byOf(st.song), st.who ? t('sungBy', { who: st.who }) : ''];
    [...card.children].forEach((e, i) => { e.textContent = say[i]; });
    centre();
  }

  // Words with no times: all of them, to be read as they roll by.
  function buildPlain() {
    const box = byId('ka-plain');
    box.textContent = '';
    st.roll = true;
    if (st.words === 'plain') for (const l of st.song.lines) box.append(el('p', '', l.text));
    box.scrollTop = 0;
  }
  // As far down as the song has come. There is music before the first words and after the last, as a rule.
  function rollPlain(part) {
    const box = byId('ka-plain');
    if (box.hidden || !st.roll) return;
    const to = Math.min(1, Math.max(0, (part - 0.05) / 0.9)) * (box.scrollHeight - box.clientHeight);
    if (Math.abs(box.scrollTop - to) >= 0.5) box.scrollTop = to;
  }

  // Where in the song there is singing, over the bar that moves in it, and the part that is repeated.
  function renderMap() {
    const box = byId('ka-map');
    box.textContent = '';
    const sg = st.song;
    const dur = player().duration() || (sg && !sg.useAlt ? sg.dur : 0);
    if (!sg || !(dur > 0)) return;
    const put = (t0, t1, cls) => {
      const i = el('i', cls);
      const from = Math.min(1, Math.max(0, t0 / dur)), to = Math.min(1, Math.max(0, t1 / dur));
      i.style.left = (from * 100).toFixed(2) + '%';
      i.style.width = ((to - from) * 100).toFixed(2) + '%';
      box.append(i);
    };
    for (const s of M.stretches(st.rows, 3)) put(s.t0, s.t1, '');
    const l = st.loop;
    if (l && l.b >= 0) put(st.rows[l.a].t0, st.rows[l.b].t1, 'is-loop');
  }

  // The line to look at is in the middle of its box.
  function centre() {
    const box = byId('ka-lyrics');
    const lines = byId('ka-lines');
    const line = view.lineEls[view.focus];
    box.scrollTop = 0;                       // where a browser that knows no other way to cut a box has scrolled it (its own Find does)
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

  // The row that is looked at, at a time in the song, and how far it has come. What is repeated ends on its own last line:
  // the one after it does not come up for the moment before the song goes back.
  function lookAt(tm) {
    const l = st.loop, last = l && st.rows[l.b];
    return M.at(last && tm < M.repeatEnd(st.rows, l.b, player().duration()) ? st.rows.slice(0, l.b + 1) : st.rows, tm);
  }

  function paint() {
    if (st.view !== 'stage' || !st.song) return;
    const sg = st.song;
    const tm = songTime();
    const dur = player().duration();
    if (dur > 0 && !sg.useAlt && Math.abs(dur - sg.dur) > 0.5) {
      sg.dur = round2(dur);
      st.rows = M.compile(sg.lines, { shift: shiftNow(), dur: sg.dur });   // the last line's end is the video's
      renderMap();
      saveSoon();
      lengthKnown(sg);
    }
    if (dur !== view.mapFor) { view.mapFor = dur; renderMap(); }
    const c = M.clock(view.seekHeld ? view.seekAt : tm), d = M.clock(dur);
    if (c !== view.clock) { byId('ka-time').textContent = c; view.clock = c; }
    if (d !== view.dur) { byId('ka-dur').textContent = d; view.dur = d; }
    const seek = byId('ka-seek');
    const part = dur > 0 ? Math.min(1, tm / dur) : 0;
    if (!view.seekHeld) seek.value = String(Math.round(part * 1000));
    seek.style.setProperty('--p', view.seekHeld ? Number(seek.value) / 10 + '%' : (part * 100).toFixed(2) + '%');
    rollPlain(part);
    if (loopOver(tm, dur)) return;

    let a = lookAt(tm);
    // a line gone to is looked at from the start, not the end of the one before it
    const g = st.goal && st.rows[st.goal.row];
    if (g) {
      if (tm < g.t0 && tm > g.t0 - GO_BEFORE - 0.5) a = { focus: st.goal.row, state: 'up', frac: 0, word: -1, wfrac: 0, count: 0, left: g.t0 - tm };
      else if (tm >= g.t0 || performance.now() > st.goal.till) st.goal = null;
    }
    if (a.focus !== view.focus) setFocus(a.focus);
    const line = view.lineEls[a.focus];
    if (line) {
      if (a.state !== view.state) { line.dataset.state = a.state; view.state = a.state; }
      if (a.count !== view.count) { if (a.count) line.dataset.count = String(a.count); else delete line.dataset.count; view.count = a.count; }
      fill(a);
    }
    renderWait(a);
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

  // ── The wait, and ways about in the song ─────────────────────────────────
  const GO_BEFORE = 0.6;      // a line gone to is played from this long before it
  const SKIP_LEFT = 6;        // a wait longer than this can be skipped: what is left of it then is the count-in

  // In a silence, before the song or in it: how long it is until there is singing, and a way past it.
  function renderWait(a) {
    const on = a.state === 'break' && !st.tap && (st.play === 'playing' || st.play === 'paused') ? Math.ceil(a.left) : 0;
    if (on === view.wait) return;
    view.wait = on;
    byId('ka-wait').hidden = !on;
    if (!on) return;
    byId('ka-wait-time').textContent = M.clock(on);
    byId('ka-skip').hidden = on <= SKIP_LEFT;
  }
  function goTo(secs) {
    player().seek(Math.max(0, secs));
    paint();
  }
  function goToRow(i) {
    const r = st.rows[i];
    if (!r || r.kind !== 'line') return;
    st.goal = { row: i, till: performance.now() + 2500 };
    goTo(r.t0 - GO_BEFORE);
  }
  function skipWait() {
    const a = lookAt(songTime());
    if (a.state === 'break') goTo(st.rows[a.focus + 1].t0 - M.LEAD);
  }
  // The line that is looked at: the one gone to a moment ago, the one being sung or the next.
  const rowNow = () => (st.goal ? st.goal.row : lookAt(songTime()).focus);
  // One line on or back. Back from the middle of a line is to its own beginning first.
  function stepLine(by) {
    let i = rowNow();
    if (i < 0) return;
    const r = st.rows[i];
    if (by < 0 && !st.goal && r.kind === 'line' && songTime() > r.t0 + 1.2) { goToRow(i); return; }
    i += by;
    while (st.rows[i] && st.rows[i].kind !== 'line') i += by;
    if (st.rows[i]) goToRow(i);
  }

  // Some lines over and over: pressed once, from the line that is sung; again, to the one that is sung then
  // (or from that to the first, where somebody has gone back in the song); and again, no more.
  function repeat() {
    if (st.words !== 'ok' || st.tap) return;
    const l = st.loop;
    const sung = (i) => M.canRepeat(st.rows, i, player().duration());
    let i = rowNow();
    if (!l) {
      while (st.rows[i] && !sung(i)) i++;                          // in a silence: the line after it
      if (!sung(i)) for (i = rowNow(); i >= 0 && !sung(i);) i--;   // none that is sung before the song is over: the one before it
      if (!sung(i)) return;
      st.loop = { a: i, b: -1 };
    } else if (l.b < 0) {
      if (i > l.a) {
        if (!st.goal && M.at(st.rows, songTime()).state === 'up') i--;      // a line that has not begun is not in it yet
        while (i > l.a && !sung(i)) i--;                                    // nor is a silence
      } else while (i < l.a && !sung(i)) i++;                                 // gone back to a line before it: from that one to it
      st.loop = { a: Math.min(l.a, i), b: Math.max(l.a, i) };
      goToRow(st.loop.a);
    } else st.loop = null;
    renderLoop();
    renderMap();
  }
  // The last of the lines repeated has been sung: to the first again. Answers whether it went.
  function loopOver(tm, dur) {
    const l = st.loop;
    if (!l || l.b < 0 || st.play !== 'playing') return false;
    const end = M.repeatEnd(st.rows, l.b, dur);
    if (tm < end || tm > end + 4) return false;                    // somebody who has gone further on in the song is left there
    if (st.rows[l.a].t0 - GO_BEFORE >= end) {                      // the song is over before they are sung, as its length shows once it is known
      st.loop = null;
      renderLoop();
      renderMap();
      return false;
    }
    goToRow(l.a);
    return true;
  }
  function renderLoop() {
    const l = st.loop;
    view.lineEls.forEach((line, i) => line.classList.toggle('is-loop', !!l && i >= l.a && i <= Math.max(l.a, l.b)));
    const btn = byId('ka-repeatbtn');
    btn.textContent = t(!l ? 'repeatFrom' : l.b < 0 ? 'repeatTo' : 'repeatStop');
    btn.title = t(!l ? 'repeatFromTitle' : l.b < 0 ? 'repeatToTitle' : 'repeatStop');
    btn.setAttribute('aria-pressed', String(!!l));
    btn.disabled = !(st.words === 'ok' && !st.tap);
  }

  // What is at a place in the song, while the bar is pointed at or held: the time, and the line sung there.
  function showTip(secs, x) {
    const tip = byId('ka-seektip');
    const a = M.at(st.rows, secs);
    byId('ka-seektip-time').textContent = M.clock(secs);
    byId('ka-seektip-text').textContent = a.state === 'break' ? '♪ ♪ ♪' : st.rows[a.focus] ? st.rows[a.focus].text : '';
    tip.hidden = false;
    const w = byId('ka-seekbox').clientWidth, half = tip.offsetWidth / 2;
    tip.style.left = Math.max(Math.min(half, w / 2), Math.min(w - half, x)) + 'px';
  }
  const hideTip = () => { byId('ka-seektip').hidden = true; };

  // The screen stays lit while a song plays: a phone in its stand, a computer nobody touches.
  const awake = {
    lock: null, want: false, busy: false,
    async set(on) {
      awake.want = on;
      if (awake.busy || !navigator.wakeLock) return;
      awake.busy = true;
      try {
        while (awake.want !== !!awake.lock) {
          if (awake.want) {
            const l = await navigator.wakeLock.request('screen');
            awake.lock = l;
            l.addEventListener('release', () => { if (awake.lock === l) awake.lock = null; });
          } else {
            const l = awake.lock;
            awake.lock = null;
            await l.release();
          }
        }
      } catch (e) { /* not given (a page out of sight, a battery that is low): the screen does as it always does */ }
      awake.busy = false;
    },
  };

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
    byId('ka-now').classList.toggle('is-flash', !!st.flash);
    byId('ka-now').textContent = st.flash ? st.flash : sg ? (st.who ? st.who + ': ' : '') + [nameOf(sg), byOf(sg)].filter(Boolean).join(' · ') : '';
    document.title = sg ? nameOf(sg) + ' — ' + t('title') : TITLE;
    renderCard();
    if (M.isFile(sg)) { byId('ka-deck-name').textContent = nameOf(sg); byId('ka-deck-by').textContent = byOf(sg); }
    phones.changed();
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
      say = st.fail === -5 ? t('failedSilent', { name: name || nameOf(sg) }) : st.fail === -3 ? (name ? t('failedKept', { name }) : t('failedKeptNoName')) : st.fail === -4 ? t('failedSound') : t('failedFile');
      btns = st.fail === -4 ? [] : st.fail === -5 ? ['ka-msg-retry', 'ka-msg-reopen'] : ['ka-msg-reopen'];
    } else if (st.play === 'failed') {
      say = st.fail === -1 ? t('failedPlayer') : st.fail === 101 || st.fail === 150 ? t('failedEmbed') : st.fail === 100 ? t('failedGone') : t('failed');
      btns = st.fail === -1 ? ['ka-msg-retry'] : ['ka-msg-other', 'ka-msg-yt'];
    } else if (st.words === 'looking') say = t('looking');
    else if (st.words === 'none') { say = tk('wordsNone'); btns = ['ka-msg-find', 'ka-msg-own']; }
    else if (st.words === 'failed') { say = t(!sg || M.isFile(sg) || sg.title || sg.name ? 'wordsFailed' : 'wordsNoName'); btns = ['ka-msg-retry', 'ka-msg-own']; }
    else if (st.words === 'plain' && !st.tap) { say = t('wordsPlain'); btns = ['ka-msg-time', 'ka-msg-find']; }
    const ended = st.play === 'ended';
    if (ended) { say = ''; btns = []; }      // whatever there is to say of its words: it is the next one's turn
    msg.hidden = !say;
    byId('ka').dataset.tap = st.tap ? '1' : '0';
    msg.dataset.kind = st.play === 'failed' ? 'failed' : st.words;
    // words with no times are read above what is said of them
    const plain = msg.dataset.kind === 'plain' && !!say;
    byId('ka-words').classList.toggle('is-plain', plain);
    byId('ka-plain').hidden = !plain;
    byId('ka-rollbtn').hidden = !plain || st.roll;
    text.textContent = say;
    for (const id of ['ka-msg-time', 'ka-msg-retry', 'ka-msg-reopen', 'ka-msg-find', 'ka-msg-own', 'ka-msg-yt', 'ka-msg-other']) show(id, btns.includes(id));
    if (sg && !M.isFile(sg)) {
      byId('ka-msg-yt').href = YT_WATCH + vidNow();
      byId('ka-msg-other').href = YT_SEARCH + encodeURIComponent((sg.name ? [byOf(sg), sg.name].filter(Boolean).join(' ') : sg.title) || '');      // a video's own title names the performer too
    }
    byId('ka-lyrics').hidden = !!say || ended;
    const encore = byId('ka-encore');
    if (ended && encore.hidden) confetti();
    encore.hidden = !ended;
    if (ended) renderEncore();
    const press = byId('ka-blocked');
    press.hidden = st.play !== 'blocked';
    press.dataset.t = tube.pressed && !M.isFile(sg) ? 'blockedThere' : 'blocked';
    press.textContent = t(press.dataset.t);
    // whose words they are
    const by = byId('ka-wordsby-text');
    let whose = '';
    if (sg && sg.lines.length) {
      if (sg.src && sg.src.from === 'lrclib') {
        whose = sg.src.artist ? t('wordsBy', { track: sg.src.track, artist: sg.src.artist }) : t('wordsByNoArtist', { track: sg.src.track });
        if (sg.src.by === 'word' && M.byWord(sg.lines)) whose += t('wordsByWord');
        if (edited(sg)) whose += ' ' + t('wordsChanged');
        else if (misfit(sg)) whose += '. ' + tk(sg.src.dur < sg.dur ? 'fitShorter' : 'fitLonger', { d: M.clock(Math.abs(sg.dur - sg.src.dur)) });
      } else whose = t(sg.src && sg.src.from === 'link' ? 'wordsLink' : 'wordsOwn');
    }
    // "First line now" a moment ago: what it did, and a way back, in that line's place
    const moved = !!(sg && st.synced);
    by.textContent = moved ? t('syncDone', { at: M.clock(st.synced.at) }) : whose;
    byId('ka-undo').hidden = !moved;
    byId('ka-otherwords').hidden = moved || !(sg && sg.lines.length);
    byId('ka-syncbtn').disabled = !(sg && st.words === 'ok' && !st.tap && (st.play === 'playing' || st.play === 'paused') && M.firstSung(sg.lines) !== null);
    byId('ka-repeatbtn').disabled = !(sg && st.words === 'ok' && !st.tap);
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
    renderTune();
    renderLoop();
    byId('ka-vol').value = String(store.vol);
    byId('ka-vol').style.setProperty('--p', store.vol + '%');
    byId('ka-stage').classList.toggle('is-big', store.big);
    byId('ka-sizebtn').setAttribute('aria-pressed', String(store.big));
    renderSide();
    renderTonight();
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
    byId('ka-words').classList.remove('is-plain');
    if (!file) return;
    byId('ka-veil').hidden = true;
    byId('ka-deck-name').textContent = nameOf(sg);
    byId('ka-deck-by').textContent = byOf(sg);
    drawBars();
  }

  // The key and the pace: a music file has both; of a video only the pace is in a page's hands.
  const STEP = 5;      // of the pace, in parts of a hundred
  const signed = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '±0');
  const canTune = () => !deck.noShift && typeof AudioWorkletNode === 'function';
  // The two as they are heard: where there is no way to them a music file's song sounds in its own, whatever was chosen for it.
  function tuneNow() {
    const sg = st.song, file = M.isFile(sg), own = !sg || (file && (deck.lost || !canTune()));
    return { key: file && !own ? sg.key : 0, tempo: own ? 100 : sg.tempo };
  }
  function renderTune() {
    const sg = st.song;
    if (!sg) return;
    const file = M.isFile(sg);
    const can = !file || canTune();
    byId('ka-key').hidden = !file;
    byId('ka-tempo').title = byId('ka-key').title = can ? '' : t('tuneNone');
    const { key, tempo } = tuneNow();
    const show = (what, val, least, most, own, text, back) => {
      const btn = byId('ka-' + what + 'val');
      btn.textContent = text;
      btn.disabled = val === own || !can;
      btn.setAttribute('aria-label', text + (val === own ? '' : '. ' + back));
      btn.title = val === own ? '' : back;
      btn.classList.toggle('is-moved', val !== own);
      byId('ka-' + what + 'down').disabled = !can || val <= least;
      byId('ka-' + what + 'up').disabled = !can || val >= most;
    };
    show('key', key, -M.KEY_MOST, M.KEY_MOST, 0, t('keyVal', { k: signed(key) }), t('keyOwn'));
    show('tempo', tempo, M.TEMPO_LEAST, M.TEMPO_MOST, 100, t('tempoVal', { p: tempo }), t('tempoOwn'));
  }
  // key: semitones; tempo: parts of a hundred. What of the two is not given stays.
  function setTune(key, tempo) {
    const sg = st.song;
    if (!sg) return;
    const within = (v, least, most) => Math.max(least, Math.min(most, v));
    if (M.isFile(sg) && deck.lost) { Object.assign(sg, tuneNow()); deck.lost = false; }      // asked for once more, from what is heard
    if (key !== null && M.isFile(sg)) sg.key = within(key, -M.KEY_MOST, M.KEY_MOST);
    if (tempo !== null) sg.tempo = within(tempo, M.TEMPO_LEAST, M.TEMPO_MOST);
    if (M.isFile(sg)) deck.retune(); else tube.setPace();
    renderTune();
    saveSoon();
  }
  // A step of the pace, from wherever it stands (YouTube's own menu has others) to the next that is one.
  const tempoStep = (by) => { const p = tuneNow().tempo; return by > 0 ? (Math.floor(p / STEP) + 1) * STEP : (Math.ceil(p / STEP) - 1) * STEP; };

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
      : how === 'guest' ? byOf(sg)      // whose files they are, and where, is nothing to a guest's phone
      : file ? [byOf(sg), t('aFile'), vault.has(sg.v) || deck.id === sg.v ? '' : sg.file.name].filter(Boolean).join(' · ') : byOf(sg);
    if (sub) go.append(el('span', 'ka-song-by', sub));
    li.append(go);
    const add = el('button', 'ka-iconbtn ka-song-add');
    add.type = 'button';
    add.dataset.add = sg.v;
    add.innerHTML = SVG_ADD;
    add.setAttribute('aria-label', t(st.view === 'guest' ? 'guestAdd' : 'lineUp', { name: nameOf(sg) }));
    add.title = add.getAttribute('aria-label');
    li.append(add);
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

  // The songs sung before: all of them, or, while a name is being typed, those it is in. On a guest's phone, those of
  // the page that plays.
  const SORT_FROM = 6;      // with fewer songs than this there is nothing to put in order
  function renderMine() {
    const mine = byId('ka-minelist'), typed = byId('ka-q').value, away = st.view === 'guest';
    const all = away ? (guest.g ? guest.g.songs : []) : store.songs;
    const songs = M.sorted(M.videoId(typed) ? all : M.sift(all, typed), store.sort);
    mine.replaceChildren(...songs.map((sg) => songRow(sg, away ? 'guest' : 'mine')));
    byId('ka-mine').hidden = !songs.length;
    byId('ka-mine-h').dataset.t = away ? 'guestMine' : 'mine';
    byId('ka-mine-h').textContent = t(byId('ka-mine-h').dataset.t);
    byId('ka-sortbox').hidden = all.length < SORT_FROM;
    byId('ka-sort').value = store.sort;
    byId('ka-mine-hint').hidden = store.tonight.length > 0 || st.list || away;
    byId('ka-saveall').hidden = !store.songs.length;
  }

  function renderStart() {
    // beside the show, and on a guest's phone, a song is put on the list; in the foyer it is sung
    const lists = st.list || st.view === 'guest';
    for (const [id, key, keyList] of [['ka-qlabel', 'qLabel', 'qLabelAdd'], ['ka-qgo', 'qGo', 'qAdd']]) {
      byId(id).dataset.t = lists ? keyList : key;
      byId(id).textContent = t(byId(id).dataset.t);
    }
    byId('ka-qadd').hidden = lists;
    renderMine();
    renderTonight();
    phones.render();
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

  // A link that comes by no field: pasted with the keyboard nowhere, or dragged here from another window.
  function takeLink(text) {
    const v = M.videoId(text);
    if (!v || covered()) return false;
    if (picking()) {
      byId('ka-q').value = text.trim();
      linkIn();
    } else if (st.song && st.song.v === v && st.play !== 'failed') return false;
    else {
      const go = () => openSong(v, { play: true });
      if (st.play === 'playing' || st.play === 'paused') ask(t('stopAsk', { name: nameOf(st.song) }), t('stopText', { name: songOf(v) ? nameOf(songOf(v)) : t('aVideo') }), t('stopYes'), t('stopNo'), go);
      else go();
    }
    return true;
  }
  // A link is in the field: that is a song picked, with no second press. But on an evening with a list it may be
  // somebody's turn to come, and the page asks which.
  function linkIn() {
    if (st.view === 'start' && store.tonight.length) { st.note = t('qWhich'); renderStart(); } else pick(byId('ka-q').value);
  }

  const picking = () => st.view === 'start' || st.view === 'guest' || st.list;
  // add: the song a link leads to is put on the evening's list, as it always is beside the show
  async function pick(textIn, add) {
    const q = String(textIn || '').trim();
    if (st.busy) return;
    if (!q) { st.note = t('qEmpty'); renderStart(); return; }
    const v = M.videoId(q);
    if (v) {
      if (st.view === 'guest' && !guest.may()) return;      // the link stays in the field
      byId('ka-q').value = '';
      st.note = ''; st.results = null;
      if (add || st.list || st.view === 'guest') lineUpVideo(v); else openSong(v, { play: true });
      return;
    }
    const mine = ++hunt;
    st.busy = true; st.query = q; st.note = t('searching');
    renderStart();
    let hits = null;
    try { hits = await searchSongs(q); } catch (e) { hits = null; }
    if (mine !== hunt) return;      // somebody has gone on to something else meanwhile
    st.busy = false;
    if (!picking()) return;
    if (hits === null) { st.results = []; st.note = t('searchFailed'); }
    else { st.results = hits; st.note = hits.length ? '' : t('noResultsText'); }
    renderStart();
  }

  // ── The evening's list ───────────────────────────────────────────────────
  // Who sings what, one after the other. It is in the foyer, and on the stage in a column beside the show, as the
  // editor is, with the field, what a search finds and the songs sung before: there a press on a song puts it on
  // the list, and what is sung goes on. A turn leaves the list when it is taken.
  const SVG_ADD = '<svg viewBox="0 0 16 16" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 4h10M2 8h6.5M2 12h5M12 8.5v5.5M9.2 11.2h5.6"/></svg>';
  // What a turn's song is called, and whose it is: as the song says where it has been sung here, or as it was found.
  function turnSays(x) {
    const sg = songOf(x.v);
    if (sg) return [nameOf(sg), byOf(sg)];
    if (x.name) return [x.name, x.artist];
    const g = x.title ? M.guessSong(x.title, x.by)[0] : null;
    return g && g.track ? [g.track, g.artist || ''] : [x.title || t('aVideo'), M.channelName(x.by) || ''];
  }
  function lineUp(o, mine) {
    if (st.view === 'guest') { guest.add(o, mine); return 0; }
    if (store.tonight.length >= M.TURNS_MOST) { st.note = t('tonightFull', { n: M.TURNS_MOST }); renderStart(); return 0; }
    store.tonight = M.turns(store.tonight.concat([{ v: o.v, name: o.name, artist: o.artist, title: o.title, by: o.by }]));
    const x = store.tonight[store.tonight.length - 1];
    saveSoon();
    st.from = mine ? o.v : '';
    st.note = '';
    if (!mine) picked();
    renderStart();
    turnFocus(x.id, 'who');
    announce(t('linedUp', { name: turnSays(x)[0], n: store.tonight.length }));
    return x.id;
  }
  // What was looked for is found, and is on the list: the search is done with.
  function picked() { st.results = null; byId('ka-q').value = ''; }
  // A link: what its video is called is asked of YouTube, and written on the list when the answer comes.
  async function lineUpVideo(v) {
    const sg = songOf(v);
    if (st.view === 'guest') { guest.addVideo(v); return; }
    const id = lineUp(sg || { v });
    if (!sg && id) learnTurn(id, v);
  }
  async function learnTurn(id, v) {
    let o = null;
    try { o = await getJson(query(OEMBED, { format: 'json', url: YT_WATCH + v })); } catch (e) { return; }      // it is called "A video", until it is sung
    const x = store.tonight.find((y) => y.id === id);
    if (!x || !o || !o.title) return;
    Object.assign(x, { title: String(o.title).slice(0, 200), by: String(o.author_name || '').slice(0, 200) });
    saveSoon();
    const li = byId('ka-turns').querySelector('[data-id="' + id + '"]');
    if (li) turnNames(li, x);        // in its row alone: somebody may be writing in it
    renderEncore();
    phones.changed();
  }

  function turnNames(li, x) {
    const [name, by] = turnSays(x);
    li.querySelector('.ka-turn-name').textContent = name;
    li.querySelector('.ka-turn-by').textContent = by;
    const label = (sel, key) => { const e = li.querySelector(sel); e.setAttribute('aria-label', t(key, { name })); if (sel !== '.ka-turn-who') e.title = t(key, { name }); };
    label('.ka-turn-who', 'whoLabel');
    label('.ka-turn-go', 'turnGo');
    label('[data-turn="up"]', 'turnUp');
    label('[data-turn="down"]', 'turnDown');
    label('[data-turn="off"]', 'turnOff');
  }
  function turnRow(x, i, n) {
    const li = el('li', 'ka-turn');
    li.dataset.id = String(x.id);
    const who = el('input', 'ka-field ka-turn-who');
    who.type = 'text';
    who.maxLength = 60;
    who.value = x.who;
    who.placeholder = t('whoPh');
    who.autocomplete = 'off';
    who.spellcheck = false;
    who.enterKeyHint = 'done';
    who.setAttribute('list', 'ka-names');
    const go = el('button', 'ka-turn-go');
    go.type = 'button';
    go.innerHTML = SVG_PLAY;
    go.append(el('span', 'ka-turn-name'), el('span', 'ka-turn-by'));
    const btns = el('span', 'ka-turn-btns');
    for (const [what, sign, off] of [['up', '↑', i === 0], ['down', '↓', i === n - 1], ['off', '✕', false]]) {
      const b = el('button', 'ka-iconbtn', sign);
      b.type = 'button';
      b.dataset.turn = what;
      b.disabled = off;
      btns.append(b);
    }
    li.append(el('span', 'ka-turn-no', String(i + 1)), who, go, btns);
    turnNames(li, x);
    return li;
  }
  // The rows are those there are turns for, in their order. A row that is there stays the same row: somebody may be
  // writing in it when a guest's phone puts a song on the list.
  function renderTonight() {
    const n = store.tonight.length, box = byId('ka-turns');
    const had = new Map([...box.children].map((li) => [li.dataset.id, li]));
    store.tonight.forEach((x, i) => {
      let li = had.get(String(x.id));
      if (li) {
        had.delete(String(x.id));
        const who = li.querySelector('.ka-turn-who');
        who.placeholder = t('whoPh');
        if (who !== document.activeElement) who.value = x.who;
        li.querySelector('.ka-turn-no').textContent = String(i + 1);
        li.querySelector('[data-turn="up"]').disabled = i === 0;
        li.querySelector('[data-turn="down"]').disabled = i === n - 1;
        turnNames(li, x);
      } else li = turnRow(x, i, n);
      if (box.children[i] !== li) box.insertBefore(li, box.children[i] || null);
    });
    for (const li of had.values()) li.remove();
    byId('ka-tonight').hidden = !n && !st.list;
    byId('ka-tonight-none').hidden = n > 0;
    byId('ka-tonight-clear').hidden = !n && !store.names.length;      // with everybody sung, there are still the names to forget
    byId('ka-listcount').hidden = !n;
    byId('ka-listcount').textContent = String(n);
    renderNames();
    renderEncore();
  }
  const renderNames = () => byId('ka-names').replaceChildren(...store.names.map((x) => { const o = el('option'); o.value = x; return o; }));
  // The song is over: whose turn it is now, and that is the button to press.
  function renderEncore() {
    const next = store.tonight[0], go = byId('ka-encore-next');
    byId('ka-bravo').textContent = st.who ? t('bravoWho', { who: st.who }) : t('bravo');
    go.hidden = !next;
    if (next) go.textContent = next.who ? t('nextWho', { who: next.who, name: turnSays(next)[0] }) : t('next', { name: turnSays(next)[0] });
    byId('ka-encore-again').classList.toggle('ka-go', !next);
    const room = phones.host && phones.host.state === 'open' ? phones.host.code : '';
    byId('ka-encore-room').hidden = !room;
    byId('ka-encore-room').textContent = room ? t('roomEncore', { at: phones.at(), code: room }) : '';
  }
  function turnFocus(id, what) {
    const li = byId('ka-turns').querySelector('[data-id="' + id + '"]');
    const e = li && li.querySelector(what === 'who' ? '.ka-turn-who' : '[data-turn="' + what + '"]');
    (e && !e.disabled ? e : (li && li.querySelector('[data-turn]:not(:disabled)')) || byId('ka-q')).focus();
  }
  function moveTurn(id, by) {
    const list = store.tonight, i = list.findIndex((x) => x.id === id), to = i + by;
    if (i < 0 || to < 0 || to >= list.length) return;
    [list[i], list[to]] = [list[to], list[i]];
    saveSoon();
    renderTonight();
    turnFocus(id, by < 0 ? 'up' : 'down');
    announce(t('turnMoved', { name: turnSays(list[to])[0], n: to + 1 }));
  }
  function dropTurn(id) {
    const i = store.tonight.findIndex((x) => x.id === id);
    if (i < 0) return;
    store.tonight.splice(i, 1);
    saveSoon();
    renderStart();
    const near = store.tonight[Math.min(i, store.tonight.length - 1)];
    turnFocus(near ? near.id : 0, 'off');
  }
  function clearTonight() {
    ask(t('clearAsk'), t('clearText'), t('clearYes'), t('clearNo'), () => {
      store.tonight = [];
      store.names = [];
      saveStore();
      renderStart();
      byId('ka-q').focus();
    });
  }
  // A singer's name as it is written: kept with each key, and offered again once it is whole.
  function nameWritten(x, name) {
    const who = name.trim();
    if (who) store.names = [who].concat(store.names.filter((y) => M.fold(y) !== M.fold(who))).slice(0, NAMES);
    x.who = who;
    saveSoon();
    renderNames();
  }
  function takeTurn(id) {
    const x = store.tonight.find((y) => y.id === id);
    if (!x) return;
    const begin = () => {
      store.tonight = store.tonight.filter((y) => y.id !== id);
      openSong(x.v, { play: true, who: x.who.trim(), from: x.from, song: M.song({ v: x.v, name: x.name, artist: x.artist, title: x.title, by: x.by }) });
    };
    // somebody is singing: they are not cut off without a question
    if (st.view === 'stage' && st.play === 'playing') ask(t('stopAsk', { name: nameOf(st.song) }), t('stopText', { name: turnSays(x)[0] }), t('stopYes'), t('stopNo'), begin);
    else begin();
  }
  function setList(on) {
    if (on && st.tap) tapStop();
    st.list = on;
    hunt++;
    if (on) { st.busy = false; st.edit = false; st.note = ''; st.results = null; byId('ka-q').value = ''; }
    renderSide();
    if (on) renderStart(); else renderTonight();
    centre();
    paint();
    if (!on) { byId('ka-listbtn').focus(); return; }
    // under the show, in a narrow window, its beginning comes into sight; the keyboard of a phone is not called up
    const stage = byId('ka-stage'), under = byId('ka-listpane').getBoundingClientRect().top + 150 - stage.getBoundingClientRect().bottom;
    if (under > 0) stage.scrollBy({ top: under });
    if (matchMedia('(pointer: fine)').matches) byId('ka-q').focus({ preventScroll: true });
  }

  // ── The guests' phones ───────────────────────────────────────────────────
  // The page that plays opens a room at the relay, and a phone comes in by its square code or its four letters
  // (karaoke-room.js). What it takes is fetched when somebody asks for it. The room is the tab's: the page loaded
  // anew has it again.
  const relay = () => (typeof window.__kvotRelay === 'string' ? !!window.__kvotRelay : RELAY_PAGES.includes(location.origin));
  let roomScripts = null;
  function fetchRoom() {
    if (!roomScripts) {
      roomScripts = Promise.all(ROOM_SCRIPTS.map((src) => new Promise((done, fail) => {
        const e = document.createElement('script');
        const timer = setTimeout(() => fail(new Error(src)), NET_MS);
        e.src = src;
        e.onload = () => { clearTimeout(timer); done(); };
        e.onerror = () => { clearTimeout(timer); fail(new Error(src)); };
        document.head.append(e);
      }))).then(() => { if (typeof CY_NET === 'undefined' || typeof CY_QR === 'undefined') throw new Error('not whole'); });
      roomScripts.catch(() => { roomScripts = null; });      // the next press asks again
    }
    return roomScripts;
  }
  const phones = {
    host: null, loading: false, error: '', timer: 0, drawn: '',
    // where a phone goes, as somebody reads it off a screen
    at: () => (location.host + location.pathname).replace(/^www\./, '').replace(/\.html$/, ''),
    url: () => location.href.split('#')[0] + '#r=' + phones.host.code,
    async open(room) {
      if (phones.host || phones.loading || !relay()) return;
      phones.loading = true;
      phones.error = '';
      phones.render();
      try { await fetchRoom(); } catch (e) { phones.error = 'roomFailed'; }
      phones.loading = false;
      if (!phones.error) {
        phones.host = new KA_ROOM.Host({
          net: CY_NET, room,
          read: phones.read,
          add: phones.put,
          off: (id, from) => { const x = store.tonight.find((y) => y.id === id && y.from === from); if (x) phones.drop(x); },
          changed: phones.render,
          kept: (r) => { try { sessionStorage.setItem(ROOM_KEPT, JSON.stringify(r)); } catch (e) { /* the room is this page's alone */ } },
          taken: () => { phones.host = null; phones.error = 'roomTaken'; phones.render(); renderEncore(); },
        });
        phones.host.open();
      }
      phones.render();
      if (!room && st.view !== 'guest') byId(phones.host ? 'ka-room-close' : 'ka-phonesbtn').focus({ preventScroll: true });
    },
    // the page loaded anew: the room it had
    again() {
      if (st.view === 'guest') return;
      let room = null;
      try { room = JSON.parse(sessionStorage.getItem(ROOM_KEPT) || 'null'); } catch (e) { room = null; }
      if (room && room.code && room.key) phones.open(room);
    },
    close() {
      if (phones.host) phones.host.close();
      phones.host = null;
      phones.error = '';
      try { sessionStorage.removeItem(ROOM_KEPT); } catch (e) { /* none kept */ }
      phones.render();
      renderEncore();
    },
    read() {
      const sg = st.view === 'stage' ? st.song : null;
      return {
        songs: store.songs.map((x) => ({ v: x.v, name: nameOf(x), artist: byOf(x) })),
        list: store.tonight.map((x) => { const [name, artist] = turnSays(x); return { id: x.id, who: x.who, name, artist, from: x.from }; }),
        on: sg ? { name: nameOf(sg), artist: byOf(sg), who: st.who, from: st.whoFrom } : null,
      };
    },
    // Something the phones may want to know is another: they are told in a moment, all of it at once.
    changed() {
      if (phones.host && !phones.timer) phones.timer = setTimeout(() => { phones.timer = 0; if (phones.host) phones.host.tell(); }, 150);
    },
    // A song from a phone, on the list. Nothing else on the page moves: somebody may be singing, or writing.
    put(x) {
      if (store.tonight.length >= M.TURNS_MOST) return null;
      store.tonight = M.turns(store.tonight.concat([Object.assign({}, x, { id: 0 })]));
      const mine = store.tonight[store.tonight.length - 1];
      if (mine.who) nameWritten(mine, mine.who);
      saveStore();      // at once: another tab of this page may be writing too
      renderTonight();
      if (!mine.name && !mine.title && !M.isFile(mine)) learnTurn(mine.id, mine.v);
      flash(t(mine.who ? 'phonePut' : 'phonePutNobody', { who: mine.who, name: turnSays(mine)[0] }));
      if (st.view === 'start') byId('ka-mine-hint').hidden = true;
      return { id: mine.id, at: store.tonight.length };
    },
    drop(x) {
      const held = document.activeElement && document.activeElement.closest('.ka-turn');
      store.tonight = store.tonight.filter((y) => y !== x);
      saveStore();
      renderTonight();
      if (held && !held.isConnected) byId('ka-q').focus({ preventScroll: true });
    },
    render() {
      const h = phones.host, on = !!h || phones.loading || phones.error === 'roomFailed' || phones.error === 'roomTaken';
      byId('ka-phonerow').hidden = !relay() || !!h || phones.loading || st.view === 'guest';
      byId('ka-room').hidden = !on || st.view === 'guest';
      if (!on) { phones.drawn = ''; return; }
      const code = h && (h.state === 'open' || h.state === 'lost') ? h.code : '';
      byId('ka-room').classList.toggle('is-open', !!code);
      const want = code + ' ' + lang;
      if (phones.drawn !== want) {
        phones.drawn = want;
        const url = code ? phones.url() : '';
        byId('ka-qr').innerHTML = url ? CY_QR.svg(CY_QR.encode(url, { level: 'M' }), { border: 3, label: t('roomQr', { url }) }) : '';      // drawn by the page's own script, and the address escaped there
        byId('ka-room-code').textContent = code;
        byId('ka-room-code').setAttribute('aria-label', code.split('').join(' '));
        byId('ka-room-how').textContent = code ? t('roomHow', { at: phones.at() }) : '';
        renderEncore();
      }
      const n = h ? h.count : 0;
      byId('ka-room-note').textContent = phones.error ? t(phones.error) : !h || h.state === 'connecting' ? t('roomWait') : h.state === 'lost' ? t('roomLost') : n === 0 ? t('roomNone') : n === 1 ? t('roomOne') : t('roomSome', { n });
      byId('ka-room-close').hidden = !h;
    },
  };

  // ── A guest's phone ──────────────────────────────────────────────────────
  // This page as somebody at the party has it: their name, a search, the songs that the page with the music has, and
  // the evening's list as it is there. What is pressed is put on that list. Nothing is played here.
  const guest = {
    g: null, said: '', loading: false, was: '',
    typed(text) {
      const code = String(text).toUpperCase().replace(/[^A-Z]/g, '');
      if (code.length !== 4) { byId('ka-code-note').textContent = t('codeBad'); byId('ka-code').focus(); return; }
      setHash('', 'r=' + code);
      startGuest(code);
    },
    async start(code) {
      guest.stop();
      const mine = guest.run = {};
      guest.said = '';
      guest.loading = !!code;
      guest.was = code;
      guest.render();
      if (!code) return;
      try { await fetchRoom(); } catch (e) { if (guest.run === mine) { guest.loading = false; guest.said = 'goneLoad'; guest.render(); } return; }
      if (guest.run !== mine) return;
      guest.loading = false;
      if (!CY_NET.roomTyped(code)) { guest.said = 'goneNo'; guest.render(); return; }
      if (!store.me.id) { store.me.id = CY_NET.b64encode(crypto.getRandomValues(new Uint8Array(9))); saveStore(); }
      guest.g = new KA_ROOM.Guest({ net: CY_NET, code: CY_NET.roomTyped(code), me: store.me.id, changed: () => { if (guest.run === mine) guest.render(true); }, told: guest.told });
      guest.g.open();
      guest.render();
    },
    stop() {
      guest.run = null;
      if (guest.g) guest.g.close();
      guest.g = null;
      guest.loading = false;
      guest.songs = guest.drawn = '';
    },
    say(s) { st.note = s; byId('ka-qnote').textContent = s; },
    // Whether a song can be sent: the party is there, and it is known who sings. Else the name is asked for.
    may() {
      if (!guest.g || guest.g.state === 'gone') return false;
      if (store.me.name.trim()) return true;
      guest.say('');
      byId('ka-guest-state').textContent = t('guestNoName');
      byId('ka-guest-who').focus();
      return false;
    },
    add(o, mine) {
      if (!guest.may()) return;      // with what was found still there, to be pressed again
      if (!mine) picked(); else st.results = null;
      st.note = t('guestSending', { name: nameOf(o) });
      guest.g.add(o, store.me.name.trim());
      renderStart();
    },
    // A link: what its video is called is asked first, so that the list says it at once.
    async addVideo(v) {
      const g = guest.g;
      let o = null;
      try { o = await getJson(query(OEMBED, { format: 'json', url: YT_WATCH + v })); } catch (e) { o = null; }
      if (guest.g !== g || !g) return;
      const title = o && o.title ? String(o.title) : '', by = o && o.author_name ? String(o.author_name) : '';
      const s = title ? M.guessSong(title, by)[0] : null;
      guest.add({ v, title: title || '', by, name: s && s.track ? s.track : title || t('aVideo'), artist: s && s.artist ? s.artist : '' }, true);
    },
    told(x, m) {
      guest.say(m.t === 'put' ? t('guestPut', { name: x.name, n: m.at }) : m.why === 'full' ? t('guestFull') : m.why === 'many' ? t('guestMany', { n: KA_ROOM.OWN_MOST }) : t('guestBad', { name: x.name }));
    },
    render() {
      if (st.view !== 'guest') return;
      const g = guest.g, gone = !g || g.state === 'gone';
      const why = g && g.state === 'gone' ? { 'no room': g.known ? 'goneOut' : 'goneNo', removed: 'goneOut', full: 'goneFull' }[g.gone] || 'goneContact' : guest.said;
      const state = byId('ka-guest-state');
      state.textContent = guest.loading ? t('guestJoining') : gone ? (why ? t(why, { code: guest.was.toUpperCase() }) : '')
        : g.state === 'open' && g.known ? t('guestIn', { code: g.code }) : g.state === 'waiting' ? t('guestAway') : g.state === 'lost' ? t('guestLost') : t('guestJoining');
      state.classList.toggle('is-bad', !guest.loading && (gone ? !!why : g.state === 'lost' || g.state === 'waiting'));
      byId('ka-codeform').hidden = guest.loading || !gone;
      const inside = !gone && g.known;
      byId('ka-guest-in').hidden = !inside;
      if (!inside) return;
      const who = byId('ka-guest-who');
      if (who !== document.activeElement) who.value = store.me.name;
      // what is sung, and how near this one's turn is
      const now = byId('ka-guest-now'), next = g.list[0];
      const say = g.on && g.on.mine ? t('guestYou', { name: g.on.name }) : next && next.mine ? t('guestNext', { name: next.name })
        : g.on ? (g.on.who ? t('guestNowWho', { who: g.on.who, name: g.on.name }) : t('guestNow', { name: g.on.name })) : '';
      now.hidden = !say;
      if (now.textContent !== say) now.textContent = say;
      now.classList.toggle('is-mine', !!(g.on && g.on.mine) || !!(next && next.mine));
      // the songs are drawn when they are others, and not under a finger at every other message
      const songs = JSON.stringify(g.songs);
      if (guest.songs !== songs) { guest.songs = songs; renderMine(); }
      const drawn = JSON.stringify([g.list, lang]);
      if (guest.drawn === drawn) return;
      guest.drawn = drawn;
      byId('ka-guest-none').hidden = g.list.length > 0;
      const box = byId('ka-guest-list'), held = document.activeElement && document.activeElement.dataset.off;
      box.replaceChildren(...g.list.map((x, i) => {
        const li = el('li', 'ka-turn ka-guest-turn' + (x.mine ? ' is-mine' : ''));
        const what = el('span', 'ka-guest-what');
        what.append(el('span', 'ka-turn-name', x.name), el('span', 'ka-turn-by', [x.who, x.artist].filter(Boolean).join(' · ')));
        li.append(el('span', 'ka-turn-no', String(i + 1)), what);
        if (x.mine) {
          const b = el('button', 'ka-iconbtn', '✕');
          b.type = 'button';
          b.dataset.off = String(x.id);
          b.title = t('guestOff', { name: x.name });
          b.setAttribute('aria-label', b.title);
          li.append(b);
        }
        return li;
      }));
      if (held) (box.querySelector('[data-off="' + held + '"]') || byId('ka-q')).focus({ preventScroll: true });
    },
  };
  function startGuest(code) {
    if (guest.g && guest.g.state !== 'gone' && guest.g.code === code.toUpperCase()) return;
    tube.stop();
    deck.stop();
    Object.assign(st, { song: null, rows: [], edit: false, list: false, tap: false, who: '', whoFrom: '', note: '', results: null, busy: false });
    lookup++; reading++; hunt++;
    setPlay('idle');
    showView('guest');
    renderNow();
    renderSide();
    renderStart();
    byId('ka-code').value = code.length === 4 ? '' : code;
    byId('ka-code-note').textContent = '';
    guest.start(relay() ? code : '');
    if (!relay()) { guest.said = 'goneContact'; guest.render(); }
    if (!code && matchMedia('(pointer: fine)').matches) byId('ka-code').focus();
  }

  // ── What is kept here ────────────────────────────────────────────────────
  // How much the browser keeps for this page, each kind with its own way to be rid of it.
  const kinds = { models: 0, safe: null };
  async function openKept() {
    byId('ka-kept-note').textContent = '';
    openDialog(byId('ka-keptdlg'));
    renderKept();
    kinds.models = 0;
    try {
      const sizes = new Map([SPLIT_FILES, DEMUCS_FILES].flatMap((all) => Object.values(all)).map((f) => [f.url, f.size]));
      if (window.caches && await caches.has(VOICE_CACHE)) for (const r of await (await caches.open(VOICE_CACHE)).keys()) kinds.models += sizes.get(r.url) || 0;
    } catch (e) { /* a browser that keeps none */ }
    try { kinds.safe = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (e) { kinds.safe = null; }
    renderKept();
  }
  function renderKept() {
    const mb = (n) => (n > 0 && n < 1e6 ? '<1' : String(Math.round(n / 1e6)));
    const music = [...vault.kept.values()].reduce((n, m) => n + (m.file || 0) + (m.voice || 0) + (m.pair || 0), 0);
    const rows = [
      ['songs', t('keptSongs'), store.songs.length ? t('keptN', { n: store.songs.length }) : '', t('keptSave')],
      ['music', t('keptMusic'), music ? t('keptMbOf', { a: mb(music), b: Math.round(KEEP_BYTES / 1e6) }) : '', t('keptDrop')],
      ['models', t('keptModels'), kinds.models ? t('keptMb', { a: mb(kinds.models) }) : '', t('keptDrop')],
      ['names', t('keptNames'), store.names.length ? t('keptN', { n: store.names.length }) : '', t('keptForget')],
    ];
    byId('ka-kept-list').replaceChildren(...rows.map(([what, name, much, act]) => {
      const li = el('li');
      li.append(el('span', 'ka-kept-what', name), el('span', 'ka-kept-much', much || t('keptNothing')));
      const b = el('button', 'ka-btn', act);
      b.type = 'button';
      b.dataset.kept = what;
      b.disabled = !much;
      b.setAttribute('aria-label', act + ': ' + name);
      li.append(b);
      return li;
    }));
    const safe = byId('ka-kept-safe');
    safe.textContent = kinds.safe === null ? '' : kinds.safe ? t('keptSafe') : t('keptMayGo') + ' ';
    if (kinds.safe === false && navigator.storage.persist) { const b = el('button', 'ka-linkbtn', t('keptAskSafe')); b.type = 'button'; safe.append(b); }
  }
  async function keptSafe() {
    try { kinds.safe = await navigator.storage.persist(); } catch (e) { kinds.safe = false; }
    renderKept();
    byId('ka-kept-note').textContent = kinds.safe ? '' : t('keptNotSafe');
  }
  function keptDo(what) {
    const done = () => { renderKept(); byId('ka-kept-note').textContent = t('keptDone'); renderStart(); byId('ka-keptdlg').querySelector('.ka-dialog-foot [data-close]').focus(); };
    const dropModels = async () => { try { if (window.caches) await caches.delete(VOICE_CACHE); } catch (e) { /* none there */ } kinds.models = 0; };
    // what was told from the music, and the music, go together: a voice alone is of no use
    const dropMusic = async () => {
      splitter.stop();
      deck.take(null, null);
      for (const id of [...vault.kept.keys()]) await vault.drop(id);
      for (const sg of store.songs) if (M.isFile(sg)) Object.assign(sg, { voice: '', model: '', pair: null, singer: 100 });
    };
    if (what === 'songs') { saveAll(); return; }
    if (what === 'names') { store.names = []; saveStore(); done(); return; }
    if (what === 'models') ask(t('keptModelsAsk'), t('keptModelsText'), t('keptYes'), t('keptNo'), async () => { splitter.stop(); await dropModels(); done(); });
    else if (what === 'music') ask(t('keptMusicAsk'), t('keptMusicText'), t('keptYes'), t('keptNo'), async () => { await dropMusic(); saveStore(); done(); });
    else if (what === 'all') ask(t('keptAllAsk'), t('keptAllText'), t('keptYes'), t('keptNo'), async () => {
      phones.close();
      await dropMusic();
      await dropModels();
      Object.assign(store, { songs: [], tonight: [], names: [], me: { id: '', name: '' } });
      for (const k of [OLD_STORE, STORE + '.broken']) { try { localStorage.removeItem(k); } catch (e) { /* none */ } }
      saveStore();
      done();
    });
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

  // What a row says of its place among the rows.
  const ROW_SAYS = [['.ka-row-go', 'rowGo'], ['.ka-row-t', 'rowTime'], ['.ka-row-text', 'rowText'], ['.ka-row-now', 'rowNow'], ['.ka-row-add', 'rowAdd'], ['.ka-row-del', 'rowDel']];
  function rowSays(li, i) {
    li.dataset.i = String(i);
    for (const [sel, key] of ROW_SAYS) {
      const e = li.querySelector(sel);
      e.setAttribute('aria-label', t(key, { n: i + 1 }));
      if (e.tagName === 'BUTTON') e.title = t(key, { n: i + 1 });
    }
  }
  const rowTime = (li, l) => {
    const time = li.querySelector('.ka-row-t');
    time.value = time.defaultValue = l.t === null ? '' : M.shortStamp(l.t);
    li.classList.toggle('is-untimed', l.t === null);
  };
  function rowEl(i) {
    const l = st.song.lines[i];
    const li = el('li', 'ka-row');
    const btn = (cls, what, html, text) => {
      const b = el('button', 'ka-rowbtn ' + cls, text);
      b.type = 'button';
      b.dataset.do = what;
      if (html) b.innerHTML = html;      // one of the two drawings above, never anything read from outside
      return b;
    };
    const time = el('input', 'ka-field ka-row-t');
    time.type = 'text';
    time.placeholder = t('noTime');
    time.autocomplete = 'off';
    time.spellcheck = false;
    const words = el('input', 'ka-field ka-row-text');
    words.type = 'text';
    words.value = l.text;
    words.maxLength = 300;
    words.autocomplete = 'off';
    li.append(btn('ka-row-go', 'go', SVG_PLAY), time, words, btn('ka-row-now', 'now', SVG_NOW), btn('ka-row-add', 'add', '', '+'), btn('ka-row-del', 'del', '', '✕'));
    rowTime(li, l);
    rowSays(li, i);
    return li;
  }

  // A line that has been given another time takes its place among the lines, and its row among the rows. The rows stay the
  // same ones, and the one where the keyboard is stays put while the others go round it: a row made anew, or taken out and
  // put back, would leave the keyboard nowhere. And none of it happens while somebody presses: a time is read as its field is
  // left, which a press on something else does, and that would no longer be under the finger.
  const moving = { line: null, sg: null, pressed: false, timer: 0 };
  function lineMoves(l) {
    moving.line = l;
    moving.sg = st.song;
    if (!moving.pressed) lineMoved();
  }
  function lineMoved() {
    const { line, sg } = moving;
    moving.line = moving.sg = null;
    if (!line || st.song !== sg) return;
    const box = byId('ka-rows'), rows = new Map(st.edit ? sg.lines.map((l, i) => [l, box.children[i]]) : []);
    sortLines();
    if (rows.size) {
      const order = sg.lines.map((l) => rows.get(l)), at = document.activeElement, on = at && box.contains(at) ? at.closest('.ka-row') : rows.get(line);
      const stays = order.indexOf(on);
      for (let i = 0; i < stays; i++) if (box.children[i] !== order[i]) box.insertBefore(order[i], box.children[i]);
      for (let i = order.length - 1; i > stays; i--) if (box.children[i] !== order[i]) box.insertBefore(order[i], box.children[i + 1] || null);
      order.forEach((li, i) => { rowSays(li, i); li.classList.remove('is-now'); });
      view.editRow = -1;
      st.sel = stays;
    }
    wordsChanged(true);
    if (st.tap) renderTap();
  }
  function letGo() {
    clearTimeout(moving.timer);
    moving.pressed = false;
    if (moving.line) lineMoved();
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
    if (on) st.list = false;
    if (!on && st.tap) tapStop();
    renderSide();
    renderEdit();
    centre();
    paint();
  }
  // The column beside the show (under it in a narrow window): the editor, or the evening's list, or neither.
  function renderSide() {
    byId('ka-stage').classList.toggle('is-editing', st.edit || st.list);
    byId('ka-edit').hidden = !st.edit;
    byId('ka-listpane').hidden = !st.list;
    byId('ka-editbtn').setAttribute('aria-pressed', String(st.edit));
    byId('ka-listbtn').setAttribute('aria-pressed', String(st.list));
    // the field, what it finds, the list and the songs are in the foyer, or here: one and the same, moved
    const home = byId(st.view === 'guest' ? 'ka-guestpick' : st.list ? 'ka-listplace' : 'ka-pickplace'), picker = byId('ka-picker');
    if (picker.parentElement !== home) home.append(picker);
    // and a guest sees the evening's list before all the songs there are
    const sec = byId('ka-guest-sec');
    if (st.view === 'guest') picker.insertBefore(sec, byId('ka-mine')); else if (picker.contains(sec)) byId('ka-guest-in').append(sec);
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
    st.tapAt = st.tapFrom = from;
    st.tapLast = -1;
    hist.last = '';      // a timing of its own, to be undone by itself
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

  // Pressed at the wrong moment: the line before is the one to time again, and the song goes back to a little before it.
  function tapBack() {
    const sg = st.song;
    if (!st.tap || !sg) return;
    const before = (i) => { do i--; while (i >= 0 && !sg.lines[i].text); return i; };
    const k = before(st.tapAt);
    if (k < 0) return;
    st.tapAt = k;
    st.tapFrom = Math.min(st.tapFrom, k);
    const last = before(k);
    st.tapLast = last >= st.tapFrom ? last : -1;
    if (sg.lines[k].t !== null) player().seek(Math.max(0, sg.lines[k].t + shiftNow() - 3));
    player().play();
    renderTap();
    paint();
  }

  function tapStop() {
    const sg = st.song;
    if (!st.tap) return;
    st.tap = false;
    hist.tag = 'tap';
    // a line further on that begins before the last one timed has a time of the old ones: it has none now
    if (sg && st.tapLast >= 0) {
      const last = sg.lines[st.tapLast].t;
      sg.lines.forEach((l, k) => { if (k > st.tapLast && l.t !== null && l.t <= last) l.t = null; });
      sortLines();
    }
    st.tapAt = -1;
    wordsChanged(true);
    hist.tag = hist.last = '';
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
    byId('ka-tapback').disabled = !sg.lines.slice(0, st.tapAt).some((x) => x.text);
    const li = list.children[st.tapAt];
    if (li) li.scrollIntoView({ block: 'center' });
  }

  // New words, written or pasted.
  function openPaste(fresh) {
    const sg = st.song;
    if (!sg) return;
    openPaste.was = fresh ? '' : sg.lines.filter((l) => l.text).map((l) => l.text).join('\n');
    byId('ka-pastetext').value = draft && draft.v === sg.v ? draft.text : openPaste.was;
    draft = null;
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
  let offered = [];
  function renderPick(note) {
    const sg = st.song;
    const list = byId('ka-wlist');
    list.textContent = '';
    offered = st.found.slice();      // what a press chooses among is what stands there, whatever has been found since
    offered.forEach((r, k) => {
      const li = el('li', 'ka-song');
      const go = el('button', 'ka-song-go');
      go.type = 'button';
      go.dataset.k = String(k);
      const first = r.timed ? M.firstSung(M.answerLines(r).lines) : null;
      const fits = r.timed && sg && sg.dur > 0 && r.dur > 0 && Math.abs(r.dur - sg.dur) <= 5;
      const fitWord = tk('fitTag');
      // the length and the first line's time before the names: a narrow row cuts its end off
      go.append(el('span', 'ka-disc'), el('span', 'ka-song-name', r.track),
        el('span', 'ka-song-by', [r.dur ? M.clock(r.dur) : '', first !== null ? t('firstAt', { t: M.clock(first) }) : '', r.artist, r.album].filter(Boolean).join(' · ')),
        el('span', 'ka-tags'));
      const tag = (cls, text) => go.lastChild.append(el('span', 'ka-tag' + cls, text));
      if (fits) tag(' is-timed is-fit', fitWord);
      if (r.byWord) tag(' is-timed', t('byWord'));
      else if (!fits) tag(r.timed ? ' is-timed' : '', t(r.timed ? 'timed' : 'untimedTag'));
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
    const sg = st.song, hit = offered[k];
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

  // The link to a song is made as the menu opens, so that it is there at the press: a browser lets a page copy
  // something, or hand it on, in answer to a press and not a while after it.
  let link = '';
  async function sendLink() {
    const note = byId('ka-editnote'), url = link;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: nameOf(st.song), url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }      // shut again without sending it
    }
    try {
      await navigator.clipboard.writeText(url);
      note.textContent = t('linkCopied');
    } catch (e) {
      const f = el('input', 'ka-field ka-linkfield');
      f.readOnly = true;
      f.value = url;
      f.setAttribute('aria-label', t('saveLink'));
      note.textContent = t('linkHere');
      note.append(f);
      f.select();
    }
  }

  function saveAll() {
    const d = new Date(), two = (n) => String(n).padStart(2, '0');
    save(t('allName', { day: d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) }) + '.json', M.toBook(store.songs), 'application/json');
  }

  function opened(text) {
    const f = M.fromFile(text);
    const note = (s) => { if (st.view === 'stage' && st.edit) byId('ka-editnote').textContent = s; else tell(s); };
    if (!f) { note(t('fileNone')); return; }
    if (f.kind === 'songs') { note(addSongs(f.songs)); return; }
    if (f.kind === 'song') {
      const sg = f.song;
      const take = () => {
        keepSong(sg);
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
    const toc = el('nav', 'ka-toc');
    toc.setAttribute('aria-label', t('help'));
    body.append(toc);
    for (const [head, paras] of t('helpBody')) {
      const h = el('h3', '', head), go = el('button', 'ka-tocbtn', head);
      h.tabIndex = -1;
      go.type = 'button';
      go.addEventListener('click', () => { h.scrollIntoView({ block: 'start' }); h.focus({ preventScroll: true }); });
      toc.append(go);
      body.append(h);
      if (Array.isArray(paras[0])) {
        const keys = el('dl', 'ka-keys');
        for (const [key, does] of paras) {
          const dt = el('dt');
          for (const k of key.split(' ')) dt.append(el('kbd', '', k));
          keys.append(dt, el('dd', '', does));
        }
        body.append(keys);
      } else for (const p of paras) body.append(el('p', '', p));
    }
  }

  // ── What is pressed ──────────────────────────────────────────────────────
  function wire() {
    byId('ka-pickform').addEventListener('submit', (e) => { e.preventDefault(); pick(byId('ka-q').value); });
    byId('ka-q').addEventListener('paste', () => { setTimeout(() => { if (picking() && M.videoId(byId('ka-q').value)) linkIn(); }, 0); });
    document.addEventListener('paste', (e) => {
      if (e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
      if (takeLink(e.clipboardData ? e.clipboardData.getData('text/plain') : '')) e.preventDefault();
    });
    byId('ka-q').addEventListener('input', () => {
      if (st.note && !st.busy) { st.note = ''; byId('ka-qnote').textContent = ''; }
      renderMine();
    });
    byId('ka-qadd').addEventListener('click', () => pick(byId('ka-q').value, true));
    byId('ka-picker').addEventListener('click', (e) => {
      const go = e.target.closest('.ka-song-go'), add = e.target.closest('[data-add]');
      if (go || add) {
        const v = go ? go.dataset.v : add.dataset.add;
        const found = (go || add).closest('#ka-reslist') ? (st.results || []).find((h) => h.v === v) : null;
        if (add || st.list || st.view === 'guest') {
          lineUp(found || (st.view === 'guest' ? guest.g && guest.g.songs.find((x) => x.v === v) : songOf(v)) || { v }, !found);
        } else openSong(v, { play: true, hint: found ? { name: found.name, artist: found.artist } : null });
        return;
      }
      const rm = e.target.closest('[data-rm]');
      if (rm) {
        const sg = songOf(rm.dataset.rm);
        if (!sg) return;
        const place = [...byId('ka-minelist').children].indexOf(rm.closest('li'));
        ask(t('removeAsk', { name: nameOf(sg) }), t('removeText'), t('removeYes'), t('removeNo'), () => {
          store.songs = store.songs.filter((s) => s.v !== sg.v);
          saveStore();
          if (M.isFile(sg)) {
            // its music goes with it, and whatever was being worked out of it
            if (splitter.sg === sg) splitter.stop();
            if (deck.id === sg.v) deck.take(null, null);
            vault.drop(sg.v);
            store.tonight = store.tonight.filter((x) => x.v !== sg.v);      // nothing is left to play in its turn
            saveStore();
          }
          renderStart();
          const left = byId('ka-minelist').children;      // the keyboard is at the next song, and not nowhere
          (left.length ? left[Math.min(place, left.length - 1)].querySelector('[data-rm]') : byId('ka-q')).focus();
        });
      }
    });
    byId('ka-openfile').addEventListener('click', () => byId('ka-file').click());
    byId('ka-saveall').addEventListener('click', saveAll);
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
      const files = [...(e.target.files || [])];
      e.target.value = '';
      takeFiles(files);
    });
    // a file dropped anywhere on the page is opened as one chosen is (not while a dialog asks something else)
    const dragsFile = (e) => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
    // and so is a link, dropped anywhere but in a field (which takes it as a text)
    const dragsLink = (e) => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('text/uri-list') && !(e.target.closest && e.target.closest('input, textarea'));
    document.addEventListener('dragover', (e) => {
      if (!dragsFile(e) && !dragsLink(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = covered() || (dragsFile(e) && st.view === 'guest') ? 'none' : dragsFile(e) ? 'copy' : 'link';
    });
    document.addEventListener('drop', (e) => {
      if (dragsFile(e)) {
        e.preventDefault();
        if (!covered() && st.view !== 'guest') takeFiles(e.dataTransfer.files);
      } else if (dragsLink(e)) {
        e.preventDefault();
        takeLink(e.dataTransfer.getData('text/uri-list').split(/[\r\n]+/).find((x) => x && x[0] !== '#') || '');
      }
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

    const turnsBox = byId('ka-turns');
    const turnOf = (e) => { const li = e.target.closest('.ka-turn'); return li ? store.tonight.find((x) => String(x.id) === li.dataset.id) : null; };
    turnsBox.addEventListener('click', (e) => {
      const x = turnOf(e), b = e.target.closest('button');
      if (!x || !b) return;
      if (b.classList.contains('ka-turn-go')) takeTurn(x.id);
      else if (b.dataset.turn === 'off') dropTurn(x.id);
      else moveTurn(x.id, b.dataset.turn === 'up' ? -1 : 1);
    });
    turnsBox.addEventListener('input', (e) => { const x = turnOf(e); if (x) { x.who = e.target.value; saveSoon(); renderEncore(); } });
    turnsBox.addEventListener('change', (e) => { const x = turnOf(e); if (x) { nameWritten(x, e.target.value); e.target.value = x.who; } });
    turnsBox.addEventListener('keydown', (e) => {
      if (!e.target.classList.contains('ka-turn-who') || e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
      e.preventDefault();
      // written: back to where the song was picked, for the next one
      (st.from && byId('ka-minelist').querySelector('[data-add="' + st.from + '"]') || byId('ka-q')).focus();
    });
    byId('ka-tonight-clear').addEventListener('click', clearTonight);
    byId('ka-listbtn').addEventListener('click', () => setList(!st.list));
    byId('ka-listpane-close').addEventListener('click', () => setList(false));
    byId('ka-encore-next').addEventListener('click', () => { if (store.tonight[0]) takeTurn(store.tonight[0].id); });

    byId('ka-songsbtn').addEventListener('click', () => showStart());
    byId('ka-helpbtn').addEventListener('click', () => { openDialog(byId('ka-help')); byId('ka-help-body').scrollTop = 0; });
    byId('ka-notice-close').addEventListener('click', () => { if (st.told) sayOver(''); else { st.hushed = byId('ka-notice').dataset.what; renderNotice(); } });
    byId('ka-notice-do').addEventListener('click', saveAll);
    byId('ka-keptbtn').addEventListener('click', openKept);
    byId('ka-kept-list').addEventListener('click', (e) => { const b = e.target.closest('[data-kept]'); if (b) keptDo(b.dataset.kept); });
    byId('ka-kept-safe').addEventListener('click', (e) => { if (e.target.closest('button')) keptSafe(); });
    byId('ka-kept-all').addEventListener('click', () => keptDo('all'));
    byId('ka-sort').addEventListener('change', (e) => { store.sort = e.target.value; saveSoon(); renderMine(); });
    byId('ka-phonesbtn').addEventListener('click', () => phones.open(null));
    byId('ka-room-close').addEventListener('click', () => { phones.close(); byId('ka-phonesbtn').focus(); });
    byId('ka-joinbtn').addEventListener('click', () => { setHash('', 'r='); startGuest(''); });
    byId('ka-codeform').addEventListener('submit', (e) => { e.preventDefault(); guest.typed(byId('ka-code').value); });
    byId('ka-guest-leave').addEventListener('click', () => showStart());
    byId('ka-guest-who').addEventListener('input', (e) => { store.me.name = e.target.value.slice(0, 60); saveSoon(); });
    byId('ka-guest-who').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); byId('ka-q').focus(); } });
    byId('ka-guest-list').addEventListener('click', (e) => { const b = e.target.closest('[data-off]'); if (b && guest.g) guest.g.off(Number(b.dataset.off)); });
    byId('ka-langbtn').addEventListener('click', () => setLang(lang === 'sv' ? 'en' : 'sv'));
    const fs = byId('ka-fsbtn');
    const fullScreen = () => {
      if (fs.hidden) return;
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => { /* not allowed here: the window stays as it is */ });
    };
    if (document.fullscreenEnabled) {
      fs.hidden = false;
      fs.addEventListener('click', fullScreen);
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
    // the bar's thumb has its middle nine pixels in at either end
    const placeOf = (e) => { const r = seek.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left - 9) / Math.max(1, r.width - 18))); };
    seek.addEventListener('input', () => {
      const part = Number(seek.value) / 1000;
      view.seekHeld = true;
      view.seekAt = part * player().duration();
      if (view.seekAt > 0) showTip(view.seekAt, 9 + part * (seek.clientWidth - 18));
      paint();
    });
    seek.addEventListener('change', () => {
      const d = player().duration();
      view.seekHeld = false;
      hideTip();
      st.goal = null;
      if (d > 0) player().seek(Number(seek.value) / 1000 * d);
      paint();
    });
    seek.addEventListener('pointermove', (e) => {
      const d = player().duration();
      if (e.pointerType !== 'mouse' || view.seekHeld || !(d > 0)) return;
      const part = placeOf(e);
      showTip(part * d, 9 + part * (seek.clientWidth - 18));
    });
    seek.addEventListener('pointerleave', () => { if (!view.seekHeld) hideTip(); });
    // a finger's drag that the device breaks off (a call, a swipe in from the edge) ends with no change: the bar follows the song again
    for (const k of ['blur', 'pointercancel']) seek.addEventListener(k, () => { view.seekHeld = false; hideTip(); });
    byId('ka-skip').addEventListener('click', skipWait);
    byId('ka-repeatbtn').addEventListener('click', repeat);
    byId('ka-lines').addEventListener('click', (e) => {
      const line = e.target.closest('.ka-line'), sel = getSelection();
      if (line && !st.tap && !(sel && !sel.isCollapsed)) goToRow(view.lineEls.indexOf(line));      // not where words were marked, to be copied
    });
    // words with no times stop rolling when somebody scrolls them, and roll again when asked to
    const plain = byId('ka-plain');
    const handRoll = () => { if (st.roll) { st.roll = false; renderWords(); } };
    for (const ev of ['wheel', 'touchmove']) plain.addEventListener(ev, handRoll, { passive: true });
    plain.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.offsetX > plain.clientWidth) handRoll(); });      // its scrollbar
    plain.addEventListener('keydown', (e) => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) handRoll(); });
    byId('ka-rollbtn').addEventListener('click', () => { st.roll = true; renderWords(); paint(); });
    byId('ka-vol').addEventListener('input', (e) => {
      store.vol = Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0)));
      e.target.style.setProperty('--p', store.vol + '%');
      tube.volume(store.vol);
      deck.volume(store.vol);
      saveSoon();
    });
    byId('ka-keydown').addEventListener('click', () => { setTune(tuneNow().key - 1, null); });
    byId('ka-keyup').addEventListener('click', () => { setTune(tuneNow().key + 1, null); });
    byId('ka-keyval').addEventListener('click', () => setTune(0, null));
    byId('ka-tempodown').addEventListener('click', () => setTune(null, tempoStep(-1)));
    byId('ka-tempoup').addEventListener('click', () => setTune(null, tempoStep(1)));
    byId('ka-tempoval').addEventListener('click', () => setTune(null, 100));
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
      if (st.play === 'failed') { if (M.isFile(st.song)) deck.again(); else tube.load(vidNow(), 0, true); }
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
    // what is typed in one line, for as long as the keyboard is there, is one change
    const typed = (li) => { hist.tag = 'text ' + li.dataset.i; wordsChanged(true); hist.tag = ''; };
    rows.addEventListener('focusout', () => { hist.last = ''; });
    rows.addEventListener('input', (e) => {
      // the words follow each key; a time is read when it has been written
      const li = e.target.closest('.ka-row');
      if (!li || !e.target.classList.contains('ka-row-text')) return;
      st.song.lines[Number(li.dataset.i)].text = e.target.value.replace(/\s+/g, ' ').trimStart();
      typed(li);
    });
    // From line to line without the mouse. Enter after the last line writes another.
    rows.addEventListener('keydown', (e) => {
      const by = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? -1 : e.key === 'ArrowDown' || e.key === 'Enter' ? 1 : 0;
      const li = e.target.closest('.ka-row');
      if (!by || !li || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || !e.target.classList.contains('ka-field')) return;
      e.preventDefault();
      const sg = st.song, line = sg.lines[Number(li.dataset.i)], field = e.target, what = field.classList.contains('ka-row-t') ? '.ka-row-t' : '.ka-row-text';
      field.blur();      // a time that was written is read now, and may give the line another place
      if (field.getAttribute('aria-invalid') === 'true') { field.focus(); return; }
      const to = sg.lines.indexOf(line) + by;
      if (to >= sg.lines.length && e.key === 'Enter' && line.text && what === '.ka-row-text') { byId('ka-addrow').click(); return; }
      const next = rows.children[Math.max(0, Math.min(to, sg.lines.length - 1))].querySelector(what);
      next.focus();
      next.select();
    });
    rows.addEventListener('change', (e) => {
      const li = e.target.closest('.ka-row');
      if (!li) return;
      const l = st.song.lines[Number(li.dataset.i)];
      if (e.target.classList.contains('ka-row-text')) { l.text = e.target.value.replace(/\s+/g, ' ').trim(); e.target.value = l.text; typed(li); return; }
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
      rowTime(li, l);
      lineMoves(l);
    });
    // (a finger's press leaves the field it was in only when it is over, and a press that slid off ends with no click)
    document.addEventListener('pointerdown', () => { letGo(); moving.pressed = true; }, true);
    for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, () => { clearTimeout(moving.timer); moving.timer = setTimeout(letGo, 400); }, true);
    for (const k of ['click', 'keydown']) document.addEventListener(k, letGo, true);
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
    byId('ka-tapback').addEventListener('click', () => { tapBack(); byId('ka-tapnow').focus(); });
    byId('ka-histundo').addEventListener('click', () => histGo(-1));
    byId('ka-histredo').addEventListener('click', () => histGo(1));
    document.addEventListener('keydown', (e) => {
      if (st.view !== 'stage' || !st.edit || covered() || e.altKey || !(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase(), by = key === 'z' ? (e.shiftKey ? 1 : -1) : key === 'y' && e.ctrlKey ? 1 : 0;
      if (!by) return;
      // a field that is no line's has an undoing of its own, and so has a time that is still being written
      const on = e.target, field = on && on.closest && on.closest('input, textarea');
      if (field && (!field.closest('.ka-row') || (field.classList.contains('ka-row-t') && field.value !== field.defaultValue))) return;
      e.preventDefault();
      histGo(by);
    });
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
      if (e.newState === 'open') {
        menu.style.visibility = 'hidden';      // not seen before it has its place
        byId('ka-save-lrcw').hidden = !(st.song && M.byWord(st.song.lines));
        const go = byId('ka-save-link');
        go.hidden = !st.song || M.isFile(st.song);      // a music file is on this device only
        go.disabled = true;
        link = '';
        if (!go.hidden) KA_LINK.pack(st.song).then((h) => { link = location.href.split('#')[0] + '#' + h; go.disabled = false; });
      }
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
    // a browser from before popovers (an iPad that has stopped at iPadOS 16): the page opens the menu and shuts it itself
    if (!('popover' in HTMLElement.prototype)) {
      const say = (kind, open) => menu.dispatchEvent(Object.assign(new Event(kind), { newState: open ? 'open' : 'closed' }));
      const turn = (open) => {
        if (open !== menu.hidden) return;
        const held = menu.contains(document.activeElement);
        say('beforetoggle', open);
        menu.hidden = !open;
        say('toggle', open);
        if (held) byId('ka-savebtn').focus();
      };
      menu.hidden = true;
      menu.style.zIndex = '5';      // over the page's bar
      menu.hidePopover = () => turn(false);
      byId('ka-savebtn').addEventListener('click', () => turn(menu.hidden));
      document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#ka-savemenu, #ka-savebtn')) turn(false); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') turn(false); });
    }
    const hide = () => { try { menu.hidePopover(); } catch (e) { /* not open */ } };
    byId('ka-stage').addEventListener('scroll', hide, { passive: true });      // the player moves under a menu that stays where it is
    for (const ev of ['resize', 'hashchange']) window.addEventListener(ev, hide);      // nor is it to be open for the next song, after a step back in the browser
    byId('ka-save-link').addEventListener('click', () => { hide(); sendLink(); });
    byId('ka-save-song').addEventListener('click', () => { hide(); save(fileName(st.song) + '.json', M.toFile(st.song), 'application/json'); });
    byId('ka-save-lrc').addEventListener('click', () => { hide(); save(fileName(st.song) + '.lrc', M.toLrc(Object.assign({}, st.song, { name: nameOf(st.song), artist: byOf(st.song) })), 'text/plain'); });
    byId('ka-save-lrcw').addEventListener('click', () => { hide(); save(fileName(st.song) + '.lrc', M.toLrc(Object.assign({}, st.song, { name: nameOf(st.song), artist: byOf(st.song) }), true), 'text/plain'); });
    byId('ka-save-music').addEventListener('click', () => { hide(); saveMusic(); });

    // the dialogs
    document.querySelectorAll('.ka-dialog').forEach((d) => {
      // A press beside the box shuts it: one that began there, and not a word marked with the mouse and let go outside.
      let from = null;
      d.addEventListener('pointerdown', (e) => { from = e.target; });
      d.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]') || (e.target === d && from === d)) d.close();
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
    byId('ka-ask').addEventListener('close', () => { if (!byId('ka-ask').open) asked = null; });      // (told a moment later: another question may stand there by then)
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
      if (covered() || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (e.key === '?' && !(e.target.closest && e.target.closest('input, textarea, select'))) { e.preventDefault(); byId('ka-helpbtn').click(); return; }
      if (st.view !== 'stage') return;
      if (e.key === 'Escape' && st.tap) { e.preventDefault(); tapStop(); return; }
      if (e.key === 'Backspace' && st.tap && !(e.target.closest && e.target.closest('input, textarea'))) { e.preventDefault(); if (!e.repeat) tapBack(); return; }
      const on = e.target;
      const typing = on && on.closest && on.closest('input, textarea, select, [contenteditable]');
      if (typing) return;
      const pressing = on && on.closest && on.closest('button, a, summary');
      const editing = on && on.closest && on.closest('.ka-edit');      // the keys of the show are not the editor's
      if (e.key === ' ' || e.key === 'Spacebar') {
        if (st.tap) { e.preventDefault(); if (!e.repeat) tapStamp(); return; }
        if (pressing) return;                // the button under the keyboard takes it
        e.preventDefault();
        if (st.play === 'playing' || st.play === 'loading') player().pause(); else player().play();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        st.goal = null;
        player().seek(player().time() + (e.key === 'ArrowLeft' ? -5 : 5));
        paint();
      } else if ((e.key === 'f' || e.key === 'F') && !e.repeat && !editing) fullScreen();
      else if (st.tap || editing || st.words !== 'ok') return;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        stepLine(e.key === 'ArrowUp' ? -1 : 1);
      } else if (e.repeat) return;
      else if (e.key === 's' || e.key === 'S') skipWait();
      else if (e.key === 'r' || e.key === 'R') repeat();
    });

    window.addEventListener('popstate', route);
    window.addEventListener('hashchange', route);
    window.addEventListener('pagehide', (e) => { saveStore(); vault.leave(e); });
    window.addEventListener('pageshow', vault.back);
    window.addEventListener('storage', (e) => { if (e.storageArea === localStorage && e.key === STORE) adopt(e.newValue); });
    window.addEventListener('pageshow', (e) => { if (e.persisted) { try { adopt(localStorage.getItem(STORE)); } catch (x) { /* a browser that keeps nothing */ } } });
    window.addEventListener('online', () => online(true));
    window.addEventListener('offline', () => online(false));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) saveStore();
      else { kick(); awake.set(awake.want); }      // a page out of sight has let the screen go
    });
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
    if (st.view === 'stage') { renderStage(); if (st.list) renderStart(); } else { renderStart(); renderNow(); }
    if (st.view === 'guest') guest.render();
    phones.render();
    renderNotice();
    if (byId('ka-keptdlg').open) renderKept();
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
    if (navigator.onLine === false) online(false);
    route();
    phones.again();
  }

  function inspect() {
    const sg = st.song;
    const a = sg ? lookAt(player().time()) : null;
    const file = M.isFile(sg);
    return {
      view: st.view, lang, play: st.play, fail: st.fail, words: st.words,
      v: sg ? sg.v : null, on: vidNow(), name: sg ? nameOf(sg) : '', by: sg ? byOf(sg) : '',
      time: player().time(), dur: player().duration(), rows: st.rows.length, lines: sg ? sg.lines.length : 0,
      file, voice: file ? sg.voice : '', model: file ? sg.model : '', choice: store.model, singer: file ? sg.singer : 100, hasVoice: file && deck.hasVoice(sg),
      gains: deck.nodes.map((n) => Math.round(n.gain.gain.value * 1000) / 1000), tracks: file && deck.live() ? deck.tracks(sg).length : 0, sounding: deck.on,
      loud: deck.out ? Math.round(deck.out.gain.value * 1000) / 1000 : null,
      key: file ? sg.key : 0, tempo: sg ? sg.tempo : 100, pace: sg ? player().pace() : 1, through: deck.through, late: deck.late, noShift: deck.noShift, tuneLost: deck.lost,
      split: { on: !!splitter.sg, mine: !!sg && splitter.sg === sg, model: splitter.model, engine: splitter.engine, phase: splitter.phase, done: splitter.done, of: splitter.of, error: splitter.error },
      kept: [...vault.kept.values()].map((m) => ({ id: m.id, file: m.file, voice: m.voice, pair: m.pair })),
      focus: a ? a.focus : -1, state: a ? a.state : '', count: a ? a.count : 0, word: a ? a.word : -1,
      shift: shiftNow(), alt: sg && sg.alt ? sg.alt.v : null, useAlt: !!(sg && sg.useAlt), edited: !!(sg && edited(sg)),
      timedBy: sg && sg.src ? sg.src.by : '', byWord: !!sg && M.byWord(sg.lines), wait: view.wait, tonight: store.tonight.map((x) => [x.who, turnSays(x)[0], turnSays(x)[1], x.v]), names: store.names.slice(), list: st.list, who: st.who, goal: st.goal ? st.goal.row : -1, loop: st.loop ? [st.loop.a, st.loop.b] : null, roll: st.roll, awake: !!awake.lock,
      vol: store.vol, big: store.big, edit: st.edit, tap: st.tap, tapAt: st.tapAt,
      songs: store.songs.map((s) => s.v), found: st.found.length, results: st.results ? st.results.map((h) => h.v) : null,
      busy: st.busy, note: st.note, covered: covered(), past: hist.past.length, next: hist.next.length, unsaved: st.unsaved, offline: st.offline, sort: store.sort,
      room: phones.host ? { code: phones.host.code, state: phones.host.state, phones: phones.host.count } : null,
      guest: guest.g ? { code: guest.g.code, state: guest.g.state, gone: guest.g.gone, songs: guest.g.songs.length, list: guest.g.list, waiting: guest.g.waiting.size } : null,
    };
  }

  test.hear = () => deck.hear();
  test.told = () => (deck.voice ? [deck.voice.getChannelData(0), deck.voice.getChannelData(1)] : null);      // the voice on the stage, as it was told from the music
  test.lagOf = lagOf;
  test.pinned = SPLIT_FILES;
  test.pinnedDemucs = DEMUCS_FILES;
  return { init, inspect, test, words: WORDS, song: () => st.song, rowsNow: () => st.rows };
})();
