// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// node --import ./test/ts-resolve.mjs test/notes.test.mjs — Notizen (gemeinsam bearbeiten), Passwörter, Sicherungsdatei
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
Object.defineProperty(globalThis, 'crypto', {value: {getRandomValues: webcrypto.getRandomValues.bind(webcrypto)}, configurable: true});
const {mergeNote, merge3, cleanNote, mayTouch, progress, generatePassword, newId, trimDone} = await import('../src/notes/model.ts');
const {makeBackup, readBackup} = await import('../src/notes/backup.ts');

let ok = 0;
const step = async (name, fn) => { await fn(); ok++; console.log('  ✓ ' + name); };
const base = () => ({id: 'note_' + newId(), kind: 'list', title: 'Einkauf', tTitle: 1, text: '', tText: 1, items: [], shared: ['Anna', 'Ben'], created: 1, updated: 1});

await step('Beide hängen gleichzeitig Einträge an → beide bleiben, Ergebnis auf beiden Handys gleich', async () => {
  const n = base();
  const a = {...n, items: [{id: 'i1', text: 'Milch', done: false, u: 5}], updated: 5};
  const b = {...n, items: [{id: 'i2', text: 'Brot', done: false, u: 6}], updated: 6};
  const ab = mergeNote(a, b), ba = mergeNote(b, a);
  assert.deepEqual(ab.items.map(i => i.text).sort(), ['Brot', 'Milch']);
  assert.deepEqual(new Set(ab.items.map(i => i.id)), new Set(ba.items.map(i => i.id)));
  assert.equal(JSON.stringify(ab.items.slice().sort((x, y) => (x.id < y.id ? -1 : 1))), JSON.stringify(ba.items.slice().sort((x, y) => (x.id < y.id ? -1 : 1))));
});

await step('Abhaken: neuere Änderung gewinnt; Gelöschtes taucht nicht wieder auf', async () => {
  const n = {...base(), items: [{id: 'i1', text: 'Milch', done: false, u: 5}, {id: 'i2', text: 'Eier', done: false, u: 5}]};
  const a = {...n, items: [{id: 'i1', text: 'Milch', done: true, u: 9}, n.items[1]]};
  const b = {...n, items: [n.items[0], {id: 'i2', text: 'Eier', done: false, u: 8, del: true}]};
  const m = mergeNote(a, b);
  assert.equal(m.items.find(i => i.id === 'i1').done, true);
  assert.equal(m.items.find(i => i.id === 'i2').del, true);
  assert.deepEqual(progress(m), {done: 1, total: 1});
  // alter Stand (ohne Löschung) kommt nochmal an → bleibt gelöscht
  assert.equal(mergeNote(m, n).items.find(i => i.id === 'i2').del, true);
});

await step('Titel/Text: neuere Änderung gewinnt, unabhängig voneinander', async () => {
  const n = {...base(), kind: 'text'};
  const a = {...n, title: 'Neuer Titel', tTitle: 10, updated: 10};
  const b = {...n, text: 'Neuer Text', tText: 11, updated: 11};
  const m = mergeNote(a, b);
  assert.equal(m.title, 'Neuer Titel');
  assert.equal(m.text, 'Neuer Text');
});

await step('Nur Beteiligte dürfen ändern/löschen', async () => {
  const n = base();
  assert.equal(mayTouch(n, 'ben', 'anna'), true);
  assert.equal(mayTouch(n, 'eve', 'anna'), false);
  assert.equal(mayTouch({...n, shared: []}, 'ben', 'anna'), false);
});

await step('Fremde Daten werden geprüft und gekürzt', async () => {
  assert.equal(cleanNote({id: 'x'}), null);
  assert.equal(cleanNote(null), null);
  const c = cleanNote({id: 'abcdefgh1', title: 'x'.repeat(500), items: [{id: 'a', text: 5}, 'quatsch'], shared: ['ok_name', '<script>']});
  assert.equal(c.title.length, 120);
  assert.equal(c.items.length, 1);
  assert.deepEqual(c.shared, ['ok_name']);
});

await step('Passwort-Vorschlag: 20 Zeichen, jedes Mal anders', async () => {
  const a = generatePassword(), b = generatePassword();
  assert.equal(a.length, 20);
  assert.notEqual(a, b);
});

