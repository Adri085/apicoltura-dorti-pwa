function analyticsPage(content) {
    header('Statistiche', 'Produzione, vendite e spese per stagione.');
    const collections = [db.harvest, db.sales, db.expenses];
    const current = String(new Date().getFullYear());
    const years = [...new Set([current, ...collections.flatMap(rows => rows.map(row =>
        String(row.date || '').slice(0, 4)
    )).filter(year => /^\d{4}$/.test(year))])].sort().reverse();
    const year = years.includes(window.reportYear) ? window.reportYear : current;
    const [harvest, sales, expenses] = collections.map(rows => rows.filter(row => String(row.date || '').startsWith(year)));
    const total = (rows, key) => rows.reduce((sum, row) => sum + (Number(row[key]) || 0), 0);
    const production = new Map();
    for (const row of harvest) {
        const type = row.type || 'Non specificato';
        production.set(type, (production.get(type) || 0) + (Number(row.kg) || 0));
    }
    content.innerHTML = `<div class="section"><label for="reportYear">Stagione</label>
    <select id="reportYear" onchange="window.reportYear=this.value;render()">${years.map(value =>
        `<option ${value === year ? 'selected' : ''}>${value}</option>`).join('')}</select>
    ${table(['Produzione (kg)', 'Vendite', 'Spese', 'Saldo'], [[total(harvest, 'kg').toFixed(1),
      money(total(sales, 'amount')), money(total(expenses, 'amount')), money(total(sales, 'amount') - total(expenses, 'amount'))]])}
    <h2>Produzione per tipologia</h2>${table(['Tipo miele', 'Kg registrati'], [...production])}</div>`;
}

const fieldRegisters = {
    nutrition: {
        title:'Nutrimento e melari', action:'Registra nutrimento', fields:[['type','Tipo'],['qty','Quantità']],
        summaries: row => [row.type, row.qty]
    },
    healthSignals: {
        title:'Segnalazioni sanitarie', action:'Nuova segnalazione', fields:[['symptom','Sintomo'],['severity','Gravità']],
        summaries: row => [row.symptom, row.severity]
    }
};

function registerPage(content, key) {
    const config = fieldRegisters[key];
    header(config.title, 'Registro per arnia.');
    const health = key === 'healthSignals';
    const rows = db[key].map((row, index) => [row.date, row.hive, ...config.summaries(row), row.notes, {row, index}]).reverse();
    const actions = ({row, index}) => `<button class="btn secondary small" onclick="editFieldRecord('${key}',${index})">Modifica</button>
      ${health ? `<button class="btn secondary small" onclick="toggleHealthRecord(${index})">${row.closed ? 'Riapri' : 'Chiudi'}</button>` : ''}
      <button class="btn danger small" onclick="removeFieldRecord('${key}',${index})">Elimina</button>`;
    content.innerHTML = `<div class="section"><div class="sectionhead"><h2>${config.title}</h2>
    <button class="btn" onclick="editFieldRecord('${key}')">${config.action}</button></div>
    ${rows.length ? table(['Data','Arnia',...config.fields.map(([,label]) => label),'Note','Azioni'], rows, actions) : '<p>Nessuna registrazione.</p>'}
    ${health ? '' : table(['Arnia','Apiario','Melari','Azioni'], db.hives.map((hive, index) =>
        [hive.code,hive.apiary,hive.supers ?? 0,index]),
        index => `<button class="btn secondary small" onclick="editSupers(${index})">Modifica melari</button>`)}
    </div>`;
}

function commitRegister(key, value) {
    const previous = db[key];
    db[key] = value;
    if (save()) return true;
    db[key] = previous;
    return false;
}

function editFieldRecord(key, index) {
    const config = fieldRegisters[key];
    const row = db[key][index] || {};
    const date = new Date();
    const today = new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    showModal(config.action, `<form id="fieldRecord"><div class="formgrid">
      <div class="field"><label>Data<input name="date" type="date" value="${esc(row.date || today)}" required></label></div>
      <div class="field"><label>Arnia<select name="hive"><option value="">Non specificata</option>
      ${[...new Set([...db.hives.map(hive => String(hive.code)), ...(row.hive ? [String(row.hive)] : [])])].map(code =>
        `<option ${String(row.hive) === code ? 'selected' : ''}>${esc(code)}</option>`).join('')}</select></label></div>
      ${config.fields.map(([name,label]) => `<div class="field"><label>${label}<input name="${name}" value="${esc(row[name])}"></label></div>`).join('')}
      <div class="field full"><label>Note<textarea name="notes">${esc(row.notes)}</textarea></label></div>
      </div><div class="formactions"><button class="btn">Salva</button></div></form>`);
    document.getElementById('fieldRecord').onsubmit = event => {
        event.preventDefault();
        const records = db[key].slice();
        const entry = {...row, ...Object.fromEntries(new FormData(event.target))};
        if (index === undefined) records.push(entry); else records[index] = entry;
        if (commitRegister(key, records)) { closeModal(); render(); }
    };
}

