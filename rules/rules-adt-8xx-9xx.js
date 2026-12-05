// ADT-Regeltabelle (KVDT 6.10), Regeln 800–999, soweit aus der Datei prüfbar:
// 816, 818, 820, 821, 822, 823, 827, 828, 829, 830, 834, 837, 838, 839, 840, 843, 844, 845,
// 847, 848, 850, 851, 852, 853, 854, 856, 859, 860, 864, 869, 870, 876, 877, 886, 891, 893,
// 894, 895, 897, 899, 900
// Nicht hier: 819 (rules-container.js); 813, 817, 868, 887, 888, 889, 890, 892, 901 (externe
// Stammdaten/Systemdatum); 999 (keine Prüfung).

// ---------- Hilfen ----------

const ra8_FALL = ['0101', '0102', '0103', '0104'];
const ra8_Z017 = 'Z01.7';

// Regel 162: erlaubte KV-Kennungen (Stellen 1-2 bzw. 3-4 der (N)BSNR)
let ra8_kv162Cache = null;
function ra8_kv162() {
    if (ra8_kv162Cache) return ra8_kv162Cache;
    let text = '01-03, 06-21, 24, 25, 27, 28, 31, 37-73, 78-81, 83, 85-88, 93-96, 98, 99';
    try {
        const r = REGELTABELLE.adt['162'] || REGELTABELLE.container['162'];
        if (r && /^[\d\s,\-]+$/.test(r.pruefung)) text = r.pruefung;
    } catch (e) { /* Fallback oben */ }
    const set = new Set();
    for (const part of text.split(',')) {
        const m = /^\s*(\d{2})(?:\s*-\s*(\d{2}))?\s*$/.exec(part);
        if (!m) continue;
        for (let n = +m[1]; n <= +(m[2] || m[1]); n++) set.add(String(n).padStart(2, '0'));
    }
    ra8_kv162Cache = set;
    return set;
}

// Formatregeln 049 / 061 / 062 für eine (N)BSNR. Liefert Fehlertext oder null.
// Länge/Typ prüft bereits die Feldtabelle, daher nur 9-stellig numerische Werte prüfen.
function ra8_fmt049(v) {
    if (!/^\d{9}$/.test(v)) return null;
    return ra8_kv162().has(v.slice(0, 2)) ? null : 'Stellen 1-2 sind keine zulässige KV-Kennung gemäß Regel 162 (Formatregel 049)';
}
function ra8_fmt061(v) {
    if (!/^\d{9}$/.test(v)) return null;
    return ra8_kv162().has(v.slice(2, 4)) ? null : 'Präfix 35: Stellen 3-4 sind keine zulässige KV-Kennung gemäß Regel 162 (Formatregel 061)';
}
function ra8_fmt062(v) {
    if (!/^\d{9}$/.test(v)) return null;
    const errs = [];
    if (!ra8_kv162().has(v.slice(2, 4))) errs.push('Stellen 3-4 keine zulässige KV-Kennung gemäß Regel 162');
    if (v.slice(7, 9) !== '63') errs.push('Stellen 8-9 ≠ 63');
    return errs.length ? `Präfix 74: ${errs.join(', ')} (Formatregel 062)` : null;
}

// Untergeordnete FKs (alle Ebenen) eines Feldes laut Satztabelle
const ra8_descCache = new Map();
function ra8_desc(satzart, fk) {
    const key = `${satzart}:${fk}`;
    if (ra8_descCache.has(key)) return ra8_descCache.get(key);
    const set = new Set();
    const rows = (typeof SATZTABELLEN !== 'undefined' && SATZTABELLEN[satzart]) || [];
    const i = rows.findIndex(r => r.fk === fk);
    if (i >= 0) {
        for (let j = i + 1; j < rows.length && rows[j].level > rows[i].level; j++) set.add(rows[j].fk);
    }
    ra8_descCache.set(key, set);
    return set;
}

