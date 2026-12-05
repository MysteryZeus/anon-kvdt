// Statistik und Metadaten einer KVDT-Datei.
// Alles wird lokal im Browser berechnet; es werden keine Patientendaten angezeigt,
// sondern nur aggregierte Werte.

function parseKvdt(text) {
    const lines = text.split(/\r\n|\n|\r/);
    if (lines.length && lines[lines.length - 1] === '') lines.pop();

    const fields = [];
    const lineErrors = [];
    let crlf = (text.match(/\r\n/g) || []).length;

    lines.forEach((line, i) => {
        const m = /^(\d{3})(\d{4})(.*)$/.exec(line);
        if (!m) {
            lineErrors.push({ line: i + 1, reason: 'Ungültiger Feldaufbau' });
            return;
        }
        const declared = parseInt(m[1], 10);
        // Länge = 3 (Länge) + 4 (FK) + Inhalt + 2 (CR/LF); ISO 8859-15 = 1 Byte/Zeichen
        const actual = line.length + 2;
        if (declared !== actual) {
            lineErrors.push({ line: i + 1, reason: `Längenangabe ${declared}, tatsächlich ${actual}` });
        }
        fields.push({ line: i + 1, fk: m[2], value: m[3] });
    });

    // In Sätze gruppieren (jeder Satz beginnt mit FK 8000)
    const records = [];
    let current = null;
    for (const f of fields) {
        if (f.fk === '8000') {
            current = { type: f.value, line: f.line, fields: [] };
            records.push(current);
        } else if (current) {
            current.fields.push(f);
        } else {
            lineErrors.push({ line: f.line, reason: `Feld ${f.fk} vor dem ersten Satz` });
        }
    }

    return { lines, fields, records, lineErrors, crlf };
}

function first(record, fk) {
    if (!record) return undefined;
    const f = record.fields.find(x => x.fk === fk);
    return f ? f.value : undefined;
}

function all(record, fk) {
    if (!record) return [];
    return record.fields.filter(x => x.fk === fk).map(x => x.value);
}

function countInto(map, key, n = 1) {
    map.set(key, (map.get(key) || 0) + n);
}

function fmtDate(d) {
    if (!d || !/^\d{8}$/.test(d)) return d || '–';
    return `${d.slice(6, 8)}.${d.slice(4, 6)}.${d.slice(0, 4)}`;
}

function fmtQuartal(q) {
    if (!q || !/^\d{5}$/.test(q)) return q || '–';
    return `${q[0]}. Quartal ${q.slice(1)}`;
}

function quartalEnde(q) {
    if (!q || !/^[1-4]\d{4}$/.test(q)) return null;
    const qn = +q[0], y = +q.slice(1);
    return new Date(y, qn * 3, 0); // letzter Tag des Quartals
}

function parseKvdtDate(d) {
    if (!d || !/^\d{8}$/.test(d)) return null;
    const y = +d.slice(0, 4), m = +d.slice(4, 6), t = +d.slice(6, 8);
    if (!y) return null;
    // Unvollständige Geburtsdaten (JJJJMM00, JJJJ0000) sind erlaubt
    return new Date(y, m ? m - 1 : 6, t || (m ? 15 : 1));
}

function alter(geburt, stichtag) {
    let a = stichtag.getFullYear() - geburt.getFullYear();
    const md = stichtag.getMonth() - geburt.getMonth();
    if (md < 0 || (md === 0 && stichtag.getDate() < geburt.getDate())) a--;
    return a;
}

const ALTERSGRUPPEN = [
    [0, 5, '0–5'], [6, 17, '6–17'], [18, 29, '18–29'], [30, 39, '30–39'],
    [40, 49, '40–49'], [50, 59, '50–59'], [60, 69, '60–69'], [70, 79, '70–79'],
    [80, 200, '80+'],
];

