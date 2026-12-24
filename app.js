{
  let CHI = ''; // cognome, dal link privato (?p=)
  const OGNI = 15 * 60e3; // rilegge il foglio ogni 15 minuti e quando si torna sull'app
  const $ = i => document.getElementById(i);
  const { FASCE, MESI, GIORNI } = C;
  const mem = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* memoria non disponibile */ } } };
  const el = (tag, o = {}, ...figli) => {
    const e = document.createElement(tag);
    for (const k in o) k === 'class' ? e.className = o[k] : k === 'su' ? e.addEventListener('click', o[k]) : e.setAttribute(k, o[k]);
    e.append(...figli.flat().filter(x => x !== null && x !== undefined && x !== false)); return e;
  };
  const oggi = () => { const d = new Date(); return C.iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
  const nomi = a => a.map(C.nomeBello).join(' e ');
  const lunga = s => `${GIORNI[C.giornoSett(s)]} ${+s.slice(8)} ${MESI[s.slice(5, 7) - 1]}`;
  const maiusc = s => s[0].toUpperCase() + s.slice(1);
  const art = (p, s) => [1, 8, 11].includes(+s.slice(8)) ? `${p}l’${+s.slice(8)}` : `${p} ${+s.slice(8)}`; // dall’11, all’8
  const nomeMese = m => `${MESI[m.slice(5) - 1]} ${m.slice(0, 4)}`;
  const altroMese = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), m.slice(5) - 1 + n, 1)); return C.iso(d.getUTCFullYear(), d.getUTCMonth() + 1, 1).slice(0, 7); };

  let foglio = '', dati = null, mese = '', filtro = 'tutti', errore = '', occupato = false, ultimo = 0;
  const K = () => `turni:${foglio}:${CHI}`;
  const idDa = s => (String(s).match(/\/d\/([\w-]{20,})/) || String(s).match(/^([\w-]{20,})$/) || [])[1] || '';

  // ---- lettura del foglio
  async function prendi(url, tipo) {
    const r = await fetch(url, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout?.(20000) });
    if (!r.ok) throw Error(r.status === 404 ? 'il foglio non esiste più' : r.status === 401 || r.status === 403 ? 'il foglio non è più aperto a chi ha il link' : 'Google risponde con errore ' + r.status);
    if (!(r.headers.get('content-type') || '').includes(tipo)) throw Error('il foglio non è più aperto a chi ha il link');
    return r.text();
  }
  async function leggiFoglio() {
    if (occupato || !foglio) return;
    occupato = true; ultimo = Date.now(); $('aggiorna').disabled = true; $('stato').textContent = 'Leggo il foglio…';
    const id = foglio;
    try {
      const base = `https://docs.google.com/spreadsheets/d/${id}/`;
      const elenco = C.schede(await prendi(base + 'htmlview', 'text/html'));
      if (!elenco.length) throw Error('non trovo le schede del foglio');
      const avvisi = [], lette = [];
      await Promise.all(elenco.map(async s => {
        try { const d = C.leggi(await prendi(`${base}export?format=csv&gid=${s.gid}`, 'text/csv'), s.nome, oggi()); avvisi.push(...d.avvisi); lette.push({ nome: s.nome, dati: d }); }
        catch (e) { avvisi.push(`${s.nome}: non letta, ${spiega(e)}`); }
      }));
      if (!lette.some(x => Object.keys(x.dati.giorni).length)) throw Error(avvisi[0] || 'non trovo turni nel foglio');
      const nuovi = C.unisci(lette);
      avvisi.push(...C.refusi(nuovi, CHI));
      if (id !== foglio) return;
      const visto = dati?.visto;
      dati = { giorni: { ...dati?.giorni, ...nuovi }, avvisi, quando: Date.now() }; // i mesi tolti dal foglio restano consultabili
      dati.visto = visto || C.foto(dati.giorni, CHI);
      errore = ''; mem.set(K(), dati);
    } catch (e) { errore = spiega(e); }
    finally { occupato = false; $('aggiorna').disabled = false; mostra(); }
  }
  const spiega = e => e.name === 'TypeError' || e.name === 'TimeoutError' ? 'manca la connessione o Google non risponde' : e.message;

  // ---- schermate
  function mostra() {
    $('collega').hidden = !!foglio; $('aggiorna').hidden = !foglio;
    $('corpo').hidden = !dati;
    if (!foglio) { $('stato').textContent = ''; return; }
    const ora = dati && new Date(dati.quando).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    $('stato').textContent = errore ? (dati ? `Non aggiornato: ${errore}. Vedi i turni letti il ${ora}.` : `Non riesco a leggere il foglio: ${errore}.`) : dati ? `Letto dal foglio il ${ora}` : 'Leggo il foglio…';
    if (!dati) return;
    const t = C.turni(dati.giorni, CHI), g = oggi(), prox = t.find(x => x.data >= g);
    const primo = Object.keys(dati.giorni).sort()[0].slice(0, 7), fine = Object.keys(dati.giorni).sort().at(-1).slice(0, 7);
    if (!mese) { const m = g.slice(0, 7); mese = prox ? prox.data.slice(0, 7) : m < primo ? primo : m > fine ? fine : m; }
    testata(t, prox, g); avvisi(); modifiche(g);
    const tm = t.filter(x => x.data.startsWith(mese));
    if (!['tutti', 'condivisi'].includes(filtro) && !tm.some(x => x.con.some(n => C.chiave(n) === filtro))) filtro = 'tutti';
    const rip = C.riposi(dati.giorni, CHI).filter(s => s.startsWith(mese));
    griglia(tm, rip, g, primo, fine); filtri(tm); agenda(tm, rip, g); riepilogo(tm, rip);
  }
  const passa = x => filtro === 'tutti' || (filtro === 'condivisi' ? x.con.length > 0 : x.con.some(n => C.chiave(n) === filtro));
  const insieme = c => c.length ? 'Con ' + nomi(c) : 'Nessun altro in turno';

  function testata(t, p, g) {
    $('testa').className = p ? 'f' + p.fascia : '';
    if (!p) { $('prossimo').replaceChildren(el('strong', {}, 'Nessun turno in arrivo'), el('span', {}, 'Compare qui appena il foglio viene aggiornato.')); return; }
    const n = C.distanza(g, p.data), stessi = t.filter(x => x.data === p.data);
    $('prossimo').replaceChildren(
      el('strong', {}, maiusc(lunga(p.data)), el('br'), stessi.map(x => FASCE[x.fascia]).join(' e ')),
      el('span', {}, `Ore ${stessi.map(x => C.orario(x.fascia)).join(' e ')}`),
      el('span', {}, `${n === 0 ? 'Oggi' : n === 1 ? 'Domani' : `Fra ${n} giorni`}. ${insieme([...new Set(stessi.flatMap(x => x.con))])}.`));
  }
  function avvisi() {
    $('avvisi').hidden = !dati.avvisi.length;
    $('avvisi').replaceChildren(el('h2', {}, 'Da controllare nel foglio'), el('ul', {}, dati.avvisi.map(a => el('li', {}, a))));
  }
  function modifiche(g) {
    const ora = C.foto(dati.giorni, CHI), d = C.confronta(dati.visto, ora, g);
    $('modifiche').hidden = !d.length;
    if (!d.length) return;
    const qui = x => `${maiusc(lunga(x.data))}, ${FASCE[x.fascia].toLowerCase()}`;
    const frase = { mese: x => `${maiusc(nomeMese(x.data.slice(0, 7)))}: ${x.n === 0 ? 'nuovi giorni, nessun turno' : x.n === 1 ? '1 nuovo turno' : x.n + ' nuovi turni'}`, aggiunto: x => `${qui(x)}: turno aggiunto`, tolto: x => `${qui(x)}: turno tolto`, spostato: x => `${qui(x.da)}: spostato a ${lunga(x.data)}, ${FASCE[x.fascia].toLowerCase()}`, colleghi: x => `${qui(x)}: ${x.con.length ? 'ora con ' + nomi(x.con) : 'ora nessun altro in turno'}${x.era.length ? ` (prima ${nomi(x.era)})` : ''}` };
    $('modifiche').replaceChildren(el('h2', {}, 'Novità dall’ultima volta'), el('ul', {}, d.map(x => el('li', {}, frase[x.tipo](x)))),
      el('button', { type: 'button', su: () => { dati.visto = ora; mem.set(K(), dati); mostra(); } }, 'Ho visto'));
  }
  function griglia(tm, rip, g, primo, fine) {
    $('titolo').textContent = nomeMese(mese);
    $('indietro').disabled = mese <= primo; $('avanti').disabled = mese >= fine;
    $('oggi').hidden = mese === g.slice(0, 7) || g.slice(0, 7) < primo || g.slice(0, 7) > fine;
    const inizio = mese + '-01', vuoti = (C.giornoSett(inizio) + 6) % 7, n = C.distanza(inizio, altroMese(mese, 1) + '-01');
    const celle = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'].map(x => el('span', {}, x));
    for (let i = 0; i < vuoti; i++) celle.push(el('span'));
    for (let i = 0; i < n; i++) {
      const s = C.piu(inizio, i), suoi = tm.filter(x => x.data === s), c = dati.giorni[s];
      celle.push(el('button', { type: 'button', class: [C.festivo(s) && 'fest', s === g && 'oggi', !c && 'vuoto'].filter(Boolean).join(' '), 'aria-label': `${lunga(s)}${s === g ? ', oggi' : ''}: ${suoi.length ? suoi.map(x => `${FASCE[x.fascia]}, ${insieme(x.con)}`).join('; ') : rip.includes(s) ? 'riposo' : 'nessun turno'}`, su: () => apri(s) },
        el('span', { class: 'num' }, String(i + 1)),
        suoi.map(x => el('i', { class: `f${x.fascia}${passa(x) ? '' : ' no'}` }, FASCE[x.fascia].slice(0, 3) + (x.con.length ? '+' + x.con.length : ''))),
        rip.includes(s) && el('em', {}, 'Riposo')));
    }
    $('griglia').replaceChildren(...celle);
  }
  function filtri(tm) {
    const voci = [['tutti', 'Tutti'], ['condivisi', 'Condivisi'], ...C.riepilogo(tm).con.map(x => [C.chiave(x.nome), 'Con ' + x.nome])];
    $('filtri').hidden = !tm.length;
    $('filtri').replaceChildren(...voci.map(([k, n]) => el('button', { type: 'button', 'aria-pressed': String(filtro === k), su: () => { filtro = k; mostra(); $('filtri').querySelector('[aria-pressed=true]').focus(); } }, n)));
  }
  function agenda(tm, rip, g) {
    const v = tm.filter(passa), out = [], r = filtro === 'tutti' ? rip : []; let sett = '', fino = '';
    for (const s of [...new Set([...v.map(x => x.data), ...r])].sort()) {
      const lun = C.piu(s, -((C.giornoSett(s) + 6) % 7)), dom = C.piu(lun, 6);
      if (lun !== sett) { sett = lun; out.push(el('h3', {}, `Settimana ${art('dal', lun)} ${lun.slice(5, 7) !== dom.slice(5, 7) ? MESI[lun.slice(5, 7) - 1] + ' ' : ''}${art('al', dom)} ${MESI[dom.slice(5, 7) - 1]}`)); }
      if (r.includes(s)) { // giorni di riposo di fila, nella stessa settimana, in una riga sola
        if (s <= fino) continue;
        fino = s; while (fino < dom && r.includes(C.piu(fino, 1))) fino = C.piu(fino, 1);
        out.push(el('p', { class: 'riposo' + (fino < g ? ' passato' : '') }, el('b', {}, 'Riposo'), fino === s ? ` ${GIORNI[C.giornoSett(s)]} ${+s.slice(8)}` : ` da ${GIORNI[C.giornoSett(s)]} ${+s.slice(8)} a ${GIORNI[C.giornoSett(fino)]} ${+fino.slice(8)}`));
        continue;
      }
      out.push(el('button', { type: 'button', class: 'data' + (s < g ? ' passato' : ''), su: () => apri(s) },
        el('span', { class: 'quando' }, el('b', {}, String(+s.slice(8))), el('small', {}, GIORNI[C.giornoSett(s)])),
        el('span', { class: 'cose' }, v.filter(x => x.data === s).map(x => el('span', { class: 'turno f' + x.fascia }, el('b', {}, `${FASCE[x.fascia]} ${C.orario(x.fascia)}`), el('span', {}, insieme(x.con)))))));
    }
    if (!v.length) out.push(el('p', { class: 'nota' }, tm.length ? 'Nessun turno condiviso in questo mese.' : `Nessun turno di ${C.nomeBello(CHI)} a ${nomeMese(mese)}.`));
    $('agenda').replaceChildren(...out);
  }
  function riepilogo(tm, rip) {
    const r = C.riepilogo(tm); $('riepilogo').hidden = !tm.length;
    const voci = [['Turni', r.tot], ['Giorni di lavoro', r.giorni], ['Giorni di riposo', rip.length], ['Mattine', r.fasce[0]], ['Pomeriggi', r.fasce[1]], ['Notti', r.fasce[2]], ['Weekend e festivi', r.festivi], ['Condivisi', r.condivisi]];
    $('riepilogo').replaceChildren(el('h2', {}, `Riepilogo di ${nomeMese(mese)}`), el('dl', {}, voci.map(([a, b]) => el('div', {}, el('dt', {}, a), el('dd', {}, String(b))))),
      el('p', {}, r.con.length ? 'In turno più spesso con: ' + r.con.slice(0, 5).map(x => `${x.nome} (${x.n})`).join(', ') + '.' : 'Nessun turno condiviso in questo mese.'));
  }
  function apri(s) {
    const c = dati.giorni[s], suoi = C.turni({ [s]: c || [[], [], []] }, CHI), elenco = a => a === null ? 'non ancora nel foglio' : a.length ? nomi(a) : 'nessuno';
    const cambio = suoi.length ? C.cambi(dati.giorni, CHI, s, suoi[0].fascia) : null, ult = suoi.length ? C.cambi(dati.giorni, CHI, s, suoi.at(-1).fascia) : null;
    $('gcorpo').replaceChildren(...[
      el('h2', { id: 'gtit' }, `${maiusc(lunga(s))}`), C.festa(s) && el('p', { class: 'cambio' }, 'Festivo'),
      C.riposi(dati.giorni, CHI).includes(s) && el('p', {}, dati.giorni[C.piu(s, -1)]?.[2].some(n => C.eLui(n, CHI)) ? 'Riposo. La notte prima finisce alle 8.' : 'Riposo tutto il giorno.'),
      ...(c ? c.map((n, f) => { const suo = suoi.find(x => x.fascia === f); return el('div', { class: 'fascia' + (suo ? ` suo f${f}` : '') }, el('b', {}, `${FASCE[f]} ${C.orario(f)}${suo ? ', ' + C.nomeBello(CHI) : ''}`), suo ? insieme(suo.con) : elenco(n)); }) : [el('p', {}, 'Questo giorno non è ancora nel foglio.')]),
      cambio && el('p', { class: 'cambio' }, `Prima di ${C.nomeBello(CHI)}: ${elenco(cambio.prima)}. Dopo: ${elenco(ult.dopo)}.`),
      el('button', { type: 'button', su: () => $('giorno').close() }, 'Chiudi')].filter(Boolean));
    $('giorno').showModal();
  }

  // ---- calendario a cui iscriversi (lo prepara lo script Google in calendario/)
  function calendario() {
    const c = new URLSearchParams(location.search).get('c') || mem.get('turni-cal') || '';
    if (!/^[\w-]{30,}$/.test(c)) return;
    mem.set('turni-cal', c);
    const u = new URL(location.href); if (u.searchParams.get('c') !== c) { u.searchParams.set('c', c); history.replaceState(null, '', u); }
    const w = `script.google.com/macros/s/${c}/exec`;
    $('calendario').hidden = false; $('cal-apple').href = 'webcal://' + w;
    $('cal-copia').addEventListener('click', async () => { try { await navigator.clipboard.writeText('https://' + w); $('cal-esito').textContent = 'Link copiato.'; } catch { $('cal-esito').textContent = 'https://' + w; } });
  }

  // ---- avvio
  function collega(id, chi) {
    foglio = id; CHI = chi; dati = mem.get(K()); mese = ''; errore = ''; mem.set('turni-foglio', [id, chi]);
    const u = new URL(location.href); if (u.searchParams.get('f') !== id || C.chiave(u.searchParams.get('p')) !== chi) { u.searchParams.set('f', id); u.searchParams.set('p', chi.toLowerCase()); history.replaceState(null, '', u); } // così l'icona sulla Home conserva il link
    mostra(); leggiFoglio();
  }
  $('modulo').addEventListener('submit', e => { e.preventDefault(); const id = idDa($('link').value.trim()), chi = C.chiave($('cognome').value); id && chi ? collega(id, chi) : $('errlink').textContent = 'Questo non sembra il link di un foglio Google.'; });
  $('aggiorna').addEventListener('click', leggiFoglio);
  const vai = m => { mese = m; mostra(); };
  $('indietro').addEventListener('click', () => vai(altroMese(mese, -1)));
  $('avanti').addEventListener('click', () => vai(altroMese(mese, 1)));
  $('oggi').addEventListener('click', () => vai(oggi().slice(0, 7)));
  $('giorno').addEventListener('click', e => { if (e.target === $('giorno')) $('giorno').close(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - ultimo > 60e3) leggiFoglio(); });
  setInterval(() => { if (!document.hidden) leggiFoglio(); }, OGNI);
  const q = new URLSearchParams(location.search), m = mem.get('turni-foglio') || [];
  const id = idDa(q.get('f') || '') || m[0], chi = C.chiave(q.get('p')) || m[1];
  id && chi ? collega(id, chi) : mostra();
  calendario();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
}
