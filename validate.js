// Regelprüfung einer KVDT-Datei gemäß KBV-Datensatzbeschreibung KVDT 6.10.
//
// Drei Ebenen:
//  1. Feldaufbau und Zeichensatz (Kapitel 1.6.1, 1.8)
//  2. Feldtabellen: Länge, Typ, erlaubte Inhalte (Kapitel 2.3.1, 3.5.1)
//  3. Satztabellen: zulässige Felder, Reihenfolge, Hierarchie, Muss-Felder (Kapitel 2.2, 3.4)
//  4. Regeltabellen: nummerierte Regeln (Kapitel 2.3.2, 3.5.2), implementiert in rules/*.js
//
// Benötigt: spec/satztabellen.js, spec/feldtabelle.js, spec/regeltabelle.js, kvdt-spec.js

// ---------- Regel-Registry ----------

// Implementierungen der Regeltabellen-Regeln. Jede Regel:
//   scope: 'field'  – je Feld, dessen Feldtabellen-Eintrag die Regel nennt (oder in `fields`)
//          'record' – je Satz (optional eingeschränkt über `satzarten`)
//          'file'   – einmal je Datei
//   check(ctx) → undefined | true (ok) | string | {message, line?, fk?} | Array davon
const KVDT_RULES = {};

function defineRule(nr, def) {
    if (KVDT_RULES[nr]) console.warn(`Regel ${nr} doppelt definiert`);
    KVDT_RULES[nr] = def;
}

// ---------- Hilfen für Regelimplementierungen ----------

const RULE_HELPERS = {
    isDate(v) {
        if (!/^\d{8}$/.test(v)) return false;
        const m = +v.slice(4, 6), d = +v.slice(6, 8), y = +v.slice(0, 4);
        return y >= 1 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
    },
    isRealDate(v) {
        if (!RULE_HELPERS.isDate(v)) return false;
        const y = +v.slice(0, 4), m = +v.slice(4, 6), d = +v.slice(6, 8);
        const dt = new Date(Date.UTC(y, m - 1, d));
        return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
    },
    // Quartal QJJJJ → [erster Tag, letzter Tag] als JJJJMMTT
    quarterRange(q) {
        if (!/^[1-4]\d{4}$/.test(q || '')) return null;
        const n = +q[0], y = q.slice(1);
        const start = `${y}${String((n - 1) * 3 + 1).padStart(2, '0')}01`;
        const endMonth = n * 3;
        const lastDay = new Date(Date.UTC(+y, endMonth, 0)).getUTCDate();
        return [start, `${y}${String(endMonth).padStart(2, '0')}${lastDay}`];
    },
    quarterOf(date) {
        if (!/^\d{8}$/.test(date || '')) return null;
        return `${Math.floor((+date.slice(4, 6) - 1) / 3) + 1}${date.slice(0, 4)}`;
    },
    lanrCheckDigit(id6) {
        // Regel 050: Ziffern 1–6 abwechselnd mit 4 und 9 gewichtet, Modulo 10
        let sum = 0;
        for (let i = 0; i < 6; i++) sum += +id6[i] * (i % 2 === 0 ? 4 : 9);
        return (10 - (sum % 10)) % 10;
    },
    versichertenIdValid(v) {
        // FK 3119: Buchstabe → 2 Ziffern (A=01…Z=26), abwechselnd ×1/×2, Quersummen, Modulo 10
        if (!/^[A-Z]\d{9}$/.test(v)) return false;
        const digits = String(v.charCodeAt(0) - 64).padStart(2, '0') + v.slice(1, 9);
        let sum = 0;
        for (let i = 0; i < digits.length; i++) {
            const p = +digits[i] * (i % 2 === 0 ? 1 : 2);
            sum += Math.floor(p / 10) + (p % 10);
        }
        return sum % 10 === +v[9];
    },
};

// ---------- Zeichensatz (Kapitel 1.8.1) ----------

const KVDT_ALLOWED_CHARS = (() => {
    const bytes = [];
    for (let b = 0x20; b <= 0x7E; b++) bytes.push(b);
    for (let b = 0xA1; b <= 0xFF; b++) bytes.push(b);
    let s;
    try {
        s = new TextDecoder('iso-8859-15').decode(new Uint8Array(bytes));
    } catch {
        s = String.fromCharCode(...bytes);
    }
    return new Set(s);
})();

