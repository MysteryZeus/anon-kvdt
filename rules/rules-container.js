// Regeln der Container-Regeltabelle (KVDT 6.10, Kapitel 2.3.2), inkl. der mit der
// ADT-Regeltabelle gemeinsamen Regelnummern (hier einmal implementiert, gelten für beide Pakete).
//
// Abgedeckt: 049, 050, 059, 061, 062, 063, 107, 124, 147, 162, 177, 182, 209, 532,
//            740, 741, 743, 748, 750, 762, 819, 836, 857, 858, 862, 872, 874, 875, 878
// Nicht implementiert: 100 (wird von keinem Feld der Container-Feldtabelle referenziert),
//                      211 (extern: Schlüsseltabelle S_NVV_RV_Zertifikat)
//
// Auswahl der BSNR-Formatregel: Die Kontextregeln 819 (FK 0201), 820 (4217), 821/822 (4218),
// 823 (5098) und 725 (5099: 050 vs. 056) legen fest, welche Formatregel gilt. Diese Auswahl ist
// hier direkt in 049/061/062/050 eingebaut (rc_bsnrFormat), damit z. B. eine „35…“-BSNR nicht
// fälschlich gegen 049 geprüft wird. Die Selektorregeln selbst sollten das Format nicht erneut prüfen.

// ---------- Hilfsfunktionen ----------

// "01-03, 06-21, 24" → Set zweistelliger Codes
function rc_codeSet(spec) {
    const out = new Set();
    for (const part of spec.split(',')) {
        const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
        if (!m) continue;
        const a = +m[1], b = m[2] !== undefined ? +m[2] : a;
        for (let i = a; i <= b; i++) out.add(String(i).padStart(2, '0'));
    }
    return out;
}

// Regel 162: erlaubte UKV/OKV-Kennungen in der BSNR
function rc_kv162() {
    if (!rc_kv162.set) rc_kv162.set = rc_codeSet('01-03, 06-21, 24, 25, 27, 28, 31, 37-73, 78-81, 83, 85-88, 93-96, 98, 99');
    return rc_kv162.set;
}

// Regel 532: erlaubte KV-Bereiche / Abrechnungsempfänger
function rc_kv532() {
    if (!rc_kv532.set) rc_kv532.set = rc_codeSet('01-03, 17, 18, 19, 20, 21, 24, 25, 27, 28, 31, 37, 39-45, 47-51, 55, 60-70, 72, 73, 78-81, 83, 85-87, 93-96, 99');
    return rc_kv532.set;
}

// Welche Formatregel gilt für ein BSNR-Feld? (Regeln 819, 820, 821, 822, 823)
// Rückgabe '049' | '061' | '062' | null (keine Formatregel, z. B. 4218 = 77… nach Regel 821)
function rc_bsnrFormat(rec, fk, value) {
    const p = String(value).slice(0, 2);
    switch (fk) {
        case '0201': // Regel 819
        case '5098': // Regel 823
            return p === '35' ? '061' : p === '74' ? '062' : '049';
        case '4217': // Regel 820
            return p === '35' ? '061' : '049';
        case '4218': // Regel 821 (0102), 822 (0103)
            if (rec && rec.satzart === '0103') return '049';
            if (p === '35') return '061';
            if (p === '77') return null; // Regel 821: Sonderwert 777777700, dort geprüft
            return '049';
        default: // z. B. 5003: nur 049
            return '049';
    }
}

// Satz in Blöcke zerlegen, die jeweils mit einer der startFks beginnen
function rc_blocks(rec, startFks) {
    const out = [];
    let cur = null;
    for (const f of rec ? rec.fields : []) {
        if (startFks.includes(f.fk)) { cur = { start: f, fields: [f] }; out.push(cur); continue; }
        if (cur) cur.fields.push(f);
    }
    return out;
}

function rc_blockLabel(b) {
    return b.start.fk === '0213' ? 'Krankenhaus-IK (FK 0213)' : '(N)BSNR (FK 0201)';
}

