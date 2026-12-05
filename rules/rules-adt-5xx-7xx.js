// ADT-Regeltabelle (KVDT 6.10, Kapitel 3.5.2), Regeln 500–799, soweit aus der Datei prüfbar.
// Abgedeckt: 521, 528, 531, 533, 534, 535, 536, 537, 706, 707, 710, 715, 716, 720, 721, 723, 724,
//            725, 738, 744, 746, 754, 755, 756, 770, 774, 775, 776, 777, 778, 779, 780, 783 (teilweise),
//            784, 789, 790
// Nicht hier: 532, 762 (rules-container.js); 701–705, 728, 729, 734, 749, 761, 763 (externe Stammdaten).
//
// 521: FK 5024 erlaubter Inhalt „N“
// 528: FK 3011 erlaubter Inhalt 1–6
// 531: FK 3116 (WOP) erlaubter Inhalt laut Liste (inkl. geklammerter, fusionierter Werte)
// 533: FK 3110 erlaubter Inhalt M, W, U, X, D
// 534: FK 4131 erlaubter Inhalt 00, 04, 06, 07, 08, 09
// 535: FK 5005 erlaubter Inhalt 002–999
// 536: FK 4132 erlaubter Inhalt 00–13, 30–58
// 537: FK 3119 ≠ T555558879
// 706: FK 4101 < 12026 → FK 5041 gemäß Regel 110 (R, L, B); ≥ 12026 → gemäß Regel 178 (L, R)
// 707: Wenn FK 5042 existiert, darf keine FK 5005 vorhanden sein (je GNR)
// 710: FK 5012 ≤ 999999
// 715: 4239 ≠ 28: FK 5099 (≠ 999999900) muss in FK 0212 (besa) vorkommen, bei 4101 = 9204
// 716: 4239 ≠ 28: FK 5098 muss in FK 0201 (besa) vorkommen, bei 4101 = 9204
// 720: 4239 = 28 und FK 4218 vorhanden → 4218 = 5098
// 721: 4239 = 28 und FK 4242 vorhanden → 4242 = 5099
// 723: 4239 = 28: FK 5099 (≠ 999999900) muss in FK 0212 (besa) vorkommen
// 724: 4239 = 28: FK 5098 muss in FK 0201 (besa) vorkommen, bei 4101 = 9204
// 725: 4239 = 28 → FK 5099 nach Formatregel 056 (W), sonst nach Formatregel 050 (F)
// 738: FK 9261 ≤ FK 9260
// 744: 4239 = 21 → FK 4205 muss vorhanden sein
// 746: 4239 = 31 → FK 4218 und mindestens eines von 4205, 4207, 4208
// 754: 4239 = 28 → FK 4221 ≠ 3
// 755: 4239 = 27 → FK 4205 muss vorhanden sein
// 756: FK 4209 nur bei 4239 = 28
// 770: GNR 11511, 11512, 11516–11518, 11521, 11721–11723, 11728, 11730, 11731 [+Buchstabe] → 5077 und 5079 genau einmal
// 774: FK 3006 ≥ 5.2.0 → FK 3116 muss vorhanden sein
// 775: FK 4109 und 3006 vorhanden → FK 4133 muss vorhanden sein
// 776: FK 4109 vorhanden: VKNR-Stellen 3–5 < 800 → 3119; ≥ 800 → 3105 oder 3119
// 777: FK 4109 vorhanden und 4239 ≠ 21, 27, 28 → FK 4134 muss vorhanden sein
// 778: FK 4131 = 07/08 → FK 4106 = 01 oder 09
// 779: FK 4131 = 06 → FK 4106 = 02 oder 09
// 780: FK 4131 = 04 → FK 4106 = 00 oder 09
// 783: FK 3121 vorhanden, 4106 = 00, kein 4109 → PLZ in SDPLZ (nur Format prüfbar)
// 784: FK 4109 und 3006 vorhanden → FK 3114 und/oder 3124
// 789: FK 5100 muss in FK 0222 (besa) vorkommen, bei 4101 = 9204
// 790: FK 4109 vorhanden und 3006 nicht → VKNR-Stellen 3–5 ≥ 800

function ra5_faelle() { return ['0101', '0102', '0103', '0104']; }

// Quartal QJJJJ → vergleichbarer Schlüssel JJJJQ (chronologisch, nicht numerisch über QJJJJ)
function ra5_qKey(q) {
    return /^[1-4]\d{4}$/.test(q || '') ? +(q.slice(1) + q[0]) : null;
}