// ---------- Datei in Pakete und Sätze zerlegen ----------

const CONTAINER_SATZARTEN = new Set(['con0', 'con9', 'besa', 'rvsa']);
const ADT_SATZARTEN = new Set(['adt0', 'adt9', '0101', '0102', '0103', '0104']);

function packageOf(satzart) {
    if (CONTAINER_SATZARTEN.has(satzart)) return 'container';
    if (ADT_SATZARTEN.has(satzart)) return 'adt';
    return null;
}

function splitKvdt(text) {
    const lines = text.split(/\r\n|\n|\r/);
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    const fields = [];
    const records = [];
    let current = null;
    lines.forEach((raw, i) => {
        const m = /^(\d{3})(\d{4})(.*)$/.exec(raw);
        const field = m
            ? { line: i + 1, len: +m[1], fk: m[2], value: m[3], raw }
            : { line: i + 1, len: null, fk: null, value: raw, raw };
        fields.push(field);
        if (field.fk === '8000') {
            current = { satzart: field.value, line: field.line, fields: [field], pkg: packageOf(field.value) };
            records.push(current);
        } else if (current) {
            current.fields.push(field);
        }
        field.record = current;
    });
    return { text, lines, fields, records };
}

// ---------- Prüfung ----------

function validateKvdt(text) {
    const file = splitKvdt(text);
    const findings = [];
    const add = (f) => findings.push(f);
    const spec = {
        sätze: typeof SATZTABELLEN !== 'undefined' ? SATZTABELLEN : {},
        felder: typeof FELDTABELLE !== 'undefined' ? FELDTABELLE : {},
        regeln: typeof REGELTABELLE !== 'undefined' ? REGELTABELLE : {},
    };

    checkFieldSyntax(file, add);
    checkFieldTables(file, spec, add);
    checkRecordTables(file, spec, add);
    const coverage = checkRuleTables(file, spec, add);

    const deduped = dedupeFindings(findings);
    // Zeile der Datei zur Meldung mitgeben
    for (const f of deduped) {
        if (f.line && f.line <= file.lines.length) f.raw = file.lines[f.line - 1];
    }
    deduped.sort((a, b) => (a.line || 0) - (b.line || 0));
    return { findings: deduped, coverage, records: file.records.length, fields: file.fields.length };
}

// Allgemeine Feldtabellen-Meldung zum Inhalt entfällt, wenn eine nummerierte Regel
// dasselbe Feld beanstandet; identische Meldungen erscheinen nur einmal.
// Kontextregeln, die nur festlegen, welche Format-/Inhaltsregel für ein Feld gilt.
// Die Zielregeln treffen diese Auswahl selbst; meldet eine Zielregel dasselbe Feld,
// entfällt die Meldung der Auswahlregel.
const SELECTOR_RULES = {
    '706': ['110', '178'],
    '725': ['050', '056'],
    '820': ['049', '061'],
    '821': ['049', '061'],
    '822': ['049'],
    '823': ['049', '061', '062'],
};