// Je Vorkommen von fk: {head, kids} mit den unmittelbar folgenden untergeordneten Feldern
function ra8_groups(rec, fk) {
    const desc = ra8_desc(rec.satzart, fk);
    const out = [];
    const fs = rec.fields;
    for (let i = 0; i < fs.length; i++) {
        if (fs[i].fk !== fk) continue;
        const kids = [];
        for (let j = i + 1; j < fs.length; j++) {
            if (fs[j].fk === '9901') continue;
            if (!desc.has(fs[j].fk)) break;
            kids.push(fs[j]);
        }
        out.push({ head: fs[i], kids });
    }
    return out;
}
function ra8_kidCount(g, fk) { return g.kids.filter(f => f.fk === fk).length; }

function ra8_utc(d) { return Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)); }
function ra8_daysBetween(a, b) { return Math.round((ra8_utc(b) - ra8_utc(a)) / 86400000); }

function ra8_has6001NotZ017(ctx, rec) {
    return ctx.all(rec, '6001').some(f => f.value !== ra8_Z017);
}

// GOP-abhängige Pflicht-/Verbotsfelder je FK 5001 (Regeln 816, 828–830, 834, 843, 847, 848, 854)
// opts: once[] (genau einmal je 5001), min[] (mindestens einmal je 5001),
//       forbid[] (nicht je 5001), need6001 (mind. eine 6001 ≠ Z01.7 im Satz)
function ra8_gopRule(nr, gops, opts) {
    const re = new RegExp(`^(?:${gops.join('|')})[A-Z]?$`);
    defineRule(nr, {
        scope: 'record',
        satzarten: ra8_FALL,
        check(ctx) {
            const rec = ctx.record;
            const out = [];
            let hit = false;
            for (const g of ra8_groups(rec, '5001')) {
                if (!re.test(g.head.value)) continue;
                hit = true;
                const gop = g.head.value;
                for (const fk of opts.once || []) {
                    const n = ra8_kidCount(g, fk);
                    if (n !== 1) out.push({ line: g.head.line, fk: '5001', message: `Zu GNR ${gop} muss FK ${fk} genau einmal vorhanden sein (vorhanden: ${n})` });
                }
                for (const fk of opts.min || []) {
                    if (ra8_kidCount(g, fk) === 0) out.push({ line: g.head.line, fk: '5001', message: `Zu GNR ${gop} fehlt FK ${fk}` });
                }
                for (const fk of opts.forbid || []) {
                    for (const f of g.kids.filter(k => k.fk === fk)) {
                        out.push({ line: f.line, fk, message: `FK ${fk} darf zu GNR ${gop} nicht übertragen werden` });
                    }
                }
            }
            if (hit && opts.need6001 && !ra8_has6001NotZ017(ctx, rec)) {
                out.push({ line: rec.line, fk: '6001', message: `Bei den GNR dieser Regel muss mindestens eine FK 6001 mit Inhalt ≠ ${ra8_Z017} vorhanden sein` });
            }
            return out;
        },
    });
}

// ---------- Regeln ----------

// 816: 5001 = 11233[A-Z] → 5079 muss vorhanden sein; 5077 und 5078 dürfen nicht vorhanden sein
ra8_gopRule('816', ['11233'], { min: ['5079'], forbid: ['5077', '5078'] });

// 818: Wenn 4131 = 09, dann soll 4106 = 00 oder 09 sein
defineRule('818', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        const ktab = ctx.first(r, '4106');
        if (ctx.first(r, '4131') === '09' && ktab !== undefined && ktab !== '00' && ktab !== '09') {
            return { fk: '4106', line: ctx.all(r, '4106')[0].line, message: `Bei FK 4131 = 09 soll FK 4106 = 00 oder 09 sein (ist ${ktab})` };
        }
    },
});

// 820: 0102, FK 4217: Präfix 35 → Formatregel 061, sonst 049
defineRule('820', {
    scope: 'field',
    fields: ['4217'],
    satzarten: ['0102'],
    check(ctx) {
        const v = ctx.value;
        const err = v.slice(0, 2) === '35' ? ra8_fmt061(v) : ra8_fmt049(v);
        if (err) return `FK 4217: ${err}`;
    },
});