// Aktueller Quartalsfall: 4101 = 9204 (adt0)
function ra5_aktuell(ctx, rec) {
    const q = ctx.first(rec, '4101');
    return !!q && !!ctx.quartal && q === ctx.quartal;
}

// Werte einer FK aus allen besa-Sätzen; null, wenn kein besa-Satz vorhanden ist
function ra5_besaWerte(ctx, fk) {
    const besa = ctx.records('besa');
    if (!besa.length) return null;
    return new Set(besa.flatMap(r => ctx.all(r, fk).map(f => f.value)));
}

// GNR-Blöcke: ab FK 5001 bis vor das nächste Feld außerhalb 5002–5102 (5000, 5001, 6001, 3673 …)
function ra5_gnrBloecke(rec) {
    const out = [];
    let cur = null;
    for (const f of rec.fields) {
        if (f.fk === '5001') { cur = { gnr: f, fields: [] }; out.push(cur); continue; }
        if (!cur || f.fk === '9901') continue;
        if (f.fk >= '5002' && f.fk <= '5102') cur.fields.push(f);
        else cur = null;
    }
    return out;
}

// Satzart erlaubt das Feld laut Satztabelle (sonst greifen die Satztabellen-/SUG-Regeln)
function ra5_satzHat(satzart, fk) {
    const rows = typeof SATZTABELLEN !== 'undefined' && SATZTABELLEN[satzart];
    return !rows || rows.some(r => r.fk === fk);
}

// Versionsvergleich a.b.c (FK 3006); null bei unbekanntem Format
function ra5_version(v) {
    const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v || '');
    return m ? [+m[1], +m[2], +m[3]] : null;
}

function ra5_versionGe(a, b) {
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
    return true;
}

// Formatregel 050/056 ohne Fachgruppencode (Stellen 8–9 nur über Anlage 35 BAR prüfbar)
function ra5_lanrFehler(h, v) {
    if (!/^\d{9}$/.test(v)) return 'nicht 9-stellig numerisch';
    if (v.slice(0, 6) === '555555') return 'Stellen 1–6 = 555555 unzulässig';
    if (h.lanrCheckDigit(v.slice(0, 6)) !== +v[6]) return 'Prüfziffer (Stelle 7) falsch';
    return null;
}

function ra5_erlaubt(fk, werte) {
    const set = new Set(werte);
    return {
        scope: 'field',
        fields: [fk],
        check: ({ value }) => (set.has(value) ? undefined : `FK ${fk}: Inhalt „${value}“ nicht erlaubt (erlaubt: ${werte.join(', ')})`),
    };
}

function ra5_range(a, b) {
    const out = [];
    for (let i = a; i <= b; i++) out.push(String(i).padStart(2, '0'));
    return out;
}

// ---------- Erlaubte Inhalte ----------

defineRule('521', ra5_erlaubt('5024', ['N']));
defineRule('528', ra5_erlaubt('3011', ['1', '2', '3', '4', '5', '6']));
defineRule('531', ra5_erlaubt('3116', ['00', '01', '02', '03', '17', '20', '38', '46', '47', '48', '49', '50',
    '51', '52', '55', '60', '61', '62', '71', '72', '73', '78', '83', '88', '93', '98']));
defineRule('533', ra5_erlaubt('3110', ['M', 'W', 'U', 'X', 'D']));
defineRule('534', ra5_erlaubt('4131', ['00', '04', '06', '07', '08', '09']));
defineRule('536', ra5_erlaubt('4132', [...ra5_range(0, 13), ...ra5_range(30, 58)]));

defineRule('535', {
    scope: 'field',
    fields: ['5005'],
    check: ({ value }) => (/^\d{3}$/.test(value) && +value >= 2 ? undefined : 'FK 5005: Multiplikator muss 002–999 sein'),
});

defineRule('537', {
    scope: 'field',
    fields: ['3119'],
    check: ({ value }) => (value === 'T555558879' ? 'FK 3119: Ersatzwert T555558879 unzulässig' : undefined),
});

// ---------- Kontext: Leistungen ----------