function dedupeFindings(findings) {
    const ruleHit = new Set(findings.filter(f => /^\d{3}$/.test(f.rule)).map(f => `${f.line}|${f.fk}`));
    const hitBy = new Set(findings.map(f => `${f.rule}|${f.line}|${f.fk}`));
    const seen = new Set();
    return findings.filter(f => {
        if (f.rule === 'Feldtabelle' && /Inhalt „/.test(f.message) && ruleHit.has(`${f.line}|${f.fk}`)) return false;
        const targets = SELECTOR_RULES[f.rule];
        if (targets && targets.some(t => hitBy.has(`${t}|${f.line}|${f.fk}`))) return false;
        const key = `${f.status}|${f.rule}|${f.line}|${f.fk}|${f.message}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

// 1. Feldaufbau, Länge, Zeichensatz
function checkFieldSyntax(file, add) {
    const crlf = (file.text.match(/\r\n/g) || []).length;
    if (crlf < file.lines.length - 1) {
        add({ status: 'F', rule: 'Aufbau', message: 'Felder sind nicht durchgehend mit CR/LF abgeschlossen (Kapitel 1.2)' });
    }
    if (file.records.length === 0 || file.fields[0].fk !== '8000') {
        add({ status: 'F', rule: 'Aufbau', line: 1, message: 'Datei beginnt nicht mit einem Satz (FK 8000)' });
    }
    for (const f of file.fields) {
        if (f.fk === null) {
            add({ status: 'F', rule: 'Aufbau', line: f.line, message: 'Zeile entspricht nicht dem Feldaufbau Länge(3) + Feldkennung(4) + Inhalt' });
            continue;
        }
        if (f.len !== f.value.length + 9) {
            add({ status: 'F', rule: 'Aufbau', line: f.line, fk: f.fk, message: `Längenangabe ${f.len} ≠ Feldinhalt + 9 = ${f.value.length + 9} (Kapitel 1.6.1)` });
        }
        if (f.value.trim() === '') {
            add({ status: 'F', rule: 'Aufbau', line: f.line, fk: f.fk, message: 'Leeres Feld bzw. nur Leerzeichen (Kapitel 1.6.1)' });
            continue;
        }
        const bad = [...f.value].filter(c => !KVDT_ALLOWED_CHARS.has(c));
        if (bad.length) {
            const shown = [...new Set(bad)].map(c => `U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(', ');
            add({ status: 'F', rule: 'Zeichensatz', line: f.line, fk: f.fk, message: `Unzulässige Zeichen (${shown}) – erlaubt ist nur die Zeichensatztabelle ISO 8859-15 (Kapitel 1.8.1)` });
        }
    }
}

function lenOk(len, n) {
    if (!len) return true;
    if (len.fixed) return len.fixed.includes(n);
    if (len.min !== undefined || len.max !== undefined) {
        return (len.min === undefined || n >= len.min) && (len.max === undefined || n <= len.max);
    }
    return true;
}

function lenText(len) {
    if (!len) return '?';
    if (len.fixed) return len.fixed.join(' oder ');
    if (len.min !== undefined) return `${len.min}–${len.max}`;
    return `≤ ${len.max}`;
}

function fieldDef(spec, pkg, fk) {
    return spec.felder[pkg] && spec.felder[pkg][fk];
}

// Inhalt nur bei Schlüsselfeldern anzeigen (keine personenbezogenen Daten in Meldungen)
function showValue(def, value) {
    return def && def.values ? ` „${value}“` : '';
}

// 2. Feldtabelle: Länge, Typ, erlaubte Inhalte
function checkFieldTables(file, spec, add) {
    for (const f of file.fields) {
        if (!f.fk || !f.record || !f.record.pkg || f.value.trim() === '') continue;
        if (f.fk === '9901') continue; // systeminterner Parameter, wird überlesen
        const def = fieldDef(spec, f.record.pkg, f.fk);
        if (!def) {
            add({ status: 'F', rule: 'Feldtabelle', line: f.line, fk: f.fk, message: `Feldkennung ${f.fk} ist in der Feldtabelle (${f.record.pkg === 'adt' ? 'ADT' : 'Container'}) nicht definiert` });
            continue;
        }
        const v = f.value;
        if (!lenOk(def.len, v.length)) {
            add({ status: 'F', rule: 'Feldtabelle', line: f.line, fk: f.fk, message: `Feldlänge ${v.length}, erlaubt ${lenText(def.len)}` });
        }
        if (def.type === 'n') {
            if (!/^\d+$/.test(v)) {
                add({ status: 'F', rule: 'Feldtabelle', line: f.line, fk: f.fk, message: 'Feld vom Typ numerisch enthält andere Zeichen als Ziffern' });
            } else if (def.len && !def.len.fixed && v.length > 1 && v[0] === '0') {
                add({ status: 'F', rule: 'Feldtabelle', line: f.line, fk: f.fk, message: 'Führende Nullen bei numerischem Feld variabler Länge nicht erlaubt (Kapitel 1.6.2)' });
            }
        } else if (def.type === 'd') {
            if (!RULE_HELPERS.isDate(v)) {
                add({ status: 'F', rule: 'Feldtabelle', line: f.line, fk: f.fk, message: 'Kein gültiges Datum im Format JJJJMMTT' });
            }
        } else if (def.type === 'a') {
            if (v !== v.trim()) {
                add({ status: 'F', rule: 'Feldtabelle', line: f.line, fk: f.fk, message: 'Führende bzw. nachfolgende Leerzeichen nicht erlaubt (Kapitel 1.6.2)' });
            }
        }
        if (def.values) {
            const bySatz = def.valuesBySatzart && def.valuesBySatzart[f.record.satzart];
            if (!(v in def.values)) {
                add({ status: 'F', rule: 'Feldtabelle', line: f.line, fk: f.fk, message: `Unzulässiger Inhalt „${v}“` });
            } else if (bySatz && !bySatz.includes(v)) {
                add({ status: 'F', rule: 'Feldtabelle', line: f.line, fk: f.fk, message: `Inhalt „${v}“ ist in Satzart ${f.record.satzart} nicht erlaubt (erlaubt: ${bySatz.join(', ')})` });
            } else if (def.historic && def.historic.includes(v)) {
                add({ status: 'I', rule: 'Feldtabelle', line: f.line, fk: f.fk, message: `Inhalt „${v}“ ist ein historischer (fusionierter) Wert` });
            }
        }
    }
}