// 821: 0102, FK 4218: Präfix 35 → 061; Präfix 77 → muss 777777700 sein; sonst 049
defineRule('821', {
    scope: 'field',
    fields: ['4218'],
    satzarten: ['0102'],
    check(ctx) {
        const v = ctx.value;
        const p = v.slice(0, 2);
        let err;
        if (p === '35') err = ra8_fmt061(v);
        else if (p === '77') err = v === '777777700' ? null : 'Präfix 77: Inhalt muss 777777700 sein';
        else err = ra8_fmt049(v);
        if (err) return `FK 4218: ${err}`;
    },
});

// 822: 0103, FK 4218 → Formatregel 049
defineRule('822', {
    scope: 'field',
    fields: ['4218'],
    satzarten: ['0103'],
    check(ctx) {
        const err = ra8_fmt049(ctx.value);
        if (err) return `FK 4218: ${err}`;
    },
});

// 823: FK 5098: Präfix 35 → 061, Präfix 74 → 062, sonst 049
defineRule('823', {
    scope: 'field',
    fields: ['5098'],
    satzarten: ra8_FALL,
    check(ctx) {
        const v = ctx.value;
        const p = v.slice(0, 2);
        const err = p === '35' ? ra8_fmt061(v) : p === '74' ? ra8_fmt062(v) : ra8_fmt049(v);
        if (err) return `FK 5098: ${err}`;
    },
});

// 827: Wenn 4109 vorhanden und 4131 = 00, dann muss 4106 = 00 oder 09 sein
defineRule('827', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        const ktab = ctx.first(r, '4106');
        if (ctx.has(r, '4109') && ctx.first(r, '4131') === '00' && ktab !== undefined && ktab !== '00' && ktab !== '09') {
            return { fk: '4106', line: ctx.all(r, '4106')[0].line, message: `Bei FK 4109 vorhanden und FK 4131 = 00 muss FK 4106 = 00 oder 09 sein (ist ${ktab})` };
        }
    },
});

// 828: GNR 11302, 11303, 11305, 19402, 329xx (Liste) → mind. eine 6001 ≠ Z01.7; 5077/5079 nicht übertragen
ra8_gopRule('828', ['11302', '11303', '11305', '19402', '32901', '32902', '32904', '32906', '32908',
    '32910', '32911', '32915', '32916', '32917', '32918'], { forbid: ['5077', '5079'], need6001: true });

// 829: GNR 19421, 19451, 19452 → 5077 genau einmal je 5001; mind. eine 6001 ≠ Z01.7
ra8_gopRule('829', ['19421', '19451', '19452'], { once: ['5077'], need6001: true });

// 830: GNR 19424, 19453, 19456 → 5077 mind. einmal je 5001; mind. eine 6001 ≠ Z01.7
ra8_gopRule('830', ['19424', '19453', '19456'], { min: ['5077'], need6001: true });

// 834: GNR 11522, 11513, 11724–11727, 11732 → 5077 und 5079 mind. einmal je 5001
ra8_gopRule('834', ['11522', '11513', '11724', '11725', '11726', '11727', '11732'], { min: ['5077', '5079'] });

// 837: 0101/0102/0104: entweder 5099 oder 5101 (je 5001).
// „entweder … oder“ ist in der Spezifikation nicht eindeutig exklusiv; geprüft wird nur das Fehlen beider.
defineRule('837', {
    scope: 'record',
    satzarten: ['0101', '0102', '0104'],
    check(ctx) {
        return ra8_groups(ctx.record, '5001')
            .filter(g => !ra8_kidCount(g, '5099') && !ra8_kidCount(g, '5101'))
            .map(g => ({ line: g.head.line, fk: '5001', message: 'Zur GNR fehlt sowohl FK 5099 (LANR) als auch FK 5101 (Pseudo-LANR)' }));
    },
});

