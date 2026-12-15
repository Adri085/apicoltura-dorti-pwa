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

function quickHiveVisit(index) {
    const hive = db.hives[index];
    const today = new Date();
    const date = new Date(today - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    showModal('Visita rapida · ' + hive.code, `<form id="quickHiveVisit">
      <div class="field"><label>Data<input name="date" type="date" value="${date}" required></label></div>
      <div class="field"><label>Osservazioni<textarea name="notes"></textarea></label></div>
      <button class="btn">Salva visita</button></form>`);
    document.getElementById('quickHiveVisit').onsubmit = event => {
        event.preventDefault();
        const visit = {...Object.fromEntries(new FormData(event.target)), hive: hive.code,
            hiveId: hive.id, apiary: hive.apiary || ''};
        if (commitRegister('visits', [...db.visits, visit])) { closeModal(); render(); }
    };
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
