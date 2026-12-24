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
  const nomi = a => a.map(C.nomeBello).join(', ').replace(/, ([^,]*)$/, ' e $1');
  const lunga = s => `${GIORNI[C.giornoSett(s)]} ${+s.slice(8)} ${MESI[s.slice(5, 7) - 1]}`;
  const maiusc = s => s[0].toUpperCase() + s.slice(1);
  const art = (p, s) => [1, 8, 11].includes(+s.slice(8)) ? `${p}l’${+s.slice(8)}` : `${p} ${+s.slice(8)}`; // dall’11, all’8
  const nomeMese = m => `${MESI[m.slice(5) - 1]} ${m.slice(0, 4)}`;
  const altroMese = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), m.slice(5) - 1 + n, 1)); return C.iso(d.getUTCFullYear(), d.getUTCMonth() + 1, 1).slice(0, 7); };

  let foglio = '', dati = null, mese = '', filtro = mem.get('turni-filtro') || 'tutti', passati = false, errore = '', occupato = false, ultimo = 0;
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
    if (!mese) { const m = g.slice(0, 7); mese = prox && filtro !== 'tutti' ? prox.data.slice(0, 7) : m < primo ? primo : m > fine ? fine : m; }
    testata(t, prox, g); avvisi(); modifiche(g);
    const tm = t.filter(x => x.data.startsWith(mese));
    const rip = C.riposi(dati.giorni, CHI).filter(s => s.startsWith(mese));
    griglia(tm, rip, g, primo, fine); filtri(); agenda(tm, rip, g, prox); riepilogo(tm, rip);
  }
  const passa = x => filtro === 'tutti' || filtro === 'suoi' || (filtro === 'condivisi') === x.con.length > 0;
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
    const tutti = filtro === 'tutti', inizio = mese + '-01', vuoti = (C.giornoSett(inizio) + 6) % 7, n = C.distanza(inizio, altroMese(mese, 1) + '-01');
    const celle = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'].map(x => el('span', {}, x));
    for (let i = 0; i < vuoti; i++) celle.push(el('span'));
    for (let i = 0; i < n; i++) {
      const s = C.piu(inizio, i), suoi = tm.filter(x => x.data === s), c = dati.giorni[s];
      celle.push(el('button', { type: 'button', class: [C.festivo(s) && 'fest', s === g && 'oggi', !c && 'vuoto', suoi.length && 'suo'].filter(Boolean).join(' '), 'aria-label': `${lunga(s)}${s === g ? ', oggi' : ''}: ${tutti && c ? c.map((a, f) => `${FASCE[f]}, ${a.length ? nomi(a) : 'nessuno'}`).join('; ') : suoi.length ? suoi.map(x => `${FASCE[x.fascia]}, ${insieme(x.con)}`).join('; ') : rip.includes(s) ? 'riposo' : 'nessun turno'}`, su: () => apri(s) },
        el('span', { class: 'num' }, String(i + 1)),
        tutti ? (c || []).map((a, f) => a.length > 0 && el('i', { class: `f${f} nomi` }, a.map(x => el('span', C.eLui(x, CHI) ? { class: 'lui' } : {}, C.nomeBello(x))))) : suoi.map(x => el('i', { class: `f${x.fascia}${passa(x) ? '' : ' no'}` }, FASCE[x.fascia].slice(0, 3) + (x.con.length ? '+' + x.con.length : ''))),
        filtro === 'suoi' && rip.includes(s) && el('em', {}, 'Riposo')));
    }
    $('griglia').replaceChildren(...celle);
    $('legenda').replaceChildren(...FASCE.map((x, f) => el('span', {}, el('i', { class: 'f' + f }), x)), el('span', {}, el('i', { class: 'giro' }), C.nomeBello(CHI)));
  }
  function filtri() {
    const voci = [['tutti', 'Tutti'], ['suoi', C.nomeBello(CHI)], ['condivisi', 'Condivisi'], ['sola', 'Sola']];
    $('filtri').replaceChildren(...voci.map(([k, n]) => el('button', { type: 'button', 'aria-pressed': String(filtro === k), su: () => { filtro = k; mem.set('turni-filtro', k); mostra(); $('filtri').querySelector('[aria-pressed=true]').focus(); } }, n)));
  }
  // Un turno del giorno, di chiunque: a colori quello della persona seguita
  const riga = (n, f) => {
    const suo = n.some(x => C.eLui(x, CHI)), altri = n.filter(x => !C.eLui(x, CHI));
    return el('span', { class: 'turno ' + (suo ? 'f' + f : 'altri') }, el('b', {}, `${FASCE[f]} ${C.orario(f)}`), el('span', {}, suo ? C.nomeBello(CHI) + (altri.length ? ' con ' + nomi(altri) : '') : n.length ? nomi(n) : 'Nessuno'));
  };
  function agenda(tm, rip, g, prox) {
    const tutti = filtro === 'tutti', v = tm.filter(passa), out = [], r = filtro === 'suoi' ? rip : []; let sett = '', fino = '';
    const giorni = tutti ? Object.keys(dati.giorni).filter(s => s.startsWith(mese)).sort() : [...new Set([...v.map(x => x.data), ...r])].sort();
    const prima = mese === g.slice(0, 7) ? giorni.filter(s => s < g).length : 0;
    if (prima) out.push(el('button', { type: 'button', id: 'passati', su: () => { passati = !passati; mostra(); $('passati').focus(); } }, passati ? 'Nascondi i giorni passati' : 'Mostra i giorni passati'));
    for (const s of prima && !passati ? giorni.slice(prima) : giorni) {
      const lun = C.piu(s, -((C.giornoSett(s) + 6) % 7)), dom = C.piu(lun, 6);
      if (lun !== sett) { sett = lun; out.push(el('h3', {}, `Settimana ${art('dal', lun)} ${lun.slice(5, 7) !== dom.slice(5, 7) ? MESI[lun.slice(5, 7) - 1] + ' ' : ''}${art('al', dom)} ${MESI[dom.slice(5, 7) - 1]}`)); }
      if (r.includes(s)) { // giorni di riposo di fila, nella stessa settimana, in una riga sola
        if (s <= fino) continue;
        fino = s; while (fino < dom && r.includes(C.piu(fino, 1))) fino = C.piu(fino, 1);
        out.push(el('p', { class: 'riposo' + (fino < g ? ' passato' : '') }, el('b', {}, 'Riposo'), fino === s ? ` ${GIORNI[C.giornoSett(s)]} ${+s.slice(8)}` : ` da ${GIORNI[C.giornoSett(s)]} ${+s.slice(8)} a ${GIORNI[C.giornoSett(fino)]} ${+fino.slice(8)}`));
        continue;
      }
      out.push(el('button', { type: 'button', class: 'data' + (s < g ? ' passato' : s === g ? ' oggi' : ''), su: () => apri(s) },
        el('span', { class: 'quando' }, el('b', {}, String(+s.slice(8))), el('small', {}, s === g ? 'oggi' : GIORNI[C.giornoSett(s)])),
        el('span', { class: 'cose' }, tutti ? dati.giorni[s].map((n, f) => riga(n, f)) : v.filter(x => x.data === s).map(x => el('span', { class: 'turno f' + x.fascia }, el('b', {}, `${FASCE[x.fascia]} ${C.orario(x.fascia)}`), el('span', {}, insieme(x.con)))))));
    }
    if (!giorni.length || (!tutti && !v.length)) {
      out.push(el('p', { class: 'nota' }, tutti ? 'Nessun turno nel foglio per questo mese.' : !tm.length ? `Nessun turno di ${C.nomeBello(CHI)} a ${nomeMese(mese)}.` : filtro === 'sola' ? 'Nessun turno da sola in questo mese.' : 'Nessun turno condiviso in questo mese.'));
      if (!tutti && !tm.length && prox && !prox.data.startsWith(mese)) out.push(el('button', { type: 'button', su: () => vai(prox.data.slice(0, 7)) }, `Vai al prossimo turno: ${lunga(prox.data)}`));
    }
    $('agenda').replaceChildren(...out);
  }
  function riepilogo(tm, rip) {
    const r = C.riepilogo(tm); $('riepilogo').hidden = !tm.length;
    const voci = [['Turni', r.tot], ['Giorni di lavoro', r.giorni], ['Giorni di riposo', rip.length], ['Mattine', r.fasce[0]], ['Pomeriggi', r.fasce[1]], ['Notti', r.fasce[2]], ['Weekend e festivi', r.festivi], ['Condivisi', r.condivisi]];
    $('riepilogo').replaceChildren(el('h2', {}, `Riepilogo di ${C.nomeBello(CHI)}, ${nomeMese(mese)}`), el('dl', {}, voci.map(([a, b]) => el('div', {}, el('dt', {}, a), el('dd', {}, String(b))))),
      el('p', {}, r.con.length ? 'In turno più spesso con: ' + r.con.slice(0, 5).map(x => `${x.nome} (${x.n})`).join(', ') + '.' : 'Nessun turno condiviso in questo mese.'));
  }
  const freccia = (s, n) => el('button', { type: 'button', class: 'freccia', 'aria-label': n < 0 ? 'Giorno precedente' : 'Giorno successivo', ...(dati.giorni[C.piu(s, n)] ? {} : { disabled: '' }), su: () => { apri(C.piu(s, n)); ($('gcorpo').querySelectorAll('.freccia:enabled')[n < 0 ? 0 : 1] || $('gcorpo').querySelector('.freccia:enabled')).focus(); } }, n < 0 ? '‹' : '›');
  function apri(s) {
    const c = dati.giorni[s], suoi = C.turni({ [s]: c || [[], [], []] }, CHI), elenco = a => a === null ? 'non ancora nel foglio' : a.length ? nomi(a) : 'nessuno';
    const cambio = suoi.length ? C.cambi(dati.giorni, CHI, s, suoi[0].fascia) : null, ult = suoi.length ? C.cambi(dati.giorni, CHI, s, suoi.at(-1).fascia) : null;
    $('gcorpo').replaceChildren(...[
      el('div', { class: 'riga' }, freccia(s, -1), el('h2', { id: 'gtit' }, maiusc(lunga(s))), freccia(s, 1)), C.festa(s) && el('p', { class: 'cambio' }, 'Festivo'),
      C.riposi(dati.giorni, CHI).includes(s) && el('p', {}, dati.giorni[C.piu(s, -1)]?.[2].some(n => C.eLui(n, CHI)) ? `${C.nomeBello(CHI)}: riposo, la notte prima finisce alle 8.` : `${C.nomeBello(CHI)}: riposo tutto il giorno.`),
      ...(c ? c.map((n, f) => riga(n, f)) : [el('p', {}, 'Questo giorno non è ancora nel foglio.')]),
      cambio && el('p', { class: 'cambio' }, `Prima di ${C.nomeBello(CHI)}: ${elenco(cambio.prima)}. Dopo: ${elenco(ult.dopo)}.`),
      el('button', { type: 'button', su: () => $('giorno').close() }, 'Chiudi')].filter(Boolean));
    if (!$('giorno').open) $('giorno').showModal();
  }

  // ---- calendario a cui iscriversi (lo serve Cloudflare, vedi calendario/worker.js)
  function calendario() {
    const c = new URLSearchParams(location.search).get('c') || mem.get('turni-cal') || '';
    if (!/^[\w.-]+\.workers\.dev\/[\w-]{16,}$/.test(c)) return;
    mem.set('turni-cal', c);
    const u = new URL(location.href); if (u.searchParams.get('c') !== c) { u.searchParams.set('c', c); history.replaceState(null, '', u); }
    // codice casuale di questo dispositivo: serve solo per la spunta verde
    const q = new URLSearchParams(location.search).get('d'), nuovo = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
    let d = /^[a-f0-9]{32}$/.test(q) ? q : mem.get('turni-disp'), fino = 0, timer;
    const mio = d || nuovo, w = c.replace('/', '/cal/') + '.ics?d=' + mio;
    const ricorda = () => { d = mio; mem.set('turni-disp', d); const u = new URL(location.href); u.searchParams.set('d', d); history.replaceState(null, '', u); };
    const esito = quando => {
      const ok = quando && Date.now() - quando < 21 * 864e5; // tre settimane senza scaricarlo: non è più iscritto
      $('cal-ok').hidden = !ok; $('cal-apple').textContent = ok ? 'Collega di nuovo' : 'Collega al Calendario Apple'; $('cal-apple').className = ok ? 'secondo' : '';
      if (ok) { fino = 0; $('cal-esito').textContent = 'Ultimo aggiornamento del calendario: ' + new Date(quando).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + '.'; }
      else if (quando) $('cal-esito').textContent = 'Il calendario non si aggiorna da più di tre settimane: collegalo di nuovo.';
    };
    const controlla = async () => {
      clearTimeout(timer);
      if (!d || document.hidden) return;
      try { const r = await fetch(`https://${c.replace('/', '/stato/')}?d=${d}`, { cache: 'no-store', credentials: 'omit' }); if (r.ok) esito((await r.json()).quando); } catch { /* senza rete resta com'è */ }
      if (Date.now() < fino) timer = setTimeout(controlla, 4000);
    };
    $('cal-apple').addEventListener('click', () => { ricorda(); fino = Date.now() + 180e3; if ($('cal-ok').hidden) $('cal-esito').textContent = 'Conferma l’iscrizione nel Calendario, poi torna qui: comparirà la spunta verde.'; timer = setTimeout(controlla, 4000); });
    document.addEventListener('visibilitychange', controlla);
    if (d) ricorda();
    controlla();
    $('cal-chi').textContent = C.nomeBello(CHI);
    $('menu-apri').hidden = false; $('cal-apple').href = 'webcal://' + w;
    $('cal-copia').addEventListener('click', async () => { ricorda(); try { await navigator.clipboard.writeText('https://' + w); $('cal-esito').textContent = 'Link copiato.'; } catch { $('cal-esito').textContent = 'https://' + w; } });
  }

  // ---- avvio
  function collega(id, chi) {
    foglio = id; CHI = chi; dati = mem.get(K()); mese = ''; errore = ''; mem.set('turni-foglio', [id, chi]);
    const u = new URL(location.href); if (u.searchParams.get('f') !== id || C.chiave(u.searchParams.get('p')) !== chi) { u.searchParams.set('f', id); u.searchParams.set('p', chi.toLowerCase()); history.replaceState(null, '', u); } // così l'icona sulla Home conserva il link
    mostra(); leggiFoglio();
  }
  $('modulo').addEventListener('submit', e => { e.preventDefault(); const id = idDa($('link').value.trim()), chi = C.chiave($('cognome').value); id && chi ? collega(id, chi) : $('errlink').textContent = 'Questo non sembra il link di un foglio Google.'; });
  $('aggiorna').addEventListener('click', leggiFoglio);
  const vai = m => { mese = m; passati = false; mostra(); };
  $('indietro').addEventListener('click', () => vai(altroMese(mese, -1)));
  $('avanti').addEventListener('click', () => vai(altroMese(mese, 1)));
  $('oggi').addEventListener('click', () => vai(oggi().slice(0, 7)));
  $('menu-apri').addEventListener('click', () => $('menu').showModal());
  $('menu-chiudi').addEventListener('click', () => $('menu').close());
  for (const k of ['giorno', 'menu']) $(k).addEventListener('click', e => { if (e.target === $(k)) $(k).close(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - ultimo > 60e3) leggiFoglio(); });
  setInterval(() => { if (!document.hidden) leggiFoglio(); }, OGNI);
  const q = new URLSearchParams(location.search), m = mem.get('turni-foglio') || [];
  const id = idDa(q.get('f') || '') || m[0], chi = C.chiave(q.get('p')) || m[1];
  id && chi ? collega(id, chi) : mostra();
  calendario();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
}
