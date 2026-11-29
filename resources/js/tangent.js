/* ==========================================================================
   TANGENT - THE PAGE

   tangent-game.js plays the game; this file seats the players, takes their
   taps, draws the arena and runs the rounds and the menus.

   One button each:
     a touch screen   each player taps the edge of the screen where they
                      sit, and that spot is their button (a "seat"); a
                      touch during play counts for the nearest seat;
     a keyboard       each player presses a key of their own;
     a mouse          each button is a player (left, middle, right, and
                      the side buttons);
     a gamepad        each button is a player; Start starts and pauses.

   The settings can give each player two buttons, left and right: a seat
   is then a pill of two halves, and a player at a keyboard, a mouse or a
   gamepad presses one button to join and a second for the right. Every
   button goes to the game down and up, for the settings' hold to turn.

   An iPad lying on a table turns its picture when it is bumped or picked
   up. So the arena and the seats are laid out on the screen as the device
   is built (its natural orientation), and drawn turned by the browser's
   own turn: whatever the browser does, the seats stay under the fingers.
   Only text turns to read upright.

   For the tests, TG.inspect() tells what is on the screen and TG.test
   holds a few levers.
   ========================================================================== */

const TG = (() => {
  'use strict';

  const G = TG_GAME;
  const S = TG_SOUND;
  const root = document.documentElement;
  const byId = (id) => document.getElementById(id);
  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

  /* ── Words ───────────────────────────────────────────────────────────── */

  const WORDS = {
    en: {
      leadTouch: 'Tap the edge of the screen where you sit: that spot is your button.',
      leadKeys: 'Press any key, or click any mouse button: that key or button is yours.',
      noPlayers: 'No players yet.',
      addBot: 'Computer',
      addBotLabel: 'Add a computer player',
      start: 'Start',
      enterStarts: 'or press Enter',
      firstTo: 'First to',
      needTwo: 'Two players at least, or add the computer.',
      full: 'Eight players is the most.',
      noRoom: 'No room there: tap a little further along the edge.',
      remove: 'Remove {name}',
      levelLabel: '{name}, the computer, plays {level}: tap to change',
      easy: 'easy', normal: 'normal', hard: 'hard',
      key: 'key {k}', touch: 'touch', bot: 'computer', pad: 'gamepad {n}, {b}',
      mouse0: 'left mouse button', mouse1: 'middle mouse button', mouse2: 'right mouse button',
      mouse3: 'back mouse button', mouse4: 'forward mouse button', mouseN: 'mouse button {n}',
      space: 'space', left: 'left', right: 'right',
      click0: 'left click', click1: 'middle click', click2: 'right click', click3: 'back button', click4: 'forward button',
      round: 'Round {n}',
      go: 'Go!',
      roundWin: '{name} takes the round',
      roundDraw: 'No one left: no point',
      matchWin: '{name} wins!',
      again: 'Play again',
      players: 'Players',
      paused: 'Paused',
      resume: 'Play on',
      endMatch: 'End the match',
      soundOn: 'Sound: on', soundOff: 'Sound: off',
      closing: 'The walls are closing in',
      pause: 'Pause',
      ffWhy: 'Only computer players left', ffGo: 'Fast forward', ffStop: 'Normal speed',
      help: 'How to play',
      settings: 'Settings',
      sound: 'Sound',
      language: 'Language',
      fullscreen: 'Full screen',
      leaveFullscreen: 'Leave full screen',
      done: 'Done',
      close: 'Close',
      arena: 'The arena: each player’s ship circles and throws spheres of its colour',
      pointsOne: '1 point', pointsMany: '{n} points',
      say_join: '{name} joined ({how})',
      say_leave: '{name} left',
      modeLabel: 'Game', modeShips: 'Last ship', modeBall: 'Football',
      balls: 'Balls',
      team0: 'Red', team1: 'Blue', teamName0: 'Red team', teamName1: 'Blue team',
      teamLabel: '{how}, on the {team}: tap to change team',
      needTeams: 'Each team needs a player: tap a player\u2019s team to move them.',
      goalFor: '{team} scores!',
      teamWins: '{team} wins!',
      goalsOne: '1 goal', goalsMany: '{n} goals',
      say_team: '{how} now plays for the {team}',
      pickGame: 'Choose a game',
      mode_ships: 'Last ship', mode_ball: 'Football', mode_paint: 'Paint', mode_tag: 'Tag', mode_collect: 'Collect',
      mode_king: 'King of the circle', mode_coop: 'Together', mode_trails: 'Light trails', mode_race: 'Race',
      desc_ships: 'Spray spheres and dodge: the last ship left takes the round.',
      desc_ball: 'Two teams bounce balls into each other\u2019s goal.',
      desc_paint: 'Paint the floor in your colour: the most when the time is up wins.',
      desc_tag: 'Pass \u201cit\u201d on at a touch: whoever holds it when the fuse burns out is out.',
      desc_collect: 'Fly through the stars: the first to ten takes the round.',
      desc_king: 'Stay in the circle as it moves: alone your time runs at full speed.',
      desc_coop: 'Everyone together against the cannon: how long can you last?',
      desc_trails: 'Every trail destroys, your own too, so no one can circle for ever. The last ship left takes the round.',
      desc_race: 'Three laps through the checkpoints, round the island.',
      teamsLabel: 'Teams', off: 'Off', on: 'On',
      needOne: 'One player at least.',
      teamRound: '{team} takes the round',
      drawTie: 'A draw: no point',
      coopOver: 'You lasted {time}', coopOver1: 'You lasted {time}',
      coopBest: 'Best so far: {time}', coopNewBest: 'A new best!',
      spare: 'A spare ship! {n} left', spareLast: 'The last spare ship!',
      // the buttons: the settings, the waiting room
      setButtons: 'Buttons per player', buttons1: 'One: every ship turns the same way', buttons2: 'Two: one turns left, the other right',
      setSpin: 'With one button, the ships turn', spinCw: 'Clockwise', spinCcw: 'Anticlockwise',
      setPress: 'Pressing', pressTap: 'Tap to turn, tap again to fly straight on', pressHold: 'Hold to turn, let go to fly straight on',
      leadTouch2: 'Tap the edge of the screen where you sit: that spot is your two buttons, the left half turning left and the right half right.',
      leadKeys2: 'Press a key, or click a mouse button, for turning left, then another for turning right: they are yours.',
      ctl1tap: 'One button each: tap to circle {way}, tap again to fly straight on.',
      ctl1hold: 'One button each: hold to circle {way}, let go to fly straight on.',
      ctl2tap: 'Two buttons each: tap one to turn that way, the same one again to fly straight on.',
      ctl2hold: 'Two buttons each: hold one to turn that way, let go to fly straight on.',
      ctlLabel: '{text} Change it in the settings.',
      wayCw: 'clockwise', wayCcw: 'anticlockwise',
      pair: 'left: {a}; right: {b}', pairWait: 'left: {a}; right: press one',
      sayPair: '{name} turns right with {how}',
      needPair: '{name}: press a key or button for turning right.',
    },
    sv: {
      leadTouch: 'Tryck vid skärmkanten där du sitter: där blir din knapp.',
      leadKeys: 'Tryck på valfri tangent, eller klicka med valfri musknapp: den tangenten eller knappen blir din.',
      noPlayers: 'Inga spelare än.',
      addBot: 'Datorn',
      addBotLabel: 'Lägg till en datorspelare',
      start: 'Starta',
      enterStarts: 'eller tryck Enter',
      firstTo: 'Först till',
      needTwo: 'Minst två spelare, eller lägg till datorn.',
      full: 'Högst åtta spelare.',
      noRoom: 'Ingen plats där: tryck lite längre bort längs kanten.',
      remove: 'Ta bort {name}',
      levelLabel: '{name}, datorn, spelar {level}: tryck för att ändra',
      easy: 'lätt', normal: 'lagom', hard: 'svårt',
      key: 'tangent {k}', touch: 'pekskärm', bot: 'datorn', pad: 'handkontroll {n}, {b}',
      mouse0: 'vänster musknapp', mouse1: 'mittre musknappen', mouse2: 'höger musknapp',
      mouse3: 'musens bakåtknapp', mouse4: 'musens framåtknapp', mouseN: 'musknapp {n}',
      space: 'mellanslag', left: 'vänster', right: 'höger',
      click0: 'vänsterklick', click1: 'mittenklick', click2: 'högerklick', click3: 'bakåtknapp', click4: 'framåtknapp',
      round: 'Omgång {n}',
      go: 'Kör!',
      roundWin: '{name} tar omgången',
      roundDraw: 'Ingen kvar: ingen poäng',
      matchWin: '{name} vinner!',
      again: 'Spela igen',
      players: 'Spelarna',
      paused: 'Paus',
      resume: 'Spela vidare',
      endMatch: 'Avsluta matchen',
      soundOn: 'Ljud: på', soundOff: 'Ljud: av',
      closing: 'Väggarna kryper närmare',
      pause: 'Paus',
      ffWhy: 'Bara datorspelare kvar', ffGo: 'Spola fram', ffStop: 'Vanlig fart',
      help: 'Så spelar man',
      settings: 'Inställningar',
      sound: 'Ljud',
      language: 'Språk',
      fullscreen: 'Helskärm',
      leaveFullscreen: 'Lämna helskärm',
      done: 'Klar',
      close: 'Stäng',
      arena: 'Arenan: varje spelares skepp cirklar och kastar klot i sin färg',
      pointsOne: '1 poäng', pointsMany: '{n} poäng',
      say_join: '{name} är med ({how})',
      say_leave: '{name} gick',
      modeLabel: 'Spel', modeShips: 'Sista skeppet', modeBall: 'Fotboll',
      balls: 'Bollar',
      team0: 'Röd', team1: 'Blå', teamName0: 'Röda laget', teamName1: 'Blå laget',
      teamLabel: '{how}, i {team}: tryck för att byta lag',
      needTeams: 'Båda lagen behöver en spelare: tryck på en spelares lag för att flytta hen.',
      goalFor: '{team} gör mål!',
      teamWins: '{team} vinner!',
      goalsOne: '1 mål', goalsMany: '{n} mål',
      say_team: '{how} spelar nu i {team}',
      pickGame: 'Välj spel',
      mode_ships: 'Sista skeppet', mode_ball: 'Fotboll', mode_paint: 'Måla', mode_tag: 'Kull', mode_collect: 'Samla',
      mode_king: 'Kung i ringen', mode_coop: 'Tillsammans', mode_trails: 'Ljusspår', mode_race: 'Race',
      desc_ships: 'Spruta klot och väj: det sista skeppet kvar tar omgången.',
      desc_ball: 'Två lag studsar bollar in i varandras mål.',
      desc_paint: 'Måla golvet i din färg: mest när tiden är ute vinner.',
      desc_tag: 'Ge bort den med en knuff: den som har den när stubinen brunnit ut åker ut.',
      desc_collect: 'Flyg genom stjärnorna: först till tio tar omgången.',
      desc_king: 'Stanna i ringen när den flyttar sig: ensam går din tid fortast.',
      desc_coop: 'Alla tillsammans mot kanonen: hur länge håller ni?',
      desc_trails: 'Alla spår förstör, ditt eget också, så ingen kan cirkla för evigt. Det sista skeppet kvar tar omgången.',
      desc_race: 'Tre varv genom kontrollerna, runt ön.',
      teamsLabel: 'Lag', off: 'Av', on: 'På',
      needOne: 'Minst en spelare.',
      teamRound: '{team} tar omgången',
      drawTie: 'Oavgjort: ingen poäng',
      coopOver: 'Ni höll i {time}', coopOver1: 'Du höll i {time}',
      coopBest: 'Bästa hittills: {time}', coopNewBest: 'Nytt rekord!',
      spare: 'Ett reservskepp! {n} kvar', spareLast: 'Sista reservskeppet!',
      setButtons: 'Knappar per spelare', buttons1: 'En: alla skepp svänger åt samma håll', buttons2: 'Två: en svänger vänster, den andra höger',
      setSpin: 'Med en knapp svänger skeppen', spinCw: 'Medurs', spinCcw: 'Moturs',
      setPress: 'Tryck', pressTap: 'Tryck för att svänga, tryck igen för att flyga rakt fram', pressHold: 'Håll inne för att svänga, släpp för att flyga rakt fram',
      leadTouch2: 'Tryck vid skärmkanten där du sitter: där blir dina två knappar, den vänstra halvan svänger vänster och den högra höger.',
      leadKeys2: 'Tryck på en tangent, eller klicka med en musknapp, för att svänga vänster, sedan på en till för att svänga höger: de blir dina.',
      ctl1tap: 'En knapp var: tryck för att cirkla {way}, tryck igen för att flyga rakt fram.',
      ctl1hold: 'En knapp var: håll inne för att cirkla {way}, släpp för att flyga rakt fram.',
      ctl2tap: 'Två knappar var: tryck på en för att svänga åt det hållet, samma igen för att flyga rakt fram.',
      ctl2hold: 'Två knappar var: håll inne en för att svänga åt det hållet, släpp för att flyga rakt fram.',
      ctlLabel: '{text} Ändra i inställningarna.',
      wayCw: 'medurs', wayCcw: 'moturs',
      pair: 'vänster: {a}; höger: {b}', pairWait: 'vänster: {a}; höger: tryck på en',
      sayPair: '{name} svänger höger med {how}',
      needPair: '{name}: tryck på en tangent eller knapp för att svänga höger.',
    },
  };

  /* How to play, in both languages: headings and points; **x** is bold. */
  const HELP = {
    en: [
      ['Playing', [
        'Every player has **one button**, or two if chosen in the settings.',
        'Your ship **circles**. **Tap**: it leaves its circle along the tangent and flies straight on. **Tap again**: it starts a new circle, turning the same way (clockwise, or anticlockwise if chosen in the settings).',
        '**Two buttons** each: one turns your ship left (anticlockwise), the other right (clockwise). Tap one: a circle that way. The same one again: straight on. The other one: a circle the other way, through the same point.',
        '**Hold to turn**, in the settings: your ship circles while your button is held and flies straight on when you let go. When a round starts every ship does as its button says, and a ship knocked off its circle while the button is held circles again a moment later.',
        'Ships bounce off the walls; a ship that hits a wall or another ship is knocked off its circle.',
        'Each round\u2019s winner gets a point, and the first to the points chosen wins the match.',
      ]],
      ['The games', [
        '**Last ship**: while it circles, your ship throws spheres of your colour. A sphere of another colour destroys your ship, and two colours destroy each other, so your spray is also your shield. After a while the walls close in.',
        '**Football**: two teams and one to three balls. A ship that meets a ball sends it off; bounce the balls into the other team\u2019s goal. Each goal has the colour of the team that defends it.',
        '**Paint**: ships paint the floor under them, and the blobs they throw paint where they land. After 40 seconds the most of the floor takes the round.',
        '**Tag**: \u201cit\u201d is passed on at a touch, never straight back, and flies a little faster. Whoever holds it when the fuse burns out is out; the last one left takes the round.',
        '**Collect**: fly through the stars. The first to 10 takes the round (a team needs 15).',
        '**King of the circle**: be in the circle, which moves now and then. Alone your time runs at full speed, with others there at half speed; 15 seconds take the round. Spheres knock others away but hurt no one.',
        '**Together**: everyone on one side against the cannon in the middle and bursts from the walls, and your spheres destroy theirs. A ship that is hit comes back while anyone still flies; when the last one is hit, a spare ship brings everyone back, twice. How long you last is the score. One player can play alone.',
        '**Light trails**: every ship leaves a trail, and a trail destroys any ship that touches it, your own too once it is a second old: go round your circle and you meet it before the turn is done, so keep moving. Trails fade after five seconds, the walls close in, and the last ship left takes the round.',
        '**Race**: fly through the checkpoints in turn, round the island. The first to three laps takes the round.',
        'Paint, Collect and King of the circle can be played in two teams: choose **Teams** by the players.',
      ]],
      ['Buttons', [
        '**Touch screen** (iPad, iPhone): lay it flat between you. Each player taps the edge where they sit, and that spot becomes their button. During play, a tap counts for the nearest button. With two buttons each, a seat has two halves: the left half turns left, the right half right.',
        '**Keyboard**: each player presses a key of their own (with two buttons each, first the key for left, then the one for right). Many keyboards cannot tell many keys at once: pick keys far apart.',
        '**Mouse**: the left, middle and right buttons can be three players, or with two buttons each the left and right buttons one player.',
        '**Gamepads**: every button can be a player; Start starts and pauses.',
        '**Computer players** make up the numbers: tap a computer’s level in the list to change how well it plays.',
        '**Esc**, or the pause button, pauses.',
      ]],
      ['Good to know', [
        'On an iPad with many hands on it, the four- and five-finger gestures can pull the game away: they can be turned off in the iPad’s settings, under multitasking and gestures.',
        'No sound on an iPhone or iPad? The silent switch mutes the game too.',
        'When only computer players are left in a round, **Fast forward** in the middle of the screen plays the rest of it quicker.',
        'Nothing is sent anywhere: the game runs on this device only.',
      ]],
    ],
    sv: [
      ['Så spelar man', [
        'Varje spelare har **en knapp**, eller två om det valts i inställningarna.',
        'Ditt skepp **cirklar**. **Tryck**: det lämnar cirkeln längs tangenten och flyger rakt fram. **Tryck igen**: det börjar en ny cirkel och svänger åt samma håll (medurs, eller moturs om det valts i inställningarna).',
        '**Två knappar** var: en svänger ditt skepp vänster (moturs), den andra höger (medurs). Tryck på en: en cirkel åt det hållet. Samma igen: rakt fram. Den andra: en cirkel åt andra hållet, genom samma punkt.',
        '**Håll inne för att svänga**, i inställningarna: ditt skepp cirklar medan knappen hålls inne och flyger rakt fram när du släpper. När en omgång börjar gör varje skepp som knappen säger, och ett skepp som knuffats ur sin cirkel medan knappen hålls inne cirklar igen en stund senare.',
        'Skepp studsar mot väggarna, och ett skepp som träffar en vägg eller ett annat skepp åker ur sin cirkel.',
        'Den som vinner en omgång får en poäng, och den som först når poängen som valts vinner matchen.',
      ]],
      ['Spelen', [
        '**Sista skeppet**: medan det cirklar kastar ditt skepp klot i din färg. Ett klot i en annan färg förstör ditt skepp, och två färger förstör varandra, så dina klot är också din sköld. Efter en stund kryper väggarna närmare.',
        '**Fotboll**: två lag och en till tre bollar. Ett skepp som träffar en boll skickar iväg den; studsa bollarna in i det andra lagets mål. Varje mål har färgen på laget som försvarar det.',
        '**Måla**: skeppen målar golvet under sig, och klickarna de kastar målar där de landar. Efter 40 sekunder tar den som målat mest omgången.',
        '**Kull**: den går vidare vid en beröring, aldrig direkt tillbaka, och den som har den flyger lite fortare. Den som har den när stubinen brunnit ut åker ut; den sista kvar tar omgången.',
        '**Samla**: flyg genom stjärnorna. Först till 10 tar omgången (ett lag behöver 15).',
        '**Kung i ringen**: var i ringen, som flyttar sig då och då. Ensam går din tid för fullt, med andra där i halv fart; 15 sekunder tar omgången. Klot knuffar bort andra men skadar ingen.',
        '**Tillsammans**: alla på samma sida mot kanonen i mitten och skurar från väggarna, och era klot förstör deras. Ett skepp som träffas kommer tillbaka så länge någon flyger; när det sista träffas tar ett reservskepp tillbaka alla, två gånger. Hur länge ni håller är poängen. En spelare kan spela ensam.',
        '**Ljusspår**: varje skepp lämnar ett spår, och ett spår förstör varje skepp som rör det, ditt eget också när det är en sekund gammalt: åker du runt din cirkel möter du det innan varvet är klart, så håll dig i rörelse. Spåren bleknar efter fem sekunder, väggarna kryper närmare, och det sista skeppet kvar tar omgången.',
        '**Race**: flyg genom kontrollerna i tur och ordning, runt ön. Först till tre varv tar omgången.',
        'Måla, Samla och Kung i ringen kan spelas i två lag: välj **Lag** vid spelarna.',
      ]],
      ['Knapparna', [
        '**Pekskärm** (iPad, iPhone): lägg den platt mellan er. Varje spelare trycker vid kanten där hen sitter, och där blir hens knapp. Under spelet räknas ett tryck till närmaste knapp. Med två knappar var har en plats två halvor: den vänstra halvan svänger vänster, den högra höger.',
        '**Tangentbord**: varje spelare trycker på en egen tangent (med två knappar var först tangenten för vänster, sedan den för höger). Många tangentbord klarar inte många tangenter samtidigt: välj tangenter långt ifrån varandra.',
        '**Mus**: vänster, mittre och höger musknapp kan vara tre spelare, eller med två knappar var vänster och höger musknapp en spelare.',
        '**Handkontroller**: varje knapp kan vara en spelare; Start startar och pausar.',
        '**Datorspelare** fyller ut: tryck på datorns nivå i listan för att ändra hur bra den spelar.',
        '**Esc**, eller pausknappen, pausar.',
      ]],
      ['Bra att veta', [
        'På en iPad med många händer på kan gesterna med fyra och fem fingrar dra iväg spelet: de går att stänga av i iPadens inställningar, under multitasking och gester.',
        'Inget ljud på iPhone eller iPad? Ljudlös-knappen tystar spelet också.',
        'När bara datorspelare är kvar i en omgång spelar **Spola fram** mitt på skärmen resten av den fortare.',
        'Inget skickas någonstans: spelet körs bara på den här enheten.',
      ]],
    ],
  };

  let lang = 'en';
  function t(key, vars) {
    let s = WORDS[lang][key];
    if (s == null) s = WORDS.en[key];
    if (s == null) s = key;
    return vars ? s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? vars[k] : '')) : s;
  }

  /* ── Colours and shapes ──────────────────────────────────────────────── */

  // Each colour has a shape of its own, so no one needs to tell colours apart.
  const COLOURS = [
    { en: 'Red', sv: 'Röd', light: '#d4412c', dark: '#ff6b57', shape: 'circle' },
    { en: 'Blue', sv: 'Blå', light: '#2c6bd3', dark: '#5f9fff', shape: 'square' },
    { en: 'Yellow', sv: 'Gul', light: '#a98000', dark: '#f4c62f', shape: 'triangle' },
    { en: 'Green', sv: 'Grön', light: '#1f8f45', dark: '#4fcf7a', shape: 'diamond' },
    { en: 'Purple', sv: 'Lila', light: '#8549d4', dark: '#b88cff', shape: 'star' },
    { en: 'Teal', sv: 'Turkos', light: '#0b8d88', dark: '#36cfc7', shape: 'hexagon' },
    { en: 'Pink', sv: 'Rosa', light: '#c93a86', dark: '#ff7cbc', shape: 'plus' },
    { en: 'Grey', sv: 'Grå', light: '#4b5563', dark: '#dce2e9', shape: 'cross' },
  ];

  function poly(n, r, a0) {
    const out = [];
    for (let k = 0; k < n; k++) { const a = a0 + (2 * Math.PI * k) / n; out.push([r * Math.cos(a), r * Math.sin(a)]); }
    return out;
  }
  function star(n, R, r) {
    const out = [];
    for (let k = 0; k < 2 * n; k++) { const a = (Math.PI * k) / n; const q = k % 2 ? r : R; out.push([q * Math.cos(a), q * Math.sin(a)]); }
    return out;
  }
  function plus(w, L) {
    return [[L, -w], [L, w], [w, w], [w, L], [-w, L], [-w, w], [-L, w], [-L, -w], [-w, -w], [-w, -L], [w, -L], [w, -w]];
  }
  const turn = (pts, a) => pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);

  // outlines for a radius of 1, pointing along +x (the way the ship goes)
  const SHAPES = {
    circle: null,
    square: [[0.88, 0.88], [-0.88, 0.88], [-0.88, -0.88], [0.88, -0.88]],
    triangle: [[1.25, 0], [-0.8, 0.95], [-0.8, -0.95]],
    diamond: [[1.3, 0], [0, 0.85], [-1.1, 0], [0, -0.85]],
    star: star(5, 1.25, 0.55),
    hexagon: poly(6, 1.08, 0),
    plus: plus(0.38, 1.12),
    cross: turn(plus(0.36, 1.18), Math.PI / 4),
  };

  function shapePath(c, shape, r) {
    c.beginPath();
    const pts = SHAPES[shape];
    if (!pts) { c.arc(0, 0, r, 0, Math.PI * 2); return; }
    c.moveTo(pts[0][0] * r, pts[0][1] * r);
    for (let k = 1; k < pts.length; k++) c.lineTo(pts[k][0] * r, pts[k][1] * r);
    c.closePath();
  }

  function shapeSvg(shape, colour) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '-1.4 -1.4 2.8 2.8');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'tg-shape');
    const pts = SHAPES[shape];
    let el;
    if (!pts) { el = document.createElementNS(NS, 'circle'); el.setAttribute('r', '1'); }
    else {
      el = document.createElementNS(NS, 'path');
      // pointing up, as a sign rather than a ship
      el.setAttribute('d', 'M' + turn(pts, -Math.PI / 2).map(([x, y]) => x.toFixed(3) + ' ' + y.toFixed(3)).join('L') + 'Z');
    }
    el.setAttribute('fill', colour);
    svg.appendChild(el);
    return svg;
  }

  /* ── What is kept ────────────────────────────────────────────────────── */

  const STORE = 'tangent.v1';
  const TARGETS = [3, 5, 7, 10];
  // spin: the way one button turns the ships (1 clockwise, -1 anticlockwise);
  // buttons: 1 or 2 a player; hold: a button held turns, let go flies straight
  const settings = { lang: '', sound: true, target: 5, mode: 'ships', balls: 1, teams: false, spin: 1, buttons: 1, hold: false, best: {} };

  function loadSettings() {
    try {
      const o = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (o && typeof o === 'object') {
        if (o.lang === 'en' || o.lang === 'sv') settings.lang = o.lang;
        if (typeof o.sound === 'boolean') settings.sound = o.sound;
        if (TARGETS.includes(o.target)) settings.target = o.target;
        if (G.MODES.includes(o.mode)) settings.mode = o.mode;
        if ([1, 2, 3].includes(o.balls)) settings.balls = o.balls;
        if (typeof o.teams === 'boolean') settings.teams = o.teams;
        if (o.spin === 1 || o.spin === -1) settings.spin = o.spin;
        if (o.buttons === 1 || o.buttons === 2) settings.buttons = o.buttons;
        if (typeof o.hold === 'boolean') settings.hold = o.hold;
        // together's best times, by how many played
        if (o.best && typeof o.best === 'object') {
          for (const k of Object.keys(o.best)) {
            const v = o.best[k];
            if (/^[1-8]$/.test(k) && typeof v === 'number' && v > 0 && v < 36000) settings.best[k] = v;
          }
        }
      }
    } catch (e) { /* storage unavailable or rubbish: the defaults */ }
  }
  function saveSettings() {
    try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch (e) { /* for this visit only */ }
  }

  /* ── The screen, as the device is built ──────────────────────────────── */

  // lw, lh: the stage as laid out (CSS px); angle: how far the browser has
  // turned its picture from the device's natural orientation; pw, ph: the
  // stage in the device's natural orientation; rb: a seat's radius
  const F = { lw: 1, lh: 1, angle: 0, pw: 1, ph: 1, dpr: 1, rb: 36 };

  function angleNow() {
    let a = 0;
    try {
      if (screen.orientation && typeof screen.orientation.angle === 'number') a = screen.orientation.angle;
      else if (typeof window.orientation === 'number') a = window.orientation;
    } catch (e) { a = 0; }
    a = Math.round(a / 90) * 90;
    return ((a % 360) + 360) % 360;
  }

  // natural -> as laid out
  function toLayout(x, y) {
    switch (F.angle) {
      case 90: return { x: y, y: F.lh - x };
      case 180: return { x: F.lw - x, y: F.lh - y };
      case 270: return { x: F.lw - y, y: x };
      default: return { x, y };
    }
  }
  // as laid out -> natural
  function toNatural(x, y) {
    switch (F.angle) {
      case 90: return { x: F.lh - y, y: x };
      case 180: return { x: F.lw - x, y: F.lh - y };
      case 270: return { x: y, y: F.lw - x };
      default: return { x, y };
    }
  }

  let stage, canvas, ctx;

  function measure() {
    const r = stage.getBoundingClientRect();
    F.lw = Math.max(1, r.width);
    F.lh = Math.max(1, r.height);
    F.angle = touchy ? angleNow() : 0;
    const swap = F.angle === 90 || F.angle === 270;
    F.pw = swap ? F.lh : F.lw;
    F.ph = swap ? F.lw : F.lh;
    F.dpr = Math.min(window.devicePixelRatio || 1, 2);
    F.rb = clamp(Math.min(F.pw, F.ph) * 0.075, 27, 46);
    const w = Math.round(F.lw * F.dpr), h = Math.round(F.lh * F.dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    stage.style.setProperty('--tg-edge', Math.round(F.rb + 14) + 'px');
    placePause();
  }

  /* The arena's box on the natural screen; seats overlap its rim. */
  function arenaBox() {
    const seated = players.some(p => p.seat);
    const pad = seated ? Math.max(10, F.rb * 0.55) : 14;
    return { x: pad, y: pad, w: Math.max(40, F.pw - 2 * pad), h: Math.max(40, F.ph - 2 * pad) };
  }

  // world -> natural: x * V.k + V.ox
  const V = { k: 1, ox: 0, oy: 0 };
  function fitWorld() {
    const box = arenaBox();
    V.k = Math.min(box.w / sim.w, box.h / sim.h);
    V.ox = box.x + (box.w - sim.w * V.k) / 2;
    V.oy = box.y + (box.h - sim.h * V.k) / 2;
  }
  const worldToLayout = (x, y) => toLayout(V.ox + x * V.k, V.oy + y * V.k);

  function setNatural() {
    const d = F.dpr;
    switch (F.angle) {
      case 90: ctx.setTransform(0, -d, d, 0, 0, d * F.lh); break;
      case 180: ctx.setTransform(-d, 0, 0, -d, d * F.lw, d * F.lh); break;
      case 270: ctx.setTransform(0, d, -d, 0, d * F.lw, 0); break;
      default: ctx.setTransform(d, 0, 0, d, 0, 0);
    }
  }
  function setLayout() { ctx.setTransform(F.dpr, 0, 0, F.dpr, 0, 0); }

  /* ── Players and seats ───────────────────────────────────────────────── */

  // { id, colour, kind: touch | key | mouse | pad | bot, control, seat, info, level, flash }
  const players = [];
  let nextId = 1;

  const touchy = (navigator.maxTouchPoints || 0) > 0;
  const fine = !!(window.matchMedia && matchMedia('(any-pointer: fine)').matches);

  /* Teams (football always; paint, collect and king when chosen) are Red
     and Blue, in the first two colours; each player keeps their own shape. */
  const ballMode = () => settings.mode === 'ball';
  const teamsNow = () => G.TEAMS[settings.mode] === 'always' || (G.TEAMS[settings.mode] === 'optional' && settings.teams);
  const teamColour = (team) => COLOURS[team ? 1 : 0][themeDark ? 'dark' : 'light'];
  const colourOf = (p) => (teamsNow() ? teamColour(p.team) : COLOURS[p.colour][themeDark ? 'dark' : 'light']);
  const nameOf = (p) => COLOURS[p.colour][lang];
  const labelOf = (p) => (teamsNow() ? t('teamName' + p.team) : nameOf(p));
  /* A unit's colour in a match: a team's, or a player's. */
  const unitColour = (u) => (sim && sim.teamsOn ? teamColour(u) : players[u] ? colourOf(players[u]) : COL.wall);
  const clock = (sec) => { const v = Math.max(0, Math.floor(sec)); return Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0'); };

  /* A new player's team: on a touch screen the one whose goal is on the
     seat's side, unless that team would be two players ahead; otherwise
     the smaller team. */
  function defaultTeam(p) {
    const count = [0, 1].map(team => players.filter(q => q !== p && q.team === team).length);
    if (p.seat) {
      const q = seatXY(p.seat), box = arenaBox();
      const side = box.w >= box.h ? (q.x < F.pw / 2 ? 0 : 1) : (q.y < F.ph / 2 ? 0 : 1);
      return count[side] - count[1 - side] < 2 ? side : 1 - side;
    }
    return count[0] <= count[1] ? 0 : 1;
  }

  function setTeam(p, team) {
    p.team = team;
    const i = players.indexOf(p);
    if (sim && sim.practice && sim.players[i]) sim.players[i].team = team;
    renderPlayers();
    say(t('say_team', { how: howOf(p), team: t('teamName' + team) }));
  }

  function freeColour() {
    for (let k = 0; k < COLOURS.length; k++) if (!players.some(p => p.colour === k)) return k;
    return 0;
  }

  const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L3', 'R3', '↑', '↓', '←', '→', 'Home'];

  function keyName(code, key) {
    if (code === 'Space' || key === ' ') return t('space');
    const arrows = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
    if (arrows[code]) return arrows[code];
    if (key && key.length === 1) return key.toUpperCase();
    const m = /^(.*?)(Left|Right)$/.exec(code || '');
    if (m && m[1]) return m[1] + ' (' + t(m[2].toLowerCase()) + ')';
    return (code || key || '?').replace(/^(Key|Digit)/, '');
  }

  /* A key, mouse button or gamepad button, in words. */
  function howOne(kind, info) {
    switch (kind) {
      case 'key': return t('key', { k: keyName(info.code, info.key) });
      case 'mouse': return info.button >= 0 && info.button <= 4 ? t('mouse' + info.button) : t('mouseN', { n: info.button + 1 });
      case 'pad': return t('pad', { n: info.pad, b: PAD_NAMES[info.button] || String(info.button + 1) });
      default: return '';
    }
  }
  /* How a player plays, in words: with two buttons each, both (the second
     one waited for until it is pressed). */
  function howOf(p) {
    if (p.kind === 'bot') return t('bot');
    if (p.kind === 'touch') return t('touch');
    const a = howOne(p.kind, p.info);
    if (settings.buttons !== 2) return a;
    return p.control2 ? t('pair', { a, b: howOne(p.kind2, p.info2) }) : t('pairWait', { a });
  }
  /* The short label drawn by the ship while the round counts down. */
  function tagOne(kind, info) {
    switch (kind) {
      case 'key': return keyName(info.code, info.key);
      case 'mouse': return info.button >= 0 && info.button <= 4 ? t('click' + info.button) : String(info.button + 1);
      case 'pad': return (PAD_NAMES[info.button] || String(info.button + 1)) + ' · ' + info.pad;
      default: return '';
    }
  }
  function tagOf(p) {
    if (p.kind === 'bot') return 'CPU';
    if (p.kind === 'touch') return '';
    const a = tagOne(p.kind, p.info);
    if (settings.buttons !== 2) return a;
    return a + '  ↺ ↻  ' + (p.control2 ? tagOne(p.kind2, p.info2) : '?');
  }

  /* With two buttons each, the player who has pressed one and not yet the
     second (the first such, in the order they came). */
  function waitingForSecond() {
    if (settings.buttons !== 2) return null;
    return players.find(p => p.kind !== 'bot' && p.kind !== 'touch' && !p.control2) || null;
  }

  /* The player and button (0: the one, or the left; 1: the right) that a
     key, mouse button or gamepad button is: { p, b }, or null. */
  function controlOf(control) {
    for (const p of players) {
      if (p.control === control) return { p, b: 0 };
      if (settings.buttons === 2 && p.control2 === control) return { p, b: 1 };
    }
    return null;
  }

  /* Half a seat's length along its edge: a round button, or with two
     buttons each a pill of two, the left half turning left and the right
     half right (as the player sitting there sees them). */
  const seatHalf = () => (settings.buttons === 2 ? 2 * F.rb : F.rb);

  // edge: 0 top, 1 right, 2 bottom, 3 left of the natural screen; f: how far along
  function seatXY(seat) {
    const m = F.rb + 6, e = seatHalf() + 6;
    const len = seat.edge % 2 === 0 ? F.pw : F.ph;
    const along = clamp(seat.f * len, e, len - e);
    switch (seat.edge) {
      case 0: return { x: along, y: m };
      case 1: return { x: F.pw - m, y: along };
      case 2: return { x: along, y: F.ph - m };
      default: return { x: m, y: along };
    }
  }
  function seatFrom(x, y) {
    const d = [y, F.pw - x, F.ph - y, x];
    let e = 0;
    for (let k = 1; k < 4; k++) if (d[k] < d[e]) e = k;
    return { edge: e, f: clamp(e % 2 === 0 ? x / F.pw : y / F.ph, 0, 1) };
  }
  function seatFits(seat, except) {
    const q = seatXY(seat), gap = 2 * seatHalf() + 4;
    return players.every(p => p === except || !p.seat || Math.hypot(seatXY(p.seat).x - q.x, seatXY(p.seat).y - q.y) >= gap);
  }
  /* (x, y) on the natural screen in a seat's own frame, as its player sees
     it: x along the edge to their right, y away from them. */
  function seatLocal(seat, x, y) {
    const q = seatXY(seat), a = FACE[seat.edge], dx = x - q.x, dy = y - q.y;
    return { x: dx * Math.cos(a) + dy * Math.sin(a), y: -dx * Math.sin(a) + dy * Math.cos(a) };
  }
  /* How far (x, y) is from a seat: from its centre, or from the middle
     line of a two-button pill (so that inside either shape is within rb). */
  function seatDistance(seat, x, y) {
    if (settings.buttons !== 2) { const q = seatXY(seat); return Math.hypot(q.x - x, q.y - y); }
    const l = seatLocal(seat, x, y);
    return Math.hypot(Math.max(0, Math.abs(l.x) - (seatHalf() - F.rb)), l.y);
  }
  /* The button of a seat a touch at (x, y) is: with two, the half it is in. */
  function seatButton(seat, x, y) {
    return settings.buttons === 2 && seatLocal(seat, x, y).x >= 0 ? 1 : 0;
  }
  /* Seats moved along their edges until none overlaps the next, as the
     seats grow into pills (two buttons) or shrink back. */
  function respace() {
    const need = 2 * seatHalf() + 4;
    for (let e = 0; e < 4; e++) {
      const len = e % 2 === 0 ? F.pw : F.ph, lo = seatHalf() + 6, hi = Math.max(lo, len - lo);
      const row = players.filter(p => p.seat && p.seat.edge === e).sort((a, b) => a.seat.f - b.seat.f);
      if (row.length < 2) continue;
      const at = row.map(p => clamp(p.seat.f * len, lo, hi));
      for (let k = 1; k < at.length; k++) at[k] = Math.max(at[k], at[k - 1] + need);
      at[at.length - 1] = Math.min(at[at.length - 1], hi);
      for (let k = at.length - 2; k >= 0; k--) at[k] = Math.min(at[k], at[k + 1] - need);
      row.forEach((p, k) => { p.seat.f = clamp(at[k], lo, hi) / len; });
    }
  }
  /* A free seat where a finger came down, or a little along the edge. */
  function freeSeat(x, y) {
    const s = seatFrom(x, y);
    if (seatFits(s)) return s;
    const len = s.edge % 2 === 0 ? F.pw : F.ph;
    const step = (F.rb * 0.5) / len;
    for (let k = 1; k <= 8; k++) {
      for (const sign of [1, -1]) {
        const c = { edge: s.edge, f: clamp(s.f + sign * k * step, 0, 1) };
        if (seatFits(c)) return c;
      }
    }
    return null;
  }
  function nearestSeat(x, y) {
    let best = null, bestD = Infinity;
    for (const p of players) {
      if (!p.seat) continue;
      const d = seatDistance(p.seat, x, y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return { p: best, d: bestD };
  }
  /* Where a seated player's ship starts, as shares of the arena: in front
     of the seat, its first circle clear of the button. */
  function seatStart(seat) {
    const box = arenaBox(), q = seatXY(seat);
    const size = G.worldSize(box.w / box.h), k = Math.min(box.w / size.w, box.h / size.h);
    const inward = 2 * F.rb + 6 + (G.ORBIT_R + G.SHIP_R + 2) * k;
    let x = q.x, y = q.y;
    switch (seat.edge) {
      case 0: y = inward; break;
      case 1: x = F.pw - inward; break;
      case 2: y = F.ph - inward; break;
      default: x = inward;
    }
    return { x: clamp((x - box.x) / box.w, 0, 1), y: clamp((y - box.y) / box.h, 0, 1) };
  }

  function join(kind, control, info, seat) {
    if (players.length >= G.MAX_PLAYERS) { note(t('full')); return null; }
    const p = {
      id: nextId++, colour: freeColour(), kind, control, seat: seat || null, info: info || {}, level: 'normal', flash: 0, flashB: 0, team: 0,
      control2: null, kind2: null, info2: null,   // with two buttons each, the right one
    };
    p.team = defaultTeam(p);
    players.push(p);
    if (sim && sim.practice) G.addPlayer(sim, matchPlayer(p));
    p.flash = performance.now();
    S.play('latch', players.length - 1);
    renderPlayers();
    say(t('say_join', { name: labelOf(p), how: howOf(p) }));
    const w = waitingForSecond();
    note(w ? t('needPair', { name: labelOf(w) }) : '');
    return p;
  }

  /* With two buttons each, a player's second button: the right one. */
  function pairUp(p, control, kind, info) {
    p.control2 = control; p.kind2 = kind; p.info2 = info || {};
    p.flash = performance.now(); p.flashB = 1;
    S.play('latch', players.indexOf(p));
    renderPlayers();
    say(t('sayPair', { name: labelOf(p), how: howOne(kind, p.info2) }));
    const next = waitingForSecond();
    note(next ? t('needPair', { name: labelOf(next) }) : '');
  }

  function leave(p) {
    const i = players.indexOf(p);
    if (i < 0) return;
    players.splice(i, 1);
    if (sim && sim.practice) G.removePlayer(sim, i);
    trails.splice(i, 1);
    for (const c of [p.control, p.control2]) if (c) held.delete(c);
    for (const [id, f] of [...fingers]) if (f.id === p.id) fingers.delete(id);
    renderPlayers();
    say(t('say_leave', { name: labelOf(p) }));
  }

  /* ── The game being shown ────────────────────────────────────────────── */

  let sim = null;            // TG_GAME's match: the waiting room's practice, or a match
  let mode = 'lobby';        // lobby | play | over
  let paused = false;
  let nextSeed = null;       // the tests may fix the next match's seed
  let warp = 1;              // the tests may hurry time
  let ff = false;            // fast forward, while only computer players are left in a round
  const FF = 5;              // ... this many times as fast
  const inputs = [];         // buttons down and up, for the next step: { id, b, down, quiet }
  const held = new Set();    // keys, mouse and gamepad buttons down, as the game was told
  const fingers = new Map(); // pointerId -> { id, b }: a finger down on a seat, as the game was told

  /* A player as TG_GAME takes one. */
  function matchPlayer(p) {
    return { id: p.id, bot: p.kind === 'bot' ? p.level : null, start: p.seat ? seatStart(p.seat) : null, team: p.team };
  }

  /* The buttons as TG_GAME takes them: with two each, the ships start
     clockwise and the race goes that way. */
  function controls() {
    return { spin: settings.buttons === 2 ? 1 : settings.spin, buttons: settings.buttons, hold: settings.hold };
  }

  function buildPractice() {
    const box = arenaBox();
    sim = G.createMatch(Object.assign({
      practice: true, aspect: box.w / box.h, seed: 7, mode: settings.mode, balls: settings.balls, teams: settings.teams,
      players: players.map(matchPlayer),
    }, controls()));
    sim.events.length = 0;
    inputs.length = 0;
    heldAgain();
    resetEffects();
  }

  /* A new match is told which buttons are down already (held through the
     start, say), so that held buttons are followed from its first step. */
  function heldAgain() {
    for (const c of held) {
      const hit = controlOf(c), i = hit ? players.indexOf(hit.p) : -1;
      if (i >= 0 && i < sim.ships.length) G.press(sim, i, hit.b, true);
    }
    for (const f of fingers.values()) {
      const i = players.findIndex(p => p.id === f.id);
      if (i >= 0 && i < sim.ships.length) G.press(sim, i, f.b, true);
    }
  }

  function teamsReady() {
    return [0, 1].every(team => players.some(p => p.team === team));
  }

  function enoughPlayers() {
    return players.length >= (settings.mode === 'coop' ? 1 : 2);
  }

  function startMatch() {
    if (!enoughPlayers()) { note(t(settings.mode === 'coop' ? 'needOne' : 'needTwo')); return; }
    if (teamsNow() && !teamsReady()) { note(t('needTeams')); return; }
    const w = waitingForSecond();
    if (w) { note(t('needPair', { name: labelOf(w) })); return; }
    S.unlock();
    closeDialogs();
    mode = 'play';
    paused = false;
    root.classList.add('tg-playing');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    measure();
    const box = arenaBox();
    const seed = nextSeed != null ? nextSeed : (Math.random() * 4294967296) >>> 0;
    nextSeed = null;
    sim = G.createMatch(Object.assign({
      aspect: box.w / box.h, target: settings.target, seed, mode: settings.mode, balls: settings.balls, teams: settings.teams,
      players: players.map(matchPlayer),
    }, controls()));
    resetEffects();
    setFf(false);
    inputs.length = 0;
    heldAgain();
    showCards();
    wake(true);
  }

  function toLobby() {
    mode = 'lobby';
    paused = false;
    setFf(false);
    root.classList.remove('tg-playing');
    measure();
    buildPractice();
    showCards();
    renderPlayers();
    wake(false);
  }

  /* Fast forward is offered while a round goes on with only computer
     players in it: every other player is out of the round (the last ship,
     tag, light trails, where a ship that is gone stays gone), or no one
     else plays at all. */
  const OUT_FOR_THE_ROUND = new Set(['ships', 'tag', 'trails']);
  function onlyBotsLeft() {
    if (!sim || sim.practice || mode !== 'play' || sim.phase !== 'play') return false;
    let bots = 0;
    for (let i = 0; i < players.length && i < sim.ships.length; i++) {
      if (OUT_FOR_THE_ROUND.has(sim.mode) && !sim.ships[i].alive) continue;
      if (players[i].kind !== 'bot') return false;
      bots++;
    }
    return bots > 0;
  }

  function setFf(on) {
    ff = !!on;
    const b = byId('tg-ffbtn');
    if (!b) return;
    b.setAttribute('aria-pressed', ff ? 'true' : 'false');
    byId('tg-ff-label').textContent = t(ff ? 'ffStop' : 'ffGo');
  }

  /* The button shown or not, each frame; it is hidden under the pause card,
     and leaving it off for good ends the fast forward. */
  let ffShown = false;
  function renderFf() {
    const show = !paused && onlyBotsLeft();
    if (!show && !paused && ff) setFf(false);
    if (show === ffShown) return;
    ffShown = show;
    byId('tg-ffbtn').hidden = !show;
    if (show) say(t('ffWhy'));
  }

  function pause(on) {
    if (mode !== 'play') return;
    paused = !!on;
    showCards();
    if (paused) {
      const b = byId('tg-resume');
      if (b) b.focus({ preventScroll: true });
    } else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function showOver() {
    if (mode !== 'play') return;
    mode = 'over';
    const list = byId('tg-standings');
    list.textContent = '';
    if (sim.mode === 'coop') {
      const n = players.length, key = String(n), old = settings.best[key] || 0;
      if (sim.survived > old) { settings.best[key] = Math.round(sim.survived * 10) / 10; saveSettings(); }
      byId('tg-over-title').textContent = t(n === 1 ? 'coopOver1' : 'coopOver', { time: clock(sim.survived) });
      const line = document.createElement('li');
      line.className = 'tg-st-coop';
      line.textContent = old > 0 && sim.survived > old ? t('coopNewBest') : t('coopBest', { time: clock(Math.max(old, sim.survived)) });
      list.appendChild(line);
      for (const p of players) {
        const li = document.createElement('li');
        li.appendChild(shapeSvg(COLOURS[p.colour].shape, colourOf(p)));
        const name = document.createElement('span');
        name.className = 'tg-st-name';
        name.textContent = nameOf(p);
        const how = document.createElement('span');
        how.className = 'tg-st-how';
        how.textContent = howOf(p);
        li.append(name, how);
        list.appendChild(li);
      }
      showCards();
      const again1 = byId('tg-again');
      if (again1) again1.focus({ preventScroll: true });
      return;
    }
    if (sim.teamsOn) {
      byId('tg-over-title').textContent = sim.champTeam >= 0 ? t('teamWins', { team: t('teamName' + sim.champTeam) }) : '';
      const first = sim.champTeam === 1 ? 1 : 0;
      for (const team of [first, 1 - first]) {
        const li = document.createElement('li');
        const badge = document.createElement('span');
        badge.className = 'tg-st-badge';
        badge.style.background = teamColour(team);
        const name = document.createElement('span');
        name.className = 'tg-st-name';
        name.textContent = t('teamName' + team);
        const who = document.createElement('span');
        who.className = 'tg-st-how tg-st-team';
        players.forEach(p => { if (p.team === team) who.appendChild(shapeSvg(COLOURS[p.colour].shape, teamColour(team))); });
        const sc = document.createElement('span');
        sc.className = 'tg-st-score';
        const n = sim.teams[team].score;
        sc.textContent = sim.mode === 'ball' ? (n === 1 ? t('goalsOne') : t('goalsMany', { n })) : (n === 1 ? t('pointsOne') : t('pointsMany', { n }));
        li.append(badge, name, who, sc);
        list.appendChild(li);
      }
      showCards();
      const again0 = byId('tg-again');
      if (again0) again0.focus({ preventScroll: true });
      return;
    }
    const champ = sim.champion >= 0 ? players[sim.champion] : null;
    byId('tg-over-title').textContent = champ ? t('matchWin', { name: nameOf(champ) }) : '';
    const order = players.map((p, i) => ({ p, i, score: sim.players[i].score })).sort((a, b) => b.score - a.score || a.i - b.i);
    for (const { p, score } of order) {
      const li = document.createElement('li');
      li.appendChild(shapeSvg(COLOURS[p.colour].shape, colourOf(p)));
      const name = document.createElement('span');
      name.className = 'tg-st-name';
      name.textContent = nameOf(p);
      const how = document.createElement('span');
      how.className = 'tg-st-how';
      how.textContent = howOf(p);
      const sc = document.createElement('span');
      sc.className = 'tg-st-score';
      sc.textContent = score === 1 ? t('pointsOne') : t('pointsMany', { n: score });
      li.append(name, how, sc);
      list.appendChild(li);
    }
    showCards();
    const again = byId('tg-again');
    if (again) again.focus({ preventScroll: true });
  }

  function showCards() {
    byId('tg-lobby').hidden = mode !== 'lobby';
    byId('tg-pause').hidden = !(mode === 'play' && paused);
    byId('tg-over').hidden = mode !== 'over';
    byId('tg-pausebtn').hidden = !(mode === 'play' && !paused);
    placePause();
  }

  /* The pause button sits in the widest gap between the seats, so that no
     player's tap lands on it. */
  function placePause() {
    const btn = byId('tg-pausebtn');
    if (!btn) return;
    const seats = players.filter(p => p.seat).map(p => seatXY(p.seat));
    let at;
    const inset = 26;
    if (!seats.length) at = toNatural(F.lw - inset, inset);
    else {
      const P = 2 * (F.pw + F.ph);
      const tOf = (q) => {
        const d = [q.y, F.pw - q.x, F.ph - q.y, q.x];
        let e = 0;
        for (let k = 1; k < 4; k++) if (d[k] < d[e]) e = k;
        return [q.x, F.pw + q.y, F.pw + F.ph + (F.pw - q.x), 2 * F.pw + F.ph + (F.ph - q.y)][e];
      };
      const ts = seats.map(tOf).sort((a, b) => a - b);
      let gap = -1, mid = 0;
      for (let k = 0; k < ts.length; k++) {
        const a = ts[k], b = k + 1 < ts.length ? ts[k + 1] : ts[0] + P;
        if (b - a > gap) { gap = b - a; mid = ((a + b) / 2) % P; }
      }
      // the point of the rim at mid, moved in from the edge
      const x = mid < F.pw ? mid : mid < F.pw + F.ph ? F.pw : mid < 2 * F.pw + F.ph ? F.pw - (mid - F.pw - F.ph) : 0;
      const y = mid < F.pw ? 0 : mid < F.pw + F.ph ? mid - F.pw : mid < 2 * F.pw + F.ph ? F.ph : F.ph - (mid - 2 * F.pw - F.ph);
      at = { x: clamp(x, inset, F.pw - inset), y: clamp(y, inset, F.ph - inset) };
    }
    const q = toLayout(at.x, at.y);
    btn.style.left = Math.round(q.x - 20) + 'px';
    btn.style.top = Math.round(q.y - 20) + 'px';
  }

  /* ── Input ───────────────────────────────────────────────────────────── */

  /* Every button goes to the game down and up (a tap is both, and with
     taps only the down counts), at the next step. A key, a mouse button or
     a gamepad button is a control; in the waiting room one that is no
     one's seats a new player, or with two buttons each is the right button
     of the player waiting for one. The press that seats a player is only
     kept as held, not played. */
  function buttonDown(p, b, quiet) {
    if (!quiet) { p.flash = performance.now(); p.flashB = b; }
    inputs.push({ id: p.id, b, down: true, quiet: !!quiet });
  }
  function buttonUp(p, b) {
    inputs.push({ id: p.id, b, down: false, quiet: false });
  }

  function applyInputs() {
    while (inputs.length) {
      const e = inputs.shift();
      const i = players.findIndex(p => p.id === e.id);
      if (!sim || i < 0 || i >= sim.ships.length) continue;
      if (e.down) G.press(sim, i, e.b, e.quiet); else G.release(sim, i, e.b);
    }
  }

  function press(control, kind, info) {
    if (held.has(control)) return;
    const hit = controlOf(control);
    if (mode === 'lobby') {
      held.add(control);
      if (hit) { buttonDown(hit.p, hit.b, false); return; }
      const w = waitingForSecond();
      if (w) { pairUp(w, control, kind, info); buttonDown(w, 1, true); return; }
      const p = join(kind, control, info, null);
      if (p) buttonDown(p, 0, true); else held.delete(control);
      return;
    }
    if (mode === 'play' && !paused && hit) { held.add(control); buttonDown(hit.p, hit.b, false); }
  }

  function lift(control) {
    if (!held.delete(control)) return;
    const hit = controlOf(control);
    if (hit) buttonUp(hit.p, hit.b);
  }

  /* Fingers: each one down on a seat is a press of its button (the half
     it is in, with two each); the button comes up when the last finger on
     it does. */
  function fingerOn(id, b) {
    for (const f of fingers.values()) if (f.id === id && f.b === b) return true;
    return false;
  }
  function fingerDown(pointerId, p, b, quiet) {
    fingers.set(pointerId, { id: p.id, b });
    buttonDown(p, b, quiet);
  }
  function fingerUp(pointerId) {
    const f = fingers.get(pointerId);
    if (!f) return;
    fingers.delete(pointerId);
    if (fingerOn(f.id, f.b)) return;
    const p = players.find(q => q.id === f.id);
    if (p) buttonUp(p, f.b);
  }

  /* Every button let go: the window lost the focus, and no key or button
     can be known to be down any more. */
  function liftAll() {
    for (const c of [...held]) lift(c);
    for (const id of [...fingers.keys()]) fingerUp(id);
  }

  function touchAt(pointerId, clientX, clientY) {
    const r = stage.getBoundingClientRect();
    const n = toNatural(clientX - r.left, clientY - r.top);
    if (mode === 'lobby') {
      const near = nearestSeat(n.x, n.y);
      if (near.p && near.d < F.rb * 1.5) { fingerDown(pointerId, near.p, seatButton(near.p.seat, n.x, n.y), false); return; }
      if (players.length >= G.MAX_PLAYERS) { note(t('full')); return; }
      const seat = freeSeat(n.x, n.y);
      if (!seat) { note(t('noRoom')); return; }
      const p = join('touch', null, {}, seat);
      if (p) fingerDown(pointerId, p, seatButton(seat, n.x, n.y), true);
      return;
    }
    if (mode !== 'play' || paused) return;
    const near = nearestSeat(n.x, n.y);
    if (near.p && near.d <= Math.max(2.4 * F.rb, 0.22 * Math.min(F.pw, F.ph))) fingerDown(pointerId, near.p, seatButton(near.p.seat, n.x, n.y), false);
  }

  const UI = 'button, a, input, select, textarea, label, summary, dialog, .tg-card';

  /* Fingers and pens by pointer events; the mouse by its own events, which
     come for every button (a pointer event comes only for the first button
     down and the last one up). */
  function onPointerDown(e) {
    S.unlock();
    if (e.pointerType === 'mouse') return;
    if (e.target.closest && e.target.closest(UI)) return;
    e.preventDefault();
    touchAt(e.pointerId, e.clientX, e.clientY);
  }
  function onPointerUp(e) {
    if (e.pointerType !== 'mouse') fingerUp(e.pointerId);
  }
  function onMouseDown(e) {
    S.unlock();
    if (e.target.closest && e.target.closest(UI)) return;
    e.preventDefault();
    press('m:' + e.button, 'mouse', { button: e.button });
  }
  function onMouseUp(e) {
    lift('m:' + e.button);
  }

  const NOT_KEYS = new Set(['Tab', 'Escape', 'Enter', 'NumpadEnter', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight',
    'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'CapsLock', 'ContextMenu', 'NumLock', 'ScrollLock',
    'PrintScreen', 'Fn', 'FnLock', 'Power', 'Sleep', 'WakeUp', 'Help', 'Eject']);
  function bindable(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return false;
    const c = e.code || e.key || '';
    if (!c || NOT_KEYS.has(c) || e.key === 'Escape' || e.key === 'Enter' || e.key === 'Tab') return false;
    return !/^F\d+$/.test(c) && !/^(Browser|Audio|Media|Launch|Lang|Volume)/.test(c);
  }

  function dialogOpen() {
    return !!document.querySelector('dialog[open]');
  }

  function onKeyDown(e) {
    S.unlock();
    if (dialogOpen()) return;
    const tgt = e.target;
    const typing = tgt && tgt.closest && tgt.closest('input, select, textarea, [contenteditable="true"]');
    if (typing) return;
    const onControl = tgt && tgt.closest && tgt.closest('button, a, summary');
    if (e.key === 'Escape') {
      if (mode === 'play') { e.preventDefault(); pause(!paused); }
      else if (mode === 'over') { e.preventDefault(); toLobby(); }
      return;
    }
    if (e.key === 'Enter' && !onControl && !e.repeat) {
      if (mode === 'lobby') { e.preventDefault(); startMatch(); }
      else if (mode === 'over') { e.preventDefault(); startMatch(); }
      else if (mode === 'play' && paused) { e.preventDefault(); pause(false); }
      return;
    }
    if (!bindable(e)) return;
    if (onControl && (e.key === ' ' || e.key === 'Enter') && mode !== 'play') return;   // the focused button's own key
    const control = 'k:' + (e.code || e.key);
    const known = !!controlOf(control);
    if (mode === 'lobby' || (mode === 'play' && !paused && known)) e.preventDefault();
    if (e.repeat) return;
    if (mode === 'play' && paused) return;
    press(control, 'key', { code: e.code || '', key: e.key || '' });
  }

  function onKeyUp(e) {
    lift('k:' + (e.code || e.key));
  }

  const padDown = {};
  function pollPads() {
    if (!navigator.getGamepads) return;
    let pads;
    try { pads = navigator.getGamepads(); } catch (e) { return; }
    if (!pads) return;
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      gp.buttons.forEach((b, k) => {
        const id = gp.index + ':' + k;
        const down = !!(b.pressed || b.value > 0.6);
        if (down && !padDown[id]) padPress(gp, k);
        else if (!down && padDown[id]) lift('p:' + id);
        padDown[id] = down;
      });
    }
  }
  function padPress(gp, k) {
    if (dialogOpen()) return;
    if (gp.mapping === 'standard' && k === 9) {
      if (mode === 'lobby') startMatch();
      else if (mode === 'play') pause(!paused);
      else startMatch();
      return;
    }
    press('p:' + gp.index + ':' + k, 'pad', { pad: gp.index + 1, button: k });
  }

  /* ── Effects ─────────────────────────────────────────────────────────── */

  let trails = [];           // per ship: recent places
  let bits = [];             // sparks and pieces
  let rings = [];            // shock waves
  let shake = 0;
  let banner = null;         // { text, colour, shape, until }
  let closingAt = -1;
  const reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  function resetEffects() {
    trails = (sim ? sim.ships : []).map(() => []);
    bits = []; rings = []; shake = 0; banner = null; closingAt = -1;
  }

  function burst(x, y, colour, n, speed, life, size) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.65);
      bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.4), max: life, colour, r: size * (0.6 + Math.random() * 0.6) });
    }
    if (bits.length > 900) bits.splice(0, bits.length - 900);
  }

  /* While fast forwarding only a ship's end and a round's or the match's
     end are heard, not a din of everything else five times over. */
  const LOUD = new Set(['die', 'round', 'match']);
  function sound(name, arg) { if (!ff || LOUD.has(name)) S.play(name, arg); }

  function drain() {
    const now = performance.now();
    for (const e of sim.events) {
      const p = e.i != null && e.i >= 0 ? players[e.i] : null;
      switch (e.type) {
        case 'round': resetEffects(); break;
        case 'count': sound('count'); break;
        case 'go': sound('go'); break;
        case 'launch': sound('launch', e.i); if (p) burst(e.x, e.y, colourOf(p), 5, 14, 0.3, 0.5); break;
        case 'latch': sound('latch', e.i); break;
        case 'wall': sound('wall'); break;
        case 'bump': sound('bump'); burst(e.x, e.y, COL.ink, 6, 12, 0.3, 0.45); break;
        case 'pop':
          sound('pop');
          if (players[e.a]) burst(e.x, e.y, colourOf(players[e.a]), 3, 10, 0.35, 0.45);
          if (players[e.b]) burst(e.x, e.y, colourOf(players[e.b]), 3, 10, 0.35, 0.45);
          break;
        case 'die':
          sound('die');
          if (p) {
            burst(e.x, e.y, colourOf(p), 26, 34, 0.9, 0.8);
            rings.push({ x: e.x, y: e.y, r: G.SHIP_R, life: 0.5, max: 0.5, colour: colourOf(p) });
          }
          if (!reduced) shake = 0.35;
          break;
        case 'closing': sound('closing'); closingAt = now; break;
        case 'kick': sound('kick', e.speed); if (p) burst(e.x, e.y, colourOf(p), 4, 10, 0.25, 0.4); break;
        case 'post': sound('post'); break;
        case 'clack': sound('clack'); break;
        case 'respawn':
          sound('respawn');
          rings.push({ x: e.x, y: e.y, r: 1, life: 0.45, max: 0.45, colour: COL.ink });
          break;
        case 'goal': {
          const col = teamColour(e.team);
          sound('goal');
          burst(e.x, e.y, col, 40, 40, 1.0, 0.8);
          rings.push({ x: e.x, y: e.y, r: G.BALL_R, life: 0.6, max: 0.6, colour: col });
          if (!reduced) shake = 0.3;
          if (!sim.practice && sim.phase === 'play') {
            banner = { text: t('goalFor', { team: t('teamName' + e.team) }), colour: col, shape: null, until: now + 1700 };
            say(banner.text);
          }
          break;
        }
        case 'roundEnd': {
          const tie = ['ships', 'tag', 'trails'].includes(sim.mode) ? t('roundDraw') : t('drawTie');
          if (e.coop) {
            sound('round', false);
            banner = { text: t(players.length === 1 ? 'coopOver1' : 'coopOver', { time: clock(e.time) }), colour: COL.warn, shape: null };
          } else if (e.team != null) {
            sound('round', e.team >= 0);
            banner = e.team < 0 ? { text: tie, colour: COL.wall, shape: null }
              : { text: t(sim.mode === 'ball' ? 'teamWins' : 'teamRound', { team: t('teamName' + e.team) }), colour: teamColour(e.team), shape: null };
          } else {
            const w = e.i >= 0 ? players[e.i] : null;
            sound('round', !!w);
            banner = w ? { text: t('roundWin', { name: nameOf(w) }), colour: colourOf(w), shape: COLOURS[w.colour].shape }
              : { text: tie, colour: COL.wall, shape: null };
          }
          say(banner.text);
          break;
        }
        case 'splat': sound('splat'); if (p) burst(e.x, e.y, colourOf(p), 4, 8, 0.25, 0.5); break;
        case 'tag': sound('tag'); rings.push({ x: e.x, y: e.y, r: G.SHIP_R, life: 0.5, max: 0.5, colour: COL.warn }); break;
        case 'collect': sound('chime'); burst(e.x, e.y, COL.star, 10, 18, 0.5, 0.5); break;
        case 'zone': sound('zone'); rings.push({ x: e.x, y: e.y, r: 2, life: 0.6, max: 0.6, colour: COL.ink }); break;
        case 'knock': sound('bump'); break;
        case 'revive':
          sound('latch', e.i);
          rings.push({ x: e.x, y: e.y, r: 1, life: 0.5, max: 0.5, colour: p ? colourOf(p) : COL.ink });
          break;
        case 'spare':
          sound('spare');
          banner = { text: e.left > 0 ? t('spare', { n: e.left }) : t('spareLast'), colour: COL.warn, shape: null, until: now + 1800 };
          say(banner.text);
          break;
        case 'gate':
          sound(e.done || (e.k === G.CHECKPOINTS - 1) ? 'lap' : 'gate');
          if (p) rings.push({ x: e.x, y: e.y, r: G.CHECK_R, life: 0.4, max: 0.4, colour: colourOf(p) });
          break;
        case 'burst': sound('burst'); break;
        case 'match': sound('match'); break;
        default: break;
      }
    }
    sim.events.length = 0;
  }

  function tickEffects(dt) {
    const f = Math.pow(0.04, dt);   // drag
    for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= f; b.vy *= f; b.life -= dt; }
    if (bits.length) bits = bits.filter(b => b.life > 0);
    for (const r of rings) { r.r += 46 * dt; r.life -= dt; }
    if (rings.length) rings = rings.filter(r => r.life > 0);
    shake = Math.max(0, shake - dt);
  }

  /* ── Drawing ─────────────────────────────────────────────────────────── */

  const COL = { bg: '#eef1f4', arena: '#fbfcfd', dot: '#d5dbe2', wall: '#9aa4b0', warn: '#c64f22', ink: '#161b22', muted: '#5d6773', card: 'rgba(255,255,255,0.9)', ball: '#ffffff', ballink: '#161b22', star: '#d9a300' };
  let themeDark = false;
  let ground = null, groundKey = '';

  function readColours() {
    themeDark = root.getAttribute('data-theme') === 'dark';
    const cs = getComputedStyle(stage);
    for (const k of Object.keys(COL)) {
      const v = cs.getPropertyValue('--tg-' + k).trim();
      if (v) COL[k] = v;
    }
    groundKey = '';
    renderPlayers();
  }

  const FONT = '"IBM Plex Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  /* The arena's floor, drawn once for its size: a dot every 5 units. */
  function drawGround() {
    const wpx = sim.w * V.k, hpx = sim.h * V.k;
    const key = [Math.round(wpx), Math.round(hpx), F.dpr, COL.arena, COL.dot].join('|');
    if (key !== groundKey) {
      groundKey = key;
      ground = document.createElement('canvas');
      ground.width = Math.max(1, Math.round(wpx * F.dpr));
      ground.height = Math.max(1, Math.round(hpx * F.dpr));
      const g = ground.getContext('2d');
      g.scale(F.dpr, F.dpr);
      g.fillStyle = COL.arena;
      g.fillRect(0, 0, wpx, hpx);
      g.fillStyle = COL.dot;
      const s = 5 * V.k, r = Math.max(0.7, 0.28 * V.k);
      for (let x = s; x < wpx - 1; x += s) for (let y = s; y < hpx - 1; y += s) g.fillRect(x - r / 2, y - r / 2, r, r);
    }
    ctx.drawImage(ground, V.ox, V.oy, wpx, hpx);
  }

  function draw(now) {
    setLayout();
    ctx.fillStyle = COL.bg;
    ctx.fillRect(0, 0, F.lw, F.lh);
    if (!sim) return;
    fitWorld();
    setNatural();
    drawGround();

    // the walls, and what is outside them once they close in
    const W = sim.walls;
    const ax = V.ox, ay = V.oy, aw = sim.w * V.k, ah = sim.h * V.k;
    const wx = V.ox + W.x0 * V.k, wy = V.oy + W.y0 * V.k, ww = (W.x1 - W.x0) * V.k, wh = (W.y1 - W.y0) * V.k;
    if (sim.closing) {
      ctx.fillStyle = COL.bg;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.rect(ax, ay, aw, ah);
      ctx.rect(wx, wy, ww, wh);
      ctx.fill('evenodd');
      ctx.globalAlpha = 1;
    }
    ctx.lineWidth = sim.closing ? 2.5 : 1.5;
    ctx.strokeStyle = sim.closing ? COL.warn : COL.wall;
    ctx.strokeRect(wx, wy, ww, wh);

    ctx.save();
    let sx = 0, sy = 0;
    if (shake > 0) { sx = (Math.random() - 0.5) * shake * 2.4; sy = (Math.random() - 0.5) * shake * 2.4; }
    ctx.beginPath();
    ctx.rect(ax, ay, aw, ah);
    ctx.clip();
    ctx.translate(V.ox + sx * V.k, V.oy + sy * V.k);
    ctx.scale(V.k, V.k);
    drawWorld(now);
    ctx.restore();

    drawSeats(now);
    setLayout();
    drawWords(now);
  }

  /* Football's pitch: the halfway line and circle, and each goal in the
     colour of the team that defends it, with its posts. */
  function drawPitch() {
    const ax = sim.axis === 'x', L = ax ? sim.w : sim.h, C = ax ? sim.h : sim.w, mid = C / 2;
    const P = (u, v) => (ax ? [u, v] : [v, u]);
    ctx.save();
    ctx.lineWidth = 0.4;
    ctx.strokeStyle = COL.wall;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(...P(L / 2, 0));
    ctx.lineTo(...P(L / 2, C));
    const [mx, my] = P(L / 2, mid);
    ctx.moveTo(mx + 12, my);
    ctx.arc(mx, my, 12, 0, Math.PI * 2);
    ctx.stroke();
    for (const team of [0, 1]) {
      const u = team ? L : 0, col = teamColour(team);
      const [gx, gy] = P(u, mid);
      ctx.fillStyle = col;
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.09;
      ctx.beginPath();
      ctx.arc(gx, gy, G.GOAL_HALF + 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 0.4;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(...P(u, mid - G.GOAL_HALF));
      ctx.lineTo(...P(u, mid + G.GOAL_HALF));
      ctx.stroke();
      ctx.fillStyle = COL.ink;
      for (const v of [mid - G.GOAL_HALF, mid + G.GOAL_HALF]) {
        const [px, py] = P(u, v);
        ctx.beginPath();
        ctx.arc(px, py, G.POST_R + 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawBalls() {
    for (const b of sim.balls) {
      if (!b.live) continue;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.globalAlpha = themeDark ? 0.4 : 0.16;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(0.5, 0.8, G.BALL_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = COL.ball;
      ctx.beginPath();
      ctx.arc(0, 0, G.BALL_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 0.35;
      ctx.strokeStyle = COL.ballink;
      ctx.stroke();
      // a patch and its seams, turning as the ball rolls (dark on the ball in either theme)
      ctx.rotate(b.roll);
      ctx.fillStyle = COL.ballink;
      ctx.strokeStyle = COL.ballink;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
        if (k) ctx.lineTo(Math.cos(a) * 1.2, Math.sin(a) * 1.2); else ctx.moveTo(Math.cos(a) * 1.2, Math.sin(a) * 1.2);
      }
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
        ctx.moveTo(Math.cos(a) * 1.2, Math.sin(a) * 1.2);
        ctx.lineTo(Math.cos(a) * G.BALL_R * 0.96, Math.sin(a) * G.BALL_R * 0.96);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  /* Paint: the floor's squares in their colours, one path per colour. */
  function drawPaint() {
    const C = G.PAINT_CELL, cols = sim.paintCols, n = sim.tally.length, paths = [];
    for (let u = 0; u < n; u++) paths.push(new Path2D());
    const used = new Array(n).fill(false);
    for (let k = 0; k < sim.paint.length; k++) {
      const u = sim.paint[k];
      if (u < 0 || u >= n) continue;
      const cx = k % cols, cy = (k - cx) / cols;
      paths[u].rect(cx * C, cy * C, C + 0.03, C + 0.03);
      used[u] = true;
    }
    ctx.save();
    ctx.globalAlpha = themeDark ? 0.42 : 0.5;
    for (let u = 0; u < n; u++) {
      if (!used[u]) continue;
      ctx.fillStyle = unitColour(u);
      ctx.fill(paths[u]);
    }
    ctx.restore();
  }

  /* Race: the island, the checkpoints, and a faint line from each ship to
     its next one (their numbers are drawn upright with the words). */
  function drawCourse() {
    const ob = sim.obstacles[0];
    ctx.save();
    ctx.fillStyle = COL.wall;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.arc(ob.x, ob.y, ob.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = COL.wall;
    ctx.stroke();
    ctx.lineWidth = 0.6;
    for (const q of sim.course.points) {
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = COL.ink;
      ctx.beginPath();
      ctx.arc(q.x, q.y, G.CHECK_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = COL.ink;
      ctx.stroke();
    }
    ctx.lineWidth = 0.35;
    ctx.setLineDash([1.2, 1.2]);
    sim.ships.forEach((s, i) => {
      if (!s.alive || !players[i]) return;
      const q = G.nextCheck(sim, i);
      ctx.globalAlpha = 0.3;
      ctx.strokeStyle = colourOf(players[i]);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    });
    ctx.restore();
  }

  /* King: the circle, tinted with whoever has it alone, dashed when shared,
     and an arc that runs down to its next move. */
  function drawZone() {
    const z = sim.zone, col = z.holder >= 0 ? unitColour(z.holder) : COL.ink;
    ctx.save();
    ctx.globalAlpha = z.holder >= 0 ? 0.2 : 0.06;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = z.contested ? COL.warn : col;
    if (z.contested) ctx.setLineDash([2, 1.5]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = COL.muted;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r + 1.6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(z.next / G.ZONE_MOVE, 0, 1));
    ctx.stroke();
    ctx.restore();
  }

  /* Light trails: each ship's trail, fading in three steps with age. */
  function drawTrails() {
    const pts = sim.trail;
    if (!pts.length) return;
    const n = players.length, now = sim.clock, AGES = [0.4 * G.TRAIL_LIFE, 0.7 * G.TRAIL_LIFE, Infinity], ALPHA = [0.9, 0.55, 0.25];
    const paths = [], last = new Array(n).fill(null);
    for (let o = 0; o < n; o++) paths.push(AGES.map(() => new Path2D()));
    for (const q of pts) {
      if (q.o < 0 || q.o >= n) continue;
      const age = now - q.t;
      const b = age < AGES[0] ? 0 : age < AGES[1] ? 1 : 2;
      const prev = last[q.o];
      if (prev && Math.hypot(q.x - prev.x, q.y - prev.y) < 3) {
        if (prev.b !== b) paths[q.o][b].moveTo(prev.x, prev.y);
        paths[q.o][b].lineTo(q.x, q.y);
      } else paths[q.o][b].moveTo(q.x, q.y);
      last[q.o] = { x: q.x, y: q.y, b };
    }
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = G.TRAIL_R * 2;
    for (let o = 0; o < n; o++) {
      ctx.strokeStyle = colourOf(players[o]);
      for (let b = 2; b >= 0; b--) { ctx.globalAlpha = ALPHA[b]; ctx.stroke(paths[o][b]); }
    }
    ctx.restore();
  }

  function drawStars(now) {
    for (const st of sim.stars) {
      if (!st.live) continue;
      ctx.save();
      ctx.translate(st.x, st.y);
      ctx.rotate(now / 900);
      shapePath(ctx, 'star', G.STAR_R * 1.15);
      ctx.fillStyle = COL.star;
      ctx.fill();
      ctx.lineWidth = 0.3;
      ctx.strokeStyle = COL.ballink;
      ctx.stroke();
      ctx.restore();
    }
  }

  /* Together: the cannon, turning as it fires. */
  function drawCannon() {
    const c = sim.cannon, x = sim.w / 2, y = sim.h / 2;
    ctx.save();
    ctx.strokeStyle = COL.warn;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(c.angle) * (G.CANNON_R + 2.2), y + Math.sin(c.angle) * (G.CANNON_R + 2.2));
    ctx.stroke();
    ctx.fillStyle = COL.ink;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(x, y, G.CANNON_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawWorld(now) {
    const ships = sim.ships;
    if (sim.mode === 'ball') drawPitch();
    if (sim.mode === 'paint' && sim.paint) drawPaint();
    if (sim.mode === 'race' && sim.course) drawCourse();
    if (sim.mode === 'king' && sim.zone) drawZone();
    if (sim.mode === 'trails') drawTrails();
    // each circle's track, faintly, and where a flying ship's next circle would be
    ctx.lineWidth = 0.35;
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i], p = players[i];
      if (!s.alive || !p) continue;
      ctx.strokeStyle = colourOf(p);
      if (s.mode === 'orbit') {
        ctx.globalAlpha = 0.22;
        ctx.beginPath();
        ctx.arc(s.cx, s.cy, G.ORBIT_R, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = colourOf(p);
        ctx.beginPath();
        ctx.arc(s.cx, s.cy, 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // with two buttons each, the circles either way, fainter
        const two = sim.buttons === 2;
        ctx.globalAlpha = two ? 0.09 : 0.13;
        ctx.setLineDash([1.2, 1.4]);
        ctx.beginPath();
        for (const d of two ? [1, -1] : [sim.spin]) {
          const c = G.centreFor(s.x, s.y, s.vx, s.vy, d);
          ctx.moveTo(c.x + G.ORBIT_R, c.y);
          ctx.arc(c.x, c.y, G.ORBIT_R, 0, Math.PI * 2);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.globalAlpha = 1;

    // trails
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i], p = players[i];
      if (!p) continue;
      // the last quarter second of the ship's path, by the game's clock
      const tr = trails[i] || (trails[i] = []);
      if (s.alive) {
        const lastPt = tr[tr.length - 1];
        if (!lastPt || Math.hypot(lastPt.x - s.x, lastPt.y - s.y) > 0.25) tr.push({ x: s.x, y: s.y, c: sim.clock });
      }
      while (tr.length && (sim.clock - tr[0].c > 0.24 || tr.length > 48)) tr.shift();
      if (tr.length < 2) continue;
      ctx.strokeStyle = colourOf(p);
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = G.SHIP_R * 0.75;
      ctx.beginPath();
      ctx.moveTo(tr[0].x, tr[0].y);
      for (let k = 1; k < tr.length; k++) ctx.lineTo(tr[k].x, tr[k].y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // spheres, one path per colour, fading ones apart
    const n = players.length;
    for (let pass = 0; pass < (themeDark ? 3 : 2); pass++) {
      for (let o = 0; o < n; o++) {
        ctx.beginPath();
        let any = false;
        for (const b of sim.bullets) {
          if (b.owner !== o || b.dead) continue;
          const fading = b.life - b.age < 0.9;
          if (pass === 0 && fading) continue;
          if (pass === 1 && !fading) continue;
          const r = pass === 2 ? G.BULLET_R * 2.1 : G.BULLET_R;
          ctx.moveTo(b.x + r, b.y);
          ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
          any = true;
        }
        if (!any) continue;
        ctx.fillStyle = colourOf(players[o]);
        ctx.globalAlpha = pass === 0 ? 1 : pass === 1 ? 0.45 : 0.16;
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // together: the arena's own spheres, dark with a glowing core, so that
    // no player's colour is mistaken for them
    if (sim.mode === 'coop') {
      const body = new Path2D(), core = new Path2D();
      let any = false;
      for (const b of sim.bullets) {
        if (b.dead || b.unit !== -1) continue;
        body.moveTo(b.x + G.BULLET_R * 1.1, b.y);
        body.arc(b.x, b.y, G.BULLET_R * 1.1, 0, Math.PI * 2);
        core.moveTo(b.x + G.BULLET_R * 0.5, b.y);
        core.arc(b.x, b.y, G.BULLET_R * 0.5, 0, Math.PI * 2);
        any = true;
      }
      if (any) {
        ctx.fillStyle = COL.ink;
        ctx.fill(body);
        ctx.fillStyle = COL.warn;
        ctx.fill(core);
      }
      if (sim.cannon) drawCannon();
    }
    if (sim.mode === 'collect') drawStars(now);
    if (sim.mode === 'ball') drawBalls();

    // ships
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i], p = players[i];
      if (!s.alive || !p) continue;
      let a = 1;
      if (s.safe > 0 && sim.phase === 'play' && !sim.practice && ['ships', 'coop', 'trails'].includes(sim.mode)) a = Math.floor(now / 90) % 2 ? 0.35 : 1;
      const fl = flashOf(p, now);
      ctx.globalAlpha = a;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.atan2(s.vy, s.vx));
      if (fl > 0) {
        ctx.globalAlpha = a * 0.35 * fl;
        ctx.fillStyle = colourOf(p);
        ctx.beginPath();
        ctx.arc(0, 0, G.SHIP_R * (1.6 + 1.2 * (1 - fl)), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = a;
      }
      shapePath(ctx, COLOURS[p.colour].shape, G.SHIP_R * 1.15);
      ctx.fillStyle = colourOf(p);
      ctx.fill();
      ctx.lineWidth = 0.45;
      ctx.strokeStyle = COL.arena;
      ctx.stroke();
      ctx.restore();
      if (sim.mode === 'tag' && i === sim.it) {
        // "it": a ring, and the fuse burning down round it
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.strokeStyle = COL.warn;
        ctx.lineWidth = 0.7;
        ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now / 120);
        ctx.beginPath();
        ctx.arc(0, 0, G.SHIP_R * 2.1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(0, 0, G.SHIP_R * 2.9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(sim.fuse / G.TAG_FUSE, 0, 1));
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;

    // sparks and shock waves
    for (const b of bits) {
      ctx.globalAlpha = Math.max(0, b.life / b.max);
      ctx.fillStyle = b.colour;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const r of rings) {
      ctx.globalAlpha = Math.max(0, r.life / r.max) * 0.8;
      ctx.strokeStyle = r.colour;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function flashOf(p, now) {
    const d = (now - (p.flash || 0)) / 260;
    return d >= 0 && d < 1 ? 1 - d : 0;
  }

  // how a seat's text turns to face the player sitting at that edge
  const FACE = [Math.PI, -Math.PI / 2, 0, Math.PI / 2];

  /* An arrow round a circle of radius r at (x, 0): clockwise, or mirrored
     anticlockwise. */
  function turnArrow(x, r, anti, colour) {
    ctx.save();
    ctx.translate(x, 0);
    if (anti) ctx.scale(-1, 1);
    const a0 = -Math.PI * 0.8, a1 = Math.PI * 0.45;
    ctx.strokeStyle = colour;
    ctx.fillStyle = colour;
    ctx.lineWidth = Math.max(2, r * 0.26);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.stroke();
    // the head, along the way the arc goes at its end
    const ex = Math.cos(a1) * r, ey = Math.sin(a1) * r, tx = -Math.sin(a1), ty = Math.cos(a1), h = r * 0.62;
    ctx.beginPath();
    ctx.moveTo(ex + tx * h * 0.9, ey + ty * h * 0.9);
    ctx.lineTo(ex - tx * h * 0.35 + Math.cos(a1) * h * 0.6, ey - ty * h * 0.35 + Math.sin(a1) * h * 0.6);
    ctx.lineTo(ex - tx * h * 0.35 - Math.cos(a1) * h * 0.6, ey - ty * h * 0.35 - Math.sin(a1) * h * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* Whether a seated player's button b is held down (a finger on it). */
  const seatHeld = (p, b) => fingerOn(p.id, b);

  /* A two-button seat: a pill, its left half turning left and its right
     half right, with the player's sign and points between them. */
  function drawPill(p, i, now, playing, out) {
    const rb = F.rb, L = seatHalf(), col = colourOf(p), fl = flashOf(p, now), dim = out ? 0.4 : 1;
    const pill = () => {
      ctx.beginPath();
      ctx.moveTo(-L + rb, -rb);
      ctx.lineTo(L - rb, -rb);
      ctx.arc(L - rb, 0, rb, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(-L + rb, rb);
      ctx.arc(-L + rb, 0, rb, Math.PI / 2, Math.PI * 1.5);
      ctx.closePath();
    };
    pill();
    ctx.fillStyle = COL.arena;
    ctx.globalAlpha = dim * 0.55;
    ctx.fill();
    ctx.fillStyle = col;
    ctx.globalAlpha = dim * 0.14;
    ctx.fill();
    // a half pressed a moment ago, or held while buttons are held
    for (const b of [0, 1]) {
      const lit = Math.max(p.flashB === b ? 0.45 * fl : 0, settings.hold && seatHeld(p, b) ? 0.3 : 0);
      if (!lit) continue;
      ctx.save();
      pill();
      ctx.clip();
      ctx.fillStyle = col;
      ctx.globalAlpha = dim * lit;
      ctx.fillRect(b ? 0 : -L, -rb, L, 2 * rb);
      ctx.restore();
    }
    ctx.globalAlpha = dim;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = col;
    pill();
    ctx.stroke();
    ctx.globalAlpha = dim * 0.45;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -rb);
    ctx.lineTo(0, rb);
    ctx.stroke();
    ctx.globalAlpha = dim;
    turnArrow(-L / 2 - rb * 0.2, rb * 0.38, true, col);
    turnArrow(L / 2 + rb * 0.2, rb * 0.38, false, col);
    // the sign, and in a match the points, on a disc over the middle line
    ctx.fillStyle = COL.arena;
    ctx.beginPath();
    ctx.arc(0, 0, rb * (playing ? 0.62 : 0.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(0, playing ? -rb * 0.26 : 0);
    ctx.rotate(-Math.PI / 2);
    shapePath(ctx, COLOURS[p.colour].shape, rb * (playing ? 0.22 : 0.3));
    ctx.fillStyle = col;
    ctx.fill();
    ctx.restore();
    if (playing && sim && sim.players[i] && sim.mode !== 'coop') {
      ctx.fillStyle = COL.ink;
      ctx.font = '600 ' + Math.round(rb * 0.42) + 'px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const score = sim.teamsOn ? sim.teams[sim.players[i].team].score : sim.players[i].score;
      ctx.fillText(String(score), 0, rb * 0.3);
    }
  }

  function drawSeats(now) {
    const playing = mode !== 'lobby';
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p.seat) continue;
      const q = seatXY(p.seat), rb = F.rb, col = colourOf(p);
      const ship = sim && sim.ships[i];
      const out = playing && ship && !ship.alive;
      const fl = flashOf(p, now);
      ctx.save();
      ctx.translate(q.x, q.y);
      ctx.rotate(FACE[p.seat.edge]);
      if (settings.buttons === 2) {
        drawPill(p, i, now, playing, out);
        ctx.restore();
        continue;
      }
      ctx.globalAlpha = out ? 0.4 : 1;
      ctx.beginPath();
      ctx.arc(0, 0, rb * (1 + 0.08 * fl), 0, Math.PI * 2);
      ctx.fillStyle = COL.arena;
      ctx.globalAlpha = (out ? 0.4 : 1) * 0.55;
      ctx.fill();
      ctx.fillStyle = col;
      ctx.globalAlpha = (out ? 0.4 : 1) * (0.14 + Math.max(0.45 * fl, settings.hold && seatHeld(p, 0) ? 0.3 : 0));
      ctx.fill();
      ctx.globalAlpha = out ? 0.4 : 1;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = col;
      ctx.stroke();
      // the player's sign, and in a match the points under it
      ctx.save();
      ctx.translate(0, playing ? -rb * 0.26 : 0);
      ctx.rotate(-Math.PI / 2);
      shapePath(ctx, COLOURS[p.colour].shape, rb * (playing ? 0.27 : 0.36));
      ctx.fillStyle = col;
      ctx.fill();
      ctx.restore();
      if (playing && sim && sim.players[i]) {
        ctx.fillStyle = COL.ink;
        ctx.font = '600 ' + Math.round(rb * 0.5) + 'px ' + FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const score = sim.teamsOn ? sim.teams[sim.players[i].team].score : sim.players[i].score;
        if (sim.mode !== 'coop') ctx.fillText(String(score), 0, rb * 0.36);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  let lastChips = null;   // where the score chips were last drawn, for the tests

  /* What the board shows: between rounds each player's (or team's) rounds;
     during one, how each is doing in the game being played. */
  function boardEntries() {
    const out = [];
    const n = players.length, live = sim.phase === 'play' && !sim.practice;
    const unitEntry = (u, text, dim) => sim.teamsOn
      ? { shape: null, colour: teamColour(u), text, dim }
      : { shape: players[u] ? COLOURS[players[u].colour].shape : 'circle', colour: unitColour(u), text, dim };
    const units = sim.tally.length;
    if (sim.mode === 'coop') {
      out.push({ shape: null, colour: COL.warn, text: clock(sim.phase === 'play' ? sim.roundTime : sim.survived) + (sim.spares ? '  +' + sim.spares : '') });
      return out;
    }
    if (live && sim.mode === 'paint') {
      const cells = sim.paintCols * sim.paintRows;
      out.push({ shape: null, colour: COL.muted, text: clock(G.PAINT_TIME - sim.roundTime) });
      for (let u = 0; u < units; u++) out.push(unitEntry(u, Math.round((100 * sim.tally[u]) / cells) + '%'));
      return out;
    }
    if (live && sim.mode === 'collect') {
      for (let u = 0; u < units; u++) out.push(unitEntry(u, String(sim.tally[u])));
      return out;
    }
    if (live && sim.mode === 'king') {
      for (let u = 0; u < units; u++) out.push(unitEntry(u, String(Math.floor(sim.tally[u]))));
      return out;
    }
    if (live && sim.mode === 'race') {
      const N = G.CHECKPOINTS;
      for (let i = 0; i < n; i++) out.push(unitEntry(i, Math.min(G.LAPS, Math.floor((sim.prog[i] || 0) / N) + 1) + '/' + G.LAPS));
      return out;
    }
    if (live && sim.mode === 'tag' && sim.it >= 0 && players[sim.it]) {
      out.push({ shape: COLOURS[players[sim.it].colour].shape, colour: COL.warn, text: String(Math.max(0, Math.ceil(sim.fuse))) });
      return out;
    }
    // the rounds won: teams; or the players without a seat (a seat shows its own)
    if (sim.teamsOn) for (const team of [0, 1]) out.push(unitEntry(team, String(sim.teams[team].score)));
    else players.forEach((p, i) => { if (!p.seat) out.push(unitEntry(i, String(sim.players[i] ? sim.players[i].score : 0), sim.ships[i] && !sim.ships[i].alive)); });
    return out;
  }

  /* The board: chips in a row, where no seat and no button is. */
  function drawBoard(entries) {
    if (!entries.length) return;
    const fs = clamp(F.lw * 0.022, 13, 18), h = fs * 1.9;
    ctx.font = '600 ' + fs + 'px ' + FONT;
    const widths = entries.map(e => ctx.measureText(e.text).width + (e.shape || e.colour ? h * 0.9 : 0) + fs * 1.1);
    const total = widths.reduce((a, b) => a + b + 4, 0);
    const spot = chipSpot(total, h);
    lastChips = { x: spot.x, y: spot.y, w: total, h };
    let x = spot.x;
    entries.forEach((e, k) => {
      const w = widths[k];
      ctx.globalAlpha = e.dim ? 0.45 : 1;
      ctx.fillStyle = COL.card;
      roundRect(x, spot.y, w, h, h / 2);
      ctx.fill();
      ctx.save();
      ctx.translate(x + h / 2, spot.y + h / 2);
      ctx.rotate(-Math.PI / 2);
      if (e.shape) shapePath(ctx, e.shape, fs * 0.42);
      else { ctx.beginPath(); ctx.arc(0, 0, fs * 0.36, 0, Math.PI * 2); }
      ctx.fillStyle = e.colour;
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = COL.ink;
      ctx.textAlign = 'left';
      ctx.fillText(e.text, x + h * 0.95, spot.y + h / 2 + 1);
      ctx.textAlign = 'center';
      x += w + 4;
    });
    ctx.globalAlpha = 1;
  }

  /* A place for a row of score chips w by h that covers no seat and not the
     pause button: the top or bottom middle, or a corner. */
  function chipSpot(w, h) {
    const m = 10;
    const seats = players.filter(p => p.seat).map(p => { const q = seatXY(p.seat); return toLayout(q.x, q.y); });
    const pb = byId('tg-pausebtn');
    const pr = pb && !pb.hidden ? { x: pb.offsetLeft, y: pb.offsetTop, w: pb.offsetWidth, h: pb.offsetHeight } : null;
    const top = m, bottom = F.lh - m - h, mid = (F.lw - w) / 2;
    const spots = [{ x: mid, y: top }, { x: mid, y: bottom }, { x: m, y: top }, { x: F.lw - m - w, y: top }, { x: m, y: bottom }, { x: F.lw - m - w, y: bottom }];
    const r = seatHalf() + 8;
    const free = (c) => seats.every(q => {
      const dx = Math.max(c.x - q.x, 0, q.x - (c.x + w)), dy = Math.max(c.y - q.y, 0, q.y - (c.y + h));
      return dx * dx + dy * dy > r * r;
    }) && (!pr || pr.x > c.x + w + 6 || pr.x + pr.w < c.x - 6 || pr.y > c.y + h + 6 || pr.y + pr.h < c.y - 6);
    return spots.find(free) || spots[0];
  }

  /* Text, upright as the screen is held. */
  function drawWords(now) {
    const cx = F.lw / 2, cy = F.lh / 2;
    const big = clamp(Math.min(F.lw, F.lh) * 0.2, 54, 150);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // the score of players without a seat, where no seat is
    lastChips = null;
    if (mode !== 'lobby' && sim && sim.mode === 'ball') {
      // football: each team's goals, large and faint, in the half it defends
      const ax = sim.axis === 'x', L = ax ? sim.w : sim.h, C = ax ? sim.h : sim.w;
      ctx.font = '600 ' + Math.round(clamp(C * V.k * 0.42, 40, 260)) + 'px ' + FONT;
      for (const team of [0, 1]) {
        const u = team ? L * 0.75 : L * 0.25;
        const q = ax ? worldToLayout(u, C / 2) : worldToLayout(C / 2, u);
        ctx.globalAlpha = 0.13;
        ctx.fillStyle = teamColour(team);
        ctx.fillText(String(sim.teams[team].score), q.x, q.y);
      }
      ctx.globalAlpha = 1;
    } else if (mode !== 'lobby' && sim) {
      drawBoard(boardEntries());
    }

    // race: the checkpoints' numbers, upright
    if (sim && sim.mode === 'race' && sim.course) {
      ctx.font = '600 ' + Math.round(clamp(V.k * G.CHECK_R * 0.9, 11, 28)) + 'px ' + FONT;
      ctx.fillStyle = COL.ink;
      ctx.globalAlpha = 0.7;
      sim.course.points.forEach((q, k) => { const l = worldToLayout(q.x, q.y); ctx.fillText(String(k + 1), l.x, l.y + 1); });
      ctx.globalAlpha = 1;
    }

    if (!sim) return;
    // while the round counts down: who is who, and the count
    if (sim.phase === 'countdown') {
      ctx.font = '600 ' + clamp(V.k * 3.4, 12, 18) + 'px ' + FONT;
      sim.ships.forEach((s, i) => {
        const p = players[i];
        const tag = p ? tagOf(p) : '';
        if (!tag) return;
        const q = worldToLayout(s.cx, s.cy);
        const w = ctx.measureText(tag).width + 14, h = 24;
        ctx.fillStyle = COL.card;
        roundRect(q.x - w / 2, q.y - h / 2, w, h, 8);
        ctx.fill();
        ctx.fillStyle = colourOf(p);
        ctx.fillText(tag, q.x, q.y + 1);
      });
      const n = Math.max(1, Math.ceil(G.COUNTDOWN - sim.t));
      const frac = (G.COUNTDOWN - sim.t) % 1;
      const scale = 1 + 0.25 * Math.max(0, frac - 0.7) / 0.3;
      ctx.font = '600 ' + Math.round(big * scale) + 'px ' + FONT;
      ctx.fillStyle = COL.ink;
      ctx.globalAlpha = 0.85;
      ctx.fillText(String(n), cx, cy);
      ctx.font = '500 ' + Math.round(big * 0.24) + 'px ' + FONT;
      ctx.fillStyle = COL.muted;
      ctx.fillText(sim.mode === 'ball' || sim.mode === 'coop' ? t('mode_' + sim.mode) : t('mode_' + sim.mode) + ' \u00b7 ' + t('round', { n: sim.round }), cx, cy - big * 0.72);
      ctx.globalAlpha = 1;
    } else if (sim.phase === 'play' && !sim.practice && sim.t < 0.7) {
      ctx.globalAlpha = 1 - sim.t / 0.7;
      ctx.font = '600 ' + Math.round(big * (1 + sim.t * 0.5)) + 'px ' + FONT;
      ctx.fillStyle = COL.ink;
      ctx.fillText(t('go'), cx, cy);
      ctx.globalAlpha = 1;
    }

    if (closingAt > 0 && now - closingAt < 2600 && sim.phase === 'play') {
      ctx.globalAlpha = Math.min(1, (2600 - (now - closingAt)) / 500);
      ctx.font = '600 ' + clamp(F.lw * 0.03, 15, 24) + 'px ' + FONT;
      ctx.fillStyle = COL.warn;
      ctx.fillText(t('closing'), cx, cy - big * 0.2);
      ctx.globalAlpha = 1;
    }

    // a round's or a match's end, or for a moment a goal
    const showBanner = banner && mode === 'play'
      && (banner.until ? now < banner.until : (sim.phase === 'roundEnd' || sim.phase === 'matchEnd'));
    if (showBanner) {
      const fs = clamp(Math.min(F.lw, F.lh) * 0.055, 18, 36);
      ctx.font = '600 ' + fs + 'px ' + FONT;
      const tw = ctx.measureText(banner.text).width;
      const w = tw + fs * (banner.shape ? 3.2 : 2), h = fs * 2.4;
      ctx.fillStyle = COL.card;
      roundRect(cx - w / 2, cy - h / 2, w, h, 14);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = banner.colour;
      ctx.stroke();
      let tx = cx;
      if (banner.shape) {
        ctx.save();
        ctx.translate(cx - w / 2 + fs * 1.15, cy);
        ctx.rotate(-Math.PI / 2);
        shapePath(ctx, banner.shape, fs * 0.45);
        ctx.fillStyle = banner.colour;
        ctx.fill();
        ctx.restore();
        tx = cx + fs * 0.6;
      }
      ctx.fillStyle = COL.ink;
      ctx.fillText(banner.text, tx, cy + 1);
    }
  }

  /* ── The loop ────────────────────────────────────────────────────────── */

  let last = 0, acc = 0;

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    pollPads();
    if (sim && !(mode === 'play' && paused)) {
      const slow = sim.phase === 'roundEnd' && sim.t < 0.45 ? 0.3 : 1;
      const fast = warp * (ff ? FF : 1), wasFf = ff, t0 = performance.now();
      acc += dt * slow * fast;
      let n = 0;
      while (acc >= G.STEP && n < 60 * fast) {
        tick();
        acc -= G.STEP;
        n++;
        // the round over, the rest of the frame at the normal speed; and a
        // slow device fast forwards as fast as it can, never in long frames
        if (wasFf && (!ff || performance.now() - t0 > 12)) { acc = 0; break; }
      }
      if (acc >= G.STEP) acc = 0;
      if (mode === 'play' && sim.phase === 'matchEnd' && sim.t > 0.9) showOver();
    }
    renderFf();
    tickEffects(dt);
    try { draw(now); } catch (e) { setLayout(); throw e; }
  }

  function tick() {
    applyInputs();
    for (let i = 0; i < players.length && i < sim.ships.length; i++) {
      if (players[i].kind === 'bot') G.botPlay(sim, i);
    }
    G.step(sim);
    if (ff && sim.phase !== 'play') setFf(false);   // the round's end at the normal speed, and heard
    if (sim.events.length) drain();
  }

  /* ── The lobby ───────────────────────────────────────────────────────── */

  function renderPlayers() {
    const list = byId('tg-players');
    if (!list) return;
    list.textContent = '';
    if (!players.length) {
      const li = document.createElement('li');
      li.className = 'tg-none';
      li.textContent = t('noPlayers');
      list.appendChild(li);
    }
    for (const p of players) {
      const li = document.createElement('li');
      li.className = 'tg-player';
      li.style.setProperty('--tg-c', colourOf(p));
      li.appendChild(shapeSvg(COLOURS[p.colour].shape, colourOf(p)));
      if (teamsNow()) {
        // teams: the team, a button that moves the player to the other one
        const tb = document.createElement('button');
        tb.type = 'button';
        tb.className = 'tg-pl-team';
        tb.textContent = t('team' + p.team);
        tb.setAttribute('aria-label', t('teamLabel', { how: howOf(p), team: t('teamName' + p.team) }));
        tb.addEventListener('click', (e) => {
          setTeam(p, 1 - p.team);
          if (e.detail === 0) {
            const again = byId('tg-players').querySelectorAll('.tg-pl-team')[players.indexOf(p)];
            if (again) again.focus({ preventScroll: true });
          }
        });
        li.appendChild(tb);
      } else {
        const name = document.createElement('span');
        name.className = 'tg-pl-name';
        name.textContent = nameOf(p);
        li.appendChild(name);
      }
      if (p.kind === 'bot') {
        const lv = document.createElement('button');
        lv.type = 'button';
        lv.className = 'tg-pl-level';
        lv.textContent = t(p.level);
        lv.setAttribute('aria-label', t('levelLabel', { name: labelOf(p), level: t(p.level) }));
        lv.addEventListener('click', (e) => {
          p.level = G.LEVELS[(G.LEVELS.indexOf(p.level) + 1) % G.LEVELS.length];
          const i = players.indexOf(p);
          if (sim && sim.practice && sim.players[i]) sim.players[i].bot = p.level;
          renderPlayers();
          // the keyboard's user keeps their place; after a tap, Enter starts
          if (e.detail === 0) {
            const again = byId('tg-players').querySelectorAll('.tg-pl-level')[players.filter(q => q.kind === 'bot').indexOf(p)];
            if (again) again.focus({ preventScroll: true });
          }
        });
        li.appendChild(lv);
      } else {
        const how = document.createElement('span');
        how.className = 'tg-pl-how';
        how.textContent = howOf(p);
        li.appendChild(how);
      }
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'tg-pl-x';
      const who = teamsNow() ? labelOf(p) + ', ' + howOf(p) : nameOf(p);
      x.setAttribute('aria-label', t('remove', { name: who }));
      x.title = t('remove', { name: who });
      x.textContent = '×';
      x.addEventListener('click', () => leave(p));
      li.appendChild(x);
      list.appendChild(li);
    }
    const start = byId('tg-start');
    if (start) start.setAttribute('aria-disabled', !enoughPlayers() || (teamsNow() && !teamsReady()) ? 'true' : 'false');
    const add = byId('tg-addbot');
    if (add) add.disabled = players.length >= G.MAX_PLAYERS;
  }

  function renderTargets() {
    document.querySelectorAll('[data-target]').forEach(b => {
      b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-target')) === settings.target));
    });
    document.querySelectorAll('[data-balls]').forEach(b => {
      b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-balls')) === settings.balls));
    });
    document.querySelectorAll('[data-teams]').forEach(b => {
      b.setAttribute('aria-pressed', String((b.getAttribute('data-teams') === '1') === settings.teams));
    });
    byId('tg-balls').hidden = !ballMode();
    byId('tg-teams').hidden = G.TEAMS[settings.mode] !== 'optional';
    byId('tg-target').hidden = settings.mode === 'coop';
    byId('tg-modename').textContent = t('mode_' + settings.mode);
    byId('tg-modedesc').textContent = t('desc_' + settings.mode);
    renderModes();
  }

  /* The list of games, in the dialog the Game button opens. */
  function renderModes() {
    const list = byId('tg-modelist');
    if (!list) return;
    list.textContent = '';
    for (const m of G.MODES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tg-modeitem';
      b.setAttribute('data-mode', m);
      b.setAttribute('aria-pressed', String(m === settings.mode));
      const name = document.createElement('span');
      name.className = 'tg-modeitem-name';
      name.textContent = t('mode_' + m);
      const desc = document.createElement('span');
      desc.className = 'tg-modeitem-desc';
      desc.textContent = t('desc_' + m);
      b.append(name, desc);
      list.appendChild(b);
    }
  }

  function setMode(m) {
    if (!G.MODES.includes(m)) return;
    settings.mode = m;
    saveSettings();
    renderTargets();
    renderPlayers();
    buildPractice();
  }

  let noteTimer = 0;
  function note(text) {
    const el = byId('tg-note');
    if (!el) return;
    el.textContent = text;
    clearTimeout(noteTimer);
    if (text) noteTimer = setTimeout(() => { el.textContent = ''; }, 4000);
  }

  function say(text) {
    const el = byId('tg-say');
    if (el) el.textContent = text;
  }

  /* ── Words on the page ───────────────────────────────────────────────── */

  function applyLang() {
    root.lang = lang;
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.getAttribute('data-t')); });
    document.querySelectorAll('[data-t-label]').forEach(el => {
      const s = t(el.getAttribute('data-t-label'));
      el.setAttribute('aria-label', s);
      el.title = s;
    });
    if (canvas) canvas.setAttribute('aria-label', t('arena'));
    byId('tg-lead-touch').hidden = !touchy;
    byId('tg-lead-keys').hidden = touchy && !fine;
    byId('tg-enter').hidden = touchy && !fine;
    renderHelp();
    renderSound();
    renderControls();
    renderFs();
    renderTargets();
    renderPlayers();
    setFf(ff);
    document.querySelectorAll('[name="tg-lang"]').forEach(r => { r.checked = r.value === lang; });
  }

  function renderHelp() {
    const body = byId('tg-help-body');
    if (!body) return;
    body.textContent = '';
    for (const [head, items] of HELP[lang]) {
      const h = document.createElement('h3');
      h.textContent = head;
      const ul = document.createElement('ul');
      for (const item of items) {
        const li = document.createElement('li');
        item.split(/\*\*(.+?)\*\*/).forEach((part, k) => {
          if (!part) return;
          if (k % 2) { const b = document.createElement('b'); b.textContent = part; li.appendChild(b); }
          else li.appendChild(document.createTextNode(part));
        });
        ul.appendChild(li);
      }
      body.append(h, ul);
    }
  }

  function renderSound() {
    const b = byId('tg-pause-sound');
    if (b) { b.textContent = settings.sound ? t('soundOn') : t('soundOff'); b.setAttribute('aria-pressed', String(settings.sound)); }
    const c = byId('tg-sound');
    if (c) c.checked = settings.sound;
    S.setOn(settings.sound);
  }

  /* The buttons: the settings' choices, the waiting room's words, and a
     line there that says how the buttons are set (and opens the settings). */
  function renderControls() {
    const two = settings.buttons === 2;
    document.querySelectorAll('[name="tg-buttons"]').forEach(r => { r.checked = Number(r.value) === settings.buttons; });
    document.querySelectorAll('[name="tg-spin"]').forEach(r => { r.checked = Number(r.value) === settings.spin; });
    document.querySelectorAll('[name="tg-hold"]').forEach(r => { r.checked = (r.value === '1') === settings.hold; });
    byId('tg-set-spin').disabled = two;
    for (const [id, key] of [['tg-lead-touch', 'leadTouch'], ['tg-lead-keys', 'leadKeys']]) {
      const el = byId(id);
      el.setAttribute('data-t', two ? key + '2' : key);
      el.textContent = t(el.getAttribute('data-t'));
    }
    const text = t('ctl' + settings.buttons + (settings.hold ? 'hold' : 'tap'), { way: t(settings.spin === -1 ? 'wayCcw' : 'wayCw') });
    const ctl = byId('tg-ctl');
    byId('tg-ctl-text').textContent = text;
    ctl.setAttribute('aria-label', t('ctlLabel', { text }));
    ctl.title = t('ctlLabel', { text });
  }

  /* A choice of the buttons, in the waiting room: kept, the seats made to
     fit (pills with two buttons each), the second buttons forgotten with
     one, and the waiting room set up again with it. */
  function setControls(change) {
    const was = settings.buttons;
    Object.assign(settings, change);
    saveSettings();
    if (settings.buttons !== was) {
      liftAll();
      if (settings.buttons === 1) for (const p of players) { p.control2 = null; p.kind2 = null; p.info2 = null; }
      respace();
      const w = waitingForSecond();
      note(w ? t('needPair', { name: labelOf(w) }) : '');
    }
    renderControls();
    renderPlayers();
    measure();
    if (mode === 'lobby') buildPractice();
  }

  /* ── Full screen, and the screen kept awake ──────────────────────────── */

  const fsEnabled = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  function toggleFullscreen() {
    try {
      let r;
      if (fsElement()) r = (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else r = (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
      if (r && r.catch) r.catch(() => {});
    } catch (e) { /* not here, then */ }
  }
  function renderFs() {
    const on = !!fsElement();
    for (const id of ['tg-fsbtn', 'tg-pause-fs', 'tg-set-fs']) {
      const b = byId(id);
      if (!b) continue;
      b.hidden = !fsEnabled();
      b.setAttribute('aria-pressed', String(on));
      if (id !== 'tg-fsbtn') b.textContent = on ? t('leaveFullscreen') : t('fullscreen');
      else { b.setAttribute('aria-label', on ? t('leaveFullscreen') : t('fullscreen')); b.title = b.getAttribute('aria-label'); }
    }
  }

  let lock = null;
  async function wake(on) {
    try {
      if (on && !lock && navigator.wakeLock && document.visibilityState === 'visible') {
        lock = await navigator.wakeLock.request('screen');
        lock.addEventListener('release', () => { lock = null; });
      } else if (!on && lock) {
        const l = lock;
        lock = null;
        await l.release();
      }
    } catch (e) { lock = null; }
  }

  /* ── Dialogs ─────────────────────────────────────────────────────────── */

  /* A dialog shown again goes to the top of the page's top layer. One left
     open when the page went into full screen lies under the full-screen page
     there (Safari, and Chrome with a window), so showing it again is how it
     comes back. */
  function openDialog(id) {
    const d = byId(id);
    if (!d) return;
    if (d.open) d.close();
    d.showModal();
  }
  function restack() {
    document.querySelectorAll('dialog[open]').forEach(d => { d.close(); d.showModal(); });
  }
  function closeDialogs() {
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
  }

  /* ── Start ───────────────────────────────────────────────────────────── */

  function init() {
    stage = byId('tg-stage');
    canvas = byId('tg-canvas');
    ctx = canvas.getContext('2d');
    loadSettings();
    lang = settings.lang || (/^sv\b/i.test(navigator.language || '') ? 'sv' : 'en');
    S.setOn(settings.sound);

    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('mousedown', onMouseDown);
    // a finger, a key or a mouse button let go anywhere, or the window left
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, onPointerUp, true);
    window.addEventListener('mouseup', onMouseUp, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', liftAll);
    stage.addEventListener('contextmenu', (e) => { if (!(e.target.closest && e.target.closest('.tg-card'))) e.preventDefault(); });
    // the mouse's side buttons go back and forward a page: not here
    for (const type of ['mouseup', 'pointerup', 'auxclick']) {
      stage.addEventListener(type, (e) => { if (e.button === 3 || e.button === 4 || e.button === 1) e.preventDefault(); });
    }
    window.addEventListener('keydown', onKeyDown, true);
    // A button clicked or tapped lets go of the focus, so that Enter and
    // Space go to the game rather than to it again (a click by key has
    // detail 0 and keeps it).
    document.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('.tg button, .tg-dialog button');
      if (b && e.detail > 0) setTimeout(() => { if (document.activeElement === b) b.blur(); }, 0);
    }, true);
    // A dialog closing gives the focus back to the button that opened it;
    // after a tap or a click, let go of that too, or Enter would open the
    // dialog again rather than start the match. By the keyboard it stays.
    let byPointer = false;
    window.addEventListener('pointerdown', () => { byPointer = true; }, true);
    window.addEventListener('keydown', () => { byPointer = false; }, true);
    document.querySelectorAll('dialog').forEach(d => d.addEventListener('close', () => {
      if (!byPointer) return;
      setTimeout(() => { const f = document.activeElement; if (f && f !== document.body && f.blur) f.blur(); }, 0);
    }));
    for (const type of ['touchend', 'pointerup', 'click']) window.addEventListener(type, () => S.unlock(), true);

    byId('tg-start').addEventListener('click', startMatch);
    byId('tg-addbot').addEventListener('click', () => {
      const p = join('bot', null, {}, null);
      if (p) p.level = 'normal';
    });
    document.querySelectorAll('[data-target]').forEach(b => b.addEventListener('click', () => {
      settings.target = Number(b.getAttribute('data-target'));
      saveSettings();
      renderTargets();
    }));
    // the game: picked from the list; the waiting room plays it
    byId('tg-modebtn').addEventListener('click', () => openDialog('tg-modes'));
    byId('tg-modelist').addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-mode]');
      if (!b) return;
      setMode(b.getAttribute('data-mode'));
      byId('tg-modes').close();
    });
    document.querySelectorAll('[data-teams]').forEach(b => b.addEventListener('click', () => {
      settings.teams = b.getAttribute('data-teams') === '1';
      saveSettings();
      renderTargets();
      renderPlayers();
      buildPractice();
    }));
    document.querySelectorAll('[data-balls]').forEach(b => b.addEventListener('click', () => {
      settings.balls = Number(b.getAttribute('data-balls'));
      saveSettings();
      renderTargets();
      buildPractice();
    }));
    byId('tg-helpbtn').addEventListener('click', () => openDialog('tg-help'));
    byId('tg-setbtn').addEventListener('click', () => openDialog('tg-settings'));
    byId('tg-fsbtn').addEventListener('click', toggleFullscreen);
    byId('tg-pause-fs').addEventListener('click', toggleFullscreen);
    byId('tg-set-fs').addEventListener('click', toggleFullscreen);
    byId('tg-pausebtn').addEventListener('click', () => pause(true));
    byId('tg-ffbtn').addEventListener('click', () => setFf(!ff));
    byId('tg-resume').addEventListener('click', () => pause(false));
    byId('tg-endmatch').addEventListener('click', toLobby);
    byId('tg-again').addEventListener('click', startMatch);
    byId('tg-toplayers').addEventListener('click', toLobby);
    byId('tg-pause-sound').addEventListener('click', () => { settings.sound = !settings.sound; saveSettings(); renderSound(); });
    byId('tg-sound').addEventListener('change', (e) => { settings.sound = e.target.checked; saveSettings(); renderSound(); });
    document.querySelectorAll('[name="tg-lang"]').forEach(r => r.addEventListener('change', () => {
      if (!r.checked) return;
      lang = r.value;
      settings.lang = lang;
      saveSettings();
      applyLang();
    }));
    // the buttons: how many, which way one turns, tapped or held
    document.querySelectorAll('[name="tg-buttons"]').forEach(r => r.addEventListener('change', () => { if (r.checked) setControls({ buttons: Number(r.value) }); }));
    document.querySelectorAll('[name="tg-spin"]').forEach(r => r.addEventListener('change', () => { if (r.checked) setControls({ spin: Number(r.value) }); }));
    document.querySelectorAll('[name="tg-hold"]').forEach(r => r.addEventListener('change', () => { if (r.checked) setControls({ hold: r.value === '1' }); }));
    byId('tg-ctl').addEventListener('click', () => openDialog('tg-settings'));
    document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { const d = b.closest('dialog'); if (d) d.close(); }));
    document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));
    // into or out of full screen: the words, and an open dialog on top again
    for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(type, () => { renderFs(); restack(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { liftAll(); if (mode === 'play' && !paused) pause(true); }
      else if (mode !== 'lobby') wake(true);
    });

    // the theme: the page's colours are CSS variables, read again on a switch
    new MutationObserver(readColours).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    let lastAspect = 0;
    const onResize = () => {
      measure();
      if (mode === 'lobby') {
        const box = arenaBox(), a = box.w / box.h;
        if (!sim || Math.abs(a - lastAspect) / a > 0.02) { lastAspect = a; buildPractice(); }
      }
    };
    new ResizeObserver(() => onResize()).observe(stage);
    window.addEventListener('orientationchange', () => setTimeout(onResize, 60));
    if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', onResize);

    applyLang();
    renderTargets();
    readColours();
    measure();
    buildPractice();
    lastAspect = (() => { const b = arenaBox(); return b.w / b.h; })();
    showCards();
    requestAnimationFrame(loop);
  }

  /* ── For the tests ───────────────────────────────────────────────────── */

  function inspect() {
    const r = stage.getBoundingClientRect();
    return {
      mode, paused, lang, touchy, game: settings.mode, balls: settings.balls, teams: settings.teams, best: Object.assign({}, settings.best),
      ff, ffShown, ffSpeed: ff ? FF : 1,
      controls: { spin: settings.spin, buttons: settings.buttons, hold: settings.hold },
      frame: { lw: F.lw, lh: F.lh, angle: F.angle, pw: F.pw, ph: F.ph, rb: F.rb, half: seatHalf() },
      players: players.map((p, i) => {
        const seat = p.seat ? seatXY(p.seat) : null;
        const at = seat ? toLayout(seat.x, seat.y) : null;
        // with two buttons each, the middle of each half of the seat, left and right
        const halves = seat && settings.buttons === 2 ? [-1, 1].map(k => {
          const a = FACE[p.seat.edge], d = k * F.rb * 1.2;
          const l = toLayout(seat.x + d * Math.cos(a), seat.y + d * Math.sin(a));
          return { x: l.x + r.left, y: l.y + r.top };
        }) : null;
        return {
          id: p.id, colour: COLOURS[p.colour].en, shape: COLOURS[p.colour].shape, kind: p.kind, control: p.control, control2: p.control2,
          waiting: waitingForSecond() === p,
          level: p.level, how: howOf(p), team: p.team, seat: p.seat ? { edge: p.seat.edge, f: p.seat.f } : null,
          seatAt: at ? { x: at.x + r.left, y: at.y + r.top } : null, halves,
          score: sim && !sim.practice && sim.players[i] ? sim.players[i].score : 0,
          held: sim && sim.players[i] ? sim.players[i].held : 0,
        };
      }),
      sim: sim ? {
        practice: sim.practice, phase: sim.phase, round: sim.round, roundTime: sim.roundTime, t: sim.t,
        game: sim.mode, axis: sim.axis, teams: sim.teams.map(q => q.score), winTeam: sim.winTeam, champTeam: sim.champTeam,
        teamsOn: sim.teamsOn, tally: Array.from(sim.tally), it: sim.it, fuse: sim.fuse, spares: sim.spares, survived: sim.survived,
        stars: sim.stars.map(q => ({ live: q.live, x: q.x, y: q.y })), zone: sim.zone ? { x: sim.zone.x, y: sim.zone.y, holder: sim.zone.holder } : null,
        prog: Array.from(sim.prog), trail: sim.trail.length, hazards: sim.bullets.filter(b => b.unit === -1).length,
        painted: sim.paint ? sim.paint.reduce((a, v) => a + (v >= 0 ? 1 : 0), 0) : 0,
        balls: sim.balls.map(b => { const q = worldToLayout(b.x, b.y); return { live: b.live, x: b.x, y: b.y, vx: b.vx, vy: b.vy, screen: { x: q.x + r.left, y: q.y + r.top } }; }),
        w: sim.w, h: sim.h, target: sim.target, winner: sim.winner, champion: sim.champion, closing: sim.closing,
        bullets: sim.bullets.length, spin: sim.spin, buttons: sim.buttons, hold: sim.hold,
        course: sim.course ? sim.course.points.map(q => ({ x: q.x, y: q.y })) : null,
        ships: sim.ships.map(s => {
          const q = worldToLayout(s.x, s.y);
          return { alive: s.alive, mode: s.mode, spin: s.spin, x: s.x, y: s.y, th: s.th, safe: s.safe, taps: s.taps, screen: { x: q.x + r.left, y: q.y + r.top } };
        }),
      } : null,
      view: { k: V.k, ox: V.ox, oy: V.oy },
      chips: mode === 'lobby' ? null : lastChips,
    };
  }

  const test = {
    seed(n) { nextSeed = n >>> 0; },
    warp(k) { warp = clamp(Number(k) || 1, 0.1, 50); },
    /* the round ends now: every ship but the i'th is gone (and it is not) */
    finishRound(i) {
      if (!sim || sim.practice || !sim.ships[i]) return false;
      sim.ships[i].alive = true;
      sim.ships[i].safe = Math.max(sim.ships[i].safe, G.SETTLE + 0.5);   // it lasts the moment it must
      sim.ships.forEach((s, k) => { if (k !== i && s.alive) { s.alive = false; sim.events.push({ type: 'die', i: k, by: i, x: s.x, y: s.y }); } });
      return true;
    },
    /* no one is hurt, for checks that need a round to last */
    shield(on) { if (sim) sim.ships.forEach(s => { s.safe = on ? 1e9 : 0; }); },
    /* player i's ship gone from the round now, as if hit */
    out(i) {
      const s = sim && !sim.practice ? sim.ships[i] : null;
      if (!s || !s.alive) return false;
      s.alive = false;
      sim.events.push({ type: 'die', i, by: -1, x: s.x, y: s.y });
      return true;
    },
    /* player i's button b down, then up at once: a tap */
    tap(i, b) { const p = players[i]; if (p) { buttonDown(p, b || 0, false); buttonUp(p, b || 0); } },
    /* the round to u (a player, or with teams a team) at the next steps,
       by the rules of the game being played */
    win(u) {
      if (!sim || sim.practice) return false;
      switch (sim.mode) {
        case 'ball': return test.goal(u);
        case 'paint': sim.tally[u] = 1e9; sim.roundTime = Math.max(sim.roundTime, G.PAINT_TIME); return true;
        case 'collect': sim.tally[u] = G.collectGoal(sim); return true;
        case 'king': sim.tally[u] = G.KING_GOAL; return true;
        case 'race': sim.prog[u] = G.CHECKPOINTS * G.LAPS; return true;
        case 'coop': sim.spares = 0; sim.ships.forEach(s => { s.alive = false; s.respawn = 99; }); return true;
        default: return test.finishRound(u);   // the last ship, tag, light trails: everyone else is gone
      }
    },
    /* football: a ball into the goal that team attacks, scored at the next step */
    goal(team) {
      if (!sim || sim.mode !== 'ball' || !sim.balls.length) return false;
      const b = sim.balls.find(q => q.live) || sim.balls[0];
      const end = team ? 0 : 1, c = G.goalCentre(sim, end);
      b.live = true; b.vx = 0; b.vy = 0;
      if (sim.axis === 'x') { b.x = end ? sim.w + 0.5 : -0.5; b.y = c.y; } else { b.x = c.x; b.y = end ? sim.h + 0.5 : -0.5; }
      return true;
    },
  };

  return { init, inspect, test };
})();