// 3. Satztabellen: zulässige Felder, Hierarchie, Vorkommen, Muss-Felder, Reihenfolge
function checkRecordTables(file, spec, add) {
    for (const rec of file.records) {
        if (!rec.pkg) {
            add({ status: 'W', rule: 'Satztabelle', line: rec.line, message: `Satzart „${rec.satzart}“ wird nicht geprüft (nur Container- und ADT-Datenpaket)` });
            continue;
        }
        const rows = spec.sätze[rec.satzart];
        if (!rows) continue;
        if (!trees.has(rec.satzart)) trees.set(rec.satzart, buildTree(rows));
        checkRecordStructure(rec, trees.get(rec.satzart), add);
    }
}
const trees = new Map();

// Ausnahme Kapitel 1.5.2: FK 5000–5019 chronologisch bzw. im Sachzusammenhang
const ORDER_EXEMPT = fk => fk >= '5000' && fk <= '5019';

function buildTree(rows) {
    const nodes = rows.map((r, i) => ({ ...r, i, parent: -1, children: [] }));
    const stack = []; // stack[level] = index
    for (const n of nodes) {
        n.parent = n.level > 1 ? (stack[n.level - 1] ?? -1) : -1;
        stack[n.level] = n.i;
        stack.length = n.level + 1;
        if (n.parent >= 0) nodes[n.parent].children.push(n.i);
    }
    const roots = nodes.filter(n => n.parent === -1).map(n => n.i);
    return { nodes, roots };
}

