/*
  vectorize-topics.js -- what the (i)s of vectorize.html say (kvot-info.js).

  Each topic is one (i) in the page, by its data-info-key. make() is given the
  page's settings, so that a panel can mark the choice that is made, and the
  names of the keys, which are not the same on every computer.
*/
'use strict';

const KVOT_VZ_TOPICS = (() => {
  function make({ settings, keys, touch }) {
    const is = (k, v) => settings[k] === v;
    const topics = {
      image: {
        kicker: 'Image',
        title: 'The picture to trace',
        lead: 'A drawing, a scan, a photograph of a drawing, a logo: any picture the browser can open. Drop it anywhere on the page, paste it, choose its file or give its web address.',
        sections: [
          { heading: 'What suits', text: 'The larger and cleaner, the better. A picture under a few hundred pixels across has little to go by; one of more than 16 megapixels is scaled down to that. What is transparent counts as paper.' },
          { heading: 'A web address', text: 'Many sites do not let other pages read their pictures. If one cannot be fetched, copy the picture itself and paste it, or save it and drop the file.' },
          { heading: 'Where it goes', text: ['Nowhere: everything is done in this browser, and nothing is uploaded.', 'The last picture and what you did to it are kept in this browser, so that you can go on with them the next time you open the page. **Forget it**, which is offered then, takes them away, and opening another picture puts that one in their place. A picture larger than 40 MB is not kept.'] },
        ],
      },
      crop: {
        kicker: 'Image',
        title: 'Crop and turn',
        lead: 'Trace a part of the picture, turn it a quarter, mirror it, or straighten a photograph taken at an angle.',
        sections: [
          { heading: 'Straighten', text: 'Put the four corners on those of the sheet of paper. What lies between them becomes a rectangle with the sheet’s own proportions, as if it had been photographed from straight above.' },
          { text: 'The picture itself is not changed: open it again to choose otherwise. What you have removed, erased and drawn stays where it was made.' },
        ],
      },
      trace: () => ({
        kicker: 'Settings',
        title: 'What is traced',
        sections: [{
          choices: [
            ['Everything dark', 'Whatever is darker than the paper, in any colour, as one shape in one colour. For drawings in pen or pencil, and lettering.', is('ink', 'dark')],
            ['Black lines only', 'The black lines and black areas; the colours are left out, however dark they are. For a coloured cartoon with black outlines, to colour in again.', is('ink', 'black')],
            ['Light lines', 'White or pale lines on a dark ground, as chalk on a blackboard.', is('ink', 'light')],
            ['All the colours', 'A shape for each colour, one over the other, with black lines, if there are any, by themselves on top. For logos, cartoons and drawings in several colours. A photograph comes out in flat patches of colour.', is('ink', 'colour')],
          ],
        }],
      }),
      colours: {
        kicker: 'Trace',
        title: 'The colours',
        lead: 'As many colours are found as are plainly different from each other. − and + ask for fewer or more; Auto goes back.',
        sections: [
          { heading: 'A swatch', text: 'Click one, or click its colour in the vector, to change it:', list: [
            '**The colour box** shows it as another colour.',
            '**Same as** gives it the colour of one of the others, and the two become one shape. For two shades that should have been one.',
            '**Leave out** takes it away and leaves nothing. For a white paper that should be transparent.',
          ] },
          { text: 'Pointing at a swatch fades the other colours, to show where it is. The largest colour lies at the bottom, and each runs a little way in under those above it, so that no gap shows between them.' },
          { text: 'In the SVG every colour is one path, named after the colour, and the black lines are the path called `lines`.' },
        ],
      },
      even: {
        kicker: 'Clean-up',
        title: 'Even out the light',
        lead: 'Takes away shadows, light that falls off to one side and the tint of the light, a lamp’s yellow or a window’s blue, so that a photograph of a drawing has the same white paper everywhere.',
        sections: [
          { text: 'It is ticked by itself where the light on a picture is uneven, and for a sheet of paper photographed at an angle. Not when all the colours are traced, where a shade may belong to the picture: then it is offered.' },
          { text: 'Untick it if something pale that belongs to the drawing is lost: a large area in light grey looks the same as paper in the shade.' },
        ],
      },
      smooth: {
        kicker: 'Clean-up',
        title: 'Smoothing',
        lead: 'Softens the steps of the pixels and the noise around the lines before the picture is traced. This is what takes the jagged edges away.',
        sections: [{ text: 'More for a small or grainy picture, less where thin lines run together or sharp corners get round.' }],
      },
      detail: {
        kicker: 'Clean-up',
        title: 'Detail',
        lead: 'How much the picture is enlarged before it is traced. Higher follows fine lines more closely, and takes longer.',
        sections: [{ text: 'For a large picture it is held at what the browser has memory for; the line under the panes says so.' }],
      },
      faint: {
        kicker: 'Clean-up',
        title: 'Faint lines',
        lead: 'Brings light grey lines up to full strength, so that they are kept whole, at their own width. Higher reaches fainter lines.',
        sections: [{ text: 'Too high, it also brings up the paper’s own grain. It is not there for black lines only, where a line that is not black is left out, nor for all the colours, where a faint line has a colour of its own.' }],
      },
      weight: {
        kicker: 'Outline',
        title: 'Line weight',
        lead: 'Where ink ends and paper begins. Lower gives thinner lines, higher bolder ones that close small gaps.',
        sections: [
          { text: '**Auto** chooses the weight that best tells ink from paper in this picture.' },
          { text: 'With all the colours it is the weight of the black lines, and it is there only when the picture has some.' },
        ],
      },
      specks: {
        kicker: 'Outline',
        title: 'Remove specks',
        lead: 'Drops dots, and fills holes, smaller than this area.',
        sections: [{ text: 'For dust, the grain of the paper and the noise of a compressed picture. If the dots over the i’s go, it is too high. Single ones are quicker to take out with the Remove tool.' }],
      },
      tolerance: {
        kicker: 'Curves',
        title: 'Curve fit',
        lead: 'How far a curve may stray from the outline. Higher gives fewer, smoother curves and a smaller file.',
        sections: [{ text: 'Tick **Points**, over the vector, to see how many points the curves have, and where.' }],
      },
      corners: {
        kicker: 'Curves',
        title: 'Sharp corners',
        lead: 'Off rounds every turn. Higher keeps more corners crisp, as lettering wants.',
      },
      size: {
        kicker: 'Output',
        title: 'The size of the file',
        lead: 'How wide the drawing is to be, in pixels, millimetres, centimetres or inches. Left empty it is as large as the picture. The height follows.',
        sections: [
          { text: 'It is the size of every file but the poster, and of the drawing when it is printed. An SVG, a PDF and a DXF are as sharp at any size; a PNG has as many pixels as it says, or 300 to the inch when the size is in millimetres, centimetres or inches.' },
          { heading: 'Trim the empty edges', text: 'The file ends where the drawing does, without the empty paper round it.' },
        ],
      },
      save: {
        kicker: 'Files',
        title: 'What it can be saved as',
        sections: [{
          choices: [
            ['SVG', 'The drawing as curves, for the web and for programs such as Inkscape, Illustrator, Affinity and Figma. In colour, each colour is a path of its own.'],
            ['PNG picture', 'Pixels, for where an SVG is not taken. Without a background it is transparent.'],
            ['PDF, one page', 'The curves on a page exactly as large as the drawing.'],
            ['DXF', 'The outlines for a cutter, an engraver or a CAD program, in millimetres, with a layer for each colour. A DXF of this kind has no curves: the outlines are in straight pieces that stray from them by 0.02 mm at most.'],
            ['Poster PDF', 'Printed large over many sheets of ordinary paper, with marks to cut and glue by.'],
            ['Print', 'The drawing by itself on one sheet, at its size where that is in millimetres, centimetres or inches and there is room, and otherwise as large as the paper takes.'],
          ],
        }],
      },
      views: () => ({
        kicker: 'View',
        title: 'The two panes',
        lead: touch ? 'Drag to move the picture, pinch to zoom. The two panes always show the same part of it.'
          : 'Drag to move the picture, scroll or pinch to zoom, double-click to fit it in. The two panes always show the same part of it.',
        sections: [
          { heading: 'On the left', choices: [
            ['Original', 'The picture as it was given.'],
            [is('ink', 'colour') ? 'As read' : 'Black & white', is('ink', 'colour') ? 'Each pixel in the colour it was taken to be, with your edits: what the shapes are drawn from.' : 'What the lines are drawn from: the picture after smoothing, with ink black and paper white, and with your edits.'],
            ['Vector only', 'The vector in all of the window.'],
          ] },
          { heading: 'In the vector', choices: [
            ['Original under it', 'The picture faintly behind, to compare with.'],
            ['Points', 'Where the curves’ points are.'],
          ] },
          ...(touch ? [] : [{ heading: 'Keys', list: ['`+` and `-` zoom, `0` fits the picture in, `1` shows it at its actual size.', 'The arrow keys move it.'] }]),
        ],
      }),
      tools: () => ({
        kicker: 'Editing',
        title: 'Editing the vector',
        lead: 'What you do here is kept as you change the settings, and Undo takes it back step by step.',
        sections: [
          { choices: [
            ['Move', `Drags the picture.${is('ink', 'colour') ? ' A click on a colour opens its swatch.' : ''}`],
            ['Remove', 'Takes out the part you click, or all the parts wholly inside a box you drag. In colour, what is round the part closes over it.'],
            ['Erase', 'Rubs out where you paint. In colour it leaves the paper’s colour.'],
            ['Draw', 'Adds what is missing. The pen starts as wide as the drawing’s own lines. In colour you choose which of the colours it draws in, and the black lines stay on top of the others.'],
          ] },
          touch ? { text: 'With two fingers you move and zoom the picture whatever the tool.' }
            : { heading: 'Keys', list: [
              '`M`, `R`, `E` and `D` choose the tool; `Esc` goes back to Move.',
              '`[` and `]` make the brush or the pen narrower and wider.',
              'With `Shift` held, a stroke is a straight line.',
              'With the space bar held, a drag moves the picture whatever the tool.',
              `\`${keys.undo}\` undoes, \`${keys.redo}\` does it again. \`${keys.save}\` saves the SVG, \`${keys.print}\` prints the drawing.`,
            ] },
        ],
      }),
    };
    return topics;
  }

  return { make };
})();
