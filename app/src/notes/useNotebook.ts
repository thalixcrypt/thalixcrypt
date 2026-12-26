// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Notizblock + Passwort-Tresor im laufenden Betrieb (0.24).
// Hält Notizen und Passwörter, speichert sie verschlüsselt (store.ts), verteilt geteilte Notizen über den
// Nachrichten-Motor (Ende-zu-Ende) und nimmt Änderungen der Kontakte entgegen.
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {Messenger} from '../messaging/useMessenger';
import {notesDb, notesNs, pwNs} from './store';
import {cleanNote, mayTouch, mergeNote, newId} from './model';
import type {Note, PwEntry} from './model';
import type {BackupData} from './backup';
import {loadSecure, saveSecure} from '../state/secureStore';
import {pinMatches} from '../crypto/pinHash';
import type {PinCheck} from '../crypto/pinHash';
import {newVaultKey, wrapKey, unwrapKey, sealPw, openPw, isSealed} from './vaultKey';
import type {WrappedKey, SealedPw} from './vaultKey';
import {toB64, fromB64} from '../crypto/b64';

const lc = (s: string) => s.trim().toLowerCase();
const PREFS = 'cipher.notesprefs';
const VAULT_PIN = 'cipher.vaultpin'; // alte 6-stellige PIN (bis 0.42) – nur noch für den einmaligen Umstieg
const VAULT_KEY = 'cipher.vaultkey'; // verpackter Tresor-Schlüssel (0.43)
type StoredPw = PwEntry | SealedPw; // so liegt es gespeichert: alt = lesbar (bis 0.42), neu = verschlüsselt
const MONTH = 30 * 86400000;
// Notiz zum Verschicken: der gemeinsame Ausgangsstand (bText) bleibt auf dem Handy (0.51)
const outgoing = (n: Note): Note => {
  const copy = {...n};
  delete copy.bText;
  return copy;
};
const TOMB_MS = 60 * 86400000; // so lange bleibt eine gelöschte Notiz gemerkt (0.48)

export type NotesPrefs = {
  notesPin: boolean; // (bis 0.42) Notizen nur nach PIN – seit 0.43 ohne PIN, wird nicht mehr benutzt
  notesIntro: boolean; // Erklärung schon gesehen
  vaultIntro: boolean;
  lastBackup: number;
  lastReminder: number;
  notesPinned?: string[]; // angeheftete Notizen (0.95) – nur auf diesem Handy
  notesOrder?: string[]; // eigene Reihenfolge (0.95), leer = zuletzt geändert zuerst
  deletedNotes?: Record<string, number>; // gelöschte (geteilte) Notizen: Kennung → wann – damit sie nicht wiederkommen (0.48)
};
const DEFAULT_PREFS: NotesPrefs = {notesPin: true, notesIntro: false, vaultIntro: false, lastBackup: 0, lastReminder: 0};

type Head = {owner: string; ids: string[]; meta: Record<string, never>};

