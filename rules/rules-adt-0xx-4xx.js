// ADT-Regeltabelle (KVDT 6.10, Kapitel 3.5.2), Regeln 000–499 mit Prüfung aus der Datei.
// Abgedeckt: 005 016 017 021 022 027 031 035 042 052 053 054 055 056 058 060 064
//            106 108 109 110 111 113 116 129 131 132 142 149 174 175 176 178 205 212 213
//            307 308 309 310 313 315 319 320 324 328 331 354 356 363
//            404 405 406 426 427 431 432 478 479 480 486 496 497
// Nicht hier (rules-container.js): 049 050 059 061 062 063 147 162.
// Teilweise (external): 056, 064 (Fachgruppencode), 213 (Anbieterstammdatei), 478 (SDPLZ).

// ---------- Hilfsfunktionen ----------

const RA1_CASE = ['0101', '0102', '0103', '0104'];

// Feld-Regel „erlaubter Inhalt“: Wert muss in der Liste stehen
function ra1_allowed(list) {
    const set = new Set(list);
    return ctx => set.has(ctx.value) ? undefined : `FK ${ctx.field.fk}: Inhalt „${ctx.value}“ nicht erlaubt (erlaubt: ${list.join(', ')})`;
}

// Inklusiver Zahlenbereich zweistelliger Schlüssel, z. B. 02–99
function ra1_range2(from, to) {
    const out = [];
    for (let i = from; i <= to; i++) out.push(String(i).padStart(2, '0'));
    return out;
}

// Datum JJJJMMTT als echtes Kalenderdatum
function ra1_realDate(h, v) {
    return /^\d{8}$/.test(v || '') && h.isRealDate(v);
}

// Zeit hhmm[ss]
function ra1_time(v) {
    if (!/^\d{4}(\d{2})?$/.test(v)) return false;
    const hh = +v.slice(0, 2), mm = +v.slice(2, 4), ss = v.length === 6 ? +v.slice(4, 6) : 0;
    return hh <= 23 && mm <= 59 && ss <= 59;
}

// LANR-Prüfziffer (Stelle 7) gemäß Fußnote 5
function ra1_lanrOk(h, v) {
    return /^\d{9}$/.test(v) && h.lanrCheckDigit(v.slice(0, 6)) === +v[6];
}

// Version n[n][n].n[n][n].n[n][n] → [a, b, c] oder null
function ra1_version(v) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v || '');
    return m ? [+m[1], +m[2], +m[3]] : null;
}

function ra1_cmpVersion(a, b) {
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    return 0;
}

// Quartal QJJJJ → fortlaufende Nummer (zum Vergleichen)
function ra1_quarterIndex(q) {
    return /^[1-4]\d{4}$/.test(q || '') ? +q.slice(1) * 4 + (+q[0] - 1) : null;
}