function checkRecordStructure(rec, tree, add) {
    const { nodes, roots } = tree;
    const count = new Array(nodes.length).fill(0);
    const active = new Set(); // offene Instanzen (Pfad zum zuletzt zugeordneten Feld)
    let current = -1; // zuletzt zugeordnete Zeile der Satztabelle

    const ancestors = i => {
        const a = [];
        for (let p = i; p >= 0; p = nodes[p].parent) a.push(p);
        return a;
    };

    // Muss-Felder einer abgeschlossenen Instanz prüfen
    // M immer; m ohne Regel/Bedingungstext ist an das übergeordnete Feld gebunden (Kapitel 1.5.3).
    // m mit Regel prüft die jeweilige Regelimplementierung.
    const required = n => n.art === 'M' || (n.art === 'm' && n.level > 1
        && (!n.rules || n.rules.length === 0) && !/Bedingung:/.test(n.note || ''));
    const close = (childIdx, parentLabel, line) => {
        for (const c of childIdx) {
            const n = nodes[c];
            if (count[c] === 0) {
                if (required(n)) {
                    add({
                        status: 'F', rule: 'Satztabelle', line, fk: n.fk,
                        message: `Muss-Feld ${n.fk} (${n.name || FELDER[n.fk] || ''}) fehlt${parentLabel ? ' zu ' + parentLabel : ''}`,
                    });
                }
            } else if (active.has(c)) {
                close(n.children, `FK ${n.fk}`, line);
                active.delete(c);
            }
        }
    };
    const resetSubtree = i => {
        for (const c of nodes[i].children) { count[c] = 0; active.delete(c); resetSubtree(c); }
    };

    for (const f of rec.fields) {
        if (!f.fk || f.fk === '9901') continue;
        const pathSet = new Set(current >= 0 ? ancestors(current) : []);
        const candidates = nodes.filter(n => n.fk === f.fk);
        if (!candidates.length) {
            add({ status: 'F', rule: 'Satztabelle', line: f.line, fk: f.fk, message: `Feld ${f.fk} ist in Satzart ${rec.satzart} nicht zulässig` });
            continue;
        }
        // Kandidat, dessen übergeordnetes Feld im aktuellen Pfad offen ist; vorwärts bevorzugt
        const reachable = candidates.filter(n => n.parent === -1 || pathSet.has(n.parent));
        const pick = reachable.find(n => n.i > current) || reachable[reachable.length - 1];
        if (!pick) {
            const p = nodes[candidates[0].parent];
            add({ status: 'F', rule: 'Satztabelle', line: f.line, fk: f.fk, message: `Feld ${f.fk} ohne übergeordnetes Feld ${p ? p.fk : ''}` });
            continue;
        }
        // Verlassene Teilbäume abschließen (Muss-Felder prüfen): alle offenen Instanzen,
        // die nicht übergeordnet zum neuen Feld sind, sowie die vorherige Instanz derselben Zeile
        const newPath = new Set(ancestors(pick.parent));
        for (const a of [...active]) {
            if (!active.has(a) || newPath.has(a)) continue;
            close(nodes[a].children, `FK ${nodes[a].fk}`, f.line);
            active.delete(a);
        }
        const isRepeat = count[pick.i] > 0;
        count[pick.i]++;
        resetSubtree(pick.i);
        active.add(pick.i);

        if (pick.occ === '1' && isRepeat) {
            const p = pick.parent >= 0 ? ` je FK ${nodes[pick.parent].fk}` : ' je Satz';
            add({ status: 'F', rule: 'Satztabelle', line: f.line, fk: f.fk, message: `Feld ${f.fk} darf nur einmal${p} vorkommen` });
        } else if (current >= 0 && pick.i < current && pick.occ === '1' && !ORDER_EXEMPT(f.fk)) {
            // Rücksprung auf ein nicht wiederholbares Feld: Reihenfolge der Satztabelle verletzt
            add({ status: 'W', rule: 'Satztabelle', line: f.line, fk: f.fk, message: `Feld ${f.fk} steht nicht in der Reihenfolge der Satztabelle (nach FK ${nodes[current].fk})` });
        }
        current = pick.i;
    }
    close(roots, '', rec.line);
}

// ---------- Darstellung (nutzt esc/num aus stats.js) ----------

const STATUS_LABEL = { F: 'Fehler', W: 'Warnung', I: 'Info' };
const STATUS_CLASS = { F: 'text-bg-danger', W: 'text-bg-warning', I: 'text-bg-info' };

function ruleMeta(rule) {
    if (!/^\d{3}$/.test(rule)) return null;
    for (const pkg of ['adt', 'container']) {
        const t = REGELTABELLE[pkg] || {};
        const key = Object.keys(t).find(k => k.slice(0, 3) === rule);
        if (key) return t[key];
    }
    return null;
}

function ruleTitle(rule) {
    if (!/^\d{3}$/.test(rule)) return rule;
    const meta = ruleMeta(rule);
    return `Regel ${rule}${meta ? ` – ${meta.kategorie}` : ''}`;
}

function ruleText(rule) {
    const meta = ruleMeta(rule);
    if (!meta) return '';
    return `<div class="rule-text">${esc(meta.pruefung).replace(/\n/g, '<br>')}${meta.erlaeuterung ? `<div class="text-muted mt-1">${esc(meta.erlaeuterung).replace(/\n/g, '<br>')}</div>` : ''}</div>`;
}

