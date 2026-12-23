/* Made-up books, kept with real vouchers so that they always add up, and
   written as the SIE 4 file an accounting program would export.

   Nothing here is anyone's bookkeeping: the companies do not exist, and their
   numbers are chosen to reach the rules the page has. */
'use strict';

const HIGH = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■';

/** Text to bytes in the character set SIE prescribes. */
function cp437(text) {
  return Uint8Array.from(text, (character) => {
    const code = character.codePointAt(0);
    if (code < 128) return code;
    const at = HIGH.indexOf(character);
    if (at < 0) throw new Error('not in CP437: ' + character);
    return 128 + at;
  });
}

const cents = (kronor) => Math.round(kronor * 100);

class Books {
  constructor(name, orgnr, extra = []) {
    this.name = name;
    this.orgnr = orgnr;
    this.extra = extra;            // header lines of the file, as they are
    this.names = new Map();
    this.years = [];
  }

  /** Name accounts: { 1930: 'Företagskonto', … }. */
  accounts(names) {
    for (const [account, name] of Object.entries(names)) this.names.set(account, name);
    return this;
  }

  /** Begin a year. What the one before ended with is what this one opens with. */
  year(from, to) {
    const before = this.years.at(-1);
    this.years.push({ from, to, opening: new Map(before ? this.closing(before) : []), vouchers: [] });
    return this;
  }

  /** Book a voucher: rows of [account, kronor], which must balance. */
  book(date, text, ...rows) {
    const sum = rows.reduce((total, [, amount]) => total + cents(amount), 0);
    if (sum) throw new Error(`the voucher does not balance by ${sum / 100}: ${text}`);
    for (const [account] of rows) if (!this.names.has(String(account))) throw new Error('no name for ' + account);
    this.years.at(-1).vouchers.push({ date, text, rows: rows.map(([a, b]) => [String(a), cents(b)]) });
    return this;
  }

  turnover(year) {
    const sums = new Map();
    for (const { rows } of year.vouchers) {
      for (const [account, amount] of rows) sums.set(account, (sums.get(account) || 0) + amount);
    }
    return sums;
  }

  closing(year) {
    const sums = new Map(year.opening);
    for (const [account, amount] of this.turnover(year)) {
      if (/^[12]/.test(account)) sums.set(account, (sums.get(account) || 0) + amount);
    }
    return sums;
  }

  result(year) {
    return new Map([...this.turnover(year)].filter(([account]) => /^[3-8]/.test(account)));
  }

  /** The year's result so far, in kronor, with plus for a profit. */
  profit() {
    return -[...this.result(this.years.at(-1))].filter(([account]) => !/^899/.test(account))
      .reduce((sum, [, amount]) => sum + amount, 0) / 100;
  }

  /** Book the result against equity, as the last voucher of a year. */
  close(date) {
    const profit = this.profit();
    return this.book(date, 'Årets resultat', [8999, profit], [2099, -profit]);
  }

  /**
   * The SIE file.
   *
   * @param {Object} [opts] - years: how many (two), vouchers: written or not,
   *   type: the SIE type
   */
  sie({ years = 2, vouchers = true, type = 4, last = this.years.length - 1 } = {}) {
    const money = (amount) => (amount / 100).toFixed(2);
    const day = (date) => date.replace(/-/g, '');
    const shown = [];
    for (let i = 0; i < years && last - i >= 0; i++) shown.push([i ? -i : 0, this.years[last - i]]);
    const lines = ['#FLAGGA 0', '#PROGRAM "Exempelprogrammet" 1.0', '#FORMAT PC8', `#GEN ${day(this.years[last].to)}`,
                   `#SIETYP ${type}`, ...this.extra, `#ORGNR ${this.orgnr}`, `#FNAMN "${this.name}"`];
    for (const [index, year] of shown) lines.push(`#RAR ${index} ${day(year.from)} ${day(year.to)}`);
    for (const [account, name] of [...this.names].sort()) lines.push(`#KONTO ${account} "${name}"`);
    for (const [index, year] of shown) {
      for (const [account, amount] of [...year.opening].sort()) lines.push(`#IB ${index} ${account} ${money(amount)}`);
      for (const [account, amount] of [...this.closing(year)].sort()) lines.push(`#UB ${index} ${account} ${money(amount)}`);
      for (const [account, amount] of [...this.result(year)].sort()) lines.push(`#RES ${index} ${account} ${money(amount)}`);
    }
    if (vouchers) {
      shown[0][1].vouchers.forEach(({ date, text, rows }, index) => {
        lines.push(`#VER A ${index + 1} ${day(date)} "${text}"`, '{');
        for (const [account, amount] of rows) lines.push(`   #TRANS ${account} {} ${money(amount)}`);
        lines.push('}');
      });
    }
    return lines.join('\r\n') + '\r\n';
  }
}