// Gebührennummer nach Regel 035 (GOÄ)
const RA1_RE_035 = /^(?:[A-Z]|[A-Z]?\d{1,4}(?:[A-Za-d][A-Z1-4]?)?)(?:\/[A-Z0-9#$*<>])?$/;
// Gebührennummer nach Regel 042 (EBM/BMÄ/E-GO)
const RA1_RE_042 = /^\d{5}[A-Z]?$/;

// ---------- Format (0xx) ----------

// 005: HHMM, Wertebereich 0000–2359
defineRule('005', {
    scope: 'field', fields: ['5006'],
    check: ctx => ra1_time(ctx.value) && ctx.value.length === 4 ? undefined : 'FK 5006: keine gültige Uhrzeit HHMM (0000–2359)',
});

// 016: QJJJJ (Quartal + Jahr)
defineRule('016', {
    scope: 'field', fields: ['4101', '9204'],
    check: ctx => /^[1-4]\d{4}$/.test(ctx.value) ? undefined : `FK ${ctx.field.fk}: kein gültiges Quartal im Format QJJJJ`,
});

// 017: nnmmm, nn = KV-Kennung aus der Liste der Regel
const RA1_KV_017 = new Set([
    '01', '02', '03', ...ra1_range2(6, 21), '24', '25', '27', '28', '31', ...ra1_range2(37, 74),
    '78', '79', '80', '81', '83', ...ra1_range2(85, 91), '93', '94', '95', '96', '98', '99',
]);
defineRule('017', {
    scope: 'field', fields: ['4104'],
    check: ctx => {
        if (!/^\d{5}$/.test(ctx.value)) return 'FK 4104: VKNR nicht im Format nnmmm';
        if (!RA1_KV_017.has(ctx.value.slice(0, 2))) return `FK 4104: KV-Kennung „${ctx.value.slice(0, 2)}“ (Stellen 1–2) nicht erlaubt`;
    },
});

// 021: JJJJMMTT, zusätzlich JJJJMM00, JJJJ0000, 00000000
defineRule('021', {
    scope: 'field', fields: ['3103'],
    check: ctx => {
        const v = ctx.value;
        if (/^\d{8}$/.test(v)) {
            const mm = v.slice(4, 6), tt = v.slice(6, 8);
            if (v === '00000000') return;
            if (v.slice(0, 4) !== '0000') {
                if (mm === '00' && tt === '00') return;
                if (tt === '00' && +mm >= 1 && +mm <= 12) return;
                if (ctx.h.isRealDate(v)) return;
            }
        }
        return 'FK 3103: kein gültiges Datum JJJJMMTT (zulässig auch JJJJMM00, JJJJ0000, 00000000)';
    },
});

// 022: ICD-Code ann, ann.n, ann.nn, ann.n-
defineRule('022', {
    scope: 'field', fields: ['3673', '6001'],
    check: ctx => /^[A-Z]\d{2}(?:\.(?:\d{1,2}|\d-))?$/.test(ctx.value) ? undefined
        : `FK ${ctx.field.fk}: ICD-Code nicht im Format ann, ann.n, ann.nn oder ann.n-`,
});

// 027: JJJJ
defineRule('027', {
    scope: 'field', fields: ['5021'],
    check: ctx => /^\d{4}$/.test(ctx.value) ? undefined : 'FK 5021: kein Jahr im Format JJJJ',
});

// 031: [a]aaaMMJJ.nn (Datenpaketkürzel, Monat, Jahr, Unterversion)
defineRule('031', {
    scope: 'field', fields: ['9212'],
    check: ctx => {
        const m = /^[A-Za-z0-9]{3,4}(\d{2})\d{2}\.\d{2}$/.exec(ctx.value);
        if (!m || +m[1] < 1 || +m[1] > 12) return 'FK 9212: Version nicht im Format [a]aaaMMJJ.nn';
    },
});

// 035: GNR-Format GOÄ – wird über Regel 496 auf FK 5001 angewendet (nur bei FK 4121 = 3);
// die Feldtabelle nennt kein Feld direkt, daher hier ohne eigene Zielfelder.
defineRule('035', {
    scope: 'field', fields: [],
    check: () => undefined,
});

// 042: nnnnn oder nnnnn[G-alpha]; für FK 5001 über Regel 497
defineRule('042', {
    scope: 'field', fields: ['4253', '4256', '5036'],
    check: ctx => RA1_RE_042.test(ctx.value) ? undefined : `FK ${ctx.field.fk}: GNR nicht im Format nnnnn bzw. nnnnn[A-Z]`,
});

// 052: a/n[n][n]/JJMM/nn/aaa mit a = V, X, Y, Z
// aaa = „alphanumerisch“: zugelassen werden beliebige 3 Zeichen außer „/“ und Leerzeichen.
defineRule('052', {
    scope: 'field', fields: ['0105', '9250', '9251'],
    check: ctx => {
        const m = /^[VXYZ]\/\d{1,3}\/\d{2}(\d{2})\/\d{2}\/[^\/ ]{3}$/.exec(ctx.value);
        if (!m || +m[1] < 1 || +m[1] > 12) return `FK ${ctx.field.fk}: Prüfnummer nicht im Format a/n[n][n]/JJMM/nn/aaa`;
    },
});

// 053: nnnnnn[n]…[n] (6–12 Ziffern)
defineRule('053', {
    scope: 'field', fields: ['3105'],
    check: ctx => /^\d{6,12}$/.test(ctx.value) ? undefined : 'FK 3105: Versichertennummer muss aus 6–12 Ziffern bestehen',
});

// 054: annnnnnnnP, P = Prüfziffer (Versicherten-ID)
defineRule('054', {
    scope: 'field', fields: ['3119'],
    check: ctx => {
        if (!/^[A-Z]\d{9}$/.test(ctx.value)) return 'FK 3119: Versicherten-ID nicht im Format annnnnnnnP';
        if (!ctx.h.versichertenIdValid(ctx.value)) return 'FK 3119: Prüfziffer der Versicherten-ID falsch';
    },
});

// 055: n[n][n].n[n][n].n[n][n]
defineRule('055', {
    scope: 'field', fields: ['3006'],
    check: ctx => ra1_version(ctx.value) ? undefined : 'FK 3006: CDM-Version nicht im Format n[n][n].n[n][n].n[n][n]',
});

// 056: nnnnnnmff, nnnnnn ≠ 555555, m = Prüfziffer (Fachgruppencode ff nicht prüfbar).
// Für FK 5099 gilt 056 laut Regel 725 nur bei FK 4239 = 28 (sonst Regel 050).
defineRule('056', {
    scope: 'field', fields: ['4241', '4242', '5099'], external: true,
    check: ctx => {
        if (ctx.field.fk === '5099' && ctx.first(ctx.record, '4239') !== '28') return;
        const v = ctx.value;
        if (!/^\d{9}$/.test(v)) return `FK ${ctx.field.fk}: LANR nicht 9-stellig numerisch`;
        if (v.slice(0, 6) === '555555') return `FK ${ctx.field.fk}: Stellen 1–6 der LANR dürfen nicht 555555 sein`;
        if (!ra1_lanrOk(ctx.h, v)) return `FK ${ctx.field.fk}: Prüfziffer (Stelle 7) der LANR falsch`;
    },
});

// 058: JJJJMMTTJJJJMMTT
defineRule('058', {
    scope: 'field', fields: ['4125', '4233'],
    check: ctx => /^\d{16}$/.test(ctx.value) && ctx.h.isRealDate(ctx.value.slice(0, 8)) && ctx.h.isRealDate(ctx.value.slice(8))
        ? undefined : `FK ${ctx.field.fk}: Zeitraum nicht im Format JJJJMMTTJJJJMMTT`,
});

// 060: JJJJMMTThhmmss
defineRule('060', {
    scope: 'field', fields: ['3010'],
    check: ctx => /^\d{14}$/.test(ctx.value) && ctx.h.isRealDate(ctx.value.slice(0, 8)) && ra1_time(ctx.value.slice(8))
        ? undefined : 'FK 3010: Zeitstempel nicht im Format JJJJMMTThhmmss',
});

// 064: 555555nff (Pseudo-LANR ASV; Fachgruppencode ff nicht prüfbar)
defineRule('064', {
    scope: 'field', fields: ['4248', '4249'], external: true,
    check: ctx => /^555555\d{3}$/.test(ctx.value) ? undefined : `FK ${ctx.field.fk}: Pseudo-LANR nicht im Format 555555nff`,
});

// ---------- erlaubter Inhalt (1xx, 2xx) ----------

// 106: 1, 2, 3
defineRule('106', { scope: 'field', fields: ['5043'], check: ra1_allowed(['1', '2', '3']) });
// 108: 1, 2, 3, 4, 6
defineRule('108', { scope: 'field', fields: ['4103'], check: ra1_allowed(['1', '2', '3', '4', '6']) });
// 109: V, Z, A, G
defineRule('109', { scope: 'field', fields: ['3674', '6003'], check: ra1_allowed(['V', 'Z', 'A', 'G']) });
// 110: R, L, B
defineRule('110', { scope: 'field', fields: ['3675', '5041', '6004'], check: ra1_allowed(['R', 'L', 'B']) });
// 111: Z1, Z2, Z3, Z4
defineRule('111', { scope: 'field', fields: ['5018'], check: ra1_allowed(['Z1', 'Z2', 'Z3', 'Z4']) });
// 113: 0, 1, 2, 3
defineRule('113', { scope: 'field', fields: ['4121'], check: ra1_allowed(['0', '1', '2', '3']) });
// 116: 1, 3, 5
defineRule('116', { scope: 'field', fields: ['3108'], check: ra1_allowed(['1', '3', '5']) });
// 129: 02–99
defineRule('129', { scope: 'field', fields: ['9260'], check: ctx => /^(0[2-9]|[1-9]\d)$/.test(ctx.value) ? undefined : `FK 9260: Inhalt „${ctx.value}“ nicht erlaubt (erlaubt: 02–99)` });
// 131: 00–10, 14, 15
defineRule('131', { scope: 'field', fields: ['4122'], check: ra1_allowed([...ra1_range2(0, 10), '14', '15']) });
// 132: 01–99
defineRule('132', { scope: 'field', fields: ['9261'], check: ctx => /^(0[1-9]|[1-9]\d)$/.test(ctx.value) ? undefined : `FK 9261: Inhalt „${ctx.value}“ nicht erlaubt (erlaubt: 01–99)` });
// 142: 1
defineRule('142', { scope: 'field', fields: ['4112', '4202', '4204', '4234', '4236', '4250'], check: ra1_allowed(['1']) });
// 149: 01–12
defineRule('149', { scope: 'field', fields: ['4123'], check: ra1_allowed(ra1_range2(1, 12)) });
// 174: 00–09
defineRule('174', { scope: 'field', fields: ['4106'], check: ra1_allowed(ra1_range2(0, 9)) });

// 175: Satzarten im ADT-Datenpaket: adt0, adt9, 0101, 0102, 0103, 0104
// Unbekannte Satzarten haben kein Paket (pkg = null) und erreichen keine Feldregel,
// daher Prüfung über die Datei: jeder Satz zwischen adt0 und adt9.
defineRule('175', {
    scope: 'file',
    check: ctx => {
        const ok = new Set(['adt0', 'adt9', ...RA1_CASE]);
        const out = [];
        let inAdt = false;
        for (const rec of ctx.file.records) {
            if (rec.satzart === 'adt0') { inAdt = true; continue; }
            if (rec.satzart === 'adt9') { inAdt = false; continue; }
            if (inAdt && !ok.has(rec.satzart)) {
                out.push({ line: rec.line, fk: '8000', message: `FK 8000: Satzart „${rec.satzart}“ im ADT-Datenpaket nicht erlaubt (erlaubt: adt0, adt9, 0101–0104)` });
            }
        }
        return out;
    },
});

// 176: 1, 2, 3, 4
defineRule('176', { scope: 'field', fields: ['4251'], check: ra1_allowed(['1', '2', '3', '4']) });

// 178: L, R (FK 5041). Laut Feldtabelle ist „B“ bis Behandlungsquartal Q4/2025 noch zulässig.
defineRule('178', {
    scope: 'field', fields: ['5041'],
    check: ctx => {
        if (ctx.value === 'L' || ctx.value === 'R') return;
        if (ctx.value === 'B') {
            const q = ra1_quarterIndex(ctx.first(ctx.record, '4101') || ctx.quartal);
            if (q === null || q <= ra1_quarterIndex('42025')) return;
            return 'FK 5041: Inhalt „B“ ab Behandlungsquartal 1/2026 nicht mehr erlaubt (erlaubt: L, R)';
        }
        return `FK 5041: Inhalt „${ctx.value}“ nicht erlaubt (erlaubt: L, R)`;
    },
});

// 205: 1, 2, 3, 4
defineRule('205', { scope: 'field', fields: ['4221'], check: ra1_allowed(['1', '2', '3', '4']) });

// 212: VKNR ≠ 74799
defineRule('212', {
    scope: 'field', fields: ['4104'],
    check: ctx => ctx.value === '74799' ? 'FK 4104: Kostenträger mit VKNR 74799 darf nicht an die KV übermittelt werden' : undefined,
});

// 213: (1. Monat der Gültigkeit /JJMM/ + Gültigkeitsdauer /MM/ + 12 Monate) ≥ Abrechnungsquartal (FK 9204),
// nur falls die Prüfnummer nicht in der Anbieterstammdatei existiert (nicht prüfbar) → als Warnung.
// Vergleich gegen den ersten Monat des Abrechnungsquartals (großzügigste Auslegung).
defineRule('213', {
    scope: 'field', fields: ['0105'], external: true,
    check: ctx => {
        const m = /^[VXYZ]\/\d{1,3}\/(\d{2})(\d{2})\/(\d{2})\/[^\/ ]{3}$/.exec(ctx.value);
        const q = ctx.quartal;
        if (!m || !/^[1-4]\d{4}$/.test(q || '')) return;
        const jj = +m[1], mm = +m[2], dauer = +m[3];
        if (mm < 1 || mm > 12) return;
        const ende = (2000 + jj) * 12 + (mm - 1) + dauer + 12;
        const quartalBeginn = +q.slice(1) * 12 + (+q[0] - 1) * 3;
        if (ende < quartalBeginn) {
            return { status: 'W', message: 'FK 0105: Gültigkeit der KBV-Prüfnummer (JJMM + Dauer + 12 Monate) liegt vor dem Abrechnungsquartal (FK 9204) – sofern nicht in der Anbieterstammdatei vorhanden' };
        }
    },
});

// ---------- Kontext (3xx, 4xx) ----------

// 307: Wenn 4109 und 3119 vorhanden und 4239 ≠ 21, 27, 28, muss 3006 vorhanden sein
defineRule('307', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => {
        const r = ctx.record;
        if (ctx.has(r, '4109') && ctx.has(r, '3119') && !['21', '27', '28'].includes(ctx.first(r, '4239')) && !ctx.has(r, '3006')) {
            return { fk: '3006', message: 'FK 3006 fehlt (FK 4109 und 3119 vorhanden, FK 4239 ≠ 21, 27, 28)' };
        }
    },
});

// 308: Inhalt FK 3006 ≤ 5.2.0
defineRule('308', {
    scope: 'field', fields: ['3006'],
    check: ctx => {
        const v = ra1_version(ctx.value);
        if (v && ra1_cmpVersion(v, [5, 2, 0]) > 0) return `FK 3006: CDM-Version „${ctx.value}“ größer als 5.2.0`;
    },
});

// 309: Wenn 3006 = 5.2.0 und 3012 vorhanden, darf 3012 nicht 99999 sein
defineRule('309', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => {
        const r = ctx.record;
        if (ctx.first(r, '3006') !== '5.2.0') return;
        return ctx.all(r, '3012').filter(f => f.value === '99999')
            .map(f => ({ line: f.line, fk: '3012', message: 'FK 3012 darf bei CDM-Version 5.2.0 (FK 3006) nicht 99999 sein' }));
    },
});