await step('Sicherung: mit richtigem Passwort lesbar, falsches/kaputtes erkannt, kein Klartext in der Datei', async () => {
  const data = {notes: [base()], passwords: [{id: 'pw_' + newId(), title: 'Amazon', user: 'max', password: 'geheim123!', url: '', note: '', updated: 1}], created: 7};
  const file = await makeBackup('mein-sicherungs-pw', data);
  assert.ok(!/Amazon|geheim123|Einkauf/.test(file));
  const r = await readBackup('mein-sicherungs-pw', file);
  assert.equal(r.ok, true);
  assert.equal(r.data.passwords[0].password, 'geheim123!');
  assert.equal(r.data.notes[0].title, 'Einkauf');
  assert.deepEqual(await readBackup('falsch-falsch', file), {ok: false, reason: 'password'});
  assert.deepEqual(await readBackup('x', 'kein json'), {ok: false, reason: 'invalid'});
  const f = JSON.parse(file); f.ct = f.ct.slice(0, -6) + 'AAAAAA';
  assert.deepEqual(await readBackup('mein-sicherungs-pw', JSON.stringify(f)), {ok: false, reason: 'password'});
  await assert.rejects(makeBackup('kurz', data));
});

// ---------- Freitext gemeinsam bearbeiten (0.51)
const textNote = (text, t, bText) => ({...base(), kind: 'text', text, tText: t, updated: t, ...(bText !== undefined ? {bText} : {})});
await step('Freitext: zwei ändern gleichzeitig verschiedene Zeilen → beide Änderungen bleiben, beide Handys gleich', async () => {
  const B = 'Einkauf\nMilch\nBrot\nKäse';
  const anna = textNote('Einkauf\nMilch 2x\nBrot\nKäse', 10, B);
  const ben = textNote('Einkauf\nMilch\nBrot\nKäse\nÄpfel', 11, B);
  const onAnna = mergeNote(anna, cleanNote(ben));
  const onBen = mergeNote(ben, cleanNote(anna));
  assert.equal(onAnna.text, 'Einkauf\nMilch 2x\nBrot\nKäse\nÄpfel');
  assert.equal(onBen.text, onAnna.text);
  assert.equal(onAnna.bText, onAnna.text);
});
await step('Freitext: beide ändern DIESELBE Zeile → beide Fassungen bleiben, in gleicher Reihenfolge', async () => {
  const B = 'Treffen um 18 Uhr';
  const anna = textNote('Treffen um 19 Uhr', 10, B);
  const ben = textNote('Treffen um 20 Uhr', 12, B);
  const onAnna = mergeNote(anna, cleanNote(ben));
  const onBen = mergeNote(ben, cleanNote(anna));
  assert.equal(onAnna.text, onBen.text);
  assert.ok(onAnna.text.includes('19 Uhr') && onAnna.text.includes('20 Uhr'));
  assert.ok(onAnna.text.indexOf('20 Uhr') < onAnna.text.indexOf('19 Uhr')); // neuere zuerst
});
await step('Freitext: nur einer ändert → einfach übernehmen; ohne Ausgangsstand gewinnt die neuere Fassung', async () => {
  assert.equal(merge3('a\nb', 'a\nb', 'a\nb\nc', true), 'a\nb\nc');
  assert.equal(merge3('a\nb', 'x\nb', 'a\nb', false), 'x\nb');
  const m = mergeNote(textNote('alt', 5), cleanNote(textNote('neu', 9)));
  assert.equal(m.text, 'neu');
  assert.equal(cleanNote({...textNote('x', 1, 'geheim')}).bText, undefined); // Ausgangsstand wird nie übernommen
});
await step('Freitext: Löschen + Einfügen an verschiedenen Stellen', async () => {
  const B = 'eins\nzwei\ndrei\nvier';
  assert.equal(merge3(B, 'eins\ndrei\nvier', 'eins\nzwei\ndrei\nvier\nfünf', true), 'eins\ndrei\nvier\nfünf');
});

await step('Listen: höchstens 20 erledigte – der am längsten erledigte fällt weg (als gelöscht markiert)', async () => {
  const items = Array.from({length: 22}, (_, k) => ({id: 'd' + k, text: 'E' + k, done: k < 21, u: 100 + k}));
  const out = trimDone(items, 999);
  assert.deepEqual(out.filter(i => i.del).map(i => i.id), ['d0']);
  assert.equal(out.find(i => i.id === 'd0').u, 999);
  assert.equal(out.filter(i => i.done && !i.del).length, 20);
  assert.equal(out.find(i => i.id === 'd21').done, false);
  const few = items.slice(0, 20);
  assert.equal(trimDone(few, 999), few); // bis 20 bleibt alles
});

console.log(`\nAlles gut: ${ok} Prüfungen bestanden ✓`);