export function useNotebook({loaded, username, messenger}: {loaded: boolean; username: string; messenger: Messenger}) {
  const [notes, setNotesState] = useState<Note[]>([]);
  const [passwords, setPwState] = useState<PwEntry[]>([]);
  const [prefs, setPrefsState] = useState<NotesPrefs>(DEFAULT_PREFS);
  const prefsRef = useRef<NotesPrefs>(DEFAULT_PREFS);
  prefsRef.current = prefs;
  const [ready, setReady] = useState(false);
  const [vaultPin, setVaultPinState] = useState<PinCheck | null>(null);
  const [wrapped, setWrapped] = useState<WrappedKey | null>(null);
  const [vaultOpen, setVaultOpenState] = useState(false); // im Speicher: Tresor gerade entsperrt
  const keyRef = useRef<Uint8Array | null>(null); // Tresor-Schlüssel – nur solange der Tresor offen ist
  const notesRef = useRef<Note[]>([]);
  const passwordsRef = useRef<PwEntry[]>([]);
  const pwRef = useRef<StoredPw[]>([]); // gespeicherte Form
  const savedNotes = useRef(new Map<string, Note>());
  const savedPw = useRef(new Map<string, StoredPw>());
  const missing = useRef<{n: string[]; p: string[]}>({n: [], p: []});
  const blocked = useRef(false); // Ablage nicht lesbar → nicht überschreiben
  const chain = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ownerRef = useRef('');

  // ---------- Laden (pro Konto)
  useEffect(() => {
    if (!loaded || !username) {
      return;
    }
    let alive = true;
    ownerRef.current = username;
    setReady(false);
    (async () => {
      const [p, vp, wk] = await Promise.all([
        loadSecure<NotesPrefs>(PREFS),
        loadSecure<{check: PinCheck}>(VAULT_PIN),
        loadSecure<WrappedKey>(VAULT_KEY),
      ]);
      let n: Awaited<ReturnType<typeof notesDb.load<Note, Record<string, never>>>> = null;
      let w: Awaited<ReturnType<typeof notesDb.load<StoredPw, Record<string, never>>>> = null;
      try {
        n = await notesDb.load<Note, Record<string, never>>(notesNs(username));
        w = await notesDb.load<StoredPw, Record<string, never>>(pwNs(username));
        blocked.current = false;
      } catch {
        blocked.current = true; // lieber nichts speichern als etwas überschreiben
      }
      if (!alive) {
        return;
      }
      notesRef.current = n?.chats ?? [];
      pwRef.current = w?.chats ?? [];
      savedNotes.current = new Map(notesRef.current.map(x => [x.id, x]));
      savedPw.current = new Map(pwRef.current.map(x => [x.id, x]));
      missing.current = {n: n?.missing ?? [], p: w?.missing ?? []};
      setNotesState(notesRef.current);
      keyRef.current = null;
      passwordsRef.current = [];
      setPwState([]); // lesbar erst nach dem Öffnen
      const pr = {...DEFAULT_PREFS, ...(p ?? {})};
      if (!pr.lastReminder) {
        pr.lastReminder = Date.now(); // Monats-Erinnerung zählt ab dem ersten Start mit dieser Version
        saveSecure(PREFS, pr);
      }
      setPrefsState(pr);
      setVaultPinState(vp?.check ?? null);
      setWrapped(wk ?? null);
      setVaultOpenState(false);
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [loaded, username]);

  // ---------- Speichern (gebündelt, nur Geänderte)
  const scheduleSave = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => {
      chain.current = chain.current.then(async () => {
        if (blocked.current || !ownerRef.current) {
          return;
        }
        const owner = ownerRef.current;
        const save = async <T extends {id: string}>(ns: string, list: T[], saved: Map<string, T>, miss: string[]) => {
          const changed = list.filter(x => saved.get(x.id) !== x);
          const ids = new Set(list.map(x => x.id));
          const removed = [...saved.keys()].filter(id => !ids.has(id));
          if (!changed.length && !removed.length) {
            return;
          }
          const head: Head = {owner, ids: [...list.map(x => x.id), ...miss.filter(id => !ids.has(id))], meta: {}};
          await notesDb.save(ns, head, changed, removed, removed.length > 0);
          changed.forEach(x => saved.set(x.id, x));
          removed.forEach(id => saved.delete(id));
        };
        try {
          await save(notesNs(owner), notesRef.current, savedNotes.current, missing.current.n);
          await save(pwNs(owner), pwRef.current, savedPw.current, missing.current.p);
        } catch {
          // nächstes Mal nochmal
        }
      });
    }, 400);
  }, []);

  const setNotes = useCallback((fn: (l: Note[]) => Note[]) => {
    notesRef.current = fn(notesRef.current);
    setNotesState(notesRef.current);
    scheduleSave();
  }, [scheduleSave]);
  // Passwörter ändern geht nur bei offenem Tresor: lesbare Liste → verschlüsselt speichern
  const setPasswords = useCallback((fn: (l: PwEntry[]) => PwEntry[]) => {
    const key = keyRef.current;
    if (!key) {
      return;
    }
    const cur = passwordsRef.current;
    const next = fn(cur);
    const old = new Map(pwRef.current.map(x => [x.id, x]));
    const same = new Set(next.filter(p => cur.includes(p)).map(p => p.id)); // unverändert → nicht neu verschlüsseln
    pwRef.current = next.map(p => {
      const prev = old.get(p.id);
      return prev && isSealed(prev) && same.has(p.id) ? prev : sealPw(key, p);
    });
    passwordsRef.current = next;
    setPwState(next);
    scheduleSave();
  }, [scheduleSave]);

  // ---------- Tresor öffnen / schließen / einrichten (0.43)
  const openWith = useCallback((key: Uint8Array) => {
    keyRef.current = key;
    const list: PwEntry[] = [];
    let legacy = false;
    for (const x of pwRef.current) {
      if (isSealed(x)) {
        const p = openPw(key, x);
        if (p) {
          list.push(p);
        }
      } else {
        list.push(x);
        legacy = true;
      }
    }
    if (legacy) {
      pwRef.current = list.map(p => sealPw(key, p)); // alte lesbare Einträge jetzt verschlüsseln
      scheduleSave();
    }
    passwordsRef.current = list;
    setPwState(list);
    setVaultOpenState(true);
  }, [scheduleSave]);

  const setVaultOpen = useCallback((open: boolean) => {
    if (!open) {
      keyRef.current = null; // Schlüssel + lesbare Einträge aus dem Speicher
      passwordsRef.current = [];
      setPwState([]);
      setVaultOpenState(false);
    }
  }, []);

  // Mit Passwort öffnen; true = richtig
  const unlockVault = useCallback(async (password: string) => {
    if (!wrapped) {
      return false;
    }
    const key = await unwrapKey(wrapped, password);
    if (!key) {
      return false;
    }
    openWith(key);
    return true;
  }, [wrapped, openWith]);

  // Mit dem (per Fingerabdruck freigegebenen) Schlüssel öffnen
  const unlockVaultKey = useCallback((keyB64: string) => {
    try {
      const key = fromB64(keyB64);
      if (key.length !== 32) {
        return false;
      }
      // Probe: passt der Schlüssel zu den gespeicherten Einträgen?
      const probe = pwRef.current.find(isSealed);
      if (probe && !openPw(key, probe)) {
        return false;
      }
      openWith(key);
      return true;
    } catch {
      return false;
    }
  }, [openWith]);

  // Tresor-Passwort festlegen (beim ersten Mal / Umstieg von der PIN) → liefert den Schlüssel (für den Fingerabdruck)
  const createVault = useCallback(async (password: string) => {
    const key = newVaultKey();
    const w = await wrapKey(key, password);
    await saveSecure(VAULT_KEY, w);
    setWrapped(w);
    openWith(key);
    return toB64(key);
  }, [openWith]);

  const vaultKeyB64 = useCallback(() => (keyRef.current ? toB64(keyRef.current) : null), []);

  // Passwort ändern: Schlüssel neu verpacken (Einträge bleiben)
  const changeVaultPassword = useCallback(async (oldPw: string, newPw: string) => {
    if (!wrapped) {
      return false;
    }
    const key = await unwrapKey(wrapped, oldPw);
    if (!key) {
      return false;
    }
    const w = await wrapKey(key, newPw);
    await saveSecure(VAULT_KEY, w);
    setWrapped(w);
    return true;
  }, [wrapped]);

  const savePrefs = useCallback((upd: Partial<NotesPrefs>) => {
    setPrefsState(p => {
      const next = {...p, ...upd};
      prefsRef.current = next;
      saveSecure(PREFS, next);
      return next;
    });
  }, []);

  // ---------- Geteilte Notizen an die anderen Beteiligten schicken
  const others = (n: Note) => n.shared.filter(s => lc(s) !== lc(ownerRef.current));
  const pushNote = useCallback((n: Note) => {
    for (const to of others(n)) {
      messenger.sendNoteCtl(to, {t: 'note', n: outgoing(n)});
    }
  }, [messenger]);

  // ---------- Notizen
  const saveNote = useCallback((n: Note) => {
    const stamped: Note = {...n, by: ownerRef.current};
    setNotes(list => {
      const i = list.findIndex(x => x.id === n.id);
      return i < 0 ? [stamped, ...list] : list.map(x => (x.id === n.id ? stamped : x));
    });
    if (n.shared.length) {
      pushNote(stamped);
    }
  }, [setNotes, pushNote]);

  // Änderung immer auf den NEUESTEN Stand anwenden (es könnte gerade etwas vom Kontakt angekommen sein)
  const updateNote = useCallback((id: string, fn: (cur: Note) => Partial<Note>) => {
    const cur = notesRef.current.find(x => x.id === id);
    if (cur) {
      saveNote({...cur, ...fn(cur), updated: Date.now()});
    }
  }, [saveNote]);

  const newNote = useCallback((kind: 'text' | 'list'): Note => {
    const now = Date.now();
    return {id: newId(), kind, title: '', tTitle: now, text: '', tText: now, items: [], shared: [], created: now, updated: now};
  }, []);

  // Löschen = für alle Beteiligten löschen (User-Entscheidung 12.10.)
  const deleteNote = useCallback((id: string) => {
    const n = notesRef.current.find(x => x.id === id);
    setNotes(list => list.filter(x => x.id !== id));
    if (n?.shared.length) {
      // merken (60 Tage): schickt ein anderer die Notiz später noch einmal, bleibt sie gelöscht
      const now = Date.now();
      const old = Object.entries(prefsRef.current.deletedNotes ?? {}).filter(([, t]) => now - t < TOMB_MS);
      savePrefs({deletedNotes: Object.fromEntries([...old, [id, now]])});
      for (const to of others(n)) {
        messenger.sendNoteCtl(to, {t: 'note-del', id});
      }
    }
  }, [setNotes, messenger, savePrefs]);

  const shareNote = useCallback((id: string, partners: string[]) => {
    const n = notesRef.current.find(x => x.id === id);
    if (!n) {
      return;
    }
    const all = new Map<string, string>([[lc(ownerRef.current), ownerRef.current]]);
    [...n.shared, ...partners].forEach(s => all.set(lc(s), all.get(lc(s)) ?? s));
    const now = Date.now();
    saveNote({...n, shared: [...all.values()], updated: now, bText: n.bText ?? n.text}); // ab jetzt gemeinsamer Ausgangsstand (0.51)
  }, [saveNote]);

  // ---------- Änderungen von Kontakten
  const onRemote = useCallback((from: string, c: {t: 'note'; n: unknown} | {t: 'note-del'; id: string}) => {
    const me = ownerRef.current;
    if (c.t === 'note-del') {
      const n = notesRef.current.find(x => x.id === c.id);
      if (n && mayTouch(n, from, me)) {
        setNotes(list => list.filter(x => x.id !== c.id));
      }
      return;
    }
    const incoming = cleanNote(c.n);
    if (!incoming || !mayTouch(incoming, from, me)) {
      return;
    }
    if (prefsRef.current.deletedNotes?.[incoming.id]) {
      // habe ich für alle gelöscht – der andere hat das verpasst → Löschung noch einmal schicken (0.48)
      messenger.sendNoteCtl(from, {t: 'note-del', id: incoming.id});
      return;
    }
    const local = notesRef.current.find(x => x.id === incoming.id);
    if (local && !mayTouch(local, from, me)) {
      return; // fremde Kennung für eine private Notiz → ignorieren
    }
    // Sicherheitsprüfung 18.11.: neue Beteiligte nimmt nur an, wer die Notiz angelegt hat (steht bei mir vorne in der Liste) –
    // sonst könnte jeder Beteiligte weitere Leute eintragen, und meine Änderungen gingen ungefragt auch an sie
    const fromOwner = !!local && lc(local.shared[0] ?? '') === lc(from);
    const theirs = local && !fromOwner ? {...incoming, shared: incoming.shared.filter(x => local.shared.some(y => lc(y) === lc(x)))} : incoming;
    const merged = local ? mergeNote(local, theirs) : {...incoming, bText: incoming.text};
    setNotes(list => (local ? list.map(x => (x.id === merged.id ? merged : x)) : [merged, ...list]));
  }, [setNotes, messenger]);

  // Kontakt hat neue Schlüssel (z.B. App neu installiert): alle mit ihm geteilten Notizen nochmal schicken
  const onRekey = useCallback((peer: string) => {
    for (const n of notesRef.current) {
      if (n.shared.some(s => lc(s) === lc(peer)) && lc(peer) !== lc(ownerRef.current)) {
        messenger.sendNoteCtl(peer, {t: 'note', n: outgoing(n)});
      }
    }
  }, [messenger]);

  useEffect(() => {
    messenger.setNoteHandler(onRemote, onRekey);
  }, [messenger, onRemote, onRekey]);

  // ---------- Passwörter
  const savePw = useCallback((p: PwEntry) => {
    const stamped = {...p, updated: Date.now()};
    setPasswords(list => {
      const i = list.findIndex(x => x.id === p.id);
      return i < 0 ? [stamped, ...list] : list.map(x => (x.id === p.id ? stamped : x));
    });
  }, [setPasswords]);
  const deletePw = useCallback((id: string) => setPasswords(list => list.filter(x => x.id !== id)), [setPasswords]);

  // alte Tresor-PIN (bis 0.42) – nur noch für den einmaligen Umstieg aufs Passwort
  const checkVaultPin = useCallback((pin: string) => !!vaultPin && pinMatches(pin, vaultPin), [vaultPin]);

  // ---------- Sicherung
  const backupData = useCallback(
    // Passwörter nur, wenn der Tresor offen ist (sonst sind sie nicht lesbar) – die Sicherungs-Seite verlangt das
    (): BackupData => ({notes: notesRef.current, passwords: keyRef.current ? passwordsRef.current : [], created: Date.now()}),
    [],
  );
  const backupDone = useCallback(() => savePrefs({lastBackup: Date.now(), lastReminder: Date.now()}), [savePrefs]);
  // Wiederherstellen: zusammenführen (nichts geht verloren), Neueres gewinnt
  const restore = useCallback((d: BackupData) => {
    setNotes(list => {
      const map = new Map(list.map(n => [n.id, n]));
      d.notes.forEach(n => map.set(n.id, map.has(n.id) ? mergeNote(map.get(n.id) as Note, n) : n));
      return [...map.values()];
    });
    setPasswords(list => {
      const map = new Map(list.map(p => [p.id, p]));
      d.passwords.forEach(p => {
        const cur = map.get(p.id);
        if (!cur || p.updated > cur.updated) {
          map.set(p.id, p);
        }
      });
      return [...map.values()];
    });
    return {notes: d.notes.length, passwords: d.passwords.length};
  }, [setNotes, setPasswords]);

  // Monats-Erinnerung fällig? (nur wenn es überhaupt etwas zu sichern gibt)
  const reminderDue = ready && (notes.length > 0 || pwRef.current.length > 0) && Date.now() - Math.max(prefs.lastBackup, prefs.lastReminder) > MONTH;
  const snoozeReminder = useCallback(() => savePrefs({lastReminder: Date.now()}), [savePrefs]);

  return useMemo(
    () => ({
      ready,
      notes,
      passwords,
      prefs,
      savePrefs,
      newNote,
      saveNote,
      updateNote,
      deleteNote,
      shareNote,
      savePw,
      deletePw,
      // Tresor (0.43): 'setup' = noch nie eingerichtet, 'migrate' = alte PIN → einmal aufs Passwort umstellen, 'unlock'
      vaultMode: (wrapped ? 'unlock' : vaultPin ? 'migrate' : 'setup') as 'unlock' | 'migrate' | 'setup',
      hasStoredPasswords: pwRef.current.length > 0,
      checkVaultPin,
      unlockVault,
      unlockVaultKey,
      createVault,
      changeVaultPassword,
      vaultKeyB64,
      vaultOpen,
      setVaultOpen,
      backupData,
      backupDone,
      restore,
      reminderDue,
      snoozeReminder,
    }),
    [ready, notes, passwords, prefs, savePrefs, newNote, saveNote, updateNote, deleteNote, shareNote, savePw, deletePw, vaultPin, wrapped,
      checkVaultPin, unlockVault, unlockVaultKey, createVault, changeVaultPassword, vaultKeyB64, vaultOpen, setVaultOpen, backupData, backupDone, restore, reminderDue, snoozeReminder],
  );
}

export type Notebook = ReturnType<typeof useNotebook>;