// 310: Wenn 3006 ≠ 5.2.0 und 3012 vorhanden, muss 3012 = 99999 sein (nur wenn 3006 vorhanden)
defineRule('310', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => {
        const r = ctx.record;
        const v = ctx.first(r, '3006');
        if (v === undefined || v === '5.2.0') return;
        return ctx.all(r, '3012').filter(f => f.value !== '99999')
            .map(f => ({ line: f.line, fk: '3012', message: 'FK 3012 muss bei CDM-Version ≠ 5.2.0 (FK 3006) den Wert 99999 haben' }));
    },
});

// 313: Geburtsdatum (3103) ≤ Leistungsdatum (5000); bei Teildaten (MM00/0000) nur bekannte Stellen
defineRule('313', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => {
        const r = ctx.record;
        const geb = ctx.first(r, '3103');
        if (!/^\d{8}$/.test(geb || '') || geb.slice(0, 4) === '0000') return;
        const n = geb.slice(4, 6) === '00' ? 4 : geb.slice(6, 8) === '00' ? 6 : 8;
        const bad = ctx.all(r, '5000').filter(f => /^\d{8}$/.test(f.value) && f.value.slice(0, n) < geb.slice(0, n));
        if (bad.length) {
            return { line: bad[0].line, fk: '5000', message: `Leistungsdatum (FK 5000) vor dem Geburtsdatum (FK 3103)${bad.length > 1 ? ` (${bad.length}×)` : ''}` };
        }
    },
});

