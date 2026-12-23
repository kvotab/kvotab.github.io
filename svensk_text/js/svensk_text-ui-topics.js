/* ==========================================================================
   SVENSK_TEXT.HTML, THE PAGE: WHAT THE (i) PANELS SAY

   A topic for each (i): what the thing is and what its choices do.
   resources/js/kvot-info.js draws the (i) into the slots of the page and
   opens the panel. A topic that is a function is called each time its panel
   opens, so that it can mark the choice that is made. Inline markup is
   `code` and **bold**, nothing else.
   ========================================================================== */
(function (ui) {
  'use strict';

  const {
    // svensk_text-ui-core.js
    S,
    // svensk_text-ui-list.js
    KEY,
  } = ui;

  const TOPICS = {
    open: {
      kicker: 'Files', title: 'Opening subtitles or a film',
      lead: 'Choose a file with the button, or drop it anywhere on the page. A film and its subtitle file can be dropped together.',
      sections: [
        { heading: 'English subtitles', text: ['`.srt`, `.vtt`, `.ass` and `.ssa`. Of the styling in an `.ass` file the page keeps italics, bold, underline and a place at the top of the picture.', 'A file written all in capitals, as old television captions often are, is put in ordinary letters, since sentences, speakers and names are told by their capitals. Some names lose theirs by it. The translators know most of them all the same, but a name that is also a word, such as Red, is translated as the word. The search can replace it all through.', 'In captions that roll, such as YouTube’s automatic ones, every line stands two or three times. The page takes each one once.'] },
        { heading: 'A film', text: 'Many `.mkv` files, and some `.mp4` and `.mov` files, have subtitles in them. The page lists the subtitle tracks and reads the one you choose, and shows the film behind the preview. Subtitles that are pictures, as on Blu-ray and DVD, are listed but can’t be read: there is no text in them.' },
        { heading: 'Swedish subtitles', text: ['A Swedish file can be put beside the English one that is open, to check it or to go on with work you saved earlier. The two are matched by their times. The Swedish keeps its own subtitles and its own times, and lines that are missing or still in English can be translated.', 'A Swedish file by itself can be checked, edited and saved again.'] },
        { heading: 'Where the files go', text: 'Nowhere. They are read in this browser and not sent to anyone. The subtitles you are working on are kept in this browser, so that they are there the next time, until you close them or open another file.' },
      ],
    },
    translate: {
      kicker: 'Translate', title: 'How it is translated',
      lead: 'The English is made ready, translated a sentence at a time, put back into its subtitles and checked.',
      sections: [
        { heading: 'Why whole sentences', text: 'A sentence often runs over two or three subtitles, and a translator that sees one piece of it gets the word order wrong. The page joins the pieces, has the sentence translated, and divides the Swedish over the same subtitles, where a clause ends if it can.' },
        {
          heading: 'What is done to the Swedish', list: [
            'Some 450 common subtitle lines, such as “Come on!” and “Never mind.”, have a standard Swedish wording. They don’t go to the translator.',
            'Miles, feet and mph become kilometres, metres and km/h. Numbers two to ten are written in words, larger ones in figures. Mr and dr get a small letter.',
            'Usual slips are mended: “eventually” is not “eventuellt”, and a billion is a “miljard”.',
            'A name that was translated as a word (“Red” as “Röd”) is put back, where the page is sure of it.',
          ],
        },
        { heading: 'While it runs', text: 'You can read, search and edit. A subtitle you have written yourself is left alone. Stop keeps what is done, and Resume goes on from there. It also runs while you look at another tab, and this tab’s title says how far it is.' },
      ],
    },
    engine: () => ({
      kicker: 'Translate', title: 'The translator',
      lead: 'Both are free and work on this computer. The subtitles are not sent to anyone, and there is no account and no key.',
      sections: [{
        choices: [
          ['Google in Chrome', 'Google’s translator, built into Chrome and Edge on a computer from version 138. The browser downloads the English-to-Swedish model once. It gives the better Swedish of the two, and takes a minute or so for a film.', S.set.engine === 'chrome'],
          ['Open model (OPUS-MT)', 'A model from the University of Helsinki, for Safari, Firefox and other browsers. The page downloads it from Hugging Face the first time, about 105 MB. It takes several minutes for a film, and its Swedish needs more editing.', S.set.engine === 'opus'],
        ],
      }],
    }),
    rules: () => ({
      kicker: 'Translate', title: 'Style rules',
      lead: 'The page starts with the limits of Netflix’s style guide for Swedish. A change acts at once on what is already translated.',
      sections: [
        {
          heading: 'Reading speed', choices: [
            ['Adults: 17 characters per second', 'The guide’s limit for Swedish subtitles.', S.set.audience === 'adult'],
            ['Quick readers: 20', 'More is kept of what is said. The guide has it for subtitles for the deaf and hard of hearing.', S.set.audience === 'quick'],
            ['Children: 13', 'For films children read by themselves.', S.set.audience === 'kids'],
          ],
        },
        { heading: 'Sound descriptions', text: 'Subtitles for the deaf and hard of hearing say what is heard, as `[door slams]`, and who speaks, as `HOPE:`. The page leaves both out, or translates them. **Keep** and **Leave out** in the list do it for one subtitle.' },
        { heading: 'Adverts and credits', text: 'Lines that are not from the film, such as a web address or “Subtitles by …”, are left out as well. **Keep** brings one back.' },
        { heading: 'Fillers', text: 'Um, you know, I mean and like take time to read and say little, so they are left out before the translation. “Do you know what I mean?” stays.' },
        { heading: 'A moment more', text: ['Where there is a pause after a subtitle that is too fast to read, it may stay up to 1 second longer.', 'Where two subtitles follow on each other without a pause, the one that is too fast may borrow up to ¼ second from the other, if that one has time to spare. It then comes a moment before the words are said, or stays a moment after.', 'Neither makes a subtitle stay for more than 7 seconds, and the film’s own times are kept in the list.'] },
      ],
    }),
    check: {
      kicker: 'The list', title: 'What needs a look',
      lead: 'Every subtitle is checked against the limits under Style rules, and for what a translator often gets wrong. Those with something to look at are under **Needs a look**.',
      sections: [
        {
          heading: 'What is checked', list: [
            'Is there time to read it? The number at the end of a row is its characters per second, and the text under the Swedish says how many characters are too many. “2.2 s +0.3” at the start of the row is how long it is said, and how much longer it stays.',
            'Is a line too long, or are there more than two?',
            'Is it still in English?',
            'Is every name, number and clock time of the English there?',
            'Are there feet, inches, yards, pounds or Fahrenheit left? The page says what they are in Swedish measures.',
            'Is it on screen for less than 0.8 seconds or for more than 7?',
          ],
        },
        { heading: 'The colours', text: 'Green is within the limits, yellow a little over, red well over, and grey is not translated. They are the same in the list and on the timeline under the preview.' },
        { heading: 'All right as it is', text: 'The limits are there to help, and you decide. **OK as it is** takes a subtitle off the list until its Swedish is changed.' },
      ],
    },
    ways: {
      kicker: 'Needs a look', title: 'Many at once',
      lead: 'People often speak faster than a subtitle can be read, so Swedish subtitles are shorter than what is said. Each button here says how many subtitles it would settle.',
      sections: [
        { heading: 'Shorter wordings', text: ['The page looks for a wording that keeps what is said and fits the time. It leaves out small words of tone (“ju”, “faktiskt”), an “och” at the start and the name of who is spoken to, and puts a short word for a long one.', 'It never leaves out a “not” or a swear word. What it has shortened is under **Edited**, with what was taken out, and can be put back one by one or all together with Undo.'] },
        { heading: 'Borrow ¼ second', text: 'Turns on the style rule that lets a subtitle that is too fast take up to ¼ second from the one beside it, where that one has time to spare.' },
        { heading: 'Quick readers', text: 'Raises the limit from 17 to 20 characters per second, under Style rules.' },
      ],
    },
    now: {
      kicker: 'The chosen subtitle', title: 'What can be done with it',
      lead: 'Everything here can be undone.',
      sections: [{
        list: [
          '**From** and **To** are its times. Write one as `0:01:23,4`, or press the up and down arrows for a tenth of a second, with Shift for a whole one. With a film open, **Here** takes the place where the film is.',
          'The English can be edited too, when it is wrong or the translator misunderstood it: with **Edit** beside it or, in a narrow window, **Edit the English**. The sentence is translated again at once.',
          '**Join** makes one subtitle of this and the next. As two speakers, each gets a line with a hyphen.',
          '**Split in two** divides it where a sentence or a clause ends, and its time by the length of the two.',
          '**Leave out** takes the subtitle out of the saved file. It stays in the list, struck out, and **Keep** brings it back with its Swedish.',
          '**Put back** brings back the translation from before you changed it.',
        ],
      }],
    },
    times: {
      kicker: 'The list', title: 'The times of all subtitles',
      lead: 'For subtitles that come too early or too late, or that drift further from the film as it goes on.',
      sections: [
        { heading: 'By the film', text: 'Open the film and stop it where a line begins. Choose that line in the list and press **It is said here**: all subtitles move with it. If they still drift apart later, do the same with a line near the end of the film. The two places together also set the pace.' },
        { heading: 'By a number', text: 'Moves all of them, or those from the chosen one on, so many seconds. The second is for a film that has a part more, or less, than the one the subtitles were made for.' },
        { heading: 'Frame rate', text: 'The same film runs faster at 25 frames per second, as on European television, than at 23.976. Subtitles made for the one drift some 2½ minutes an hour from the other.' },
      ],
    },
    save: () => ({
      kicker: 'The list', title: 'Saving',
      lead: 'The file goes to your downloads, named after the one you opened with `.sv` for Swedish. Put beside the film, with the film’s name before `.sv`, most players find it by themselves.',
      sections: [
        {
          heading: 'File', choices: [
            ['.srt', 'What televisions and players read.', S.set.format !== 'vtt'],
            ['.vtt', 'For a video on a web page. It is always in UTF-8.', S.set.format === 'vtt'],
          ],
        },
        { heading: 'Text', text: 'Swedish, or Swedish with the English under it, for somebody learning one of the two.' },
        {
          heading: 'Text encoding', choices: [
            ['UTF-8 with BOM', 'Works almost everywhere.', S.set.encoding === 'utf8bom'],
            ['UTF-8', 'For a player that shows a strange sign before the first line.', S.set.encoding === 'utf8'],
            ['Windows-1252', 'For an older TV or player that shows å, ä and ö wrong.', S.set.encoding === 'cp1252'],
          ],
        },
        { heading: 'Going on later', text: 'The work is kept in this browser. To go on in another browser or on another computer, open the English file there, and then the Swedish one you have saved.' },
      ],
    }),
    film: {
      kicker: 'Preview', title: 'The film behind the subtitles',
      lead: 'With the film open you see the Swedish on it, hear what is said, and can set the times by it. It is played from your disk and not sent anywhere.',
      sections: [
        { heading: 'Playing', text: 'The list follows the film. A press on the timeline goes to that place, and a subtitle chosen in the list takes the film to where it is said.' },
        { heading: 'What can be played', text: 'That is up to the browser. `.mp4` and `.webm` play almost everywhere, `.mkv` in Chrome and Edge. Many films have their sound in Dolby Digital or DTS, which Chrome and Firefox don’t play: the picture is shown without it.' },
        { heading: 'Without a film', text: 'Play shows the subtitles in real time, so that you can feel how long you have to read them. The dashed line under the text is as wide as a full line.' },
      ],
    },
    keys: {
      kicker: 'The list', title: 'The keys',
      lead: 'They work when the cursor is not in a text field.',
      facts: [
        ['The next, the previous subtitle', 'J, K'],
        ['The next to look at, the one before', 'N, Shift+N'],
        ['Edit the Swedish', 'E or Enter'],
        ['Use the shorter wording', 'S'],
        ['All right as it is', 'A'],
        ['Play, or stop', 'Space'],
        ['Play the chosen one again', 'R'],
        ['Search', '/'],
        ['Undo', KEY('Z')],
        ['Redo', KEY('Shift+Z')],
        ['Save the file', KEY('S')],
        ['This list', '?'],
      ],
      sections: [
        { heading: 'While you edit', text: `\`${KEY('Enter')}\` saves, \`Esc\` leaves the text as it was, and \`Enter\` starts a new line. When the subtitle needed a look, \`${KEY('Enter')}\` also opens the next one that does.` },
        { heading: 'After S and A', text: 'The next one to look at is chosen, so the whole list can be gone through with those two, E and N.' },
      ],
    },
  };

  Object.assign(ui, {
    TOPICS,
  });
}(ST));