// 838: Wenn 4239 = 28 und 4226 vorhanden, dann müssen 4226 und 5100 identisch sein
defineRule('838', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        const team = ctx.first(r, '4226');
        if (ctx.first(r, '4239') !== '28' || team === undefined) return;
        return ctx.all(r, '5100').filter(f => f.value !== team)
            .map(f => ({ line: f.line, fk: '5100', message: 'Bei FK 4239 = 28 muss FK 5100 mit FK 4226 übereinstimmen' }));
    },
});

// 839: 5101 muss einem Wert aus 0223 (besa) entsprechen, sofern kein Vorquartalsfall (4101 = 9204)
defineRule('839', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        const besa = ctx.records('besa');
        if (!besa.length || !ctx.quartal || ctx.first(r, '4101') !== ctx.quartal) return;
        const known = new Set(besa.flatMap(b => ctx.all(b, '0223').map(f => f.value)));
        return ctx.all(r, '5101').filter(f => !known.has(f.value))
            .map(f => ({ line: f.line, fk: '5101', message: 'Pseudo-LANR in FK 5101 ist nicht in FK 0223 des Satzes besa enthalten' }));
    },
});

// 840: Wenn 9102 = 94, 95 oder 96, dann muss 0132 dem vorgegebenen regulären Ausdruck entsprechen
const ra8_RE840 = /^(?:.{1,23}|.{1,23}\|(?:[0-9]{4})?(?:[a-kux][a-z][1-9])*(?:[a-ku-x][A-Z][1-9])*)$/;
defineRule('840', {
    scope: 'record',
    satzarten: ['adt0'],
    check(ctx) {
        const r = ctx.record;
        const kv = ctx.first(r, '9102');
        if (!['94', '95', '96'].includes(kv)) return;
        return ctx.all(r, '0132').filter(f => !ra8_RE840.test(f.value))
            .map(f => ({ line: f.line, fk: '0132', message: `Bei FK 9102 = ${kv} entspricht FK 0132 nicht dem vorgeschriebenen Aufbau (Version|sonstige Informationen)` }));
    },
});

// 843: GNR 32901, 32902, 32904, 32906, 32908, 32910, 32911 → mind. eine 6001 ≠ Z01.7; 5077/5079 nicht übertragen
ra8_gopRule('843', ['32901', '32902', '32904', '32906', '32908', '32910', '32911'], { forbid: ['5077', '5079'], need6001: true });

// 844: Wenn 4225 vorhanden, dann muss entweder 4241 oder 4248 vorhanden sein (geprüft: Fehlen beider)
defineRule('844', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        return ra8_groups(ctx.record, '4225')
            .filter(g => !ra8_kidCount(g, '4241') && !ra8_kidCount(g, '4248'))
            .map(g => ({ line: g.head.line, fk: '4225', message: 'Zu FK 4225 fehlt FK 4241 bzw. FK 4248' }));
    },
});

// 845: 4239 ≠ 28 und 4226 vorhanden → 4242 oder 4249; 4239 = 28 und 4226 → 4242 Pflicht, 4249 verboten
defineRule('845', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const sug = ctx.first(ctx.record, '4239');
        const out = [];
        for (const g of ra8_groups(ctx.record, '4226')) {
            const n4242 = ra8_kidCount(g, '4242'), n4249 = ra8_kidCount(g, '4249');
            if (sug === '28') {
                if (!n4242) out.push({ line: g.head.line, fk: '4226', message: 'Bei FK 4239 = 28 muss zu FK 4226 die FK 4242 vorhanden sein' });
                for (const f of g.kids.filter(k => k.fk === '4249')) {
                    out.push({ line: f.line, fk: '4249', message: 'Bei FK 4239 = 28 darf FK 4249 nicht vorhanden sein' });
                }
            } else if (sug !== undefined && !n4242 && !n4249) {
                out.push({ line: g.head.line, fk: '4226', message: 'Zu FK 4226 fehlt FK 4242 bzw. FK 4249' });
            }
        }
        return out;
    },
});