defineRule('706', {
    scope: 'field',
    fields: ['5041'],
    check(ctx) {
        // „4101 < 12026“ ist als Quartalsvergleich gemeint (Erläuterung: bis Q4/2025 bzw. ab Q1/2026)
        const q = ra5_qKey(ctx.first(ctx.record, '4101'));
        if (q === null) return;
        const neu = q >= 20261;
        const erlaubt = neu ? ['L', 'R'] : ['R', 'L', 'B'];
        if (!erlaubt.includes(ctx.value)) {
            return `FK 5041: Inhalt „${ctx.value}“ ${neu ? 'ab Quartal 1/2026 nicht erlaubt (Regel 178: L, R)' : 'nicht erlaubt (Regel 110: R, L, B)'}`;
        }
    },
});

defineRule('707', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const out = [];
        for (const b of ra5_gnrBloecke(ctx.record)) {
            if (!b.fields.some(f => f.fk === '5042')) continue;
            for (const f of b.fields.filter(x => x.fk === '5005')) {
                out.push({ line: f.line, fk: '5005', message: 'FK 5005 (Multiplikator) bei vorhandener FK 5042 nicht zulässig' });
            }
        }
        return out;
    },
});

defineRule('710', {
    scope: 'field',
    fields: ['5012'],
    check: ({ value }) => (/^\d+$/.test(value) && +value > 999999 ? 'FK 5012: Sachkosten > 999999 Cent (unrealistisch)' : undefined),
});

defineRule('770', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const re = /^(11511|11512|11516|11517|11518|11521|11721|11722|11723|11728|11730|11731)[A-Z]?$/;
        const out = [];
        for (const b of ra5_gnrBloecke(ctx.record)) {
            if (!re.test(b.gnr.value)) continue;
            for (const fk of ['5077', '5079']) {
                const n = b.fields.filter(f => f.fk === fk).length;
                if (n !== 1) {
                    out.push({ line: b.gnr.line, fk: '5001', message: `GNR ${b.gnr.value}: FK ${fk} muss genau einmal vorhanden sein (gefunden: ${n})` });
                }
            }
        }
        return out;
    },
});

// ---------- Kontext: Abgleich mit besa ----------

defineRule('715', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const sug = ctx.first(ctx.record, '4239');
        if (!sug || sug === '28' || !ra5_aktuell(ctx, ctx.record)) return;
        const lanr = ra5_besaWerte(ctx, '0212');
        if (!lanr) return;
        return ctx.all(ctx.record, '5099')
            .filter(f => f.value !== '999999900' && !lanr.has(f.value))
            .map(f => ({ line: f.line, fk: '5099', message: 'FK 5099 stimmt mit keiner LANR (FK 0212) im Satz besa überein' }));
    },
});

defineRule('716', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const sug = ctx.first(ctx.record, '4239');
        if (!sug || sug === '28' || !ra5_aktuell(ctx, ctx.record)) return;
        const bsnr = ra5_besaWerte(ctx, '0201');
        if (!bsnr) return;
        return ctx.all(ctx.record, '5098')
            .filter(f => !bsnr.has(f.value))
            .map(f => ({ line: f.line, fk: '5098', message: 'FK 5098 stimmt mit keiner (N)BSNR (FK 0201) im Satz besa überein' }));
    },
});

defineRule('723', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        if (ctx.first(ctx.record, '4239') !== '28') return;
        const lanr = ra5_besaWerte(ctx, '0212');
        if (!lanr) return;
        return ctx.all(ctx.record, '5099')
            .filter(f => f.value !== '999999900' && !lanr.has(f.value))
            .map(f => ({ line: f.line, fk: '5099', message: 'SUG 28: FK 5099 stimmt mit keiner LANR (FK 0212) im Satz besa überein' }));
    },
});

defineRule('724', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        if (ctx.first(ctx.record, '4239') !== '28' || !ra5_aktuell(ctx, ctx.record)) return;
        const bsnr = ra5_besaWerte(ctx, '0201');
        if (!bsnr) return;
        return ctx.all(ctx.record, '5098')
            .filter(f => !bsnr.has(f.value))
            .map(f => ({ line: f.line, fk: '5098', message: 'SUG 28: FK 5098 stimmt mit keiner (N)BSNR (FK 0201) im Satz besa überein' }));
    },
});

defineRule('789', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        if (!ra5_aktuell(ctx, ctx.record)) return;
        const teams = ra5_besaWerte(ctx, '0222');
        if (!teams) return;
        return ctx.all(ctx.record, '5100')
            .filter(f => !teams.has(f.value))
            .map(f => ({ line: f.line, fk: '5100', message: 'FK 5100 stimmt mit keiner ASV-Teamnummer (FK 0222) im Satz besa überein' }));
    },
});

// ---------- Kontext: Scheinuntergruppe 28 (Laborgemeinschaft) ----------

