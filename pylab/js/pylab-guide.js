/* ==========================================================================
   PYLAB.HTML: THE GUIDE, what Help says of the desktop, by subject

     PL.guide()   the subjects: { key, title, about, body }

   body is a list of blocks: a text is a paragraph; { h } a heading; { ul }
   a list of texts; { ex } an example { title, code, intro, after }, shown
   with Run, Open in the Editor and Copy as the examples of the functions'
   pages are; { keys } rows of the key table: [keys, what they do].
   In a text, `code` is code (a function's name in it links to its page) and
   [words](topic:key) a link to a subject. pylab-help.js draws them.
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;

  function guide() {
    const k = U.modName, mac = U.isMac;
    const shift = mac ? '⇧⌘' : 'Ctrl+Shift+';
    return [
      { key: 'first', title: 'First steps', about: 'A tour of ten minutes: a calculation, a plot, a script of your own', body: [
        'Everything here can be tried as you read: the triangle over an example runs it in the Command Window, the page beside it opens it in the Editor as a new script.',
        { h: '1. Calculate' },
        'Type a calculation in the Command Window after `>>` and press Enter. The answer is shown, and kept in a variable; without a name of your own for it, the variable is called ans.',
        { ex: { title: 'A name for the result', code: 'r = 2.5;\narea = pi * r^2', after: 'The first line ends with `;` and shows nothing. Both variables are now in the Workspace, at the right.' } },
        { h: '2. Work with many numbers at once' },
        'A row of numbers is made with brackets, or with a step between a first and a last number. What is done to it is done to every number in it: `.^`, `.*` and `./` work number by number, `*` multiplies matrices.',
        { ex: { title: 'Rows, columns and matrices', code: 'x = 0:0.5:3\ny = x.^2\nM = magic(4);\nM(2, :)\nsum(M)', after: '`M(2, :)` is the second row, all its columns. Places are counted from 1, and `end` is the last.' } },
        { h: '3. Draw' },
        { ex: { title: 'A plot with its labels', code: "t = linspace(0, 4*pi, 400);\nplot(t, sin(t), t, exp(-t/6) .* sin(t))\nlegend('steady', 'fading')\nxlabel('time (s)')\ntitle('Two waves')", after: 'The figure opens in a window. Drag in it to move about, scroll to come closer, and double-click to go back; the button beside its title saves it as a picture.' } },
        { h: '4. Write a script' },
        `Commands you want again go into a file. New Script (HOME) opens the Editor; type them there, save with \`${k}S\`, and run the file with F5, or by its name in the Command Window. A line beginning with \`%%\` starts a section, and \`${k}Enter\` runs only the section the cursor is in.`,
        { ex: { title: 'A script in two sections', code: "%% Throw two dice many times\nrng(1)\nsums = sum(randi(6, 2, 10000));\n\n%% Look at the sums\nhistogram(sums, 'BinMethod', 'integers')\nfprintf('Mean %.3f, a seven in %.1f %% of the throws\\n', mean(sums), 100*mean(sums == 7))" } },
        { h: '5. Make a function' },
        'A function takes values and gives values back, and its variables are its own. It is kept in a file with the same name, or at the end of the script that uses it.',
        { ex: { title: 'A function at the end of a script', code: "c = hypotenuse(3, 4)\n\nfunction h = hypotenuse(a, b)\n%HYPOTENUSE  The longest side of a right-angled triangle.\nh = sqrt(a.^2 + b.^2);\nend" } },
        { h: '6. Find what you need' },
        `Search, at the right of the toolstrip's tabs (\`${k}K\`), finds commands, files, functions and what this guide says. \`help name\` in the Command Window, or F1 on a name in the Editor, opens the page of a function, with examples. The Start page (HOME) lists the examples that come with the desktop.`,
        'On from here: [writing programs](topic:editor), [running and debugging](topic:running), [figures](topic:figures), [what the language has here](topic:language).',
      ] },

      { key: 'commands', title: 'The Command Window', about: 'Commands, their answers, and those given before', body: [
        { ul: [
          'Type a command at `>>` and press Enter. End it with `;` to run it without showing the result.',
          'An unfinished block (`for`, `if`, `function`…) or bracket takes another line; Shift+Enter starts a new line yourself.',
          'Up and Down recall earlier commands, those that begin with what you have typed. The Command History lists them all: Enter or a double-click runs one again.',
          'Tab completes names. While you type a call, the ways to call the function stand over it, the input you are at in bold; Escape sends them away.',
          'Ctrl+C stops a running program, and so does Stop in the status bar.',
          'What you select in the output runs with F9. `clc` empties the window; the variables stay.',
          '`format long` shows all the digits that a number has, `format short` a few. Preferences (HOME) sets it for good.',
        ] },
        'A command you give while a program runs waits its turn. What an error says and what to do about it: [when something goes wrong](topic:errors).',
      ] },

      { key: 'editor', title: 'Writing programs', about: 'The Editor: names completed, mistakes marked, finding your way', body: [
        { ul: [
          `New Script opens the Editor. Save with \`${k}S\`, run with F5.`,
          'Tab after the start of a name completes it: with the names in the file itself, the variables in the workspace, your files and the functions; a struct’s fields after its dot. Several that fit are listed at the cursor (Up, Down and Enter choose; typing on narrows the list).',
          'The bracket at the cursor and its partner are marked, and so are the word that opens a block and its `end`. Brackets and quotes come in pairs.',
          'F1 opens Help on the name at the cursor, in the Command Window too.',
        ] },
        { h: 'Mistakes marked as you write' },
        'The code checker reads the file while you write: a mistake is underlined in red; in amber what might be one, such as a name that nothing sets, a value never used, or code that is never reached. Rest the mouse on it, or press F8, to read why; where the checker knows what would put it right there is a button for it, and Alt+Enter does the same. The strip at the right edge has a mark for each.',
        { h: 'Finding your way' },
        { ul: [
          `Go To in the EDITOR tab lists the file’s sections and functions. \`${k}D\` (or a click with that key held) goes to where the name at the cursor is defined, in this file or another, and Go To has the way back.`,
          'The name at the cursor is marked wherever it is used, with ticks in the strip at the right edge: a variable within its own function, a function in the whole file. A field, a text or a comment that reads the same is something else, and is left alone.',
          'F2, or Rename… in the EDITOR tab, gives that name another one in all those places at once. It says so if the new name is taken there or cannot be a name, and one Undo takes it back. Other files that call a renamed function are not changed: Find Files shows them.',
          `Find (\`${k}F\`) looks for what you type as you type it and marks every match; Aa makes letter case count, ab takes whole words only. Find Files (\`${shift}F\`) looks for a text in all the programs of the current folder.`,
        ] },
        { h: 'What is not saved' },
        'What you type in the Editor and do not save is kept in this browser: after a reload, or a tab closed by mistake, the file opens with it, still marked as not saved. The browser asks before you leave only about text it could not keep. What a file was before you saved it is kept too: see [files](topic:files).',
      ] },

      { key: 'running', title: 'Running and debugging', about: 'Files, sections, breakpoints, where the time goes', body: [
        { ul: [
          `Run (F5) runs the file, Run Section (\`${k}Enter\`) the section under the cursor, F9 the selection.`,
          'Click in the Editor’s margin (or press F12) for a breakpoint. When a run stops there, the prompt reads `K>>`: look at and change the variables, then Step (F10), Step In (F11), Step Out (Shift+F11) or Continue (F5).',
          'The mouse on a name in the Editor shows what it is worth. Workspace of, in the EDITOR tab, goes to the function that called this one and its variables.',
          'A breakpoint can have a condition, and be turned off without being removed: right-click it. With Stop on Errors a program stops where an error is.',
          'Output Beside shows what a program writes and draws beside the lines that do it: see [output beside the code](topic:beside).',
          'Run and Time runs the file and shows where its time goes: its functions, and the lines of each.',
          'Publish runs a script section by section and writes it as a page to read, with its text, code, output and figures, which you can print, save as a PDF or download as one file.',
          'View Python shows the Python a file compiles to.',
        ] },
      ] },

      { key: 'beside', title: 'Output beside the code', about: 'What a program writes and draws, next to the lines that do it', body: [
        `Press Output Beside in the EDITOR tab, and every program in the Editor has a column at its right. Run the program from there (F5), or a section of it (\`${k}Enter\`): what a line writes stands next to the line, and a figure is a picture there, with no window of its own. The program and its results are read together, from the top down, and a section can be tried again and again with its result in the same place. The Command Window has the text as well.`,
        { ex: { title: 'Three sections to try it with', code: "%% Two measurements\nt = 0:0.1:5;\ny = 3 * exp(-0.8 * t) + 0.1 * randn(size(t));\nn = numel(t)\n\n%% A straight line through the logarithms\nuse = y > 0.3;\np = polyfit(t(use), log(y(use)), 1);\nrate = -p(1)\nstart = exp(p(2))\n\n%% The points and the curve\nplot(t, y, '.', t, start * exp(-rate * t))\nlegend('measured', 'fitted')", after: 'The button with a page opens it in the Editor. Turn Output Beside on, press F5, then change a number in the first section and run the sections one by one.' } },
        { ul: [
          'The numbers in the column are the lines’ own: press one to go to its line. Output that has no room next to its line comes further down, in the lines’ order; code and column are scrolled together.',
          'A long text is folded, and Show all opens it. Values that are asked for inside a loop stand together at the line in the loop.',
          'Press a figure’s picture to have the figure in a window, where it can be turned, zoomed and saved. Each section has the picture of what it drew, also when a later one draws more in the same figure. A figure with buttons or menus of its own opens in a window at once.',
          'When you have changed a line, its output is dimmed until it is run again. Run Section and F9 put new output in place of that of the lines they run, and leave the rest.',
          'An error stands at the line that met it, with Explain under it as in the Command Window.',
          'Drag the bar between the two to give the column more room or less. In a narrow window, and on a phone, it lies under the code.',
        ] },
      ] },

      { key: 'python', title: 'Python from here', about: 'Calling Python, modules of your own, packages', body: [
        'The programs here run on Python, and Python can be called from them. A function of a module is `py.module.function(…)`, one of Python’s own is `py.name(…)`, and `pyrun` runs lines of Python and takes variables back.',
        { ex: { title: 'A module of your own', code: 'writelines(["def twice(x):", "    return 2 * x"], "mymod.py")\ny = py.mymod.twice(21)', after: 'The file is in the current folder now: change it in the Editor and call it again.' } },
        { ul: [
          'A Python file in the current folder, or in a folder on the search path, is a module by its name. When it has changed, the next call has the new one. Python’s own modules are found first: a file called `random.py` is not.',
          'NumPy and SciPy are there. The other packages that come with the Python of this page, such as pandas, SymPy, scikit-learn and NetworkX, are fetched the first time something imports them.',
          'Numbers, arrays, text, cells and structs cross both ways. What has no counterpart stays a Python object: its methods are called with a dot, and `double`, `cell`, `struct` and `string` convert it.',
          'An error in Python code of your own is told with its file and line, as a link.',
        ] },
      ] },

      { key: 'errors', title: 'When something goes wrong', about: 'What an error says, what to do about it, and when Python itself stops', body: [
        'An error stops the program. The Command Window says in red what is wrong and where, and Explain under it says more: what the message means, what was found at that very line (how large the variables were, which index was too large, a name spelt nearly the same), what usually causes it and what to do.',
        { ex: { title: 'An error, and what is said of it', code: 'x = [3 1 4];\nx(5)', after: 'Press Explain under the message.' } },
        { ul: [
          'The file’s name and line in the message are links: they open the file there. The line is marked in the Editor until you change it or run again.',
          'In an error inside several functions the lines go from the innermost out, each with the call it was reached by.',
          'To go on after an error in your own program, put what may fail between `try` and `catch`; `error` makes an error of your own, with a text for whoever reads it.',
          'A program that does not end is stopped with Ctrl+C. When Python itself has broken down, by an array too large for the memory for instance, the desktop says so and offers to start it again: your files are kept, and the variables from before the last command are offered.',
        ] },
        'An array can hold up to 2 GB here, and all of them together about 4 GB, since the programs run inside the browser. A matrix that is mostly zeros takes far less room as a `sparse` one.',
      ] },

      { key: 'variables', title: 'Variables and data', about: 'The Workspace, a variable as a table, data from files', body: [
        { ul: [
          'Double-click a variable in the Workspace to see it as a table, of any size. Type in a cell to change it (past the last row or column the variable grows), select cells with the mouse or with Shift and the arrows, and copy them to a spreadsheet or paste from one, with either decimal sign.',
          `The bar over the cells puts rows and columns in and out, sorts, draws the selected cells and makes them a variable of their own; \`${k}Z\` takes a change back.`,
          'Select variables and pick a chart in the PLOTS tab. A right-click in the Workspace chooses its columns: Min, Max, Mean and others too.',
        ] },
        { h: 'Data from a file' },
        'Import Data (HOME) brings in a MAT-file, a spreadsheet or a text file. A spreadsheet or a text file is shown first as it would be read, with the command that reads it; what the file cannot say itself, such as its decimal sign, is chosen there. In a program, `load` reads MAT-files and `readtable` and `readmatrix` the others; `save`, `writetable` and `writematrix` write them.',
        { h: 'From one visit to the next' },
        'The variables are kept in this browser: they are back when the page is loaded again. After a restart of Python, and at your next visit, the Command Window offers those from before. Preferences (HOME) turns this off, and with it what is kept goes. Save Workspace writes them all to a MAT-file.',
      ] },

      { key: 'files', title: 'Files', about: 'Where they are kept, their earlier versions, deleted ones, a backup', body: [
        'Your files are in this browser, on this computer: no server has them, and another browser or another computer does not see them. The Current Folder lists them. In Chrome and Edge you can also work in a folder of your computer’s own; more of that below.',
        { ul: [
          'Drop files from your computer anywhere on the desktop: they are copied into the current folder, programs and text open in the Editor and MAT-files load into the workspace. Dropped on the Current Folder they are only copied (on a folder in it, into that folder). A folder dropped is copied with its files. Upload Files (HOME) does the same.',
          `Several files are chosen with Shift or ${mac ? '⌘' : 'Ctrl'} and a click; drag them onto a folder to move them there. A right-click on a file has the rest: rename, duplicate, download, delete.`,
          'Recent (HOME) and the Start page list the files opened last.',
        ] },
        { h: 'A folder on your computer' },
        'In Chrome and Edge, Open Folder… (HOME) opens a folder on your computer here. The browser asks which one, and whether this page may change files in it. It is then a folder as any other, under `/disk`: programs run in it, read its files and write new ones.',
        { ul: [
          'What you save in the Editor, or a program writes, is on your computer a moment later.',
          'What another program changes, adds or deletes there is here by itself, also in the Editor. A file with changes of yours that are not saved keeps them; you are told, and can compare the two.',
          'A file changed at both places at once has the later text, and the other is among its earlier versions. Earlier versions and deleted files are kept as for all your files, in this browser.',
          'When a program here deletes more than ten files at once, you are asked before they go from your computer.',
          'Files and folders whose name begins with a dot, and the folders node_modules and __pycache__, are left alone and not listed. A folder with more than 10,000 files is not opened: open one of those in it.',
        ] },
        'Places, the button before the path in the address bar, goes between the home folder and the folders that are open, opens more, and closes the one you are in: it stays on your computer as it is. At your next visit they are open again; when the browser wants to be asked first, a line in the Command Window has the button. Back Up All Files is of the files in this browser, not of these.',
        { h: 'What a file was before' },
        'Each time a program or a text file is changed, the text it had is kept: every one of the last hour, one for each hour of the last day, and one for each day of the last 60. Compare in the EDITOR tab, and a right-click on the file, open Earlier versions: each beside the text there is now, with the lines and words that differ marked, and a button that brings it back into the Editor. Two files, or a file and what is not saved of it, are compared in the same way; `visdiff` does it from a command.',
        { h: 'Deleted files' },
        'A deleted file is kept for 30 days: Files and Storage (HOME), or the menu of the Current Folder, lists them, and Restore puts one back where it was. Very large files are gone at once; the question before a deletion says so.',
        { h: 'A backup on your computer' },
        'Files and Storage says how much room the files take and whether the browser has promised to keep them. Back Up All Files saves them as one ZIP file; Restore from a Backup puts such a file’s contents back, asking about files that have another text by now. Clearing the browser’s data for this site deletes the files, their versions and the deleted ones, so a backup now and then is worth its minute.',
        'Safari does so by itself: it deletes all that a page has kept when you have not used the page for seven days on which you used Safari. On an iPhone or iPad most other browsers are Safari inside, and do the same. Make a backup before a longer break, or work in PyLAB [as an app](topic:offline), which is not cleared so.',
        { h: 'Several tabs' },
        'PyLAB can be open in several tabs: they share the files, and each has its own variables. A file saved in one shows its new text in the others, unless it has changes there that are not saved; then you are told, and can compare the two.',
        { h: 'Waiting for your files' },
        'When the status bar says so for long, the browser’s storage does not answer. In Safari, a page of this site that you have left can hold it: close the tab it was in, and open PyLAB in a new one. Or press Start without the files, in the Command Window: the desktop then starts with a new folder that has only the examples in it. Your files stay where they are, but what you save in the new folder lasts only until the tab closes.',
        'A file is in the storage a moment after it was saved, a large one a little later. When you close the tab before that, the browser asks whether you want to leave.',
      ] },

      { key: 'offline', title: 'Without a network, and as an app', about: 'What works when there is no network, and PyLAB in a window of its own', body: [
        'The programs run on your computer, so a network is needed only to fetch the page and Python. After a first visit both are kept in this browser, and PyLAB opens and runs without a network. When there is one, the page is always the newest: New version in the status bar says that a newer one has come while you had this one open.',
        { ul: [
          'The first visit fetches about 35 MB. When nothing more comes for 20 seconds, PyLAB asks again and goes on where it was. If Python cannot be fetched at all, PyLAB says so, and starts by itself as soon as it can.',
          'Files and Storage (HOME) says whether everything is kept. Keep All of Help Too there fetches the pages of all functions at once; otherwise each is kept when you have read it.',
          'Python packages beyond NumPy and SciPy, and what a program reads from the web, need a network the first time.',
        ] },
        { h: 'As an app' },
        { ul: [
          'Chrome and Edge can install PyLAB: Install as an App… in Files and Storage, or the button in the address bar. It gets a window and an icon of its own. The files are the same as in the browser.',
          'In Safari it is File › Add to Dock, on an iPhone or iPad Share › Add to Home Screen. An app made so has files of its own: take yours along with Back Up All Files and Restore a Backup in Files and Storage.',
        ] },
      ] },

      { key: 'desktop', title: 'The desktop', about: 'Search, windows, layout, a phone', body: [
        { ul: [
          `Search (\`${k}K\`), at the right of the toolstrip’s tabs, finds commands, files, functions, variables and what Help says by a few letters: \`rs\` finds Run Section.`,
          'Every window is a tab: drag a tab by its title onto another strip of tabs to stack it there, or onto the edge of a window to split that side off. The bars between the windows resize them. Layout (HOME) shows and hides the windows and brings back the default layout.',
          'The arrow at the right of the toolstrip’s tabs, or a double-click on a tab, folds the toolstrip away for more room; a press on a tab brings it down when it is needed. The button beside it takes away the site’s header and footer.',
          'The Start page is there when no file is open at the start; a box at its foot turns that off.',
          'On a touch screen, a finger held still brings up the menu that a right-click does, and two fingers on a figure zoom it. On a phone the windows stand one under another; with the phone on its side, a tap on HOME, PLOTS or EDITOR brings the toolstrip down over them. What a program writes when you press Run comes into view. With a real keyboard on a tablet, begin to type: it goes to the Command Window.',
        ] },
      ] },

      { key: 'figures', title: 'Figures', about: 'Moving about in them, changing them, saving them', body: [
        { ul: [
          'Figures open in windows of their own; the dock button in a figure’s title bar puts it in the desktop as a tab (and back), and Layout can dock every new figure.',
          'In a figure, drag to pan (or to turn a 3-D view), scroll to zoom, double-click to go back; the toolbar has zoom by box and data tips.',
          'The button beside the title saves the figure as a picture (PNG, JPEG) or as a drawing whose lines and text stay sharp at any size (SVG, PDF, EPS). `exportgraphics` and `print` do it from a program.',
        ] },
        { h: 'Changing a figure without commands' },
        'Press the arrow at the left of its toolbar: the property editor opens beside it. Click a part of the figure (a line, the axes, the title, a label, the legend, the colorbar, an annotation, a control), or pick it in the editor’s list of the figure’s objects, and change its properties in the fields: colours, line styles, markers, limits, scales, grids, fonts, text and the rest. A change applies when you press Enter or leave the field. Properties a program can set but the page does not draw are listed last, under Kept, not drawn. `inspect` and `plotedit` do the same from a program.',
        { h: 'Windows and apps of your own' },
        'Programs can make windows with controls, menus, toolbars, context menus and dialogs (`uicontrol`, `uimenu`, `msgbox` and the rest under User interfaces); their callbacks run when someone uses them. The example wavelab.m is one. Design App (HOME) lays out an app with the mouse and writes its class file.',
      ] },

      { key: 'keys', title: 'Keyboard shortcuts', about: 'Every key there is', body: [
        { keys: [
          ['Enter', 'run the command (or go on to another line in an open block)'], ['Shift+Enter', 'a new line in the Command Window'],
          ['Up / Down', 'earlier commands'], ['Tab', 'complete a name (in the Editor: after the start of a name; Ctrl+Space anywhere)'], ['F1', 'Help on the name at the cursor, or on the function whose inputs are being typed'],
          ['Ctrl+C', 'stop the running program'], ['Escape', 'clear the command line'], ['Ctrl+Shift+Space', 'how the function at the cursor is called'],
          [`${k}K`, 'Search: commands, files, functions, Help'], [`${k}O`, 'open a file'], [`${k}S`, 'save'], [`${shift}S`, 'save under another name'], [`${k}P`, 'print the window in use'],
          ['F5', 'run the file (Continue when stopped)'], [`${k}Enter`, 'run the section'], [`${k}Shift+Enter`, 'run the section and go to the next'], ['F9', 'run the selection (in the Command Window’s output too)'],
          [`${k}N`, 'a new script (a browser keeps this key for itself in a tab; PyLAB installed as an app gets it)'],
          ['F12', 'breakpoint on or off'], ['F10 / F11 / Shift+F11', 'step, step in, step out'], ['Shift+F5', 'stop debugging'], [`${k}/`, 'comment lines out or in'],
          [`${k}I`, 'indent the selection by its blocks'], [`${k}F`, 'find and replace'], ['F3 / Shift+F3', 'the next match of what is looked for, the one before'], [`${k}G`, 'go to a line'],
          [`${k}D`, 'go to where the name at the cursor is defined'], ['F8 / Shift+F8', 'the next message of the code checker, the one before'], ['Alt+Enter', 'put right what the message at the cursor is about'],
          [`${shift}F`, 'find a text in the files of the folder'], ['F2', 'in the Editor: give the name at the cursor another one wherever it is used; in the Variables view: change the cell; in the Current Folder: rename'],
          [`${k}0`, 'the Command Window'], [`${k}Shift+0`, 'the Editor'], ['F6 / Shift+F6', 'the next window, the one before'], ['Escape, then Tab', 'out of the Editor'],
        ] },
      ] },

      { key: 'reader', title: 'With the keyboard alone, and with a screen reader', about: 'From window to window, and what is read aloud', body: [
        { ul: [
          `F6 goes from window to window, and Shift+F6 back: the toolstrip, each group of tabs, and the figures; first to what has just opened, such as a figure or a page of Help. \`${k}0\` goes to the Command Window from anywhere, and \`${k}Shift+0\` to the Editor. In a row of tabs Left and Right go through the tabs, and Delete closes one.`,
          `Search (\`${k}K\`) reaches every command without the toolstrip: type a few letters, choose with Up and Down, and press Enter. What it opens has the keyboard then, a page of Help at its heading; Escape gives the keyboard back to where it was.`,
          `In the Workspace, the Current Folder and the Command History, Up, Down, Home and End choose, and Enter opens or runs. The context menu key, or Shift+F10, has the rest${mac ? ' (on a Mac Control+Return, or VoiceOver’s own menu command)' : ''}. \`${mac ? '⌥↑' : 'Alt+Up'}\` goes out of a folder.`,
          'In the Editor Tab indents: press Escape first, and Tab goes on in the page. The same goes for a line begun in the Command Window, where Tab completes a name.',
          'When a command has ended, a screen reader is told what it wrote, what it drew, and that the prompt is back. A figure is told in words: its axes, and of each line where it begins and ends, its lowest and its highest; F6 goes to its window, where all of it is read, and Shift+Tab from there to its tools and menus. In the Editor the message, the breakpoint or the pause at a line is said as the cursor comes to it.',
          'An error has the link Explain after it, the last thing before the prompt: Enter there opens what the error means, the variables of its line and what to do, and Escape shuts it.',
        ] },
      ] },

      { key: 'language', title: 'The language here', about: 'What the language has here, and what it has not', body: [
        { ul: [
          'Scripts, functions with local and nested functions, anonymous functions and handles, cell arrays, structs and struct arrays, string arrays, integer and single types, logical indexing, `end` in indices, implicit expansion, comma-separated lists, varargin and varargout, global and persistent variables, try/catch with error identifiers, arguments blocks (sizes, classes, validators and name-value arguments), classes of your own (classdef files: handle and value classes, events, enumerations), packages (+folders) and import, `containers.Map` and `dictionary`.',
          'Not here: Simulink, live scripts (.mlx), Java, MEX files, and the toolboxes beyond the functions listed on the first page of Help.',
          'Numbers are IEEE doubles, as NumPy and SciPy compute them; random numbers come from a Mersenne Twister, and `rand` with the default seed gives the usual first numbers.',
          'MAT-files of versions 4 to 7 load and save; version 7.3 files load.',
        ] },
        { h: 'What is computed' },
        { ul: [
          'Signal processing: filter design (Butterworth, Chebyshev, elliptic, window and least-squares FIR, designfilt), zero-phase and other filtering, frequency responses, windows, correlation, resampling, peaks and envelopes, and spectra (periodogram, Welch, spectrogram, coherence), computed with SciPy.',
          'Regression and curve fitting: linear, robust, generalized linear and nonlinear models (fitlm, fitglm, fitnlm and regress, glmfit, nlinfit), curve fits of library models, expressions, interpolants and smoothing splines (fit), and smoothing, local extrema, abrupt changes and trends of data, computed with NumPy and SciPy.',
          'Statistics: probability distributions (their functions, fits and distribution objects), descriptive statistics, hypothesis tests and statistical plots, computed with SciPy.',
          'Images: resizing, rotating and filtering, edges, contrast and thresholds, morphology and connected components. Files: HDF5 (h5read and the rest, through h5py), structs in XML and JSON, spreadsheets, and AVI videos written and read (VideoWriter, VideoReader).',
          'The profiler (`profile on`, `profile viewer`), the diary, breakpoints from commands (dbstop, also if error), dbstack, the code checker (checkcode) and publish.',
        ] },
        'Every function is listed by subject on the first page of Help; each says how PyLAB computes it.',
      ] },
    ];
  }

  PL.guide = guide;
})(window);