function removeFieldRecord(key, index) {
    if (confirm('Eliminare questa registrazione?') && commitRegister(key, db[key].filter((_, i) => i !== index))) render();
}

function toggleHealthRecord(index) {
    if (commitRegister('healthSignals', db.healthSignals.map((row, i) => i === index ? {...row, closed:!row.closed} : row))) render();
}

function editSupers(index) {
    const hive = db.hives[index];
    showModal('Melari · ' + hive.code, `<form id="supersForm"><label>Numero di melari
      <input name="supers" type="number" min="0" step="1" value="${esc(hive.supers ?? 0)}" required></label>
      <button class="btn">Salva</button></form>`);
    document.getElementById('supersForm').onsubmit = event => {
        event.preventDefault();
        const supers = Number(new FormData(event.target).get('supers'));
        const hives = db.hives.map((row, i) => i === index ? {...row, supers} : row);
        if (commitRegister('hives', hives)) { closeModal(); render(); }
    };
}

function hiveQr(index) {
    const hive = db.hives[index];
    const qr = qrcode(0, 'M');
    qr.addData('apicoltura-dorti://arnia/' + encodeURIComponent(hive.code));
    qr.make();
    showModal('QR · ' + hive.code, `<img class="hive-qr" src="${qr.createDataURL(6)}" alt="QR arnia ${esc(hive.code)}">
      <div class="formactions"><button class="btn" onclick="window.print()">Stampa</button></div>`);
}