defineRule('720', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const rec = ctx.record;
        const ueb = ctx.first(rec, '4218');
        if (ctx.first(rec, '4239') !== '28' || ueb === undefined) return;
        return ctx.all(rec, '5098').filter(f => f.value !== ueb)
            .map(f => ({ line: f.line, fk: '5098', message: 'SUG 28: FK 5098 muss mit FK 4218 identisch sein' }));
    },
});

defineRule('721', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const rec = ctx.record;
        const ueb = ctx.first(rec, '4242');
        if (ctx.first(rec, '4239') !== '28' || ueb === undefined) return;
        return ctx.all(rec, '5099').filter(f => f.value !== ueb)
            .map(f => ({ line: f.line, fk: '5099', message: 'SUG 28: FK 5099 muss mit FK 4242 identisch sein' }));
    },
});

// Teilweise: Fachgruppencode (Stellen 8–9) erfordert Anlage 35 BAR-Schlüsselverzeichnis
defineRule('725', {
    scope: 'field',
    fields: ['5099'],
    satzarten: ra5_faelle(),
    external: true,
    check(ctx) {
        const sug = ctx.first(ctx.record, '4239');
        if (!sug) return;
        const fehler = ra5_lanrFehler(ctx.h, ctx.value);
        if (!fehler) return;
        return sug === '28'
            ? { status: 'W', message: `FK 5099 (SUG 28, Formatregel 056): ${fehler}` }
            : { status: 'F', message: `FK 5099 (Formatregel 050): ${fehler}` };
    },
});

defineRule('754', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        if (ctx.first(ctx.record, '4239') !== '28') return;
        return ctx.all(ctx.record, '4221').filter(f => f.value === '3')
            .map(f => ({ line: f.line, fk: '4221', message: 'SUG 28: FK 4221 darf nicht 3 sein' }));
    },
});

defineRule('756', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        if (ctx.first(ctx.record, '4239') === '28') return;
        return ctx.all(ctx.record, '4209')
            .map(f => ({ line: f.line, fk: '4209', message: 'FK 4209 nur bei Scheinuntergruppe 28 zulässig' }));
    },
});

// ---------- Kontext: Pflichtfelder je Scheinuntergruppe ----------

// Nur in Satzarten, deren Satztabelle FK 4205 enthält (sonst ist die SUG selbst unzulässig, Regeln 356/426/427)
defineRule('744', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const rec = ctx.record;
        if (ctx.first(rec, '4239') !== '21' || !ra5_satzHat(rec.satzart, '4205')) return;
        if (!ctx.has(rec, '4205')) return { fk: '4205', message: 'SUG 21: FK 4205 (Auftrag) fehlt' };
    },
});

defineRule('755', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const rec = ctx.record;
        if (ctx.first(rec, '4239') !== '27' || !ra5_satzHat(rec.satzart, '4205')) return;
        if (!ctx.has(rec, '4205')) return { fk: '4205', message: 'SUG 27: FK 4205 (Auftrag) fehlt' };
    },
});

defineRule('746', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const rec = ctx.record;
        if (ctx.first(rec, '4239') !== '31' || !ra5_satzHat(rec.satzart, '4218')) return;
        const out = [];
        if (!ctx.has(rec, '4218')) out.push({ fk: '4218', message: 'SUG 31: FK 4218 fehlt' });
        if (!['4205', '4207', '4208'].some(fk => ctx.has(rec, fk))) {
            out.push({ fk: '4205', message: 'SUG 31: mindestens eines der Felder 4205, 4207, 4208 muss vorhanden sein' });
        }
        return out;
    },
});

// ---------- Kontext: Versichertenkarte / CDM ----------

defineRule('774', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const v = ra5_version(ctx.first(ctx.record, '3006'));
        if (!v || !ra5_versionGe(v, [5, 2, 0])) return;
        if (!ctx.has(ctx.record, '3116')) return { fk: '3116', message: 'FK 3116 (WOP) fehlt bei CDM-Version (FK 3006) ≥ 5.2.0' };
    },
});

defineRule('775', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const rec = ctx.record;
        if (ctx.has(rec, '4109') && ctx.has(rec, '3006') && !ctx.has(rec, '4133')) {
            return { fk: '4133', message: 'FK 4133 fehlt (FK 4109 und 3006 vorhanden)' };
        }
    },
});