function parseDateiname(name) {
    const m = /^(.)([0-9A-Fa-f]{2})(\d{9})_(\d{2})\.(\d{2})\.(\d{4})_(\d{2})\.(\d{2})\.(\w+)$/.exec(name);
    if (!m) return null;
    const code = parseInt(m[2], 16);
    let pakete;
    if (code === DATEINAME_HDRG) pakete = ['Hybrid-DRG'];
    else pakete = Object.entries(DATEINAME_PAKETE)
        .filter(([bit]) => code & +bit).map(([, n]) => n);
    return {
        zeichensatz: m[1],
        paketCode: m[2].toUpperCase(),
        pakete,
        bsnr: m[3],
        zeitstempel: `${m[4]}.${m[5]}.${m[6]} ${m[7]}:${m[8]}`,
        endung: m[9],
    };
}

function computeStats(text, fileName, fileSize) {
    const p = parseKvdt(text);
    const byType = new Map();
    for (const r of p.records) countInto(byType, r.type);

    const rec = t => p.records.find(r => r.type === t);
    const con0 = rec('con0'), besa = rec('besa'), rvsa = rec('rvsa');
    const header = rec('adt0') || rec('kad0') || rec('sad0') || rec('hdrg0');

    // Strukturprüfung (Kapitel 2.1)
    const struktur = [];
    const types = p.records.map(r => r.type);
    struktur.push(['Erster Satz ist „con0“', types[0] === 'con0']);
    struktur.push(['Zweiter Satz ist „besa“', types[1] === 'besa']);
    struktur.push(['Letzter Satz ist „con9“', types[types.length - 1] === 'con9']);
    struktur.push(['„con0“ genau einmal', byType.get('con0') === 1]);
    struktur.push(['„con9“ genau einmal', byType.get('con9') === 1]);
    if (byType.has('adt0')) {
        struktur.push(['„rvsa“ vorhanden (Pflicht bei ADT)', byType.has('rvsa')]);
        struktur.push(['„adt0“/„adt9“ paarweise', byType.get('adt0') === byType.get('adt9')]);
    }
    struktur.push(['Alle Feldlängen korrekt', !p.lineErrors.some(e => e.reason.startsWith('Längen'))]);
    struktur.push(['Feldende CR/LF', p.crlf === p.lines.length || p.crlf === p.lines.length - 1]);

    const unbekannteFk = new Map();
    const fkHaeufigkeit = new Map();
    for (const f of p.fields) {
        countInto(fkHaeufigkeit, f.fk);
        if (!FELDER[f.fk]) countInto(unbekannteFk, f.fk);
    }
    const unbekannteSatzarten = [...byType.keys()].filter(t => !SATZARTEN[t]);

    // Behandlungsfälle
    const faelle = p.records.filter(r => FALL_SATZARTEN.includes(r.type));
    const stichtag = quartalEnde(first(header, '9204')) || new Date();
    const geschlecht = new Map(), versichertenart = new Map(), sug = new Map(),
        ktab = new Map(), gebo = new Map(), gebiet = new Map(), kostentraeger = new Map(),
        altersgruppen = new Map(), kontaktart = new Map(), gop = new Map(), icd = new Map(),
        icdKapitel = new Map(), dsicherheit = new Map(), lanrLeistung = new Map(),
        quartale = new Map(), wop = new Map();
    const patienten = new Set();
    const iks = new Set();
    const leistungstage = [];
    let alterSumme = 0, alterAnzahl = 0, ansaetze = 0, diagnosen = 0, dauerdiagnosen = 0,
        sachkostenCent = 0, onlinepruefung = 0, unfall = 0;

    for (const f of faelle) {
        const pnr = first(f, '3000');
        if (pnr) patienten.add(pnr);
        countInto(geschlecht, first(f, '3110') ?? '–');
        countInto(versichertenart, first(f, '3108') ?? '–');
        countInto(sug, first(f, '4239') ?? '–');
        countInto(ktab, first(f, '4106') ?? '–');
        countInto(gebo, first(f, '4121') ?? '–');
        countInto(gebiet, first(f, '4122') ?? '–');
        countInto(quartale, first(f, '4101') ?? '–');
        countInto(wop, first(f, '3116') ?? '–');
        const ka = first(f, '4103');
        if (ka) countInto(kontaktart, ka);
        const kt = first(f, '4134');
        if (kt) countInto(kostentraeger, kt);
        const ik = first(f, '4111');
        if (ik) iks.add(ik);
        if (first(f, '3010')) onlinepruefung++;
        if (first(f, '4202') === '1') unfall++;

        const geb = parseKvdtDate(first(f, '3103'));
        if (geb) {
            const a = alter(geb, stichtag);
            if (a >= 0 && a < 130) {
                alterSumme += a; alterAnzahl++;
                const g = ALTERSGRUPPEN.find(([lo, hi]) => a >= lo && a <= hi);
                countInto(altersgruppen, g[2]);
            }
        }

        // Leistungen: 5001 beginnt einen Leistungsblock, 5005 multipliziert ihn
        let lastGop = null;
        for (const x of f.fields) {
            if (x.fk === '5000') leistungstage.push(x.value);
            else if (x.fk === '5001') { lastGop = x.value; countInto(gop, x.value); ansaetze++; }
            else if (x.fk === '5005' && lastGop) {
                const n = parseInt(x.value, 10);
                if (n > 1) { countInto(gop, lastGop, n - 1); ansaetze += n - 1; }
            } else if (x.fk === '5099' && lastGop) countInto(lanrLeistung, x.value);
            else if (x.fk === '5012') sachkostenCent += parseInt(x.value, 10) || 0;
            else if (x.fk === '6001') {
                diagnosen++; countInto(icd, x.value);
                countInto(icdKapitel, x.value.charAt(0).toUpperCase());
            } else if (x.fk === '6003') countInto(dsicherheit, x.value);
            else if (x.fk === '3673') dauerdiagnosen++;
        }
    }

    leistungstage.sort();

    return {
        datei: {
            name: fileName,
            groesse: fileSize,
            zeilen: p.lines.length,
            felder: p.fields.length,
            saetze: p.records.length,
            dateiname: parseDateiname(fileName),
        },
        container: {
            erstellt: first(con0, '9103'),
            zeichensatz: first(con0, '9106'),
            pakete: all(con0, '9132'),
            bsnr: all(besa, '0201'),
            bezeichnung: all(besa, '0203'),
            lanr: all(besa, '0212'),
            kvBereich: first(besa, '0214'),
            plzOrt: [first(besa, '0215'), first(besa, '0216')].filter(Boolean).join(' '),
            konnektor: first(besa, '0228'),
            konnektorVersion: first(besa, '0224'),
            konnektorAblauf: first(besa, '0227'),
            ti: (() => {
                const res = [];
                let fa = null;
                for (const x of besa ? besa.fields : []) {
                    if (x.fk === '0225') fa = x.value;
                    else if (x.fk === '0226' && fa !== null) { res.push([fa, x.value]); fa = null; }
                }
                return res;
            })(),
            labor: first(rvsa, '0300'),
            rvsaGeraete: all(rvsa, '0302').length,
        },
        header: header && {
            typ: header.type,
            empfaenger: first(header, '9102'),
            quartal: first(header, '9204'),
            version: first(header, '9212'),
            erstellt: first(header, '9115') || first(header, '9116') || first(header, '9122') || first(header, '9117'),
            sv: first(header, '0102'),
            software: first(header, '0103'),
            release: first(header, '0132'),
            pruefnummer: first(header, '0105'),
            avwg: first(header, '9250'),
            hmv: first(header, '9251'),
            teile: first(header, '9260'),
            teil: first(header, '9261'),
        },
        byType,
        struktur,
        lineErrors: p.lineErrors,
        unbekannteFk,
        unbekannteSatzarten,
        fkHaeufigkeit,
        faelle: {
            anzahl: faelle.length,
            patienten: patienten.size,
            stichtag,
            alterSchnitt: alterAnzahl ? alterSumme / alterAnzahl : null,
            geschlecht, versichertenart, sug, ktab, gebo, gebiet, kostentraeger, altersgruppen,
            kontaktart, quartale, wop,
            iks: iks.size,
            onlinepruefung, unfall,
        },
        leistungen: {
            ansaetze,
            gop,
            ersterTag: leistungstage[0],
            letzterTag: leistungstage[leistungstage.length - 1],
            behandlungstage: new Set(leistungstage).size,
            sachkostenCent,
            lanrLeistung,
        },
        diagnosen: { anzahl: diagnosen, dauer: dauerdiagnosen, icd, icdKapitel, dsicherheit },
    };
}