// 847: GNR 19421, 19451, 19452 → 5079 sollte genau einmal je 5001 vorhanden sein
ra8_gopRule('847', ['19421', '19451', '19452'], { once: ['5079'] });

// 848: GNR 19424, 19453, 19456 → 5079 sollte mind. einmal je 5001 vorhanden sein
ra8_gopRule('848', ['19424', '19453', '19456'], { min: ['5079'] });

// 850–853, 897: Felder je Genehmigungsblock FK 4235
// 850: 4252 und 4253 nur gemeinsam
// 851: 4255 und 4256 nur gemeinsam
// 852: Wenn 4255 befüllt, muss auch 4252 befüllt sein
// 853: GNR in 4253 bzw. in 4256 nicht mehrfach (je FK getrennt)
// 897: Wenn 4235 vorhanden, sollen auch 4252 und 4253 vorhanden sein
function ra8_pairRule(nr, a, b) {
    defineRule(nr, {
        scope: 'record',
        satzarten: ra8_FALL,
        check(ctx) {
            const out = [];
            for (const g of ra8_groups(ctx.record, '4235')) {
                const na = ra8_kidCount(g, a), nb = ra8_kidCount(g, b);
                if (na && !nb) out.push({ line: g.kids.find(k => k.fk === a).line, fk: a, message: `FK ${a} ohne FK ${b} (nur gemeinsam zulässig)` });
                if (nb && !na) out.push({ line: g.kids.find(k => k.fk === b).line, fk: b, message: `FK ${b} ohne FK ${a} (nur gemeinsam zulässig)` });
            }
            return out;
        },
    });
}
ra8_pairRule('850', '4252', '4253');
ra8_pairRule('851', '4255', '4256');

defineRule('852', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const out = [];
        for (const g of ra8_groups(ctx.record, '4235')) {
            const f4255 = g.kids.find(k => k.fk === '4255');
            if (f4255 && !ra8_kidCount(g, '4252')) out.push({ line: f4255.line, fk: '4255', message: 'FK 4255 vorhanden, aber FK 4252 fehlt' });
        }
        return out;
    },
});

defineRule('853', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const out = [];
        for (const g of ra8_groups(ctx.record, '4235')) {
            for (const fk of ['4253', '4256']) {
                const seen = new Set();
                for (const f of g.kids.filter(k => k.fk === fk)) {
                    if (seen.has(f.value)) out.push({ line: f.line, fk, message: `GNR ${f.value} in FK ${fk} mehrfach übertragen` });
                    seen.add(f.value);
                }
            }
        }
        return out;
    },
});

// 854: GNR 32915–32918 → mind. eine 6001 ≠ Z01.7; 5077/5079 nicht übertragen
ra8_gopRule('854', ['32915', '32916', '32917', '32918'], { forbid: ['5077', '5079'], need6001: true });

// 856: Wenn 6001 = Z01.7, dann muss 6003 = G sein (fehlende 6003 meldet die Satztabellenprüfung)
defineRule('856', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const out = [];
        for (const g of ra8_groups(ctx.record, '6001')) {
            if (g.head.value !== ra8_Z017) continue;
            for (const f of g.kids.filter(k => k.fk === '6003' && k.value !== 'G')) {
                out.push({ line: f.line, fk: '6003', message: `Bei FK 6001 = ${ra8_Z017} muss FK 6003 = G sein (ist ${f.value})` });
            }
        }
        return out;
    },
});

// 859: 0101/0102/0104: entweder 5098 oder 5102 (je 5001); geprüft: Fehlen beider (vgl. 837)
defineRule('859', {
    scope: 'record',
    satzarten: ['0101', '0102', '0104'],
    check(ctx) {
        return ra8_groups(ctx.record, '5001')
            .filter(g => !ra8_kidCount(g, '5098') && !ra8_kidCount(g, '5102'))
            .map(g => ({ line: g.head.line, fk: '5001', message: 'Zur GNR fehlt sowohl FK 5098 ((N)BSNR) als auch FK 5102 (Krankenhaus-IK)' }));
    },
});