defineRule('776', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const rec = ctx.record;
        const vknr = ctx.first(rec, '4104');
        if (!ctx.has(rec, '4109') || !/^\d{5}$/.test(vknr || '')) return;
        if (+vknr.slice(2, 5) < 800) {
            if (!ctx.has(rec, '3119')) return { fk: '3119', message: 'FK 3119 fehlt (FK 4109 vorhanden, VKNR-Stellen 3–5 < 800)' };
        } else if (!ctx.has(rec, '3119') && !ctx.has(rec, '3105')) {
            return { fk: '3119', message: 'FK 3105 oder 3119 fehlt (FK 4109 vorhanden, VKNR-Stellen 3–5 ≥ 800)' };
        }
    },
});

defineRule('777', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const rec = ctx.record;
        const sug = ctx.first(rec, '4239');
        if (!ctx.has(rec, '4109') || !sug || ['21', '27', '28'].includes(sug)) return;
        if (!ctx.has(rec, '4134')) return { fk: '4134', message: `FK 4134 (Kostenträgername) fehlt (FK 4109 vorhanden, SUG ${sug})` };
    },
});

defineRule('784', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const rec = ctx.record;
        if (ctx.has(rec, '4109') && ctx.has(rec, '3006') && !ctx.has(rec, '3114') && !ctx.has(rec, '3124')) {
            return { fk: '3114', message: 'FK 3114 und/oder 3124 fehlt (FK 4109 und 3006 vorhanden)' };
        }
    },
});

defineRule('790', {
    scope: 'record',
    satzarten: ra5_faelle(),
    check(ctx) {
        const rec = ctx.record;
        const vknr = ctx.first(rec, '4104');
        if (!ctx.has(rec, '4109') || ctx.has(rec, '3006') || !/^\d{5}$/.test(vknr || '')) return;
        if (+vknr.slice(2, 5) < 800) {
            return { fk: '4104', message: 'KVK ohne CDM-Version (FK 3006): VKNR-Stellen 3–5 (FK 4104) müssen ≥ 800 sein' };
        }
    },
});

// ---------- Kontext: Personengruppe / KTAB ----------

function ra5_ktab(pg, ktab) {
    return {
        scope: 'record',
        satzarten: ra5_faelle(),
        check(ctx) {
            const v = ctx.first(ctx.record, '4131');
            const k = ctx.first(ctx.record, '4106');
            if (!pg.includes(v) || k === undefined || ktab.includes(k)) return;
            const f = ctx.all(ctx.record, '4106')[0];
            return { line: f.line, fk: '4106', message: `FK 4131 = ${v}: FK 4106 muss ${ktab.join(' oder ')} sein (ist ${k})` };
        },
    };
}

defineRule('778', ra5_ktab(['07', '08'], ['01', '09']));
defineRule('779', ra5_ktab(['06'], ['02', '09']));
defineRule('780', ra5_ktab(['04'], ['00', '09']));

// ---------- Kontext: Adresse ----------

// Teilweise: Existenz in der SDPLZ ist nicht prüfbar. Prüfbar ist nur, dass eine Postfach-PLZ
// 5-stellig numerisch sein muss, um in der SDPLZ stehen zu können. Bei ausländischem
// Postfach-Ländercode (FK 3124 ≠ D) wird zur Vermeidung von Fehlalarmen nicht geprüft.
defineRule('783', {
    scope: 'record',
    satzarten: ra5_faelle(),
    external: true,
    check(ctx) {
        const rec = ctx.record;
        const plz = ctx.all(rec, '3121')[0];
        if (!plz || ctx.first(rec, '4106') !== '00' || ctx.has(rec, '4109')) return;
        const land = ctx.first(rec, '3124');
        if (land !== undefined && land !== 'D') return;
        if (!/^\d{5}$/.test(plz.value)) {
            return { line: plz.line, fk: '3121', message: 'FK 3121: Postfach-PLZ ist nicht 5-stellig numerisch und kann daher nicht in der SDPLZ enthalten sein' };
        }
    },
});

// ---------- Kontext: Teilabrechnungen ----------

defineRule('738', {
    scope: 'record',
    satzarten: ['adt0'],
    check(ctx) {
        const y = ctx.first(ctx.record, '9260');
        const x = ctx.all(ctx.record, '9261')[0];
        if (!x || !/^\d+$/.test(y || '') || !/^\d+$/.test(x.value)) return;
        if (+x.value > +y) return { line: x.line, fk: '9261', message: 'FK 9261 (Abrechnungsteil) größer als FK 9260 (Anzahl Teilabrechnungen)' };
    },
});