const COMMON = {
  1510: 'Kundfordringar', 1630: 'Avräkning för skatter och avgifter (skattekonto)', 1650: 'Momsfordran',
  1710: 'Förutbetalda hyreskostnader', 1930: 'Företagskonto', 2081: 'Aktiekapital',
  2091: 'Balanserad vinst eller förlust', 2099: 'Årets resultat', 2440: 'Leverantörsskulder',
  2510: 'Skatteskulder', 2650: 'Redovisningskonto för moms', 2710: 'Personalskatt',
  2731: 'Avräkning lagstadgade sociala avgifter', 2898: 'Outtagen vinstutdelning', 2920: 'Upplupna semesterlöner',
  3041: 'Försäljning tjänster 25% sv', 3740: 'Öres- och kronutjämning', 4600: 'Legoarbeten och underentreprenader',
  5010: 'Lokalhyra', 5410: 'Förbrukningsinventarier', 6530: 'Redovisningstjänster', 7210: 'Löner till tjänstemän',
  7510: 'Lagstadgade sociala avgifter', 7832: 'Avskrivningar på inventarier', 8311: 'Ränteintäkter från bank',
  8410: 'Räntekostnader för långfristiga skulder', 8811: 'Avsättning till periodiseringsfond',
  8910: 'Skatt som belastar årets resultat', 8999: 'Årets resultat', 2110: 'Periodiseringsfonder',
};

/** A small consulting company with a broken financial year, four years on file. */
function consultant() {
  const b = new Books('Exempelkonsult i Uppsala AB', '559999-9983', ['#FTYP AB']);
  b.accounts({ ...COMMON, 1220: 'Inventarier och verktyg', 1229: 'Ackumulerade avskrivningar på inventarier' });
  const turnover = [812000, 1264500.5, 1987350.25, 2214600.62];
  for (let i = 0; i < 4; i++) {
    const [y, z] = [2022 + i, 2023 + i];
    b.year(`${y}-07-01`, `${z}-06-30`);
    if (i === 0) {
      b.book(`${y}-07-01`, 'Aktiekapital', [1930, 50000], [2081, -50000]);
      b.book(`${y}-08-01`, 'Inventarier', [1220, 86400], [1930, -86400]);
    } else {
      const before = -b.years.at(-1).opening.get('2099') / 100;
      b.book(`${y}-10-20`, 'Omföring av resultat', [2099, before], [2091, -before]);
      if (i === 2) b.book(`${y}-10-20`, 'Utdelning', [2091, 100000], [1930, -100000]);
    }
    if (i === 3) b.book(`${y}-08-14`, 'Dator', [1220, 31990.4], [1930, -31990.4]);
    b.book(`${z}-01-31`, 'Försäljning', [1510, 187500.5], [1930, turnover[i] - 187500.5], [3041, -turnover[i]]);
    if (i) b.book(`${y}-07-20`, 'Betalda kundfordringar', [1930, 187500.5], [1510, -187500.5]);
    const wages = [180000, 610000, 840000, 890000][i];
    b.book(`${z}-02-28`, 'Löner', [7210, wages], [7510, wages * 0.3142], [1930, -wages * 1.3142]);
    b.book(`${z}-03-31`, 'Omkostnader', [5010, 180000], [6530, 38500], [5410, 18440.4], [1930, -236940.4]);
    const wear = i === 3 ? 17280 + 6398.08 : 17280;        // five years, the computer's too
    b.book(`${z}-06-30`, 'Avskrivningar', [7832, wear], [1229, -wear]);
    b.book(`${z}-06-30`, 'Ränta', [1930, 4210.42], [8311, -4210.42]);
    b.book(`${z}-06-30`, 'Leverantörsskuld', [4600, 34120.75], [2440, -34120.75]);
    if (i) b.book(`${y}-07-31`, 'Betald leverantörsskuld', [2440, 34120.75], [1930, -34120.75]);
    const tax = Math.max(0, Math.round(b.profit() * 0.206));
    if (tax) b.book(`${z}-06-30`, 'Skatt', [8910, tax], [2510, -tax]);
    b.book(`${z}-06-30`, 'Betald preliminärskatt', [2510, i === 3 ? 60000 : tax], [1930, -(i === 3 ? 60000 : tax)]);
    b.close(`${z}-06-30`);
  }
  return b;
}