function parseVisitSpeech(text){
  const raw=String(text||'');
  const t=(' '+raw.toLowerCase()
    .replace(/[;:!?]/g,' ')
    .replace(/\s+/g,' ')+' ');
  const out={};
  const tags=[];
  // queen
  if(/regina\s+(vista|presente|ok|trovata)/.test(t)) out.queen='Regina vista';
  else if(/uova\s+fresche/.test(t)) out.queen='Uova fresche presenti';
  else if(/segni\s+di\s+presenza\s+regina|presenza\s+regina/.test(t)) out.queen='Segni di presenza regina';
  else if(/regina\s+(assente|non vista|mancante)|senza\s+regina|\borfana\b/.test(t)) out.queen='Nessun segno evidente';
  if(/regina\s+da\s+cambiare|sostituire\s+regina|cambio\s+regina/.test(t)){ out.queen=out.queen||'Segni di presenza regina'; tags.push('Regina da cambiare'); }
  if(/\borfana\b/.test(t)) tags.push('Colonia orfana');
  if(/regina\s+vergine/.test(t)) tags.push('Regina vergine');
  // brood frames
  let m=t.match(/(?:covata|telaini di covata|telaino di covata)\s*(?:di\s*)?(\d+(?:[.,]\d+)?)/);
  if(!m) m=t.match(/(\d+(?:[.,]\d+)?)\s*(?:telaini|telaino)\s*(?:di\s*)?covata/);
  if(m) out.broodFrames=m[1].replace(',','.');
  // honey frames
  m=t.match(/(?:miele|telaini di miele|telaino di miele)\s*(?:di\s*)?(\d+(?:[.,]\d+)?)/);
  if(!m) m=t.match(/(\d+(?:[.,]\d+)?)\s*(?:telaini|telaino)\s*(?:di\s*)?miele/);
  if(m) out.honeyFrames=m[1].replace(',','.');
  // pollen
  m=t.match(/(?:polline|telaini di polline)\s*(?:di\s*)?(\d+(?:[.,]\d+)?)/);
  if(!m) m=t.match(/(\d+(?:[.,]\d+)?)\s*(?:telaini|telaino)\s*(?:di\s*)?polline/);
  if(m) out.pollenFrames=m[1].replace(',','.');
  // weight
  m=t.match(/peso\s*(?:di\s*)?(\d+(?:[.,]\d+)?)\s*(?:kg|chili|chilo|chilogrammi)?/);
  if(!m) m=t.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|chili|chilo)/);
  if(m) out.weight=m[1].replace(',','.');
  // temper
  if(/famiglia\s+calma|temperamento\s+calmo|\bcalma\b/.test(t)) out.temper='Calma';
  if(/nervosa/.test(t)) out.temper='Nervosa';
  if(/aggressiva/.test(t)) out.temper='Aggressiva';
  // swarm
  if(/nessun segno(?:\s+di\s+sciamatura)?|sciamatura\s+(no|ok|assente)/.test(t)) out.swarm='Nessun segno';
  if(/celle reali aperte/.test(t)) out.swarm='Celle reali aperte';
  if(/celle reali opercolate/.test(t)) out.swarm='Celle reali opercolate';
  if(/sciamatura avvenuta|ha sciamato/.test(t)) out.swarm='Sciamatura avvenuta';
  if(/febbre\s+sciamatoria|in\s+febbre\s+sciamatoria|febbre\s+di\s+sciamatura/.test(t)){
    out.swarm='Da ricontrollare';
    tags.push('In febbre sciamatoria');
  }
  // space / interventions
  if(/spazio\s+(ok|adeguato)|casa\s+ok/.test(t)) out.space='Adeguato';
  if(/da ampliare|da allargare|allargare|serve spazio/.test(t)){ out.space='Da ampliare'; tags.push('Da allargare'); }
  if(/da ridurre/.test(t)) out.space='Da ridurre';
  if(/foglio\s+cereo|fogli\s+cerei|mettere\s+foglio\s+cereo/.test(t)) tags.push('Foglio cereo');
  if(/da\s+nutrire|nutrire|nutrizione|candito|sciroppo/.test(t)) tags.push('Da nutrire');
  if(/secondo\s+melario|2\s*[°o]?\s*melario|mettere\s+il\s+secondo\s+melario/.test(t)) tags.push('Mettere secondo melario');
  else if(/mettere\s+(il\s+)?melario|aggiungere\s+(il\s+)?melario|da\s+mettere\s+(il\s+)?melario|\bmelario\b/.test(t)) tags.push('Mettere melario');
  if(/favo\s+costruito|dare\s+(un\s+)?favo|da\s+dare\s+(un\s+)?favo/.test(t)) tags.push('Dare favo costruito');
  // next check in N days
  m=t.match(/prossimo controllo\s*(?:tra\s*)?(\d+)\s*(?:giorni|giorno)/);
  if(!m) m=t.match(/tra\s*(\d+)\s*(?:giorni|giorno)/);
  if(m){
    const n=parseInt(m[1],10);
    if(n>=0 && n<=3660){
      const d=new Date(phoneLocalDate()+'T12:00:00');
      d.setDate(d.getDate()+n);
      out.nextCheck=phoneLocalDate(d);
    }
  }
  if(tags.length) out._tags=tags;
  return out;
}
function phoneLocalDate(date = new Date()) {
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function quickHiveVisit(index) {
    const hive = db.hives[index];
    const fields = [
        ['queen','Regina','text'], ['broodFrames','Telaini di covata','number'],
        ['honeyFrames','Telaini di miele','number'], ['pollenFrames','Telaini di polline','number'],
        ['weight','Peso (kg)','number'], ['temper','Temperamento','text'],
        ['swarm','Sciamatura','text'], ['space','Spazio','text'], ['nextCheck','Prossimo controllo','date']
    ];
    showModal('Visita rapida · ' + hive.code, `<form id="quickHiveVisit">
      <div class="formgrid">
        <div class="field"><label>Data<input name="date" type="date" value="${phoneLocalDate()}" required></label></div>
        <div class="field full"><label>Osservazioni<textarea name="notes" rows="3"></textarea></label>
          <small>Puoi scrivere o usare il microfono della tastiera. Esempio: covata 3, miele 2, peso 24.</small>
          <div class="toolbar"><button class="btn secondary" type="button" id="interpretVisit">Compila dai comandi</button></div>
          <p role="status" id="visitCommandStatus"></p>
        </div>
        ${fields.map(([name,label,type]) => `<div class="field"><label>${label}<input name="${name}" type="${type}" ${type==='number'?'min="0" step="any"':''}></label></div>`).join('')}
        <div class="field full"><label>Interventi<input name="actions"></label></div>
      </div>
      <div class="formactions"><button type="button" class="btn secondary" onclick="closeModal()">Annulla</button>
      <button class="btn">Salva visita</button></div></form>`);
    const form = document.getElementById('quickHiveVisit');
    document.getElementById('interpretVisit').onclick = () => {
        const values = parseVisitSpeech(form.elements.notes.value);
        let updated = 0;
        for (const [name] of fields) {
            if (values[name] === undefined) continue;
            form.elements[name].value = values[name];
            updated++;
        }
        if (values._tags?.length) {
            const actions = form.elements.actions.value.split(' · ').filter(Boolean);
            form.elements.actions.value = [...new Set([...actions, ...values._tags])].join(' · ');
            updated++;
        }
        document.getElementById('visitCommandStatus').textContent = updated
            ? 'Controlla i campi compilati prima di salvare.'
            : 'Nessun comando riconosciuto. Puoi compilare i campi a mano.';
    };
    form.onsubmit = event => {
        event.preventDefault();
        const visit = {...Object.fromEntries(new FormData(form)), hive: hive.code,
            hiveId: hive.id, apiary: hive.apiary || ''};
        visit.brood = visit.broodFrames;
        if (commitRegister('visits', [...db.visits, visit])) { closeModal(); render(); }
    };
}

function phoneDashboard(content) {
    const today = phoneLocalDate();
    const lastVisitByHive = new Map();
    for (const visit of db.visits) {
        for (const key of [visit.hiveId && 'id:' + visit.hiveId, visit.hive && 'code:' + visit.hive].filter(Boolean)) {
            if (visit.date && visit.date > (lastVisitByHive.get(key) || '')) lastVisitByHive.set(key, visit.date);
        }
    }
    const checkDate = new Date(today + 'T12:00:00');
    checkDate.setDate(checkDate.getDate() - 6);
    const cutoff = phoneLocalDate(checkDate);
    const due = db.hives.filter(hive => hive.status === 'Attiva' &&
        [lastVisitByHive.get('id:' + hive.id), lastVisitByHive.get('code:' + hive.code)]
            .filter(Boolean).every(date => date <= cutoff)).length;
    const alerts = [
        [due, 'Arnie senza visite recenti', 'hives'],
        [db.reminders.filter(row => !row.done && row.date && row.date <= today).length, 'Promemoria in scadenza', 'agenda'],
        [db.healthSignals.filter(row => !row.closed).length, 'Segnalazioni aperte', 'healthSignals'],
        [db.treatments.filter(row => row.withdrawalUntil && row.withdrawalUntil >= today).length, 'Sospensioni attive', 'treatments']
    ].filter(([count]) => count);
    const section = document.createElement('section');
    section.className = 'section';
    section.innerHTML = `<div class="sectionhead"><h2>Da controllare</h2></div>${alerts.length
        ? `<div class="toolbar">${alerts.map(([count,label,page]) => `<button class="btn secondary"
           onclick="setPage('${page}')">${count} · ${label}</button>`).join('')}</div>`
        : '<p>Nessuna attività in scadenza.</p>'}`;
    content.querySelector('.grid')?.after(section);
}

function phoneSettings(content) {
    header('Impostazioni', 'Guida per iPhone e iPad.');
    content.innerHTML = `<section class="section"><h2>Dettatura delle visite</h2>
      <p>Apri Le mie arnie, scegli Visita rapida e tocca Osservazioni. Usa il microfono della tastiera, quindi tocca Compila dai comandi. Controlla i campi prima di salvare.</p>
      <p>Prova: “regina vista, covata 3, miele 2, peso 24, prossimo controllo tra 5 giorni”.</p>
      <button class="btn secondary" onclick="setPage('hives')">Apri Le mie arnie</button></section>
      <section class="section"><h2>Backup</h2><p>Esporta il backup JSON per conservare una copia dei dati.</p>
      <button class="btn secondary" onclick="setPage('backup')">Apri Backup e dati</button></section>`;
}

function scanHiveQr() {
    showModal('Scansiona QR', `<p>Scegli una foto del codice QR oppure usa la fotocamera.</p>
      <input id="hiveQrFile" type="file" accept="image/*" capture="environment">`);
    document.getElementById('hiveQrFile').onchange = event => {
        const file = event.target.files[0];
        if (!file) return;
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            URL.revokeObjectURL(url);
            const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            const context = canvas.getContext('2d', {willReadFrequently:true});
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
            openScannedHive(jsQR(pixels.data, pixels.width, pixels.height)?.data);
        };
        image.onerror = () => { URL.revokeObjectURL(url); alert('Impossibile leggere la foto.'); };
        image.src = url;
    };
}

function openScannedHive(value) {
    let code;
    try {
        const url = new URL(value);
        if (url.protocol === 'apicoltura-dorti:' && url.hostname === 'arnia') {
            code = decodeURIComponent(url.pathname.slice(1));
        }
    } catch {}
    const hive = db.hives.find(row => String(row.code) === code);
    if (!hive) { alert('QR non riconosciuto o arnia assente.'); return; }
    closeModal();
    setPage('hives');
    const index = db.hives.indexOf(hive);
    showModal('Arnia · ' + hive.code, `<div class="formactions">
        <button class="btn secondary" onclick="openHive(${Number(hive.id)})">Apri scheda</button>
        <button class="btn" onclick="quickHiveVisit(${index})">Visita rapida</button></div>`);
}