// 315: Falls 4110 vorhanden: Leistungsdatum (5000) ≤ Versicherungsschutz Ende (4110)
defineRule('315', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => {
        const r = ctx.record;
        const ende = ctx.first(r, '4110');
        if (!ra1_realDate(ctx.h, ende)) return;
        return ctx.all(r, '5000').filter(f => /^\d{8}$/.test(f.value) && f.value > ende)
            .map(f => ({ line: f.line, fk: '5000', message: 'Leistungsdatum (FK 5000) nach Ende des Versicherungsschutzes (FK 4110)' }));
    },
});

// 319: Inhalt 4218 ≠ Inhalt 4217
defineRule('319', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => {
        const r = ctx.record;
        const a = ctx.first(r, '4218'), b = ctx.first(r, '4217');
        if (a !== undefined && a === b) {
            return { line: ctx.all(r, '4218')[0].line, fk: '4218', message: 'FK 4218 (BSNR Überweiser) identisch mit FK 4217 (BSNR Erstveranlasser)' };
        }
    },
});

// 320: Satzart 0102: 4220 muss vorhanden sein, wenn 4239 ≠ 27, 28 (sonst optional)
defineRule('320', {
    scope: 'record', satzarten: ['0102'],
    check: ctx => {
        const r = ctx.record;
        const sug = ctx.first(r, '4239');
        if (sug !== undefined && !['27', '28'].includes(sug) && !ctx.has(r, '4220')) {
            return { fk: '4220', message: `FK 4220 (Überweisung an) fehlt bei Scheinuntergruppe ${sug}` };
        }
    },
});