// Feldprüfung „erlaubter Inhalt“
function rc_allowed(values, ctx) {
    if (values.includes(ctx.value)) return;
    return `Inhalt „${ctx.value}“ von FK ${ctx.field.fk} nicht erlaubt (erlaubt: ${values.join(', ')})`;
}

// ---------- Formatregeln ----------

// 049: (N)BSNR kknnnnnmm, kk gemäß Regel 162
defineRule('049', {
    scope: 'field',
    check(ctx) {
        const v = ctx.value;
        if (!/^\d{9}$/.test(v)) return; // Länge/Typ prüft die Feldtabelle
        if (rc_bsnrFormat(ctx.record, ctx.field.fk, v) !== '049') return;
        const kk = v.slice(0, 2);
        if (!rc_kv162().has(kk)) return `FK ${ctx.field.fk}: KV-Kennung „${kk}“ (Stellen 1–2) nicht erlaubt gemäß Regel 162`;
    },
});

// 050: LANR nnnnnnmff, nnnnnn ≠ 555555, m = Prüfziffer (Modulo 10, Gewichte 4/9), ff extern (Anlage 35 BAR)
defineRule('050', {
    scope: 'field',
    external: true,
    check(ctx) {
        const v = ctx.value;
        if (!/^\d{9}$/.test(v)) return;
        // Regel 725: für FK 5099 gilt 050 nur bei FK 4239 ≠ 28 (sonst Regel 056)
        if (ctx.field.fk === '5099' && ctx.first(ctx.record, '4239') === '28') return;
        const id = v.slice(0, 6);
        if (id === '555555') return `FK ${ctx.field.fk}: Stellen 1–6 der LANR dürfen nicht „555555“ sein (Pseudo-LANR)`;
        if (+v[6] !== ctx.h.lanrCheckDigit(id)) return `FK ${ctx.field.fk}: Prüfziffer (Stelle 7) der LANR ist falsch`;
    },
});

// 059: ASV-Teamnummer 00nnnnnnP, P = Prüfziffer über Stellen 3–8 (Gewichte 4/9)
defineRule('059', {
    scope: 'field',
    check(ctx) {
        const v = ctx.value;
        if (!/^\d{9}$/.test(v)) return;
        if (v.slice(0, 2) !== '00') return `FK ${ctx.field.fk}: ASV-Teamnummer muss mit „00“ beginnen`;
        if (+v[8] !== ctx.h.lanrCheckDigit(v.slice(2, 8))) return `FK ${ctx.field.fk}: Prüfziffer (Stelle 9) der ASV-Teamnummer ist falsch`;
    },
});

// 061: (N)BSNR KH (TSS) 35kknnnnn, kk gemäß Regel 162
defineRule('061', {
    scope: 'field',
    check(ctx) {
        const v = ctx.value;
        if (!/^\d{9}$/.test(v)) return;
        if (rc_bsnrFormat(ctx.record, ctx.field.fk, v) !== '061') return;
        const kk = v.slice(2, 4);
        if (!rc_kv162().has(kk)) return `FK ${ctx.field.fk}: KV-Kennung „${kk}“ (Stellen 3–4) nicht erlaubt gemäß Regel 162`;
    },
});

// 062: (N)BSNR SAPV 74kknnn63, kk gemäß Regel 162
defineRule('062', {
    scope: 'field',
    check(ctx) {
        const v = ctx.value;
        if (!/^\d{9}$/.test(v)) return;
        if (rc_bsnrFormat(ctx.record, ctx.field.fk, v) !== '062') return;
        const out = [];
        const kk = v.slice(2, 4);
        if (!rc_kv162().has(kk)) out.push(`FK ${ctx.field.fk}: KV-Kennung „${kk}“ (Stellen 3–4) nicht erlaubt gemäß Regel 162`);
        if (v.slice(7) !== '63') out.push(`FK ${ctx.field.fk}: SAPV-BSNR muss auf „63“ enden (Stellen 8–9)`);
        return out;
    },
});

// 063: Pseudo-LANR ASV 555555nff; ff (Fachgruppencode) extern nicht prüfbar
defineRule('063', {
    scope: 'field',
    external: true,
    check(ctx) {
        const v = ctx.value;
        if (!/^\d{9}$/.test(v)) return;
        if (v.slice(0, 6) !== '555555') return `FK ${ctx.field.fk}: Pseudo-LANR muss mit „555555“ beginnen`;
    },
});

