// Regole: lettura del foglio, turni di una persona, cambi, differenze, riepilogo. Nessuna grafica, nessuna rete.
(function (g) {
  const FASCE = ['Mattino', 'Pomeriggio', 'Notte'];
  const ORE = [[8, 14], [14, 20], [20, 8]]; // la notte finisce il giorno dopo
  const orario = f => ORE[f].join('-');
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

  const pulisci = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  const chiave = s => pulisci(pulisci(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ''));
  const nomeBello = s => pulisci(s).toLowerCase().replace(/(^|[\s'’.-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

  const due = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${due(m)}-${due(d)}`;
  const utc = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const giornoSett = s => utc(s).getUTCDay();
  const piu = (s, n) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); };
  const distanza = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
  const esiste = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d; };

  function csv(t) {
    const righe = []; let r = [], c = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const x = t[i];
      if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; }
      else if (x === '"') q = true;
      else if (x === ',') { r.push(c); c = ''; }
      else if (x === '\n') { r.push(c); righe.push(r); r = []; c = ''; }
      else if (x !== '\r') c += x;
    }
    if (c || r.length) { r.push(c); righe.push(r); }
    return righe;
  }

  // Elenco delle schede visibili, dalla pagina htmlview del foglio
  function schede(html) {
    const f = [], re = /items\.push\(\{name: "((?:[^"\\]|\\.)*)"[\s\S]*?gid: "(\d+)"/g; let m;
    while ((m = re.exec(html))) f.push({
      nome: m[1].replace(/\\x([0-9a-f]{2})|\\u([0-9a-f]{4})|\\(.)/gi, (_, a, b, c) => c ?? String.fromCharCode(parseInt(a || b, 16))),
      gid: m[2]
    });
    return f;
  }

  function periodo(nome) {
    const k = chiave(nome);
    const a = k.match(/\b20\d\d\b/) || k.match(/\b\d\d\b/);
    let mese = 0;
    for (const p of k.split(' ')) { const i = p.length > 2 ? MESI.findIndex(x => x.toUpperCase().startsWith(p.slice(0, 3))) : -1; if (i >= 0) { mese = i + 1; break; } }
    return { anno: a ? (+a[0] < 100 ? 2000 + +a[0] : +a[0]) : 0, mese };
  }

  function anno(p, d, m, sett, oggi) {
    if (p.anno) { const k = p.mese ? m - p.mese : 0; return p.anno + (k < -6 ? 1 : k > 6 ? -1 : 0); }
    const y = +oggi.slice(0, 4);
    const c = [y, y + 1, y - 1].filter(a => esiste(a, m, d)).sort((a, b) => Math.abs(distanza(oggi, iso(a, m, d))) - Math.abs(distanza(oggi, iso(b, m, d))));
    return c.find(a => sett !== undefined && giornoSett(iso(a, m, d)) === sett) ?? c[0] ?? y;
  }

  // Una scheda → { giorni: { '2027-01-04': [[mattino],[pomeriggio],[notte]] }, avvisi }
  function leggi(testo, nome, oggi) {
    const p = periodo(nome), giorni = {}, avvisi = [], sett = {}, viste = {};
    let date = null, piena = false;
    for (const riga of csv(testo)) {
      const celle = riga.map(pulisci);
      if (!celle.some(Boolean)) continue;
      piena = true;
      const et = chiave(celle[0]);
      const f = FASCE.findIndex(x => et.startsWith(x.toUpperCase().slice(0, 4)));
      if (f < 0) {
        const trovate = {};
        celle.forEach((c, i) => {
          const g = GIORNI.findIndex(x => chiave(c) === chiave(x)); if (g >= 0) sett[i] = g;
          const m = c.match(/^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?$/); if (!m) return;
          const d = +m[1], me = +m[2], y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : anno(p, d, me, sett[i], oggi);
          if (!esiste(y, me, d)) { avvisi.push(`${nome}: la data ${c} non esiste`); return; }
          const s = iso(y, me, d);
          if (sett[i] !== undefined && giornoSett(s) !== sett[i]) avvisi.push(`${nome}: il ${c} è scritto sotto ${GIORNI[sett[i]]}, ma è ${GIORNI[giornoSett(s)]}`);
          trovate[i] = s; giorni[s] = giorni[s] || [[], [], []]; viste[s] = viste[s] || new Set();
        });
        if (Object.keys(trovate).length) date = trovate;
        else if (date && celle.slice(1).some(Boolean) && !celle.some(c => GIORNI.some(x => chiave(x) === chiave(c)))) avvisi.push(`${nome}: riga non riconosciuta («${celle.find(Boolean)}»)`);
        continue;
      }
      if (!date) { avvisi.push(`${nome}: ci sono turni senza data`); continue; }
      for (const i in date) { giorni[date[i]][f] = (riga[i] ?? '').split(/[+,;&\/\n]/).map(pulisci).filter(Boolean); viste[date[i]].add(f); }
      celle.forEach((c, i) => { if (i && c && !date[i]) avvisi.push(`${nome}: «${c}» non ha una data`); });
    }
    if (piena && !Object.keys(giorni).length) avvisi.push(`${nome}: non trovo le date`);
    const mancano = Object.keys(viste).filter(s => viste[s].size < 3);
    if (mancano.length) avvisi.push(`${nome}: ${mancano.length === 1 ? 'un giorno non ha' : mancano.length + ' giorni non hanno'} tutte e tre le righe dei turni`);
    return { giorni, avvisi: [...new Set(avvisi)] };
  }

  // Se una data sta in due schede vale quella del suo mese (se non è vuota)
  function unisci(lette) {
    const giorni = {}, forte = {};
    for (const { nome, dati } of lette) {
      const p = periodo(nome);
      for (const s in dati.giorni) {
        const v = dati.giorni[s], n = v.flat().length ? (p.mese === +s.slice(5, 7) ? 2 : 1) : 0;
        if (!(s in giorni) || n > forte[s]) { giorni[s] = v; forte[s] = n; }
      }
    }
    return giorni;
  }

  const eLui = (nome, chi) => chiave(nome).split(' ').includes(chi);
  function quasi(a, b) { // una sola lettera di differenza
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
  }
  function refusi(giorni, chi) {
    const r = [];
    for (const s of Object.keys(giorni).sort()) giorni[s].forEach((c, f) => c.forEach(n => {
      if (chiave(n).split(' ').some(x => quasi(x, chi))) r.push(`${+s.slice(8)}/${+s.slice(5, 7)} ${FASCE[f]}: c'è scritto «${n}», forse è ${nomeBello(chi)}`);
    }));
    return r;
  }

  function turni(giorni, chi) {
    const t = [];
    for (const s of Object.keys(giorni).sort()) giorni[s].forEach((c, f) => {
      if (c.some(n => eLui(n, chi))) t.push({ data: s, fascia: f, con: c.filter(n => !eLui(n, chi)) });
    });
    return t;
  }

  // Chi c'è prima e dopo (salta i turni consecutivi della stessa persona). null = giorno non ancora nel foglio
  function cambi(giorni, chi, data, fascia) {
    const cella = n => { const g = Math.floor(n / 3); return giorni[piu(data, g)]?.[n - g * 3] ?? null; };
    const suo = n => (cella(n) || []).some(x => eLui(x, chi));
    let a = fascia - 1, b = fascia + 1;
    while (suo(a)) a--; while (suo(b)) b++;
    return { prima: cella(a), dopo: cella(b) };
  }

  // Giorni senza turni, solo nei mesi in cui la persona compare (altrimenti non è riposo: non è nel foglio)
  function riposi(giorni, chi) {
    const t = turni(giorni, chi), lavora = new Set(t.map(x => x.data)), mesi = new Set(t.map(x => x.data.slice(0, 7)));
    return Object.keys(giorni).sort().filter(s => mesi.has(s.slice(0, 7)) && !lavora.has(s) && giorni[s].some(c => c.length));
  }

  // Calendario iCalendar: turni con orario, riposi per tutta la giornata
  function ics(giorni, chi, adesso) {
    const g = s => s.replace(/-/g, ''), testo = s => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
    const elenco = a => a === null ? 'non ancora nel foglio' : a.length ? a.map(nomeBello).join(' e ') : 'nessuno';
    const stamp = adesso.toISOString().replace(/[-:]|\.\d+/g, ''), r = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Turni//IT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Turni PS', 'X-WR-TIMEZONE:Europe/Rome', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
      'BEGIN:VTIMEZONE', 'TZID:Europe/Rome', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19810329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT', 'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19961027T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE'];
    const evento = (uid, righe) => r.push('BEGIN:VEVENT', `UID:${uid}@turni-${chi.toLowerCase()}`, 'DTSTAMP:' + stamp, ...righe, 'END:VEVENT');
    for (const t of turni(giorni, chi)) {
      const [a, b] = ORE[t.fascia], c = cambi(giorni, chi, t.data, t.fascia);
      evento(`${t.data}-${t.fascia}`, [
        `DTSTART;TZID=Europe/Rome:${g(t.data)}T${due(a)}0000`, `DTEND;TZID=Europe/Rome:${g(b > a ? t.data : piu(t.data, 1))}T${due(b)}0000`,
        'SUMMARY:' + testo(FASCE[t.fascia] + (t.con.length ? ' con ' + elenco(t.con) : '')),
        'DESCRIPTION:' + testo(`${t.con.length ? 'Con ' + elenco(t.con) : 'Nessun altro in turno'}\nPrima: ${elenco(c.prima)}\nDopo: ${elenco(c.dopo)}`)]);
    }
    for (const s of riposi(giorni, chi)) evento(s + '-r', ['DTSTART;VALUE=DATE:' + g(s), 'DTEND;VALUE=DATE:' + g(piu(s, 1)), 'SUMMARY:Riposo', 'TRANSP:TRANSPARENT']);
    r.push('END:VCALENDAR');
    // righe di 75 byte al massimo (le lettere accentate valgono di più)
    return r.map(x => { const o = []; let c = '', n = 0; for (const y of x) { const k = y.charCodeAt(0) > 127 ? 4 : 1; if (n + k > 74) { o.push(c); c = ' '; n = 1; } c += y; n += k; } return [...o, c].join('\r\n'); }).join('\r\n') + '\r\n';
  }

  const foto = (giorni, chi) => ({ giorni: Object.keys(giorni), turni: Object.fromEntries(turni(giorni, chi).map(t => [t.data + '|' + t.fascia, t.con])) });

  // Differenze fra due foto, da oggi in avanti
  function confronta(prima, ora, oggi) {
    const p = new Set(prima.giorni), o = new Set(ora.giorni), via = [], agg = [], altro = [], mesi = {};
    const pezzi = k => ({ data: k.split('|')[0], fascia: +k.split('|')[1] });
    const firma = c => c.map(chiave).sort().join('+');
    for (const s of o) if (s >= oggi && !p.has(s)) mesi[s.slice(0, 7)] = mesi[s.slice(0, 7)] || 0;
    for (const k in ora.turni) {
      const t = pezzi(k); if (t.data < oggi) continue;
      if (!p.has(t.data)) mesi[t.data.slice(0, 7)]++;
      else if (!(k in prima.turni)) agg.push({ ...t, con: ora.turni[k] });
      else if (firma(prima.turni[k]) !== firma(ora.turni[k])) altro.push({ tipo: 'colleghi', ...t, con: ora.turni[k], era: prima.turni[k] });
    }
    for (const k in prima.turni) { const t = pezzi(k); if (t.data >= oggi && o.has(t.data) && !(k in ora.turni)) via.push(t); }
    const sposta = (v, a) => { via.splice(via.indexOf(v), 1); agg.splice(agg.indexOf(a), 1); altro.push({ tipo: 'spostato', data: a.data, fascia: a.fascia, con: a.con, da: v }); };
    for (const v of [...via]) { const a = agg.find(x => x.data === v.data); if (a) sposta(v, a); }
    if (via.length === 1 && agg.length === 1) sposta(via[0], agg[0]);
    return [
      ...Object.keys(mesi).sort().map(m => ({ tipo: 'mese', data: m + '-01', n: mesi[m] })),
      ...[...agg.map(x => ({ tipo: 'aggiunto', ...x })), ...via.map(x => ({ tipo: 'tolto', ...x })), ...altro].sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.fascia - b.fascia)
    ];
  }

  function pasqua(y) {
    const a = y % 19, b = y / 100 | 0, c = y % 100, d = b >> 2, e = b % 4, f = (b + 8) / 25 | 0, g2 = (b - f + 1) / 3 | 0, h = (19 * a + b - d - g2 + 15) % 30,
      i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = (a + 11 * h + 22 * l) / 451 | 0, n = h + l - 7 * m + 114;
    return iso(y, n / 31 | 0, n % 31 + 1);
  }
  // 01-22: nel foglio è colorato come festivo (patrono). 10-04: San Francesco, festa nazionale dal 2026
  const FISSE = ['01-01', '01-06', '01-22', '04-25', '05-01', '06-02', '08-15', '10-04', '11-01', '12-08', '12-25', '12-26'];
  const festa = s => FISSE.includes(s.slice(5)) || s === piu(pasqua(+s.slice(0, 4)), 1) || s === pasqua(+s.slice(0, 4));
  const festivo = s => festa(s) || [0, 6].includes(giornoSett(s));

  function riepilogo(t) {
    const con = {};
    t.forEach(x => x.con.forEach(n => { const k = chiave(n); con[k] = con[k] || { nome: nomeBello(n), n: 0 }; con[k].n++; }));
    return { tot: t.length, giorni: new Set(t.map(x => x.data)).size, fasce: [0, 1, 2].map(f => t.filter(x => x.fascia === f).length), festivi: t.filter(x => festivo(x.data)).length, condivisi: t.filter(x => x.con.length).length, con: Object.values(con).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome)) };
  }

  const C = { FASCE, ORE, orario, riposi, ics, MESI, GIORNI, pulisci, chiave, nomeBello, iso, giornoSett, piu, distanza, csv, schede, periodo, leggi, unisci, eLui, refusi, turni, cambi, foto, confronta, festa, festivo, riepilogo, pasqua };
  if (typeof module !== 'undefined') module.exports = C; else g.C = C;
})(globalThis);