// 324: Leistungstag (5000) im Quartal (4101)
defineRule('324', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => {
        const r = ctx.record;
        const range = ctx.h.quarterRange(ctx.first(r, '4101'));
        if (!range) return;
        return ctx.all(r, '5000').filter(f => /^\d{8}$/.test(f.value) && (f.value < range[0] || f.value > range[1]))
            .map(f => ({ line: f.line, fk: '5000', message: 'Leistungstag (FK 5000) liegt nicht im Quartal (FK 4101)' }));
    },
});

// 328: Satzart 0102: genau eines der Felder 4218, 4219, 4226
defineRule('328', {
    scope: 'record', satzarten: ['0102'],
    check: ctx => {
        const present = ['4218', '4219', '4226'].filter(fk => ctx.has(ctx.record, fk));
        if (present.length === 0) return 'Satzart 0102: eines der Felder 4218, 4219 oder 4226 muss vorhanden sein';
        if (present.length > 1) return `Satzart 0102: nur eines der Felder 4218, 4219, 4226 erlaubt (vorhanden: ${present.join(', ')})`;
    },
});

// Scheinuntergruppe je Satzart (331, 356, 426, 427)
function ra1_sug(satzart, list) {
    return {
        scope: 'field', fields: ['4239'], satzarten: [satzart],
        check: ctx => list.includes(ctx.value) ? undefined
            : `FK 4239: Scheinuntergruppe „${ctx.value}“ in Satzart ${satzart} nicht erlaubt (erlaubt: ${list.join(', ')})`,
    };
}
// 331: Satzart 0101 → 4239 = 00
defineRule('331', ra1_sug('0101', ['00']));