// ---------- Darstellung ----------

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[c]);
}

const nf = new Intl.NumberFormat('de-DE');
const num = n => nf.format(n);
const pct = (n, total) => total ? `${(100 * n / total).toFixed(1).replace('.', ',')} %` : '–';

function decode(fk, v) {
    if (v === undefined || v === '' || v === '–') return '–';
    const d = CODES[fk] && CODES[fk][v];
    return d ? `${esc(v)} – ${esc(d)}` : esc(v);
}

function kv(rows) {
    const body = rows
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${v}</td></tr>`)
        .join('');
    return `<table class="table table-sm table-dark kv mb-0"><tbody>${body}</tbody></table>`;
}

function distribution(title, map, { fk, fmt, limit = 0, sortByKey = false, total } = {}) {
    let entries = [...map.entries()];
    if (!entries.length) return '';
    const sum = total ?? entries.reduce((s, [, n]) => s + n, 0);
    if (sortByKey) entries.sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'de', { numeric: true }));
    else entries.sort((a, b) => b[1] - a[1]);
    const more = limit && entries.length > limit ? entries.length - limit : 0;
    if (more) entries = entries.slice(0, limit);
    const max = Math.max(...entries.map(([, n]) => n));
    const rows = entries.map(([k, n]) => `
        <tr>
            <td class="label">${fk ? decode(fk, k) : esc(fmt ? fmt(k) : k)}</td>
            <td class="bar-cell"><div class="bar" style="width:${(100 * n / max).toFixed(1)}%"></div></td>
            <td class="text-end num">${num(n)}</td>
            <td class="text-end num text-muted">${pct(n, sum)}</td>
        </tr>`).join('');
    return `
        <div class="dist">
            <h6>${esc(title)}</h6>
            <table class="table table-sm table-dark mb-0"><tbody>${rows}</tbody></table>
            ${more ? `<small class="text-muted">… und ${num(more)} weitere</small>` : ''}
        </div>`;
}

function section(title, content) {
    return `<section class="stat-section"><h5>${esc(title)}</h5>${content}</section>`;
}

function tile(label, value) {
    return `<div class="tile"><div class="tile-value">${value}</div><div class="tile-label">${esc(label)}</div></div>`;
}

function renderStats(s) {
    const d = s.datei, c = s.container, h = s.header, f = s.faelle, l = s.leistungen, dg = s.diagnosen;
    const out = [];

    out.push(`<div class="tiles">
        ${tile('Behandlungsfälle', num(f.anzahl))}
        ${tile('Patienten', num(f.patienten))}
        ${tile('Leistungsansätze', num(l.ansaetze))}
        ${tile('Diagnosen', num(dg.anzahl))}
        ${tile('Sätze', num(d.saetze))}
        ${tile('Felder', num(d.felder))}
    </div>`);

    const dn = d.dateiname;
    out.push(section('Datei', kv([
        ['Dateiname', esc(d.name)],
        ['Größe', `${num(d.groesse)} Bytes`],
        ['Zeilen / Felder', `${num(d.zeilen)} / ${num(d.felder)}`],
        ['Dateiname gemäß Kap. 1.9.2', dn
            ? `Pakete 0x${esc(dn.paketCode)} (${esc(dn.pakete.join(', ') || '–')}), BSNR ${esc(dn.bsnr)}, ${esc(dn.zeitstempel)}`
            : '<span class="text-warning">entspricht nicht dem Schema Zhhnnnnnnnnn_TT.MM.JJJJ_hh.mm.CON</span>'],
    ])));

    out.push(section('Container (con0 / besa / rvsa)', kv([
        ['Erstellungsdatum', esc(fmtDate(c.erstellt))],
        ['Zeichensatz', decode('9106', c.zeichensatz)],
        ['Enthaltene Datenpakete', c.pakete.map(x => decode('9132', x)).join('<br>') || '–'],
        ['Betriebsstätten (BSNR)', c.bsnr.length ? `${num(c.bsnr.length)}: ${c.bsnr.map(esc).join(', ')}` : '–'],
        ['Bezeichnung', c.bezeichnung.map(esc).join('<br>') || undefined],
        ['Ort', esc(c.plzOrt) || undefined],
        ['KV-Bereich', esc(c.kvBereich) || undefined],
        ['Ärzte (LANR)', c.lanr.length ? num(c.lanr.length) : '–'],
        ['Konnektor', c.konnektor ? `${esc(c.konnektor)}${c.konnektorVersion ? ` (${esc(c.konnektorVersion)})` : ''}` : undefined],
        ['Konnektorzertifikat gültig bis', c.konnektorAblauf ? esc(fmtDate(c.konnektorAblauf)) : undefined],
        ['TI-Anwendungen', c.ti.length
            ? c.ti.map(([fa, ja]) => `<span class="badge ${ja === '1' ? 'text-bg-success' : 'text-bg-secondary'} me-1">${esc(CODES['0225'][fa] || fa)}</span>`).join('')
            : undefined],
        ['Laborleistungen (rvsa)', c.labor !== undefined ? decode('0226', c.labor) + (c.rvsaGeraete ? `, ${num(c.rvsaGeraete)} Geräte` : '') : undefined],
    ])));

    if (h) {
        out.push(section(`Datenpaket-Header (${h.typ} – ${SATZARTEN[h.typ] || ''})`, kv([
            ['Abrechnungsquartal', esc(fmtQuartal(h.quartal))],
            ['Empfänger (KV)', decode('9102', h.empfaenger)],
            ['Version der Satzbeschreibung', esc(h.version) || '–'],
            ['Erstellungsdatum Datenpaket', esc(fmtDate(h.erstellt))],
            ['Software', esc([h.software, h.release].filter(Boolean).join(' – ')) || '–'],
            ['Softwareverantwortlicher', esc(h.sv) || undefined],
            ['KBV-Prüfnummer', esc(h.pruefnummer) || '–'],
            ['AVWG-Prüfnummer', esc(h.avwg) || undefined],
            ['HMV-Prüfnummer', esc(h.hmv) || undefined],
            ['Teilabrechnung', h.teile ? `${esc(h.teil || '?')} von ${esc(h.teile)}` : undefined],
            ['Spezifikation (Referenz)', `KVDT ${esc(KVDT_SPEC_VERSION)}`],
        ])));
    }

    const satzarten = new Map([...s.byType].map(([t, n]) => [`${t} – ${SATZARTEN[t] || 'unbekannt'}`, n]));
    out.push(section('Satzarten', distribution('Anzahl Sätze je Satzart', satzarten, { sortByKey: true })));

    if (f.anzahl) {
        const extra = [];
        if (f.alterSchnitt !== null) extra.push(`Ø Alter ${f.alterSchnitt.toFixed(1).replace('.', ',')} Jahre (Stichtag ${f.stichtag.toLocaleDateString('de-DE')})`);
        extra.push(`${num(f.iks)} verschiedene Kostenträger (IK)`);
        extra.push(`Onlineprüfung (eGK) in ${pct(f.onlinepruefung, f.anzahl)} der Fälle`);
        if (f.unfall) extra.push(`${num(f.unfall)} Unfall-/Unfallfolgen-Fälle`);
        out.push(section('Behandlungsfälle', `
            <p class="text-muted small mb-2">${extra.map(esc).join(' · ')}</p>
            <div class="dist-grid">
                ${distribution('Geschlecht (FK 3110)', f.geschlecht, { fk: '3110' })}
                ${distribution('Altersgruppen (FK 3103)', f.altersgruppen, { sortByKey: true })}
                ${distribution('Versichertenart (FK 3108)', f.versichertenart, { fk: '3108' })}
                ${distribution('Scheinuntergruppe (FK 4239)', f.sug, { fk: '4239' })}
                ${distribution('Kostenträger-Abrechnungsbereich (FK 4106)', f.ktab, { fk: '4106' })}
                ${distribution('Gebührenordnung (FK 4121)', f.gebo, { fk: '4121' })}
                ${distribution('Abrechnungsgebiet (FK 4122)', f.gebiet, { fk: '4122' })}
                ${distribution('Quartal (FK 4101)', f.quartale, { sortByKey: true, fmt: fmtQuartal })}
                ${distribution('Vermittlungs-/Kontaktart (FK 4103)', f.kontaktart, { fk: '4103' })}
                ${distribution('WOP (FK 3116)', f.wop, { fk: '3116', limit: 10 })}
                ${distribution('Kostenträger (FK 4134), Top 10', f.kostentraeger, { limit: 10 })}
            </div>`));
    }

    if (l.ansaetze || dg.anzahl) {
        const extra = [];
        if (l.ersterTag) extra.push(`Leistungstage ${fmtDate(l.ersterTag)} – ${fmtDate(l.letzterTag)} (${num(l.behandlungstage)} Tage)`);
        if (f.anzahl) extra.push(`Ø ${(l.ansaetze / f.anzahl).toFixed(1).replace('.', ',')} Ansätze und ${(dg.anzahl / f.anzahl).toFixed(1).replace('.', ',')} Diagnosen je Fall`);
        if (l.sachkostenCent) extra.push(`Sachkosten ${(l.sachkostenCent / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })}`);
        if (dg.dauer) extra.push(`${num(dg.dauer)} Dauerdiagnosen`);
        out.push(section('Leistungen und Diagnosen', `
            <p class="text-muted small mb-2">${extra.map(esc).join(' · ')}</p>
            <div class="dist-grid">
                ${distribution('Gebührennummern (FK 5001), Top 15', l.gop, { limit: 15 })}
                ${distribution('ICD-Codes (FK 6001), Top 15', dg.icd, { limit: 15 })}
                ${distribution('Diagnosensicherheit (FK 6003)', dg.dsicherheit, { fk: '6003' })}
                ${distribution('ICD-Buchstabe (Kapitelgruppe)', dg.icdKapitel, { sortByKey: true })}
                ${distribution('Gebührennummern je LANR (FK 5099, ohne Multiplikator)', l.lanrLeistung, { limit: 10 })}
            </div>`));
    }

    const strukturRows = s.struktur.map(([label, ok]) =>
        `<li class="${ok ? 'ok' : 'fail'}">${ok ? '✔' : '✘'} ${esc(label)}</li>`).join('');
    const errs = s.lineErrors.slice(0, 20).map(e => `<li>Zeile ${num(e.line)}: ${esc(e.reason)}</li>`).join('');
    const unknown = [...s.unbekannteFk].map(([fk, n]) => `${esc(fk)} (${num(n)}×)`).join(', ');
    out.push(section('Prüfung', `
        <ul class="checks">${strukturRows}</ul>
        ${s.unbekannteSatzarten.length ? `<p class="text-warning small mb-1">Unbekannte Satzarten: ${s.unbekannteSatzarten.map(esc).join(', ')}</p>` : ''}
        ${unknown ? `<p class="text-warning small mb-1">Feldkennungen nicht im Feldverzeichnis: ${unknown}</p>` : ''}
        ${errs ? `<details><summary class="small">${num(s.lineErrors.length)} fehlerhafte Zeilen</summary><ul class="small mb-0">${errs}</ul>${s.lineErrors.length > 20 ? '<small class="text-muted">…</small>' : ''}</details>` : ''}
    `));

    const fkRows = [...s.fkHaeufigkeit.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([fk, n]) => `<tr><td class="num">${esc(fk)}</td><td>${esc(FELDER[fk] || '– unbekannt –')}</td><td class="text-end num">${num(n)}</td></tr>`)
        .join('');
    out.push(section('Feldkennungen', `
        <details>
            <summary class="small">${num(s.fkHaeufigkeit.size)} verschiedene Feldkennungen anzeigen</summary>
            <table class="table table-sm table-dark mb-0 mt-2"><thead><tr><th>FK</th><th>Feldbezeichnung</th><th class="text-end">Anzahl</th></tr></thead><tbody>${fkRows}</tbody></table>
        </details>`));

    return out.join('');
}