// ---------- erlaubte Inhalte ----------

// 107: 0, 1, 2 (FK 0301, 0305)
defineRule('107', { scope: 'field', check: ctx => rc_allowed(['0', '1', '2'], ctx) });

// 124: 1, 3, 6, 7 (FK 9132)
defineRule('124', { scope: 'field', check: ctx => rc_allowed(['1', '3', '6', '7'], ctx) });

// 147: 0, 1 (FK 0226, 0300, ADT: 5020)
defineRule('147', { scope: 'field', check: ctx => rc_allowed(['0', '1'], ctx) });

// 162: erlaubte UKV/OKV-Kennungen in der BSNR – wird als Teil von 049/061/062 geprüft
// (kein Feld referenziert 162 direkt; Verstöße erscheinen unter der jeweiligen Formatregel)
defineRule('162', { scope: 'file', check() { } });

// 177: 1, 3–13 (FK 0225)
defineRule('177', { scope: 'field', check: ctx => rc_allowed(['1', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13'], ctx) });

// 182: 4 = ISO 8859-15 (FK 9106)
defineRule('182', { scope: 'field', check: ctx => rc_allowed(['4'], ctx) });

// 209: Satzarten des Containers con0, besa, con9, rvsa.
// Container-Sätze sind per Definition gültig; geprüft wird nur der eindeutige Fall: enthält die Datei
// laut FK 9132 ausschließlich ein ADT-Datenpaket, ist jede andere Satzart als Container/ADT unzulässig.
defineRule('209', {
    scope: 'file',
    check(ctx) {
        const pakete = ctx.all(ctx.con0, '9132').map(f => f.value);
        if (!pakete.length || pakete.some(p => p !== '1')) return;
        return ctx.file.records.filter(r => !r.pkg).map(r => ({
            line: r.line, fk: '8000',
            message: /^[A-Za-z0-9]{1,4}$/.test(r.satzart)
                ? `Satzart „${r.satzart}“ ist weder Container- noch ADT-Satzart (FK 9132 = 1)`
                : 'Unbekannte Satzart (weder Container- noch ADT-Satzart, FK 9132 = 1)',
        }));
    },
});

// 532: KV-Bereich/Empfänger 01-03, 17-21, 24, 25, 27, 28, 31, 37, 39-45, 47-51, 55, 60-70, 72, 73, 78-81, 83, 85-87, 93-96, 99 (FK 0214, ADT: 9102)
defineRule('532', {
    scope: 'field',
    check(ctx) {
        if (!rc_kv532().has(ctx.value)) return `Inhalt „${ctx.value}“ von FK ${ctx.field.fk} ist keine zulässige KV-Kennung gemäß Regel 532`;
    },
});

// ---------- Kontextregeln ----------

// 740: Wenn FK 0300 = 1, dann muss FK 0301 und mindestens ein FK 0304 vorhanden sein (je (N)BSNR in rvsa)
defineRule('740', {
    scope: 'record',
    satzarten: ['rvsa'],
    check(ctx) {
        const out = [];
        for (const b of rc_blocks(ctx.record, ['0201'])) {
            const f300 = b.fields.find(f => f.fk === '0300');
            if (!f300 || f300.value !== '1') continue;
            if (!b.fields.some(f => f.fk === '0301')) out.push({ line: f300.line, fk: '0301', message: 'FK 0300 = 1, aber FK 0301 fehlt' });
            if (!b.fields.some(f => f.fk === '0304')) out.push({ line: f300.line, fk: '0304', message: 'FK 0300 = 1, aber kein FK 0304 vorhanden' });
        }
        return out;
    },
});

// 741: Wenn FK 0301 = 1 oder 2, dann muss FK 0302 vorhanden sein
defineRule('741', {
    scope: 'record',
    satzarten: ['rvsa'],
    check(ctx) {
        const out = [];
        for (const b of rc_blocks(ctx.record, ['0201'])) {
            const f301 = b.fields.find(f => f.fk === '0301' && (f.value === '1' || f.value === '2'));
            if (f301 && !b.fields.some(f => f.fk === '0302')) {
                out.push({ line: f301.line, fk: '0302', message: `FK 0301 = ${f301.value}, aber FK 0302 fehlt` });
            }
        }
        return out;
    },
});

// 743: Wenn con0 FK 9132 = 1 und besa FK 0201 vorhanden, dann muss ein Satz rvsa vorhanden sein
defineRule('743', {
    scope: 'file',
    check(ctx) {
        if (!ctx.con0 || !ctx.all(ctx.con0, '9132').some(f => f.value === '1')) return;
        const besaMitBsnr = ctx.records('besa').find(r => ctx.has(r, '0201'));
        if (!besaMitBsnr) return;
        if (!ctx.records('rvsa').length) {
            return { line: besaMitBsnr.line, fk: '8000', message: 'FK 9132 = 1 und FK 0201 in besa vorhanden, aber kein Satz rvsa' };
        }
    },
});

// 748: Wenn FK 0305 = 2, dann muss mindestens ein FK 0302 vorhanden sein (je (N)BSNR in rvsa)
defineRule('748', {
    scope: 'record',
    satzarten: ['rvsa'],
    check(ctx) {
        const out = [];
        for (const b of rc_blocks(ctx.record, ['0201'])) {
            const f305 = b.fields.find(f => f.fk === '0305' && f.value === '2');
            if (f305 && !b.fields.some(f => f.fk === '0302')) {
                out.push({ line: f305.line, fk: '0302', message: 'FK 0305 = 2, aber kein FK 0302 zur (N)BSNR vorhanden' });
            }
        }
        return out;
    },
});

// 750: FK 0201 in rvsa muss mit einem FK 0201 aus besa übereinstimmen
defineRule('750', {
    scope: 'file',
    check(ctx) {
        const besa = new Set(ctx.records('besa').flatMap(r => ctx.all(r, '0201').map(f => f.value)));
        return ctx.records('rvsa').flatMap(r => ctx.all(r, '0201'))
            .filter(f => !besa.has(f.value))
            .map(f => ({ line: f.line, fk: '0201', message: 'FK 0201 in rvsa kommt nicht als FK 0201 in besa vor' }));
    },
});

// 762: Ersatzwert „888888800“ ist in FK 0212, 4241, 4242, 5099 (ADT auch 4299) unzulässig
defineRule('762', {
    scope: 'field',
    check(ctx) {
        if (ctx.value === '888888800') return `Obsoleter Ersatzwert „888888800“ in FK ${ctx.field.fk} unzulässig`;
    },
});

// 819: Auswahl der Formatregel für FK 0201 (35 → 061, 74 → 062, sonst 049).
// Die Auswahl ist in 049/061/062 umgesetzt (rc_bsnrFormat); hier keine eigene Meldung.
defineRule('819', { scope: 'file', check() { } });

// 836: Mindestens ein FK 0212 oder FK 0223 (je (N)BSNR bzw. Krankenhaus-IK in besa)
defineRule('836', {
    scope: 'record',
    satzarten: ['besa'],
    check(ctx) {
        return rc_blocks(ctx.record, ['0201', '0213'])
            .filter(b => !b.fields.some(f => f.fk === '0212' || f.fk === '0223'))
            .map(b => ({ line: b.start.line, fk: b.start.fk, message: `Zur ${rc_blockLabel(b)} ist weder FK 0212 noch FK 0223 vorhanden` }));
    },
});

// 857: Entweder FK 0201 oder FK 0213 muss mindestens einmal im Satz besa vorhanden sein
defineRule('857', {
    scope: 'record',
    satzarten: ['besa'],
    check(ctx) {
        if (!ctx.has(ctx.record, '0201') && !ctx.has(ctx.record, '0213')) return 'Satz besa enthält weder FK 0201 noch FK 0213';
    },
});

// 858: Jeder erlaubte Wert von FK 0225 (Regel 177) muss genau einmal je (N)BSNR bzw. KH-IK vorkommen.
// Hier: fehlende Werte. Mehrfache Werte meldet Regel 862.
defineRule('858', {
    scope: 'record',
    satzarten: ['besa'],
    check(ctx) {
        const alle = ['1', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13'];
        const out = [];
        for (const b of rc_blocks(ctx.record, ['0201', '0213'])) {
            const vorhanden = new Set(b.fields.filter(f => f.fk === '0225').map(f => f.value));
            const fehlt = alle.filter(v => !vorhanden.has(v));
            if (fehlt.length) {
                out.push({ line: b.start.line, fk: '0225', message: `Zur ${rc_blockLabel(b)} fehlen FK 0225 mit den Werten ${fehlt.join(', ')}` });
            }
        }
        return out;
    },
});

// 862: Jeder Wert von FK 0225 darf maximal einmal je (N)BSNR bzw. KH-IK vorkommen
defineRule('862', {
    scope: 'record',
    satzarten: ['besa'],
    check(ctx) {
        const out = [];
        for (const b of rc_blocks(ctx.record, ['0201', '0213'])) {
            const seen = new Set();
            for (const f of b.fields) {
                if (f.fk !== '0225') continue;
                if (seen.has(f.value)) out.push({ line: f.line, fk: '0225', message: `FK 0225 = ${f.value} kommt zur ${rc_blockLabel(b)} mehrfach vor` });
                seen.add(f.value);
            }
        }
        return out;
    },
});

// Je (N)BSNR/KH-IK-Block in besa: wenn FK 0224 vorhanden, muss FK `fk` vorhanden sein
function rc_konnektorCheck(ctx, fk) {
    const out = [];
    for (const b of rc_blocks(ctx.record, ['0201', '0213'])) {
        const f224 = b.fields.find(f => f.fk === '0224');
        if (f224 && !b.fields.some(f => f.fk === fk)) {
            out.push({ line: f224.line, fk, message: `FK 0224 vorhanden, aber FK ${fk} fehlt` });
        }
    }
    return out;
}

// 872: Wenn FK 0224 übertragen wird, muss auch FK 0227 übertragen werden
defineRule('872', { scope: 'record', satzarten: ['besa'], check: ctx => rc_konnektorCheck(ctx, '0227') });

// 874: Wenn FK 0224 übertragen wird, muss auch FK 0228 übertragen werden
defineRule('874', { scope: 'record', satzarten: ['besa'], check: ctx => rc_konnektorCheck(ctx, '0228') });

// 875: Der Wert einer LANR (FK 0212) darf nur einmal unter einer (N)BSNR (FK 0201) vorkommen
defineRule('875', {
    scope: 'record',
    satzarten: ['besa'],
    check(ctx) {
        const out = [];
        for (const b of rc_blocks(ctx.record, ['0201', '0213'])) {
            if (b.start.fk !== '0201') continue;
            const seen = new Set();
            for (const f of b.fields) {
                if (f.fk !== '0212') continue;
                if (seen.has(f.value)) out.push({ line: f.line, fk: '0212', message: 'LANR (FK 0212) kommt unter derselben (N)BSNR (FK 0201) mehrfach vor' });
                seen.add(f.value);
            }
        }
        return out;
    },
});

// 878: Der Wert einer (N)BSNR (FK 0201) darf nur einmal im Satz besa vorkommen
defineRule('878', {
    scope: 'file',
    check(ctx) {
        const seen = new Set();
        const out = [];
        for (const f of ctx.records('besa').flatMap(r => ctx.all(r, '0201'))) {
            if (seen.has(f.value)) out.push({ line: f.line, fk: '0201', message: '(N)BSNR (FK 0201) kommt im Satz besa mehrfach vor' });
            seen.add(f.value);
        }
        return out;
    },
});

// 100 – erlaubter Inhalt: 0. In KVDT 6.10 verweist kein Feld der Container-Feldtabelle auf diese Regel;
// sie greift daher nur, falls eine künftige Feldtabelle sie wieder referenziert.
defineRule('100', {
    scope: 'field',
    check({ value }) {
        if (value !== '0') return `Unzulässiger Inhalt (erlaubt: 0) gemäß Regel 100`;
    },
});