// 354: Wenn 4239 = 30, muss 4233 vorhanden sein
defineRule('354', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => ctx.first(ctx.record, '4239') === '30' && !ctx.has(ctx.record, '4233')
        ? { fk: '4233', message: 'FK 4233 (Stationäre Behandlung von … bis …) fehlt bei Scheinuntergruppe 30' } : undefined,
});

// 356: Satzart 0102 → 4239 ∈ 20, 21, 23, 24, 26, 27, 28
defineRule('356', ra1_sug('0102', ['20', '21', '23', '24', '26', '27', '28']));

// 363: Leistungstag (5000) im Gültigkeitszeitraum (4125)
defineRule('363', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => {
        const r = ctx.record;
        const z = ctx.first(r, '4125');
        if (!/^\d{16}$/.test(z || '') || !ctx.h.isRealDate(z.slice(0, 8)) || !ctx.h.isRealDate(z.slice(8))) return;
        const von = z.slice(0, 8), bis = z.slice(8);
        return ctx.all(r, '5000').filter(f => /^\d{8}$/.test(f.value) && (f.value < von || f.value > bis))
            .map(f => ({ line: f.line, fk: '5000', message: 'Leistungstag (FK 5000) außerhalb des Gültigkeitszeitraums (FK 4125)' }));
    },
});