/**
 * A workshop where most of what a small company can have has happened: assets
 * bought, sold, traded in, moved and written up; loans with a long and a short
 * part; new shares at a premium; a dividend.
 */
function workshop() {
  const b = new Books('Verkstaden i Exempelstad AB', '559999-9991', ['#FTYP AB']);
  b.accounts({
    ...COMMON,
    1110: 'Byggnader', 1119: 'Ackumulerade avskrivningar på byggnader', 1130: 'Mark',
    1138: 'Uppskrivning av mark', 1180: 'Pågående nyanläggningar', 1210: 'Maskiner',
    1219: 'Ackumulerade avskrivningar på maskiner', 1240: 'Bilar', 1249: 'Ackumulerade avskrivningar på bilar',
    1010: 'Utvecklingsprogram', 1060: 'Hyresrätter', 1069: 'Ackumulerade avskrivningar på hyresrätter',
    1350: 'Andelar och värdepapper i andra företag', 1358: 'Ackumulerade nedskrivningar av andelar',
    1380: 'Andra långfristiga fordringar', 1460: 'Lager av handelsvaror',
    2085: 'Uppskrivningsfond', 2086: 'Reservfond', 2097: 'Fri överkursfond',
    2350: 'Lån hos kreditinstitut', 2390: 'Övriga långfristiga skulder', 2417: 'Kortfristig del av lån hos kreditinstitut',
    3001: 'Försäljning varor 25% sv', 3970: 'Vinst vid avyttring av anläggningstillgångar', 4010: 'Inköp varor',
    4960: 'Förändring av lager av handelsvaror', 7821: 'Avskrivningar på byggnader', 7831: 'Avskrivningar på maskiner',
    7834: 'Avskrivningar på bilar', 7816: 'Avskrivningar på hyresrätter', 8270: 'Nedskrivning av andelar',
    7973: 'Förlust vid avyttring av maskiner',
  });
  b.year('2024-01-01', '2024-12-31');
  b.book('2024-01-01', 'Bildande', [1930, 1100000], [2081, -100000], [2086, -20000], [2091, -980000]);
  b.book('2024-01-02', 'Fastighet', [1110, 2000000], [1130, 300000], [2350, -1500000], [1930, -800000]);
  b.book('2024-01-02', 'Maskiner', [1210, 800000.5], [1930, -800000.5]);
  b.book('2024-01-02', 'Bil', [1240, 300000], [1930, -300000]);
  b.book('2024-01-02', 'Hyresrätt', [1060, 90000], [1930, -90000]);
  b.book('2024-02-01', 'Aktier', [1350, 100000], [1930, -100000]);
  b.book('2024-02-01', 'Utlåning', [1380, 50000], [1930, -50000]);
  b.book('2024-06-01', 'Ritningar till utbyggnad', [1180, 150000], [1930, -150000]);
  b.book('2024-06-30', 'Försäljning', [1930, 6200000], [3001, -6200000]);
  b.book('2024-06-30', 'Inköp', [4010, 3300000], [1930, -3300000]);
  b.book('2024-06-30', 'Löner', [7210, 1100000], [7510, 345620], [1930, -1445620]);
  b.book('2024-12-31', 'Lager', [1460, 500000], [4960, -500000]);
  b.book('2024-12-31', 'Avskrivningar', [7821, 80000], [1119, -80000], [7831, 160000.1], [1219, -160000.1],
         [7834, 60000], [1249, -60000], [7816, 9000], [1069, -9000]);
  b.book('2024-12-31', 'Nästa års amortering', [2350, 150000], [2417, -150000]);
  b.book('2024-12-31', 'Skatt', [8910, 250000], [2510, -250000]);
  b.close('2024-12-31');
  b.year('2025-01-01', '2025-12-31');
  const before = -b.years.at(-1).opening.get('2099') / 100;
  b.book('2025-05-10', 'Stämmans beslut', [2099, before], [2091, -(before - 200000)], [2898, -200000]);
  b.book('2025-05-20', 'Betald utdelning', [2898, 200000], [1930, -200000]);
  b.book('2025-02-01', 'Betald skatt', [2510, 250000], [1930, -250000]);
  b.book('2025-03-01', 'Nyemission', [1930, 200000], [2081, -50000], [2097, -150000]);
  b.book('2025-03-15', 'Utbyggnaden klar', [1110, 150000], [1180, -150000]);
  b.book('2025-04-01', 'Ny maskin', [1210, 350000], [1930, -350000]);
  b.book('2025-05-01', 'Såld maskin', [1930, 90000], [1219, 80000], [1210, -200000], [7973, 30000]);
  b.book('2025-06-01', 'Inbyte av bil', [1240, 400000], [1240, -300000], [1249, 90000], [7834, 30000], [1249, -30000],
         [1930, -180000], [3970, -10000]);
  b.book('2025-06-01', 'Uppskrivning av mark', [1138, 200000], [2085, -200000]);
  b.book('2025-06-30', 'Aktieägartillskott till fond', [2091, 5000], [2086, -5000]);
  b.book('2025-06-30', 'Utlåning', [1380, 20000], [1930, -20000]);
  b.book('2025-09-30', 'Återbetalt', [1930, 10000], [1380, -10000]);
  b.book('2025-06-30', 'Försäljning', [1930, 7100000.4], [1510, 400000], [3001, -7500000.4]);
  b.book('2025-06-30', 'Inköp', [4010, 3900000], [1930, -3900000]);
  b.book('2025-06-30', 'Löner', [7210, 1300000], [7510, 408460], [1930, -1708460]);
  b.book('2025-12-31', 'Lager', [1460, 45000], [4960, -45000]);
  b.book('2025-12-31', 'Amortering', [2417, 150000], [1930, -150000]);
  b.book('2025-12-31', 'Nästa års amortering', [2350, 150000], [2417, -150000]);
  b.book('2025-12-31', 'Ränta', [8410, 61250.75], [1930, -61250.75]);
  b.book('2025-12-31', 'Avskrivningar', [7821, 86000], [1119, -86000], [7831, 190000.1], [1219, -190000.1],
         [7834, 80000], [1249, -80000], [7816, 9000], [1069, -9000]);
  b.book('2025-12-31', 'Nedskrivning av aktier', [8270, 25000], [1358, -25000]);
  b.book('2025-12-31', 'Skatt', [8910, 290000], [2510, -290000]);
  b.close('2025-12-31');
  return b;
}

/** A company in its first year, with a loss and no result booked against equity. */
function newcomer() {
  const b = new Books('Nystartat i Exempelby AB', '559888-8880', ['#FTYP AB']);
  b.accounts({ ...COMMON, 1250: 'Datorer', 1259: 'Ackumulerade avskrivningar på datorer' });
  b.year('2025-03-10', '2025-12-31');
  b.book('2025-03-10', 'Aktiekapital', [1930, 25000], [2081, -25000]);
  b.book('2025-04-01', 'Dator', [1250, 18000], [1930, -18000]);
  b.book('2025-06-30', 'Försäljning', [1930, 40000], [3041, -40000]);
  b.book('2025-06-30', 'Omkostnader', [5410, 6000], [6530, 52000], [1930, -43000], [2440, -15000]);
  b.book('2025-12-31', 'Avskrivning', [7832, 6000], [1259, -6000]);
  return b;
}

module.exports = { Books, cp437, consultant, workshop, newcomer };

/* `node books.js` writes the example company the page has a button for. */
if (require.main === module) {
  const { writeFileSync } = require('fs');
  const { join } = require('path');
  writeFileSync(join(__dirname, '..', 'exempel', 'exempelkonsult.se'), cp437(consultant().sie({ years: 4 })));
}