function renderValidation(result) {
    const { findings, coverage } = result;
    const byStatus = { F: 0, W: 0, I: 0 };
    for (const f of findings) byStatus[f.status]++;

    // nach Regel gruppieren
    const groups = new Map();
    for (const f of findings) {
        const key = `${f.status}|${f.rule}`;
        if (!groups.has(key)) groups.set(key, { status: f.status, rule: f.rule, items: [] });
        groups.get(key).items.push(f);
    }
    const order = { F: 0, W: 1, I: 2 };
    const sorted = [...groups.values()].sort((a, b) =>
        order[a.status] - order[b.status] || b.items.length - a.items.length);

    const LIMIT = 50;
    const groupHtml = sorted.map(g => {
        const rows = g.items.slice(0, LIMIT).map(f =>
            `<tr><td class="num">${f.line ? num(f.line) : '–'}</td><td class="num">${esc(f.fk || '')}</td><td>${esc(f.message)}${f.raw !== undefined ? `<code class="raw-line">${esc(f.raw)}</code>` : ''}</td></tr>`).join('');
        return `
            <details class="rule-group">
                <summary>
                    <span class="badge ${STATUS_CLASS[g.status]} me-2">${STATUS_LABEL[g.status]}</span>
                    ${esc(ruleTitle(g.rule))}
                    <span class="text-muted ms-2">${num(g.items.length)}×</span>
                </summary>
                ${ruleText(g.rule)}
                <table class="table table-sm table-dark mb-0 mt-2">
                    <thead><tr><th>Zeile</th><th>FK</th><th>Meldung</th></tr></thead>
                    <tbody>${rows}</tbody>
                </table>
                ${g.items.length > LIMIT ? `<small class="text-muted">… und ${num(g.items.length - LIMIT)} weitere</small>` : ''}
            </details>`;
    }).join('');

    const list = arr => arr.slice().sort().join(', ') || '–';
    const ok = coverage.implemented.length - coverage.violated.size;
    return `
        <div class="tiles mb-3">
            ${tile('Fehler', num(byStatus.F))}
            ${tile('Warnungen', num(byStatus.W))}
            ${tile('Hinweise', num(byStatus.I))}
            ${tile('Regeln geprüft', `${num(coverage.implemented.length)} / ${num(coverage.total)}`)}
            ${tile('Regeln erfüllt', num(ok))}
        </div>
        ${findings.length ? groupHtml : '<p class="text-success">Keine Verstöße gefunden.</p>'}
        <section class="stat-section">
            <h5>Abdeckung der Regeltabellen</h5>
            <p class="small text-muted mb-2">Zusätzlich zu den nummerierten Regeln werden Feldaufbau, Zeichensatz,
                Feldtabellen (Länge, Typ, erlaubte Inhalte) und Satztabellen (zulässige Felder, Hierarchie,
                Muss-Felder, Reihenfolge) geprüft.</p>
            ${kv([
                ['Geprüft', `${num(coverage.implemented.length)}: ${esc(list(coverage.implemented))}`],
                ['Davon nur teilweise prüfbar', coverage.partial.length ? esc(list(coverage.partial)) : undefined],
                ['Nicht prüfbar (externe Stammdaten)', `${num(coverage.external.length)}: ${esc(list(coverage.external))}`],
                ['Hinweise ohne Prüfung', `${num(coverage.none.length)}: ${esc(list(coverage.none))}`],
                ['Noch nicht implementiert', coverage.notImplemented.length ? `${num(coverage.notImplemented.length)}: ${esc(list(coverage.notImplemented))}` : undefined],
            ])}
        </section>`;
}