// 404: 4239 = 27, 28 → 4221 muss vorhanden sein; sonst darf 4221 nicht vorhanden sein
defineRule('404', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => {
        const r = ctx.record;
        const sug = ctx.first(r, '4239');
        const lab = sug === '27' || sug === '28';
        if (lab && !ctx.has(r, '4221')) return { fk: '4221', message: `FK 4221 fehlt bei Scheinuntergruppe ${sug}` };
        if (!lab && ctx.has(r, '4221')) {
            return { line: ctx.all(r, '4221')[0].line, fk: '4221', message: 'FK 4221 nur bei Scheinuntergruppe 27 oder 28 erlaubt' };
        }
    },
});

// 405: 4239 = 27 oder 28 → 4102 muss vorhanden sein
defineRule('405', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => {
        const sug = ctx.first(ctx.record, '4239');
        if ((sug === '27' || sug === '28') && !ctx.has(ctx.record, '4102')) {
            return { fk: '4102', message: `FK 4102 (Ausstellungsdatum) fehlt bei Scheinuntergruppe ${sug}` };
        }
    },
});

// 406: Ausstellungsdatum (4102) ≤ Erstellungsdatum (9103, con0)
defineRule('406', {
    scope: 'field', fields: ['4102'],
    check: ctx => {
        const erst = ctx.first(ctx.con0, '9103');
        if (!/^\d{8}$/.test(erst || '') || !/^\d{8}$/.test(ctx.value)) return;
        if (ctx.value > erst) return 'FK 4102: Ausstellungsdatum liegt nach dem Erstellungsdatum der Datei (FK 9103)';
    },
});

// 426: Satzart 0103 → 4239 ∈ 30, 31, 32
defineRule('426', ra1_sug('0103', ['30', '31', '32']));
// 427: Satzart 0104 → 4239 ∈ 41–46
defineRule('427', ra1_sug('0104', ['41', '42', '43', '44', '45', '46']));

// 431: Nur wenn 4239 = 27, kann entweder 4217 oder 4225 vorhanden sein
defineRule('431', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => {
        const r = ctx.record;
        const present = ['4217', '4225'].filter(fk => ctx.has(r, fk));
        if (!present.length) return;
        const line = ctx.all(r, present[0])[0].line;
        if (ctx.first(r, '4239') !== '27') {
            return { line, fk: present[0], message: `FK ${present.join('/')} nur bei Scheinuntergruppe 27 erlaubt` };
        }
        if (present.length > 1) return { line, fk: present[0], message: 'Nur eines der Felder 4217 oder 4225 erlaubt' };
    },
});