// 860: Inhalt von 3673 darf nicht Z01.7 sein
defineRule('860', {
    scope: 'field',
    fields: ['3673'],
    satzarten: ra8_FALL,
    check(ctx) {
        if (ctx.value === ra8_Z017) return `Dauerdiagnose FK 3673 darf nicht ${ra8_Z017} sein`;
    },
});

// 864: Datum aus 3010 muss im Quartal aus 4101 liegen
defineRule('864', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        const q = ctx.first(r, '4101');
        if (!/^[1-4]\d{4}$/.test(q || '')) return;
        return ctx.all(r, '3010')
            .filter(f => /^\d{14}$/.test(f.value) && ctx.h.isRealDate(f.value.slice(0, 8)) && ctx.h.quarterOf(f.value.slice(0, 8)) !== q)
            .map(f => ({ line: f.line, fk: '3010', message: `Datum der Onlineprüfung (FK 3010) liegt nicht im Quartal ${q} (FK 4101)` }));
    },
});

// 869: Kein Vorquartalsfall, 3010 vorhanden und 3006 = 5.2.0 → für mind. eine (N)BSNR aus 5098 muss
// in besa zu gleicher 0201 die FK 0224 vorhanden sein. (Einschränkung „nur eGK-Einlesen“ ist aus der
// Datei nicht unterscheidbar; ohne 5098 oder ohne besa wird nicht geprüft.)
defineRule('869', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        if (!ctx.quartal || ctx.first(r, '4101') !== ctx.quartal) return;
        if (!ctx.has(r, '3010') || ctx.first(r, '3006') !== '5.2.0') return;
        const bsnrs = new Set(ctx.all(r, '5098').map(f => f.value));
        const besa = ctx.records('besa');
        if (!bsnrs.size || !besa.length) return;
        const withKonnektor = new Set();
        for (const b of besa) {
            for (const g of ra8_groups(b, '0201')) {
                if (ra8_kidCount(g, '0224')) withKonnektor.add(g.head.value);
            }
        }
        if (![...bsnrs].some(v => withKonnektor.has(v))) {
            return { line: ctx.all(r, '3010')[0].line, fk: '3010', message: 'Bei FK 3010 und FK 3006 = 5.2.0 ist in besa zu keiner (N)BSNR aus FK 5098 die FK 0224 (Produkttypversion des Konnektors) vorhanden' };
        }
    },
});

// 870: Wenn 4103 = 3, dann muss 8000 = 0102 sein
defineRule('870', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        const f = ctx.all(r, '4103').find(x => x.value === '3');
        if (f && r.satzart !== '0102') return { line: f.line, fk: '4103', message: `FK 4103 = 3 (HA-Vermittlungsfall) ist nur in Satzart 0102 zulässig (hier ${r.satzart})` };
    },
});

// 876: Wenn 3010 vorhanden, dann muss auch 4109 vorhanden sein
defineRule('876', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        if (ctx.has(r, '3010') && !ctx.has(r, '4109')) return { line: ctx.all(r, '3010')[0].line, fk: '3010', message: 'FK 3010 vorhanden, aber FK 4109 fehlt' };
    },
});

// 877: Wenn 4103 = 3, dann muss 4115 vorhanden sein
defineRule('877', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        const f = ctx.all(r, '4103').find(x => x.value === '3');
        if (f && !ctx.has(r, '4115')) return { line: f.line, fk: '4103', message: 'Bei FK 4103 = 3 muss FK 4115 vorhanden sein' };
    },
});

// 886: 4115 darf nicht mehr als 60 Tage vor dem ältesten Datum in 5000 liegen
defineRule('886', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        const dates = ctx.all(r, '5000').map(f => f.value).filter(v => ctx.h.isRealDate(v)).sort();
        if (!dates.length) return;
        return ctx.all(r, '4115')
            .filter(f => ctx.h.isRealDate(f.value) && ra8_daysBetween(f.value, dates[0]) > 60)
            .map(f => ({ line: f.line, fk: '4115', message: 'Tag der Terminvermittlung (FK 4115) liegt mehr als 60 Tage vor dem ältesten Leistungstag (FK 5000)' }));
    },
});