// 4. Regeltabellen
function checkRuleTables(file, spec, add) {
    const coverage = { implemented: [], external: [], notImplemented: [], none: [], partial: [], violated: new Set() };
    // Regelnummern tragen teils Zusätze ('203*', '204#'); Schlüssel = 3-stellige Nummer
    const norm = nr => String(nr).slice(0, 3);
    const known = new Map(); // nr → {pkgs, def}
    for (const pkg of ['container', 'adt']) {
        for (const [key, def] of Object.entries(spec.regeln[pkg] || {})) {
            const nr = norm(key);
            if (!known.has(nr)) known.set(nr, { def, pkgs: [] });
            known.get(nr).pkgs.push(pkg);
        }
    }

    // Felder je Regel aus den Feldtabellen
    const fieldsByRule = new Map();
    for (const pkg of ['container', 'adt']) {
        for (const [fk, def] of Object.entries(spec.felder[pkg] || {})) {
            for (const r of def.rules || []) {
                const key = norm(r);
                if (!fieldsByRule.has(key)) fieldsByRule.set(key, new Set());
                fieldsByRule.get(key).add(`${pkg}:${fk}`);
            }
        }
    }

    const ctxBase = {
        file,
        h: RULE_HELPERS,
        first: (rec, fk) => { const f = rec && rec.fields.find(x => x.fk === fk); return f ? f.value : undefined; },
        all: (rec, fk) => (rec ? rec.fields.filter(x => x.fk === fk) : []),
        has: (rec, fk) => !!(rec && rec.fields.some(x => x.fk === fk)),
        records: satzart => file.records.filter(r => r.satzart === satzart),
        // Felder eines Satzes in Blöcke je Vorkommen von startFk zerlegen (z. B. je 5001 oder je 6001).
        // Ein Block endet vor dem nächsten startFk oder vor einem Feld aus endFks.
        blocks: (rec, startFk, endFks = []) => {
            const out = [];
            let cur = null;
            for (const f of rec ? rec.fields : []) {
                if (f.fk === startFk) { cur = [f]; out.push(cur); continue; }
                if (cur && endFks.includes(f.fk)) { cur = null; continue; }
                if (cur) cur.push(f);
            }
            return out;
        },
        header: file.records.find(r => r.satzart === 'adt0'),
        con0: file.records.find(r => r.satzart === 'con0'),
        besa: file.records.find(r => r.satzart === 'besa'),
        rvsa: file.records.find(r => r.satzart === 'rvsa'),
    };
    ctxBase.quartal = ctxBase.first(ctxBase.header, '9204');

    const report = (nr, meta, res, defaults) => {
        if (res === undefined || res === true || res === null) return;
        const list = Array.isArray(res) ? res : [res];
        for (const r of list) {
            if (!r) continue;
            const o = typeof r === 'string' ? { message: r } : r;
            coverage.violated.add(nr);
            // Prüfstatus F/W/I; Verweise wie „siehe Regel 050“ → Fehler
            const status = o.status || (meta && /^[FWI]$/.test(meta.status) ? meta.status : 'F');
            add({
                status,
                rule: nr,
                line: o.line ?? defaults.line,
                fk: o.fk ?? defaults.fk,
                message: o.message,
            });
        }
    };

    for (const [nr, { def: meta, pkgs }] of known) {
        const impl = KVDT_RULES[nr];
        if (!impl) {
            if (meta.check === 'external') coverage.external.push(nr);
            else if (meta.check === 'none') coverage.none.push(nr);
            else coverage.notImplemented.push(nr);
            continue;
        }
        if (impl.external || meta.check === 'partial') coverage.partial.push(nr);
        coverage.implemented.push(nr);
        try {
            if (impl.scope === 'file') {
                report(nr, meta, impl.check({ ...ctxBase }), {});
            } else if (impl.scope === 'record') {
                for (const rec of file.records) {
                    if (!rec.pkg || !pkgs.includes(rec.pkg)) continue;
                    if (impl.satzarten && !impl.satzarten.includes(rec.satzart)) continue;
                    report(nr, meta, impl.check({ ...ctxBase, record: rec }), { line: rec.line });
                }
            } else {
                const targets = impl.fields
                    ? new Set(impl.fields.flatMap(fk => pkgs.map(p => `${p}:${fk}`)))
                    : fieldsByRule.get(nr) || new Set();
                for (const f of file.fields) {
                    if (!f.record || !f.record.pkg || !f.fk) continue;
                    if (!targets.has(`${f.record.pkg}:${f.fk}`)) continue;
                    if (impl.satzarten && !impl.satzarten.includes(f.record.satzart)) continue;
                    report(nr, meta, impl.check({ ...ctxBase, record: f.record, field: f, value: f.value }), { line: f.line, fk: f.fk });
                }
            }
        } catch (err) {
            console.error(`Regel ${nr}`, err);
            add({ status: 'I', rule: nr, message: `Regel konnte nicht ausgewertet werden: ${err.message}` });
        }
    }
    coverage.total = known.size;
    return coverage;
}