// 432: Nur wenn 4239 = 27 oder 28, darf 4229 vorhanden sein
defineRule('432', {
    scope: 'field', fields: ['4229'],
    check: ctx => ['27', '28'].includes(ctx.first(ctx.record, '4239')) ? undefined
        : 'FK 4229 nur bei Scheinuntergruppe 27 oder 28 erlaubt',
});

// 478: Falls 3112 vorhanden, 4106 = 00 und kein 4109: PLZ muss in SDPLZ stehen.
// Aus der Datei prüfbar: eine PLZ, die nicht fünfstellig numerisch ist, kann nicht in der SDPLZ stehen.
defineRule('478', {
    scope: 'field', fields: ['3112'], external: true,
    check: ctx => {
        const r = ctx.record;
        if (ctx.first(r, '4106') !== '00' || ctx.has(r, '4109')) return;
        if (!/^\d{5}$/.test(ctx.value)) return 'FK 3112: PLZ ist nicht fünfstellig numerisch und kann nicht in der SDPLZ enthalten sein (FK 4106 = 00, kein FK 4109)';
    },
});

// 479: 3112 und/oder 3121 muss vorhanden sein; Ausnahme: bei vorhandenem 4109 und
// Wohnsitzländercode (3114 bzw. 3124) ≠ „D“ darf die jeweilige PLZ fehlen.
defineRule('479', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => {
        const r = ctx.record;
        if (ctx.has(r, '3112') || ctx.has(r, '3121')) return;
        if (ctx.has(r, '4109')) {
            const ausl = fk => { const v = ctx.first(r, fk); return v !== undefined && v !== 'D'; };
            if (ausl('3114') || ausl('3124')) return;
        }
        return { fk: '3112', message: 'Weder FK 3112 (PLZ) noch FK 3121 (PostfachPLZ) vorhanden' };
    },
});

// 480: Einlesedatum (4109) im Quartal (4101)
defineRule('480', {
    scope: 'field', fields: ['4109'],
    check: ctx => {
        const range = ctx.h.quarterRange(ctx.first(ctx.record, '4101'));
        if (!range || !/^\d{8}$/.test(ctx.value)) return;
        if (ctx.value < range[0] || ctx.value > range[1]) return 'FK 4109: Einlesedatum liegt nicht im Quartal (FK 4101)';
    },
});

// 486: Mindestens eines der Felder 6001 oder 3673 (je Satz 0101–0104)
defineRule('486', {
    scope: 'record', satzarten: RA1_CASE,
    check: ctx => ctx.has(ctx.record, '6001') || ctx.has(ctx.record, '3673') ? undefined
        : { fk: '6001', message: 'Keine Diagnose: mindestens eines der Felder 6001 oder 3673 muss vorhanden sein' },
});

// 496: Wenn 4121 = 3, gilt für 5001 Regel 035
defineRule('496', {
    scope: 'field', fields: ['5001'],
    check: ctx => ctx.first(ctx.record, '4121') === '3' && !RA1_RE_035.test(ctx.value)
        ? 'FK 5001: GNR entspricht nicht dem Format der Regel 035 (Gebührenordnung 3)' : undefined,
});

// 497: Wenn 4121 = 0, 1 oder 2, gilt für 5001 Regel 042
defineRule('497', {
    scope: 'field', fields: ['5001'],
    check: ctx => ['0', '1', '2'].includes(ctx.first(ctx.record, '4121')) && !RA1_RE_042.test(ctx.value)
        ? 'FK 5001: GNR entspricht nicht dem Format der Regel 042 (nnnnn bzw. nnnnn[A-Z])' : undefined,
});