// 891: Wenn 5077 = 999999, dann muss mind. ein 5078 vorhanden sein
// 893: Wenn 5077 ≠ 999999, dann darf 5078 nicht vorhanden sein
defineRule('891', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        return ra8_groups(ctx.record, '5077')
            .filter(g => g.head.value === '999999' && !ra8_kidCount(g, '5078'))
            .map(g => ({ line: g.head.line, fk: '5077', message: 'Bei FK 5077 = 999999 muss mindestens eine FK 5078 vorhanden sein' }));
    },
});
defineRule('893', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const out = [];
        for (const g of ra8_groups(ctx.record, '5077')) {
            if (g.head.value === '999999') continue;
            for (const f of g.kids.filter(k => k.fk === '5078')) {
                out.push({ line: f.line, fk: '5078', message: 'FK 5078 nur zulässig, wenn FK 5077 = 999999' });
            }
        }
        return out;
    },
});

// 894: Wenn 5050 und 5005 vorhanden (je 5001), muss Anzahl 5050 = Wert 5005 sein
defineRule('894', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const out = [];
        for (const g of ra8_groups(ctx.record, '5001')) {
            const n = ra8_kidCount(g, '5050');
            const m = g.kids.find(k => k.fk === '5005');
            if (!n || !m || !/^\d+$/.test(m.value)) continue;
            if (+m.value !== n) out.push({ line: m.line, fk: '5005', message: `Multiplikator FK 5005 = ${m.value}, aber ${n}× FK 5050 vorhanden` });
        }
        return out;
    },
});

// 895: Wenn 4112 vorhanden, dürfen 4109, 3010, 4108 und 3006 nicht vorhanden sein
defineRule('895', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        if (!ctx.has(r, '4112')) return;
        return r.fields.filter(f => ['4109', '3010', '4108', '3006'].includes(f.fk))
            .map(f => ({ line: f.line, fk: f.fk, message: `FK ${f.fk} darf bei vorhandener FK 4112 (eEB) nicht vorhanden sein` }));
    },
});

defineRule('897', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const out = [];
        for (const g of ra8_groups(ctx.record, '4235')) {
            const miss = ['4252', '4253'].filter(fk => !ra8_kidCount(g, fk));
            if (miss.length) out.push({ line: g.head.line, fk: '4235', message: `Zu FK 4235 sollte auch FK ${miss.join(' und FK ')} vorhanden sein` });
        }
        return out;
    },
});

// 899: 4214 darf nicht nach 5000 liegen. Bei mehreren 5000 wird (eindeutig) gegen den jüngsten geprüft.
// 900: 4214 darf nicht mehr als 60 Tage vor 5000 liegen. Bei mehreren 5000 gegen den ältesten.
function ra8_dates5000(ctx, r) {
    return ctx.all(r, '5000').map(f => f.value).filter(v => ctx.h.isRealDate(v)).sort();
}
defineRule('899', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        const d = ra8_dates5000(ctx, r);
        if (!d.length) return;
        const latest = d[d.length - 1];
        return ctx.all(r, '4214').filter(f => ctx.h.isRealDate(f.value) && f.value > latest)
            .map(f => ({ line: f.line, fk: '4214', message: 'Behandlungstag FK 4214 liegt nach dem Leistungstag FK 5000' }));
    },
});
defineRule('900', {
    scope: 'record',
    satzarten: ra8_FALL,
    check(ctx) {
        const r = ctx.record;
        const d = ra8_dates5000(ctx, r);
        if (!d.length) return;
        return ctx.all(r, '4214').filter(f => ctx.h.isRealDate(f.value) && ra8_daysBetween(f.value, d[0]) > 60)
            .map(f => ({ line: f.line, fk: '4214', message: 'Behandlungstag FK 4214 liegt mehr als 60 Tage vor dem Leistungstag FK 5000' }));
    },
});
