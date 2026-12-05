#!/usr/bin/env node
// Regelprüfung einer KVDT-Datei auf der Kommandozeile (gleiche Logik wie im Browser).
// Aufruf: node tools/check.js <datei.CON> [--rule 049] [--json]
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const scripts = [
    'kvdt-spec.js',
    'spec/satztabellen.js', 'spec/feldtabelle.js', 'spec/regeltabelle.js',
    'validate.js',
    'rules/rules-container.js', 'rules/rules-adt-0xx-4xx.js',
    'rules/rules-adt-5xx-7xx.js', 'rules/rules-adt-8xx-9xx.js',
];

const ctx = { console, TextDecoder, Uint8Array, Date, Map, Set, Intl, module: undefined };
vm.createContext(ctx);
for (const s of scripts) {
    const p = path.join(root, s);
    if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: s });
}

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--rule');
if (!file) {
    console.error('Aufruf: node tools/check.js <datei.CON> [--rule NNN] [--json]');
    process.exit(2);
}
const ruleFilter = args.includes('--rule') ? args[args.indexOf('--rule') + 1] : null;
const text = new TextDecoder('iso-8859-15').decode(fs.readFileSync(file));
ctx.__text = text;
const result = vm.runInContext('validateKvdt(__text)', ctx);
let findings = result.findings;
if (ruleFilter) findings = findings.filter(f => f.rule === ruleFilter);

if (args.includes('--json')) {
    console.log(JSON.stringify({ findings, coverage: { ...result.coverage, violated: [...result.coverage.violated] } }, null, 1));
} else {
    for (const f of findings) {
        console.log(`${f.status} ${String(f.rule).padEnd(11)} Z.${String(f.line ?? '-').padEnd(6)} ${String(f.fk ?? '').padEnd(4)} ${f.message}`
            + (f.raw !== undefined ? `\n${' '.repeat(26)}> ${f.raw}` : ''));
    }
    const c = result.coverage;
    console.log(`\n${findings.length} Meldungen | Regeln: ${c.implemented.length}/${c.total} implementiert, ` +
        `${c.external.length} extern, ${c.none.length} ohne Prüfung, ${c.notImplemented.length} offen`);
}
process.exitCode = findings.some(f => f.status === 'F') ? 1 : 0;
