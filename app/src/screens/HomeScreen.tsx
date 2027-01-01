// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, TextInput, StyleSheet, ScrollView, Pressable, Modal, Switch, RefreshControl, BackHandler, Platform, Animated, Easing, Vibration, KeyboardAvoidingView, AppState as RNAppState} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useIsFocused, useNavigation, useRoute, type RouteProp} from '@react-navigation/native';
import type {RootStackParamList} from '../navigation/types';
import {colors, isGlas, isGlass} from '../theme/colors';
import {HouseIcon} from '../components/icons';
import {t, dateLocale, decimal, getLang} from '../lib/i18n';
import ThemeBg from '../components/ThemeBg';
import {BOTTOM_NAV_SPACE} from '../components/BottomNav';
import {useAppState} from '../state/AppState';
import {useNeedCheck} from '../home/homeProve';
import {useHome, forgetHomeBot, homeBotAge, setHomeBot, setHomeHidden, setHomeScan, setHomePeople, clearHomeNotice, clearHomeErr, famPending, markNotesSeen, unseenNotes, unseenUpd, activeWarns, markWarnRead, markUpdSeen, sayPendingOut, monChange, monResend, updChange, updResend, clearHomeFlow, setHomeSndOut, type HomePerson} from '../home/homeStore';
import {FlowSheet, SensorSheet, ZbPairSheet, type SensorKind} from '../components/HomeSetup';
import type {FlowVal} from '../home/haSetup';
import {MonitorPage, MonPickSheet, monProblems} from '../components/HomeMonitor';
import {UpdatesPage, UpdateSheet, updCount} from '../components/HomeUpdates';
import type {UpdItem} from '../home/haUpd';
import {HOME_NAME} from '../components/HomeInviteCard';
import {askConfirm} from '../components/ConfirmSheet';
import {RemoteSheet} from '../components/HomeRemote';
import type {HaCmd, HaItem, HaNetDev, ScanItem, ScanResult} from '../home/haModel';
import {AlarmCfgButton, ArmShield, RulesPage} from '../components/HomeRules';
import {ALARM_CFG_DEFAULT} from '../home/haRules';
import HelpPill from '../components/HelpPill';
import {HomeWarnCard, NotesPage} from '../components/HomeNotes';
import {Orb, OrbButton} from '../components/HomeOrbs';
import {AutosPage, BtnSheet, SchedMini, SchedSheet, autoTargets, useAutoSync} from '../components/HomeAutos';
import type {AutoReq, BtnRule, Sched} from '../home/haAuto';
import {CoverPage, LightSheet, LockList, ThermoGrid, ThermoSheet} from '../components/HomeDevices';
import {DownCard, EditRow, NameSheet, RoomsPage, useEditSync} from '../components/HomeEdit';
import {JumpSheet, type Jump} from '../components/HomeJump';
import {OutGear, OutPage, OutTag, outShown} from '../components/HomeOut';
import type {EditReq} from '../home/haEdit';
import {RadioSheet, SayCard, SaySheet} from '../components/HomeSay';
import {TemplatesSheet} from '../components/HomeTemplates';
import type {RadioSet} from '../home/haSay';
import {ServerPulse} from '../components/ServerPulse';
import {navRef} from '../navigation/navRef';
import {openGuide, openHelp} from '../lib/help';
import {isSupport} from '../lib/support';
import NotifCard from '../components/NotifCard';
import HomeJoinCards from '../components/HomeJoinCard';
import HomeFirstSteps, {useFirstSteps} from '../components/HomeFirstSteps';
import AuthLostCard from '../components/AuthLostCard';
import {getUserCount} from '../state/serverApi';
import {formatCount} from '../components/UserCountButton';

// Zuhause (01.11., User-Entwurf docs/entwuerfe/zuhause-start.png): Steuerung über den Home-Assistant-Bot-Kontakt.
// Seit 02.11. mit Kategorien (docs/entwuerfe/zuhause-kategorien.png): Startseite mit Warnungen, „Zu Hause“ und je einer
// Kachel für Licht & Strom, Fenster & Türen, Klima, Musik & TV, Netzwerk, Alarmanlage. Kategorien ohne Geräte bleiben weg. Stand kommt per ha-state (Ende-zu-Ende), beim Öffnen + alle 20 s.
const OFF = ['off', 'standby', 'unavailable', 'unknown', 'idle'];
const isOn = (i: HaItem) => !OFF.includes(i.st);
type Cat = 'switch' | 'opening' | 'climate' | 'media' | 'net' | 'alarm' | 'cover' | 'lock';
// Onkyo nennt Eingänge z. B. „DVD ··· BD/DVD“ → nur den letzten, gebräuchlichen Namen zeigen
const srcLabel = (s?: string) => (s ? (s.split('···').pop() as string).trim() : s);
const ago = (ms: number) => {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  // geschützte Leerzeichen: „vor 0 s“ bricht nur als Ganzes um, nie „s“ allein in der nächsten Zeile
  const txt = s < 60 ? t('vor {n} s', {n: s}) : t('vor {n} Min.', {n: Math.round(s / 60)});
  return txt.replace(/ /g, ' ');
};

// Absagen der Alarmanlage in Klartext (kommen fertig vom Zuhause, hier nur übersetzen)
const ALARM_ERR = /^(Zu viele falsche Codes|Es ist noch etwas offen|Alarmo hat abgelehnt)/;
let lastHumans: number | null = null; // bleibt beim Wechsel der Seiten erhalten

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const {openChats, messenger, username, nameOf} = useAppState();
  const homeAll = useHome();
  const steps = useFirstSteps(username.toLowerCase());
  const needCheck = useNeedCheck();
  const {bot, st, got, hidden, scan, scanAt, people, net: netDevs, rules, rc, offer, keyChanged, fam, welcome, gone, notes, say, sayOut, err, mon, updv, zb, zbAt, flow, flowAt, auto, edit} = homeAll;
  const unseen = unseenNotes(homeAll);
  // neue Updates (Pi-hole, FRITZ!OS) → Zahl auf Netzwerk, weg sobald die Netzwerk-Seite offen war (01.12.); mit Bereich
  // „Home Assistant“ (Add-on ab 1.25.0) wandert die Zahl dorthin (21.12.)
  const updN = updv ? 0 : unseenUpd(homeAll);
  const haUpd = updCount(updv);
  const navigation = useNavigation();
  const isOwner = !!fam && fam.owner === username.toLowerCase();
  // „Nur Meldungen“ (18.11.): Steuern ausblenden – das Zuhause lehnt Befehle ohnehin ab
  const canControl = fam?.list.find(m => m.u === username.toLowerCase())?.r !== 'msg';
  const [rcOpen, setRcOpen] = useState(false); // Fernbedienung (03.11.)
  const [sayOpen, setSayOpen] = useState(false); // Durchsage (23.11.)
  const [sayHidden, setSayHidden] = useState<string[]>([]); // fertige Durchsagen, die ich weggetippt habe
  const [rulesOpen, setRulesOpen] = useState(false); // Seite „Benachrichtigungen“ (03.11.)
  const [monOpen, setMonOpen] = useState(false); // Überwachung intern (14.12.)
  const [monPick, setMonPick] = useState(false);
  const [updOpen, setUpdOpen] = useState(false); // Bereich „Home Assistant“ – Updates (21.12.)
  const [updItem, setUpdItem] = useState<UpdItem | null>(null);
  const [notesOpen, setNotesOpen] = useState(false); // Seite „Meldungen“ (19.11., Glocke oben)
  const [netSheet, setNetSheet] = useState<'block' | 'people' | null>(null); // FRITZ!Box-Listen (02.11.)
  const [scanOpen, setScanOpen] = useState(0); // Zeitpunkt des Starts, 0 = zu
  // Geräte einrichten (23.12.): im Fenster „Gerät hinzufügen“ – Funk-Gerät koppeln oder Gerät mit Anmeldung; at = wann zuletzt etwas geschickt
  const [setup, setSetup] = useState<{k: 'zb'; at: number; sent: number} | {k: 'flow'; item: ScanItem; at: number; sent: number; q: number} | null>(null);
  const [asked, setAsked] = useState(0);
  const [sheet, setSheet] = useState<string | null>(null);
  const [devSheet, setDevSheet] = useState<string | null>(null); // Thermostat oder Licht (24.12.)
  // Zeitpläne + Tasten-Regeln (24.12., Entwurf docs/entwuerfe/regeln.png)
  const [autoOpen, setAutoOpen] = useState(false);
  const [roomsOpen, setRoomsOpen] = useState(false); // Räume verwalten (24.12.)
  const [outOpen, setOutOpen] = useState(false); // Übersicht „Außen“ (Außenfühler, 24.12.)
  const [nameEdit, setNameEdit] = useState<string | null>(null); // Name & Raum eines Geräts
  const [nameFb, setNameFb] = useState<{id: string; n: string} | null>(null); // gerade eingebunden, steht evtl. noch nicht im Stand
  const [jump, setJump] = useState<Jump | null>(null); // geführter Sprung nach Home Assistant (Punkt 6)
  const [schedEdit, setSchedEdit] = useState<{init: Sched | null; ent?: string} | null>(null);
  const [btnEdit, setBtnEdit] = useState<{init: BtnRule | null} | null>(null);
  const [cat, setCat] = useState<Cat | null>(null); // offene Kategorie, null = Startseite
  const chipsRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [, tick] = useState(0);

  const firstAsk = useRef(0); // erste Frage seit der letzten Antwort (die App fragt alle 20 s – sonst flackert „keine Antwort“)
  const lastAsk = useRef(0);
  const ask = () => {
    if (bot) {
      // vorige Frage älter als 30 s = die App lag im Hintergrund (iPhone) → neuer Anfang, sonst kurz „antwortet nicht“ beim Öffnen (10.12.)
      if (firstAsk.current <= got || Date.now() - lastAsk.current > 30e3) {
        firstAsk.current = Date.now();
      }
      lastAsk.current = Date.now();
      setAsked(Date.now());
      messenger.sendHome(bot, people.length ? {t: 'ha-req', p: people.map(x => x.id)} : {t: 'ha-req'});
    }
  };
  const askNet = () => {
    if (bot) {
      messenger.sendHome(bot, {t: 'ha-net-req'});
    }
  };
  const openNet = (k: 'block' | 'people') => {
    askNet();
    setNetSheet(k);
  };
  const cmd = (c: HaCmd) => {
    if (bot && canControl) {
      messenger.sendHome(bot, {t: 'ha-cmd', c});
    }
  };
  // aus der Notfall-Anzeige „Zuhause öffnen“ → immer die Startseite mit dem Alarm-Knopf
  const start = useRoute<RouteProp<RootStackParamList, 'Home'>>().params?.start;
  useEffect(() => {
    if (start) {
      setCat(null);
      setRulesOpen(false);
      setNotesOpen(false);
    }
  }, [start]);
  // Fernbedienung (03.11.): welche Tasten gehen, bei jedem Öffnen von Musik & TV und der Fernbedienung neu fragen (Nachhol-Weg)
  const askRc = () => {
    if (bot) {
      messenger.sendHome(bot, {t: 'ha-rc-req'});
    }
  };
  useEffect(() => {
    if (cat === null && focused && bot) {
      messenger.sendHome(bot, {t: 'ha-rules-req'}); // Zahnrad am Alarm-Schild braucht die Einstellungen (24.12.)
    }
    if ((cat === 'media' || cat === null) && focused) {
      askRc(); // Startseite fragt auch: dort sitzt das Fernbedienungs-Symbol (05.11.)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, focused, bot]);
  // Einstellungen fehlen noch (Anfrage nach einem Schlüsselwechsel verloren) → nachfragen, sonst fehlen Verwalter-Knöpfe (24.12.)
  const hasRules = !!rules;
  useEffect(() => {
    if (!focused || !bot || hasRules) {
      return;
    }
    const id = setInterval(() => messenger.sendHome(bot, {t: 'ha-rules-req'}), 8000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, bot, hasRules]);
  // dasselbe für die Familie (31.12.): sonst fehlt nach dem ersten Verbinden die Familie-Taste
  const hasFam = !!fam;
  useEffect(() => {
    if (!focused || !bot || hasFam) {
      return;
    }
    const id = setInterval(() => messenger.sendHome(bot, {t: 'ha-fam-req'}), 8000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, bot, hasFam]);
  const askRules = () => {
    if (bot) {
      messenger.sendHome(bot, {t: 'ha-rules-req'}); // bei jedem Öffnen = Nachhol-Weg
    }
  };
  const openRules = () => {
    askRules();
    setRulesOpen(true);
  };
  // Android-Zurück: aus einer Kategorie bzw. den Benachrichtigungen erst zur Startseite
  useEffect(() => {
    if ((!cat && !rulesOpen && !notesOpen && !monOpen && !updOpen && !autoOpen && !roomsOpen && !outOpen) || !focused) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setCat(null);
      setMonOpen(false);
      setUpdOpen(false);
      setAutoOpen(false);
      setRoomsOpen(false);
      setOutOpen(false);
      setRulesOpen(false);
      setNotesOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [cat, rulesOpen, notesOpen, monOpen, updOpen, autoOpen, roomsOpen, outOpen, focused]);
  // Überwachung intern (14.12.): bei jedem Öffnen fragen (Nachhol-Weg), solange die Seite offen ist jede Minute (der Bot schickt
  // dann 5 Min. lang jeden neuen Stand); eigene Änderung, die der Stand noch nicht zeigt, erneut schicken (max. 3)
  useEffect(() => {
    if (!focused || !bot || !canControl) {
      return;
    }
    const ask = () => {
      const p = monResend();
      messenger.sendHome(bot, p ? {t: 'ha-mon-set', s: p} : {t: 'ha-mon-req'});
    };
    ask();
    if (!monOpen) {
      return;
    }
    const id = setInterval(ask, 60e3);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, bot, monOpen, canControl]);
  const monSet = (ch: Parameters<typeof monChange>[0]) => {
    const s = monChange(ch);
    if (s && bot) {
      messenger.sendHome(bot, {t: 'ha-mon-set', s});
    }
  };
  const monBad = monProblems(mon);
  // Updates (21.12.): bei jedem Öffnen fragen (Nachhol-Weg), solange die Seite offen ist jede Minute; eigene Planungen,
  // die der Stand noch nicht zeigt, erneut schicken (max. 3)
  useEffect(() => {
    if (!focused || !bot || !canControl) {
      return;
    }
    const ask = () => {
      updResend().forEach(s => messenger.sendHome(bot, {t: 'ha-upd-set', s}));
      messenger.sendHome(bot, {t: 'ha-upd-req'});
    };
    ask();
    if (!updOpen) {
      return;
    }
    const id = setInterval(ask, 60e3);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, bot, updOpen, canControl]);
  const updSet = (s: Parameters<typeof updChange>[0]) => {
    updChange(s, username.toLowerCase());
    if (bot) {
      messenger.sendHome(bot, {t: 'ha-upd-set', s});
    }
  };
  // Meldungen (19.11.): bei jedem Öffnen fragen (Nachhol-Weg); solange die Liste offen ist, gilt alles als gesehen
  useEffect(() => {
    if (focused && bot) {
      messenger.sendHome(bot, {t: 'ha-notes-req'});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, bot, notesOpen]);
  useEffect(() => {
    if (notesOpen && focused && unseen) {
      markNotesSeen();
    }
  }, [notesOpen, focused, unseen]);
  // Gemerktes Zuhause ist kein Kontakt mehr (gelöscht, anderes Konto) → vergessen, damit „Verbinden“ wieder erscheint.
  // Erst nach 2 Min.: ein frisch gekoppeltes Zuhause taucht erst kurz danach in der Kontaktliste auf.
  useEffect(() => {
    if (bot && messenger.chatsLoaded && homeBotAge() > 120000 && !openChats.some(c => c.partner?.toLowerCase() === bot.toLowerCase())) {
      forgetHomeBot();
    }
  }, [bot, messenger.chatsLoaded, openChats]);
  // Familie (18.11.): bei jedem Öffnen fragen + noch nicht bestätigte Änderungen des Besitzers erneut schicken (Nachhol-Weg)
  useEffect(() => {
    if (focused && bot) {
      messenger.sendHome(bot, {t: 'ha-fam-req'});
      famPending().forEach(s => messenger.sendHome(bot, {t: 'ha-fam-set', s}));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, bot]);
  // Durchsage (23.11.): Radios + Stand bei jedem Öffnen fragen, solange sie läuft alle 15 s (Nachhol-Weg);
  // verschickte Durchsage ohne Antwort nach 20 s erneut schicken (höchstens 3-mal, der Bot erkennt die Kennung)
  const sayRun = say?.s?.st === 'run';
  useEffect(() => {
    if (!focused || !bot) {
      return;
    }
    messenger.sendHome(bot, {t: 'ha-say-req'});
    if (!sayRun && !sayOut) {
      return;
    }
    let tries = 0;
    const iv = setInterval(() => {
      const out = sayPendingOut();
      if (out && tries < 3) {
        tries++;
        messenger.sendHome(bot, {t: 'ha-say', r: out});
      } else {
        messenger.sendHome(bot, {t: 'ha-say-req'});
      }
    }, sayOut ? 20000 : 15000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, bot, sayRun, !!sayOut]);
  // Radios verwalten + neue Kontakte einordnen (24.11., Entwurf docs/entwuerfe/zuhause-selbst-einrichten.png).
  // Nachhol-Weg: zeigt die nächste Liste bzw. der nächste Stand die Änderung nicht, schickt die App erneut (max. 3-mal);
  // bis dahin zeigt die App die Änderung schon an.
  const [tplOpen, setTplOpen] = useState(false); // Vorlagen für Home Assistant (24.11.)
  const [radioOpen, setRadioOpen] = useState(false); // nach dem Durchsage-Fenster erst nach 450 ms öffnen (iOS: zweites Modal geht sonst nicht auf)
  const [radioPend, setRadioPend] = useState<{r: RadioSet; n: number}[]>([]);
  const [kindPend, setKindPend] = useState<{id: string; k: SensorKind; n: number}[]>([]);
  const [sensor, setSensor] = useState<string | null>(null); // Sensor-Einstellungen (24.12.)
  const [countPend, setCountPend] = useState<{id: string; on: boolean; n: number}[]>([]);
  const [kindLater, setKindLater] = useState<string[]>([]);
  const radioDone = (p: RadioSet) => {
    const r = say?.radios.find(x => x.id === p.ip);
    return !r || ((p.on === undefined || p.on === !r.off) && (!p.n || p.n === r.n));
  };
  useEffect(() => {
    if (!bot || !radioPend.length) {
      return;
    }
    const left = radioPend.filter(p => !p.r.find && !radioDone(p.r) && p.n < 3).map(p => ({...p, n: p.n + 1}));
    left.forEach(p => messenger.sendHome(bot, {t: 'ha-radio', r: p.r}));
    setRadioPend(left);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [say]);
  useEffect(() => {
    if (!bot || !kindPend.length) {
      return;
    }
    const left = kindPend.filter(p => items.some(i => i.id === p.id && i.k !== p.k) && p.n < 3).map(p => ({...p, n: p.n + 1}));
    left.forEach(p => messenger.sendHome(bot, {t: 'ha-kind', id: p.id, k: p.k}));
    setKindPend(left);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st]);
  const setRadio = (r: RadioSet) => {
    if (!bot) {
      return;
    }
    messenger.sendHome(bot, {t: 'ha-radio', r});
    setRadioPend(l => [...l.filter(p => p.r.ip !== r.ip || r.find), {r, n: 0}]);
  };
  const radiosShown = (say?.radios ?? []).map(r => {
    const p = [...radioPend].reverse().filter(x => x.r.ip === r.id && !x.r.find);
    const on = p.find(x => x.r.on !== undefined)?.r.on;
    const n = p.find(x => x.r.n)?.r.n;
    return {...r, ...(on !== undefined ? {off: !on} : {}), ...(n ? {n} : {})};
  });
  const setKind = (id: string, k: SensorKind) => {
    if (bot) {
      messenger.sendHome(bot, {t: 'ha-kind', id, k});
      setKindPend(l => [...l.filter(p => p.id !== id), {id, k, n: 0}]);
    }
  };
  // „Für Alarmanlage zählen“ (24.12.): Liste off in den Alarm-Einstellungen; Nachhol-Weg: zeigt die nächste Fassung es nicht, erneut (max. 3)
  const countAc = (id: string, on: boolean) => {
    const ac = rules?.ac ?? ALARM_CFG_DEFAULT;
    return {...ac, off: on ? (ac.off ?? []).filter(x => x !== id) : [...(ac.off ?? []).filter(x => x !== id), id]};
  };
  const setCount = (id: string, on: boolean) => {
    if (bot && rules) {
      messenger.sendHome(bot, {t: 'ha-rules-set', rules: rules.rules, ac: countAc(id, on)});
      setCountPend(l => [...l.filter(p => p.id !== id), {id, on, n: 0}]);
    }
  };
  useEffect(() => {
    if (!bot || !rules || !countPend.length) {
      return;
    }
    const left = countPend.filter(p => (rules.ac?.off ?? []).includes(p.id) === p.on && p.n < 3).map(p => ({...p, n: p.n + 1}));
    left.forEach(p => messenger.sendHome(bot, {t: 'ha-rules-set', rules: rules.rules, ac: countAc(p.id, p.on)}));
    setCountPend(left);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules]);
  const sendSay = (data: string, ms: number, radios?: string[]) => (bot ? messenger.sendHomeSay(bot, data, ms, radios) : Promise.resolve(false));
  const sayS = say?.s && !sayHidden.includes(say.s.id) && (say.s.st === 'run' || Date.now() - say.s.at < 30 * 60e3) ? say.s : null;
  const askRef = useRef(ask);
  askRef.current = ask;
  useEffect(() => {
    if (!focused || !bot) {
      return;
    }
    askRef.current();
    const iv = setInterval(() => askRef.current(), 20000);
    const clock = setInterval(() => tick(x => x + 1), 5000); // „vor … s“ aktuell halten
    // zurück aus dem Hintergrund: sofort neu fragen, die Wartezeit beginnt jetzt
    const sub = RNAppState.addEventListener('change', s => s === 'active' && askRef.current());
    return () => {
      clearInterval(iv);
      clearInterval(clock);
      sub.remove();
    };
  }, [focused, bot]);

  const all = st?.items ?? [];
  const items = all.filter(i => !hidden.includes(i.id));
  const hiddenItems = all.filter(i => hidden.includes(i.id));
  // Lange drücken auf eine Kachel/Zeile → nur in dieser App ausblenden (Home Assistant bleibt unverändert)
  const hide = (i: HaItem) =>
    askConfirm({
      title: i.k === 'weather' ? t('Draußen') : i.n,
      text: t('Wird nur hier in der App ausgeblendet. Unten auf der Seite kannst du es wieder einblenden.'),
      actions: [
        {label: t('Ausblenden'), onPress: () => setHomeHidden(i.id, true)},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });
  const unhide = () =>
    askConfirm({
      title: t('Ausgeblendete Geräte'),
      text: t('Antippen zum Einblenden.'),
      actions: [
        ...hiddenItems.map(i => ({label: i.k === 'weather' ? t('Draußen') : i.n, onPress: () => setHomeHidden(i.id, false)})),
        {label: t('Abbrechen'), style: 'cancel' as const},
      ],
    });
  const by = (g: HaItem['g']) => items.filter(i => i.g === g);
  const openingsAll = by('opening');
  const openings = openingsAll.filter(i => !i.nx); // zählen (24.12.: Thermostat-Erkennung + vom Verwalter ausgenommene nicht)
  const unmon = openingsAll.filter(i => i.nx);
  const openNow = openings.filter(i => i.st === 'on' && (i.k === 'door' || i.k === 'window'));
  const motions = openings.filter(i => i.k === 'motion');
  const waters = openings.filter(i => i.k === 'water');
  const wet = waters.filter(i => i.st === 'on');
  const doors = openings.filter(i => i.k === 'door');
  const windows = openings.filter(i => i.k === 'window');
  const media = by('media');
  const net = by('net');
  const srv = by('fritz').find(i => i.k === 'srv'); // Server-Puls (15.11.), kommt vom Add-on ab 1.12.0
  const fritz = by('fritz').filter(i => i.k !== 'srv');
  const inet = fritz.find(i => i.k === 'inet');
  const upd = fritz.find(i => i.k === 'update');
  const restart = fritz.find(i => i.k === 'restart');
  const block = fritz.find(i => i.k === 'block');
  const guest = fritz.find(i => i.k === 'guest');
  const here = by('people');
  const switches = by('switch');
  const alarm = by('alarm').filter(i => i.k !== 'thx');
  const armItem = all.find(i => i.k === 'thx'); // Alarmanlage des Add-ons (03.11.), Knopf ganz oben
  const climate = [...by('climate'), ...by('weather')];
  const covers = by('cover');
  const locks = by('lock');
  const sel = items.find(i => i.id === sheet) ?? null;
  const dev = items.find(i => i.id === devSheet) ?? null;
  const targets = autoTargets(items);
  const autoSend = useAutoSync(
    focused && !!bot && canControl && (autoOpen || !!schedEdit || !!btnEdit || dev?.k === 'light' || dev?.k === 'switch'),
    auto,
    (r: AutoReq) => bot && messenger.sendHome(bot, {t: 'ha-auto', r}),
  );
  // Zahl der Regeln für die Kugel: beim Öffnen von Zuhause einmal fragen
  useEffect(() => {
    if (focused && bot && canControl) {
      messenger.sendHome(bot, {t: 'ha-auto', r: {a: 'req'}});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, bot, canControl]);
  // Namen, Räume, neu verbinden (24.12.): Familie liest (Raum-Reihenfolge), nur der Verwalter ändert
  const editSend = useEditSync(focused && !!bot && canControl, roomsOpen || outOpen || !!nameEdit, edit, items, (r: EditReq) => bot && messenger.sendHome(bot, {t: 'ha-edit', r}));
  const nameItem = items.find(i => i.id === nameEdit) ?? (nameFb && nameFb.id === nameEdit ? ({id: nameFb.id, n: nameFb.n, g: 'switch', k: 'switch'} as HaItem) : null);
  const stickItem = {key: 'dom:zha', n: 'Zigbee-Stick', how: 'pw'} as ScanItem;
  // Stick eingerichtet → „Gerät hinzufügen“ soll gleich die Koppel-Karte statt „Stick fehlt“ zeigen
  const stickDone = flow?.key === 'dom:zha' && flow.done === 'ok';
  useEffect(() => {
    if (stickDone) {
      editSend({a: 'req'});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stickDone]);
  // zweites Fenster erst, wenn das erste zu ist (iOS öffnet sonst kein zweites Modal)
  const later = (f: () => void) => {
    setDevSheet(null);
    setSensor(null);
    setTimeout(f, 450);
  };
  const waiting = !!bot && asked > got && Date.now() - firstAsk.current > 8000 && Date.now() - lastAsk.current < 30e3; // alte Frage aus der Zeit im Hintergrund zählt nicht
  // Fehlerhinweise (24.11., Entwurf docs/entwuerfe/zuhause-fehlerhinweise.png): ha = Add-on erreicht Home Assistant nicht,
  // cmd/deny = Befehl ging nicht (20 s sichtbar)
  const haDown = err?.e === 'ha' && Date.now() - err.at < 90e3;
  const cmdErr = err && err.e !== 'ha' && Date.now() - err.at < 20e3 ? err : null;
  useEffect(() => {
    if (!cmdErr) {
      return;
    }
    const tm = setTimeout(() => tick(x => x + 1), 20e3 - (Date.now() - cmdErr.at) + 100);
    return () => clearTimeout(tm);
  }, [cmdErr]);

  // Befehl ging nicht (24.11.) – auf der Startseite und den Kategorie-Seiten (dort schaltet man meistens)
  const cmdErrCard = cmdErr ? (
    <View style={[styles.card, styles.errCard, styles.errRed]}>
      <View style={{flexDirection: 'row', alignItems: 'flex-start'}}>
        <Text style={[styles.errTitle, {flex: 1}]}>
          {cmdErr.m === 'Code falsch'
            ? t('Code falsch')
            : cmdErr.m && ALARM_ERR.test(cmdErr.m)
            ? t('Befehl hat nicht geklappt')
            : cmdErr.e === 'deny'
            ? cmdErr.n ? t('{name} darf nicht geschaltet werden', {name: cmdErr.n}) : t('Befehl abgelehnt')
            : cmdErr.n ? t('{name} hat nicht reagiert', {name: cmdErr.n}) : t('Befehl hat nicht geklappt')}
        </Text>
        <Pressable onPress={clearHomeErr} hitSlop={10} accessibilityLabel={t('Ausblenden')}>
          <Text style={styles.errX}>✕</Text>
        </Pressable>
      </View>
      <Text style={[styles.errText, styles.errRedText]}>
        {cmdErr.m === 'Code falsch'
          ? t('Der Code für Alarmo stimmt nicht. Halte das Schild noch einmal 3 Sek. und gib den Code erneut ein.')
          : cmdErr.e === 'deny'
          ? t('Dein Zuhause hat den Befehl abgelehnt. „Nur Meldungen“ kann nichts schalten.')
          : cmdErr.m && ALARM_ERR.test(cmdErr.m)
          ? t(cmdErr.m) + '.'
          : (cmdErr.m ? t('Home Assistant meldet: {m}', {m: /[.!?]$/.test(cmdErr.m) ? cmdErr.m : cmdErr.m + '.'}) + ' ' : '') + t('Ist das Gerät eingesteckt bzw. eingeschaltet?')}
      </Text>
    </View>
  ) : null;

  // muss vor dem „if (!bot) return“ stehen: sonst stürzt die Seite ab, sobald ein Zuhause dazukommt (04.12.)
  useEffect(() => {
    if (((cat === 'net' && updN) || updOpen) && focused) {
      markUpdSeen();
    }
  }, [cat, focused, updN, updOpen]);

  // Noch kein Bot bekannt (das Add-on meldet sich normalerweise selbst) → Kontakt wählen
  // Zahl der Menschen (ohne Bots/Zuhause-Konten) rechts neben „verbunden“, ohne Erklärung (User 05.12.); neu beim Öffnen von Zuhause
  const [humans, setHumans] = useState<number | null>(lastHumans);
  const [orbW, setOrbW] = useState(0);
  useEffect(() => {
    if (!focused) {
      return;
    }
    let alive = true;
    const load = () =>
      getUserCount().then(r => {
        if (r.ok && alive && typeof r.data.humans === 'number') {
          lastHumans = r.data.humans;
          setHumans(r.data.humans);
        }
      });
    load();
    // Zuhause bleibt oft dauerhaft offen (Fernbedienung) → auch beim Zurückkommen + alle 30 Min.
    const sub = RNAppState.addEventListener('change', s => s === 'active' && load());
    const iv = setInterval(() => RNAppState.currentState === 'active' && load(), 30 * 60000);
    return () => {
      alive = false;
      sub.remove();
      clearInterval(iv);
    };
  }, [focused]);

  // Nachhol-Weg: solange Koppeln/Einrichtung offen ist, alle 3 s nach dem Stand fragen
  const setupKey = setup ? (setup.k === 'zb' ? 'zb' : setup.item.key) : '';
  useEffect(() => {
    if (!setupKey || !bot) {
      return;
    }
    const iv = setInterval(() => {
      messenger.sendHome(bot, setupKey === 'zb' ? {t: 'ha-zb', r: {a: 'req'}} : {t: 'ha-flow', r: {a: 'req', key: setupKey}});
    }, 3000);
    return () => clearInterval(iv);
  }, [setupKey, bot, messenger]);
  if (!bot) {
    // wer sich als Zuhause meldet, steht oben (Sicherheitsprüfung 18.11.: wird erst durch diesen Tipp der Bot)
    const isOffer = (c: {partner?: string}) => !!offer && c.partner?.toLowerCase() === offer.toLowerCase();
    const people = openChats.filter(c => !c.groupId && c.partner && !isSupport(c.partner)).sort((a, b) => Number(isOffer(b)) - Number(isOffer(a)));
    return (
      <View style={[styles.container, {paddingTop: insets.top + 10}]}>
        <ThemeBg />
        <Text style={styles.title}>{t('Zuhause')}</Text>
        <ScrollView contentContainerStyle={{paddingHorizontal: 16, paddingBottom: BOTTOM_NAV_SPACE + insets.bottom}}>
          {gone ? (
            <View style={[styles.card, {borderColor: colors.warning, borderWidth: 1, padding: 14, marginTop: 10}]}>
              <Text style={[styles.liText, styles.warn]}>{t('Du wurdest aus einem Zuhause entfernt')}</Text>
              <Text style={styles.emptyText}>{t('{name} hat dich aus seinem Zuhause genommen. Du bekommst von dort keine Meldungen mehr.', {name: gone.replace(HOME_NAME, '')})}</Text>
              <Pressable onPress={clearHomeNotice} hitSlop={8}>
                <Text style={[styles.connText, styles.link, {marginTop: 8}]}>{t('OK')}</Text>
              </Pressable>
            </View>
          ) : null}
          {/* 18.11. (Entwurf docs/entwuerfe/zuhause-start-frage.png Bild 5): Verbinden per Tipp/Code statt Kontakt suchen */}
          <View style={styles.empty}>
            <HouseIcon size={40} color={colors.accentText} />
            <Text style={styles.emptyHead}>{t('Verbinde dein Home Assistant')}</Text>
            <Text style={styles.emptyText}>{t('Dauert 2 Minuten. Die Anleitung führt dich Schritt für Schritt.')}</Text>
            {/* 07.12. (User: „Die Kopplung muss mit unserem Bild beginnen“): erst die Bildanleitung, mit „Zurück zur App“ */}
            <Pressable style={({pressed}) => [styles.pairBtn, pressed && styles.pressed]} onPress={() => openGuide('zuhause')}>
              <Text style={styles.pairBtnText}>{t('Anleitung öffnen')}</Text>
            </Pressable>
            <Pressable style={({pressed}) => [styles.pairBtn2, pressed && styles.pressed]} onPress={() => navRef.isReady() && navRef.navigate('HomePair')}>
              <Text style={styles.pairBtn2Text}>{t('Code eingeben')}</Text>
            </Pressable>
          </View>
          {people.length ? <Text style={styles.pairOld}>{offer ? t('Dieser Kontakt meldet sich als Zuhause:') : t('Schon mit einem älteren Add-on verbunden? Kontakt wählen:')}</Text> : null}
          {people.map(c => (
            <Pressable key={c.id} style={({pressed}) => [styles.li, styles.card, pressed && styles.pressed]} onPress={() => setHomeBot(c.partner as string)}>
              <Text style={styles.liText}>{c.username}</Text>
              {isOffer(c) ? <Text style={[styles.liVal, {color: colors.accentText}]}>{t('meldet sich als Zuhause')}</Text> : null}
              <Text style={styles.liVal}>›</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    );
  }

  // ---------- Kategorien (02.11., Entwurf docs/entwuerfe/zuhause-kategorien.png): Startseite = Warnungen, „Zu Hause“ und
  // eine Kachel pro Kategorie; Tipp öffnet die Kategorie, Geräte darin nach Räumen aus Home Assistant
  const deg = (x: number) => `${decimal(Math.round(x * 10) / 10)}°`;
  const count = (n: number) => (n === 1 ? t('1 Gerät') : t('{n} Geräte', {n}));
  const lowBat = openings.filter(i => i.bat !== undefined && i.bat <= 20);
  const inside = climate.filter(i => i.k !== 'weather' && i.k !== 'out' && i.t !== undefined);
  const weatherItem = climate.find(i => i.k === 'weather' && i.t !== undefined);
  const outItem = climate.find(i => i.k === 'out'); // Außenfühler (24.12.): misst er, steht sein Wert statt der Vorhersage
  const outV = outShown(outItem, weatherItem);
  const outside = outV.t !== undefined ? outV : null;
  const pihole = net.find(i => i.k === 'pihole');
  const mediaOn = media.filter(isOn);
  const cats: {k: Cat; icon: string; label: string; sub: string; warn?: boolean}[] = [];
  if (switches.length) {
    cats.push({k: 'switch', icon: '💡', label: t('Licht & Strom'), sub: t('{n} an', {n: switches.filter(isOn).length}) + ' · ' + count(switches.length)});
  }
  if (openings.length) {
    const parts = [openNow.length ? t('{n} offen', {n: openNow.length}) : t('alles zu')];
    if (lowBat.length) {
      parts.push(t('{n} Batterie schwach', {n: lowBat.length}));
    }
    cats.push({k: 'opening', icon: '🪟', label: t('Fenster & Türen'), sub: parts.join(' · '), warn: !!openNow.length});
  }
  if (climate.length) {
    const parts = [];
    if (inside.length) {
      parts.push(t('Innen {t}', {t: deg(inside.reduce((s, i) => s + (i.t as number), 0) / inside.length)}));
    }
    if (outside) {
      parts.push(t('Draußen {t}', {t: deg(outside.t as number)}));
    }
    cats.push({k: 'climate', icon: '🌡️', label: t('Klima'), sub: parts.join(' · ') || count(climate.length)});
  }
  if (covers.length) {
    const open = covers.filter(i => i.st !== 'closed').length;
    cats.push({k: 'cover', icon: '↕️', label: t('Rollläden'), sub: open ? t('{n} offen', {n: open}) : t('alle zu')});
  }
  if (locks.length) {
    const open = locks.filter(i => i.st !== 'locked').length;
    cats.push({k: 'lock', icon: '🔒', label: t('Türschloss'), sub: open ? t('{n} offen', {n: open}) : t('abgeschlossen'), warn: !!open});
  }
  if (media.length) {
    const on = mediaOn.length === 1 ? t('{name} an', {name: mediaOn[0].n}) : mediaOn.length ? t('{n} an', {n: mediaOn.length}) : t('alles aus');
    cats.push({k: 'media', icon: '🎵', label: t('Musik & TV'), sub: on + ' · ' + count(media.length)});
  }
  if (net.length || fritz.length || srv) {
    const parts = [];
    if (srv?.st === 'off') {
      parts.push(t('Server nicht erreichbar'));
    }
    if (inet) {
      parts.push(inet.st === 'on' ? t('Internet ok') : t('Internet weg'));
    }
    if (pihole) {
      parts.push(pihole.bad ? t('Pi-hole antwortet nicht') : pihole.st === 'on' ? t('Pi-hole an') : t('Pi-hole aus'));
    }
    cats.push({k: 'net', icon: '🌐', label: t('Netzwerk'), sub: parts.join(' · ') || count(net.length), warn: (!!inet && inet.st !== 'on') || !!pihole?.bad || srv?.st === 'off'});
  }
  if (alarm.length) {
    const a = alarm[0];
    const sub = a.k === 'alarm' ? (a.st === 'triggered' ? t('ALARM') : a.st.startsWith('armed') ? t('Scharf') : t('Unscharf')) : a.st === 'on' ? t('Sirene an') : t('Sirene aus');
    cats.push({k: 'alarm', icon: '🚨', label: t('Alarmanlage'), sub, warn: a.st === 'triggered'});
  }
  const curCat = cats.find(c => c.k === cat) ?? null;
  const openW = windows.filter(i => i.st === 'on').length;
  const openD = doors.filter(i => i.st === 'on').length;
  const hasRc = !!rc && Object.keys(rc.devs).length > 0;
  const netInfo = srv?.st === 'off' ? t('Server nicht erreichbar') : inet ? (inet.st === 'on' ? t('Internet ok') : t('Internet weg')) : pihole ? (pihole.bad ? t('Pi-hole antwortet nicht') : t('Pi-hole an')) : undefined;
  const netBad = srv?.st === 'off' || (!!inet && inet.st !== 'on') || !!pihole?.bad;
  const startScan = () => {
    setHomeScan(bot, null);
    setScanOpen(Date.now());
    setSetup(null);
    messenger.sendHome(bot, {t: 'ha-scan'});
    messenger.sendHome(bot, {t: 'ha-zb', r: {a: 'req'}}); // gibt es Zigbee? (für die Karte oben)
  };
  const isAdmin = (rules?.admin ?? fam?.owner) === username.toLowerCase();
  const startPair = () => {
    const now = Date.now();
    setSetup({k: 'zb', at: now, sent: now});
    messenger.sendHome(bot, {t: 'ha-zb', r: {a: 'start'}});
    messenger.sendHome(bot, {t: 'ha-rules-req'}); // für die Frage „Eingangstür?“ nach dem Einrichten
  };
  const startFlow = (item: ScanItem) => {
    const now = Date.now();
    clearHomeFlow();
    setSetup({k: 'flow', item, at: now, sent: now, q: -1});
    messenger.sendHome(bot, {t: 'ha-flow', r: {a: 'start', key: item.key, l: getLang()}});
  };
  const flowStep = (data: Record<string, FlowVal>) => {
    if (setup?.k === 'flow') {
      setSetup({...setup, sent: Date.now(), q: flow?.q ?? 0});
      messenger.sendHome(bot, {t: 'ha-flow', r: {a: 'step', key: setup.item.key, data, l: getLang()}});
    }
  };
  // Fenster zu: laufende Kopplung bzw. halbe Einrichtung beenden
  const closeScan = () => {
    if (setup?.k === 'zb' && zb?.on) {
      messenger.sendHome(bot, {t: 'ha-zb', r: {a: 'stop'}});
    }
    if (setup?.k === 'flow' && !flow?.done) {
      messenger.sendHome(bot, {t: 'ha-flow', r: {a: 'stop', key: setup.item.key}});
    }
    setSetup(null);
    setScanOpen(0);
  };

  // Geräte nach Räumen; ohne Räume (älteres Add-on) einfach alle zusammen
  const byRooms = (list: HaItem[], render: (l: HaItem[]) => React.ReactNode) => {
    const m = new Map<string, HaItem[]>();
    for (const i of list) {
      m.set(i.a || '', [...(m.get(i.a || '') ?? []), i]);
    }
    // Reihenfolge der Räume wie unter „Räume verwalten“ eingestellt, sonst alphabetisch
    const pos = (n: string) => {
      const i = edit?.rooms.findIndex(r => r.n === n) ?? -1;
      return i < 0 ? 1e6 : i;
    };
    const groups = [...m.entries()].sort(([a], [b]) => (a && b ? pos(a) - pos(b) || a.localeCompare(b, dateLocale()) : a ? -1 : 1));
    if (groups.length === 1 && !groups[0][0]) {
      return render(list);
    }
    return groups.map(([room, l]) => (
      <View key={room || '-'} style={styles.roomBox}>
        <Pressable disabled={!isAdmin} onPress={() => setRoomsOpen(true)} hitSlop={6}>
          <Text style={styles.room}>{room || t('Ohne Raum')}</Text>
        </Pressable>
        {render(l)}
      </View>
    ));
  };

  const climateGrid = (list: HaItem[]) => (
    <View style={styles.grid}>
      {list.map(i => (
        <Pressable key={i.id} style={[styles.card, styles.half]} onLongPress={() => hide(i)}>
          <Text style={styles.cardLabel} numberOfLines={1}>
            {i.k === 'weather' ? t('Draußen') : i.n}
          </Text>
          <Text style={styles.big}>{i.t !== undefined ? deg(i.t) : '–'}</Text>
          {i.k === 'weather' ? (
            <Text style={styles.weather}>{weatherText(i.st)}</Text>
          ) : i.h !== undefined ? (
            <Text style={styles.hum}>{`💧 ${Math.round(i.h)} %`}</Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  );

  const openingList = (list: HaItem[]) => (
    <View style={styles.card0}>
      {list.map(i => (
        <Pressable key={i.id} style={styles.li} onLongPress={() => (isAdmin && rules && ['door', 'window', 'opening', 'motion'].includes(i.k) ? setSensor(i.id) : hide(i))}>
          <Text style={styles.liText}>{i.n}</Text>
          <Text style={[styles.liVal, i.st === 'on' && i.k !== 'motion' && (i.k === 'water' ? styles.red : styles.warn)]}>
            {(i.k === 'motion' ? (i.st === 'on' ? t('Bewegung') : t('ruhig')) : i.k === 'water' ? (i.st === 'on' ? t('nass') : t('trocken')) : i.st === 'on' ? t('offen') : t('zu')) +
              (i.bat !== undefined && i.bat <= 20 ? ` · 🔋 ${i.bat} %` : '')}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  // Fernbedienung als Kachel wie die Geräte, beim Fernseher (sonst beim ersten Gerät) – User 03.11.
  const rcHost = rc && Object.keys(rc.devs).length ? (media.find(i => /tv|fernseh|samsung/i.test(i.n + i.id)) ?? media[0]) : undefined;
  const mediaGrid = (list: HaItem[]) => (
    <View style={styles.grid}>
      {list.map(i => (
        <Pressable key={i.id} style={({pressed}) => [styles.tile, styles.half, isOn(i) && styles.tileOn, pressed && styles.pressed]} onPress={() => setSheet(i.id)} onLongPress={() => hide(i)}>
          <Pressable
            hitSlop={8}
            style={[styles.pw, isOn(i) && styles.pwOn]}
            accessibilityLabel={isOn(i) ? t('Ausschalten') : t('Einschalten')}
            onPress={() => cmd({d: 'media_player', sv: isOn(i) ? 'turn_off' : 'turn_on', e: i.id})}>
            <Text style={[styles.pwText, isOn(i) && styles.onText]}>⏻</Text>
          </Pressable>
          <Text style={styles.tileIcon}>{mediaIcon(i)}</Text>
          <Text style={[styles.tileName, isOn(i) && styles.onText]} numberOfLines={1}>
            {i.n}
          </Text>
          <Text style={[styles.tileSub, isOn(i) && styles.onSub]} numberOfLines={1}>
            {isOn(i) ? [t('An'), srcLabel(i.src), i.mute ? t('stumm') : ''].filter(Boolean).join(' · ') : t('Aus')}
          </Text>
          {isOn(i) && i.vol !== undefined ? (
            <View style={styles.bar}>
              <View style={[styles.barFill, {width: `${Math.round(i.vol * 100)}%`}]} />
            </View>
          ) : null}
        </Pressable>
      ))}
      {rcHost && list.includes(rcHost) ? (
        <Pressable key="rc" style={({pressed}) => [styles.tile, styles.half, pressed && styles.pressed]} onPress={() => (askRc(), setRcOpen(true))}>
          <Text style={[styles.pwText, styles.rcGo]}>›</Text>
          <Text style={styles.tileIcon}>🎛️</Text>
          <Text style={styles.tileName} numberOfLines={1}>
            {t('Fernbedienung')}
          </Text>
          <Text style={styles.tileSub} numberOfLines={1}>
            {t('SAT · TV · Onkyo')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );

  const switchGrid = (list: HaItem[]) => (
    <View style={styles.grid}>
      {list.map(i => (
        <Pressable
          key={i.id}
          style={({pressed}) => [styles.tile, styles.half, isOn(i) && styles.tileOn, pressed && styles.pressed]}
          onPress={() => cmd({d: i.id.split('.')[0], sv: 'toggle', e: i.id})}
          onLongPress={() => (canControl || (i.k === 'light' && i.lf) ? setDevSheet(i.id) : hide(i))}>
          <Text style={styles.tileIcon}>{i.k === 'light' ? '💡' : '🔌'}</Text>
          <Text style={[styles.tileName, isOn(i) && styles.onText]} numberOfLines={2}>
            {i.n}
          </Text>
          <Text style={[styles.tileSub, isOn(i) && styles.onSub]}>{isOn(i) ? (i.br !== undefined ? t('An · {n} %', {n: i.br}) : t('An')) : t('Aus')}</Text>
        </Pressable>
      ))}
    </View>
  );

  const netSection = () => (
    <>
      {srv ? <ServerPulse item={srv} /> : null}
      {inet ? <InetCard item={inet} /> : null}
      {guest ? (
        <View style={[styles.card, styles.row]}>
          <Text style={styles.rowIcon}>📶</Text>
          <View style={{flex: 1}}>
            <Text style={styles.rowTitle}>{t('Gäste-WLAN')}</Text>
            <Text style={styles.tileSub}>{guest.st === 'on' ? t('An · Gäste können sich verbinden') : t('Aus')}</Text>
          </View>
          <Switch
            value={guest.st === 'on'}
            onValueChange={v => cmd({d: 'switch', sv: v ? 'turn_on' : 'turn_off', e: guest.id})}
            trackColor={{false: colors.line, true: colors.neonGreen + '88'}}
            thumbColor={guest.st === 'on' ? colors.neonGreen : colors.iconMuted}
          />
        </View>
      ) : null}
      {upd ? (
        <HoldCard
          color="#ECFF00"
          icon="⬆️"
          title={t('FRITZ!OS {v} verfügbar', {v: upd.v || ''})}
          sub={t('2 Sekunden halten = jetzt aktualisieren · Internet ca. 5 Min. weg')}
          done={t('Update gestartet')}
          doneSub={t('Internet ist ca. 5 Min. weg')}
          onFire={() => cmd({d: 'update', sv: 'install', e: upd.id})}
        />
      ) : null}
      {net
        .filter(i => i.k === 'pihole')
        .map(i => (
          <PiholeCard key={i.id} item={i} onCmd={cmd} onHide={() => hide(i)} />
        ))}
      {net.some(i => i.k !== 'pihole') ? (
        <View style={[styles.card0, {marginTop: 9}]}>
          {net.filter(i => i.k !== 'pihole').map(i => (
            <Pressable key={i.id} style={styles.li} onLongPress={() => hide(i)}>
              <Text style={styles.liText} numberOfLines={1}>
                {i.n}
              </Text>
              {i.k === 'conn' ? (
                <Text style={[styles.liVal, i.st !== 'on' && styles.warn]}>{i.st === 'on' ? t('verbunden') : t('getrennt')}</Text>
              ) : i.k === 'info' ? (
                <Text style={styles.liVal}>{i.v}</Text>
              ) : (
                <>
                  {/pi_hole/.test(i.id) && i.st === 'on' ? (
                    <Pressable hitSlop={8} onPress={() => cmd({d: 'pi_hole', sv: 'disable', e: i.id})}>
                      <Text style={styles.link}>{t('5 Min. aus')}</Text>
                    </Pressable>
                  ) : null}
                  <Switch
                    value={i.st === 'on'}
                    onValueChange={v => cmd({d: i.id.split('.')[0], sv: v ? 'turn_on' : 'turn_off', e: i.id})}
                    trackColor={{false: colors.line, true: colors.neonGreen + '88'}}
                    thumbColor={i.st === 'on' ? colors.neonGreen : colors.iconMuted}
                  />
                </>
              )}
            </Pressable>
          ))}
        </View>
      ) : null}
      {block ? (
        <Pressable onPress={() => openNet('block')} style={({pressed}) => [styles.card, styles.row, pressed && styles.pressed]}>
          <Text style={styles.rowIcon}>⛔</Text>
          <View style={{flex: 1}}>
            <Text style={styles.rowTitle}>{t('Internet für Gerät sperren')}</Text>
            <Text style={styles.tileSub}>{t('{n} Geräte · {m} gesperrt', {n: (block.v || '0/0').split('/')[0], m: (block.v || '0/0').split('/')[1]})}</Text>
          </View>
          <Text style={styles.liVal}>›</Text>
        </Pressable>
      ) : null}
      {restart ? (
        <HoldCard
          color="#ff6b5b"
          icon="⟳"
          title={t('FRITZ!Box neu starten')}
          sub={t('2 Sekunden halten · Internet ist ca. 3 Min. weg')}
          done={t('Neustart ausgelöst')}
          doneSub={t('Internet ist ca. 3 Min. weg')}
          onFire={() => cmd({d: 'button', sv: 'press', e: restart.id})}
        />
      ) : null}
    </>
  );

  const catBody = (k: Cat) => {
    if (k === 'switch') {
      return byRooms(switches, switchGrid);
    }
    if (k === 'opening') {
      const wOpen = windows.filter(i => i.st === 'on').length;
      const dOpen = doors.filter(i => i.st === 'on').length;
      return (
        <>
          <View style={styles.sum}>
            <View style={[styles.card, styles.sumBox]}>
              <Text style={[styles.sumNum, !!wOpen && styles.warn]}>{wOpen}</Text>
              <Text style={styles.tileSub}>{t('Fenster offen')}</Text>
            </View>
            <View style={[styles.card, styles.sumBox]}>
              <Text style={[styles.sumNum, !!dOpen && styles.warn]}>{dOpen}</Text>
              <Text style={styles.tileSub}>{t('Türen offen')}</Text>
            </View>
            {openings.some(i => i.bat !== undefined) ? (
              <View style={[styles.card, styles.sumBox]}>
                <Text style={[styles.sumNum, !!lowBat.length && styles.warn]}>{lowBat.length}</Text>
                <Text style={styles.tileSub}>{t('Batterie schwach')}</Text>
              </View>
            ) : null}
          </View>
          {byRooms(openings, openingList)}
          {unmon.length ? (
            <>
              <Text style={styles.sec}>{t('NICHT ÜBERWACHT')}</Text>
              <View style={styles.card0}>
                {unmon.map(i => (
                  <Pressable key={i.id} style={[styles.li, styles.dimmed]} onLongPress={() => (isAdmin && rules ? setSensor(i.id) : hide(i))}>
                    <View style={{flex: 1}}>
                      <Text style={styles.liText}>{i.n}</Text>
                      <Text style={styles.tileSub}>{i.nx === 'thermo' ? t('Fenster-Erkennung vom Thermostat · automatisch') : t('vom Verwalter ausgenommen')}</Text>
                    </View>
                    {i.nx === 'off' && isAdmin && rules ? (
                      <Pressable style={({pressed}) => [styles.scanAdd, pressed && styles.pressed]} onPress={() => setCount(i.id, true)}>
                        <Text style={styles.scanAddText}>{t('Wieder zählen')}</Text>
                      </Pressable>
                    ) : null}
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
        </>
      );
    }
    if (k === 'climate') {
      const w = climate.filter(i => i.k === 'weather');
      return (
        <>
          {w.length ? climateGrid(w) : null}
          {byRooms(
            climate.filter(i => i.k !== 'weather'),
            l => (
              <>
                {l.some(i => i.k === 'thermo') ? <ThermoGrid list={l.filter(i => i.k === 'thermo')} onOpen={i => canControl && setDevSheet(i.id)} onHide={hide} /> : null}
                {l.some(i => i.k !== 'thermo') ? <View style={l.some(i => i.k === 'thermo') ? {marginTop: 9} : null}>{climateGrid(l.filter(i => i.k !== 'thermo'))}</View> : null}
              </>
            ),
          )}
        </>
      );
    }
    if (k === 'cover') {
      return <CoverPage list={covers} onCmd={cmd} onHide={hide} byRooms={byRooms} />;
    }
    if (k === 'lock') {
      return <LockList list={locks} onCmd={cmd} onHide={hide} />;
    }
    if (k === 'media') {
      return (
        <>
          {byRooms(media, mediaGrid)}
        </>
      );
    }
    if (k === 'net') {
      return netSection();
    }
    return alarm.map(i => (i.k === 'siren' ? <PanicCard key={i.id} item={i} onCmd={cmd} /> : <AlarmCard key={i.id} item={i} onCmd={cmd} />));
  };

  return (
    <View style={[styles.container, {paddingTop: insets.top + 10}]}>
      <ThemeBg />
      <ScrollView
        key={outOpen ? 'out' : roomsOpen ? 'rooms' : autoOpen ? 'auto' : updOpen ? 'upd' : monOpen ? 'mon' : notesOpen ? 'notes' : rulesOpen ? 'rules' : curCat?.k ?? 'start'}
        contentContainerStyle={{paddingHorizontal: 14, paddingBottom: BOTTOM_NAV_SPACE + insets.bottom + 10}}
        refreshControl={<RefreshControl refreshing={false} onRefresh={rulesOpen ? askRules : ask} tintColor={colors.neonGreen} />}>
        <AuthLostCard style={styles.authLost} onLoggedOut={() => (navigation as {reset: (s: object) => void}).reset({index: 0, routes: [{name: 'Onboarding'}]})} />
        {steps ? null : <NotifCard style={styles.authLost} />}
        <View style={styles.joinWrap}>
          <HomeJoinCards />
        </View>
        {outOpen ? (
          <>
            <Pressable style={styles.catHead} onPress={() => setOutOpen(false)} hitSlop={8} accessibilityLabel={t('Zurück')}>
              <Text style={styles.back}>‹</Text>
              <Text style={[styles.title, styles.catTitle]} numberOfLines={1}>
                {t('Außen')}
              </Text>
            </Pressable>
            <OutPage out={outItem} weather={weatherItem} v={edit} admin={isAdmin} onReq={editSend} />
          </>
        ) : roomsOpen ? (
          <>
            <Pressable style={styles.catHead} onPress={() => setRoomsOpen(false)} hitSlop={8} accessibilityLabel={t('Zurück')}>
              <Text style={styles.back}>‹</Text>
              <Text style={[styles.title, styles.catTitle]} numberOfLines={1}>
                {t('Räume')}
              </Text>
            </Pressable>
            <RoomsPage v={edit} items={items} onReq={editSend} onPick={i => setNameEdit(i.id)} />
          </>
        ) : autoOpen ? (
          <>
            <Pressable style={styles.catHead} onPress={() => setAutoOpen(false)} hitSlop={8} accessibilityLabel={t('Zurück')}>
              <Text style={styles.back}>‹</Text>
              <Text style={[styles.title, styles.catTitle]} numberOfLines={1}>
                {t('Regeln')}
              </Text>
            </Pressable>
            <AutosPage
              v={auto}
              onSched={x => setSchedEdit({init: x})}
              onBtn={x => setBtnEdit({init: x})}
              onEn={(id, en) => autoSend({a: 'en', id, en})}
              onHaOn={isAdmin ? (id, on) => autoSend({a: 'haon', id, on}) : undefined}
              onJump={isAdmin ? setJump : undefined}
            />
          </>
        ) : updOpen ? (
          <>
            <Pressable style={styles.catHead} onPress={() => setUpdOpen(false)} hitSlop={8} accessibilityLabel={t('Zurück')}>
              <Text style={styles.back}>‹</Text>
              <Text style={[styles.title, styles.catTitle]} numberOfLines={1}>
                Home Assistant
              </Text>
            </Pressable>
            <UpdatesPage v={updv} nameOf={nameOf} onOpen={setUpdItem} onCancel={p => updSet({id: p.id, at: p.at, bk: p.bk, del: true})} onRetry={i => updSet({id: i.id, at: 0, bk: true})} onJump={isAdmin ? setJump : undefined} />
          </>
        ) : monOpen ? (
          <>
            <Pressable style={styles.catHead} onPress={() => setMonOpen(false)} hitSlop={8} accessibilityLabel={t('Zurück')}>
              <Text style={styles.back}>‹</Text>
              <Text style={[styles.title, styles.catTitle]} numberOfLines={1}>
                {t('Überwachung')}
              </Text>
            </Pressable>
            <MonitorPage v={mon} onPick={() => setMonPick(true)} />
          </>
        ) : notesOpen && !rulesOpen ? (
          <>
            <Pressable style={styles.catHead} onPress={() => setNotesOpen(false)} hitSlop={8} accessibilityLabel={t('Zurück')}>
              <Text style={styles.back}>‹</Text>
              <Text style={[styles.title, styles.catTitle]} numberOfLines={1}>
                {t('Meldungen')}
              </Text>
            </Pressable>
            <NotesPage notes={notes} me={username.toLowerCase()} nameOf={nameOf} onRules={openRules} />
          </>
        ) : rulesOpen ? (
          <>
            <Pressable style={styles.catHead} onPress={() => setRulesOpen(false)} hitSlop={8} accessibilityLabel={t('Zurück')}>
              <Text style={styles.back}>‹</Text>
              <Text style={[styles.title, styles.catTitle]} numberOfLines={1}>
                {t('Benachrichtigungen')}
              </Text>
            </Pressable>
            <HelpPill guide="alarm" style={styles.helpLeft} />
            <RulesPage
              view={rules}
              me={username.toLowerCase()}
              nameOf={nameOf}
              doors={doors}
              motions={openings.filter(i => i.k === 'motion')}
              house={say ? {
                radios: say.radios.filter(x => !x.off).map(x => x.n),
                sirens: (st?.items ?? []).filter(i => i.id.startsWith('siren.')).map(i => i.n),
                snd: homeAll.snd,
                onTest: k => {
                  if (bot) {
                    setHomeSndOut(k);
                    messenger.sendHome(bot, {t: 'ha-snd-test', k});
                  }
                },
              } : undefined}
              onSave={(r, ac) => bot && messenger.sendHome(bot, {t: 'ha-rules-set', rules: r, ...(ac ? {ac} : {})})} />
          </>
        ) : curCat ? (
          <>
            <Pressable style={styles.catHead} onPress={() => setCat(null)} hitSlop={8} accessibilityLabel={t('Zurück')}>
              <Text style={styles.back}>‹</Text>
              <Text style={[styles.title, styles.catTitle]} numberOfLines={1}>
                {curCat.label}
              </Text>
            </Pressable>
            {/* Reiter einzeilig: Android maß „🌐 Netzwerk“ zu schmal und schob das Wort in eine unsichtbare 2. Zeile (24.12.) */}
            <ScrollView ref={chipsRef} horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chipRowIn}>
              {cats.filter(c => canControl || c.k === 'opening' || c.k === 'climate').map(c => (
                <Pressable
                  key={c.k}
                  style={[styles.catChip, c.k === curCat.k && styles.chipOn]}
                  onPress={() => setCat(c.k)}
                  onLayout={e => c.k === curCat.k && chipsRef.current?.scrollTo({x: Math.max(0, e.nativeEvent.layout.x - 40), animated: false})}>
                  {/* key: Android behielt beim Wechsel die alte Schriftfarbe → aktiver Reiter weiß auf hell (20.12.) */}
                  <Text key={c.k === curCat.k ? 'on' : 'off'} numberOfLines={1} textBreakStrategy="simple" style={[styles.chipText, c.k === curCat.k && styles.onText]}>
                    {c.icon + ' ' + c.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            {cmdErrCard}
            {catBody(curCat.k)}
          </>
        ) : (
          <>
            {/* Startseite mit runden Knöpfen (User 06.11., Entwurf C docs/entwuerfe/zuhause-sensoren.png; Fernbedienung und Netzwerk getauscht) */}
            <View style={styles.headRow}>
              <Text style={[styles.title, {paddingHorizontal: 2, flex: 1}]}>{t('Zuhause')}</Text>
              <View style={styles.orbGroup} onLayout={e => setOrbW(e.nativeEvent.layout.width)}>
                <Pressable hitSlop={8} accessibilityLabel={t('Meldungen')} onPress={() => setNotesOpen(true)} style={({pressed}) => [styles.searchOrb, {marginRight: 10}, pressed && styles.pressed]}>
                  <Orb icon="bell" size={44} />
                  {unseen ? (
                    <View style={styles.bellBadge}>
                      <Text style={styles.bellBadgeText}>{unseen > 99 ? '99+' : unseen}</Text>
                    </View>
                  ) : null}
                </Pressable>
                {isOwner ? (
                  <Pressable hitSlop={8} accessibilityLabel={t('Familie')} onPress={() => navigation.navigate('HomeFamily' as never)} style={({pressed}) => [styles.searchOrb, {marginRight: 10}, pressed && styles.pressed]}>
                    <Orb icon="people" size={44} />
                  </Pressable>
                ) : null}
                {canControl ? <Pressable hitSlop={8} accessibilityLabel={t('Gerät hinzufügen')} onPress={startScan} style={({pressed}) => [styles.searchOrb, pressed && styles.pressed]}>
                  <Orb icon="search" size={44} />
                </Pressable> : null}
                {/* Zahl der Menschen ohne Beschriftung, mittig unter den Kugeln (User 05.12.) */}
                {humans !== null ? <Text style={styles.humans}>{formatCount(humans)}</Text> : null}
              </View>
            </View>
            <View style={[styles.conn, humans !== null && orbW ? {paddingRight: orbW + 8} : null]}>
              <View style={[styles.connDot, {backgroundColor: waiting || haDown ? colors.warning : colors.neonGreen}]} />
              <Text style={[styles.connText, {color: waiting || haDown ? colors.warning : colors.accentText}]}>
                {haDown
                  ? t('Add-on erreichbar · Home Assistant nicht')
                  : waiting
                  ? t('Keine Antwort') + (got ? ' · ' + t('letzter Kontakt') + ' ' + ago(got) : '')
                  : got
                    ? t('verbunden · Ende-zu-Ende') + ' · ' + ago(got)
                    : t('verbinde …')}
              </Text>
            </View>

            {haDown || waiting ? (
              <View style={[styles.card, styles.errCard]}>
                <Text style={styles.errTitle}>{haDown ? t('Home Assistant antwortet dem Add-on nicht') : t('Dein Zuhause antwortet nicht')}</Text>
                {haDown ? (
                  <Text style={styles.errText}>
                    {t('Meist startet Home Assistant gerade neu oder macht ein Update – dann geht es in ein paar Minuten wieder. Dauert es länger: Home Assistant neu starten.')}
                  </Text>
                ) : (
                  <>
                    <Text style={styles.errText}>{t('Bitte zu Hause prüfen:')}</Text>
                    <Text style={styles.errText}>{'1. ' + t('Ist der Home-Assistant-Rechner an und im WLAN?')}</Text>
                    <Text style={styles.errText}>{'2. ' + t('Läuft das Add-on „thalixcrypt“? (Home Assistant → Einstellungen → Add-ons)')}</Text>
                    <Text style={styles.errText}>{'3. ' + t('Hat das Haus Internet?')}</Text>
                  </>
                )}
                <Pressable style={({pressed}) => [styles.errBtn, pressed && styles.pressed]} onPress={() => (clearHomeErr(), (firstAsk.current = 0), ask())}>
                  <Text style={styles.errBtnText}>{t('Nochmal versuchen')}</Text>
                </Pressable>
                <Pressable onPress={() => openHelp(haDown ? 'home-assistant' : 'zuhause-antwortet-nicht')} hitSlop={8} accessibilityRole="link">
                  <Text style={styles.errHelp}>{t('Mehr Hilfe') + ' ›'}</Text>
                </Pressable>
              </View>
            ) : null}
            {cmdErrCard}
            {steps && !waiting && !haDown ? <HomeFirstSteps v={steps} onFamily={() => navigation.navigate('HomeFamily' as never)} /> : null}
            {isAdmin && edit && !waiting && !haDown ? (
              <DownCard
                v={edit}
                onFix={id => editSend({a: 'fix', id})}
                onLogin={d => {
                  setScanOpen(Date.now());
                  startFlow({key: 're:' + d.entry, n: d.n, how: 'pw'});
                }}
                onMute={ids => editSend({a: 'mute', ids, on: true})}
              />
            ) : null}
            {welcome && welcome.toLowerCase() === bot.toLowerCase() ? (
              // gerade eine Einladung angenommen (18.11., Entwurf zuhause-familie.png Bild 5)
              <View style={[styles.card, {borderColor: colors.neonGreen + '88', borderWidth: 1.5, padding: 14, marginBottom: 10}]}>
                <Text style={[styles.liText, {fontSize: 17, fontWeight: '900'}]}>{t('Willkommen!')}</Text>
                <Text style={styles.emptyText}>{t('Du bist jetzt im Zuhause von {name}. Welche Meldungen willst du bekommen?', {name: bot.replace(HOME_NAME, '')})}</Text>
                <Pressable
                  style={({pressed}) => [styles.pairBtn, pressed && styles.pressed]}
                  onPress={() => {
                    clearHomeNotice();
                    openRules();
                  }}>
                  <Text style={styles.pairBtnText}>{t('Meldungen wählen')}</Text>
                </Pressable>
                <Pressable onPress={clearHomeNotice} hitSlop={8}>
                  <Text style={[styles.connText, styles.link, {marginTop: 10, textAlign: 'center'}]}>{t('Später')}</Text>
                </Pressable>
              </View>
            ) : null}
            {needCheck && needCheck.toLowerCase() === bot.toLowerCase() ? (
              <View style={[styles.card, {borderColor: colors.warning, borderWidth: 1, padding: 14, marginBottom: 10}]}>
                <Text style={[styles.liText, styles.warn]}>{t('Verbindung noch nicht geprüft')}</Text>
                <Text style={styles.emptyText}>{t('Bis der Schlüssel geprüft ist, zeigt dein Zuhause nichts an. Dafür brauchst du kurz einen Code aus Home Assistant.')}</Text>
                <Pressable style={({pressed}) => [styles.pairBtn, pressed && styles.pressed]} onPress={() => navRef.isReady() && navRef.navigate('HomeCheck')}>
                  <Text style={styles.pairBtnText}>{t('Jetzt prüfen')}</Text>
                </Pressable>
              </View>
            ) : null}
            {keyChanged && keyChanged.toLowerCase() === bot.toLowerCase() ? (
              <View style={[styles.card, {borderColor: colors.warning, borderWidth: 1, padding: 14, marginBottom: 10}]}>
                <Text style={[styles.liText, styles.warn]}>{t('Schlüssel deines Zuhauses hat sich geändert')}</Text>
                <Text style={styles.emptyText}>
                  {t('Zur Sicherheit zeigt die App keinen Stand und keinen Alarm an. Öffne den Chat mit {name}, tippe oben auf das Schild und prüfe den neuen Schlüssel.', {name: bot})}
                </Text>
              </View>
            ) : null}
            {canControl && !waiting && !haDown
              ? openings
                  .filter(i => i.k === 'opening' && !kindLater.includes(i.id) && !kindPend.some(p => p.id === i.id))
                  .slice(0, 3)
                  .map(i => (
                    <View key={i.id} style={[styles.card, styles.newCard]}>
                      <View style={styles.newHead}>
                        <Text style={styles.newTag}>{t('NEUER SENSOR')}</Text>
                        <HelpPill guide="sensor" />
                      </View>
                      <Text style={styles.newName}>{i.n}</Text>
                      <Text style={styles.newText}>{t('Was ist das? Tür und Fenster überwacht danach die Alarmanlage, Bewegung zählt bei „Abwesend“.')}</Text>
                      <View style={styles.newRow}>
                        <Pressable style={({pressed}) => [styles.newBtn, pressed && styles.pressed]} onPress={() => setKind(i.id, 'door')}>
                          <Text style={styles.newBtnText}>{t('Tür')}</Text>
                        </Pressable>
                        <Pressable style={({pressed}) => [styles.newBtn, pressed && styles.pressed]} onPress={() => setKind(i.id, 'window')}>
                          <Text style={styles.newBtnText}>{t('Fenster')}</Text>
                        </Pressable>
                        <Pressable style={({pressed}) => [styles.newBtn, pressed && styles.pressed]} onPress={() => setKind(i.id, 'motion')}>
                          <Text style={styles.newBtnText}>{t('Bewegung')}</Text>
                        </Pressable>
                        <Pressable style={({pressed}) => [styles.newBtn, styles.newLater, pressed && styles.pressed]} onPress={() => setKindLater(l => [...l, i.id])}>
                          <Text style={styles.newLaterText}>{t('Später')}</Text>
                        </Pressable>
                      </View>
                    </View>
                  ))
              : null}
            {activeWarns(homeAll).map(x => (
              <HomeWarnCard key={x.id} x={x} onRead={() => markWarnRead(x.id)} />
            ))}
            {sayS && canControl ? (
              <SayCard
                s={sayS}
                radios={say?.radios ?? []}
                onStop={() => bot && messenger.sendHome(bot, {t: 'ha-say-stop', id: sayS.id})}
                onAgain={(d, ms, r) => sendSay(d, ms, r)}
                onHide={() => setSayHidden(h => [...h, sayS.id])}
              />
            ) : null}
            {inside.length || outside || armItem ? (
              <View style={[styles.card, styles.topCard]}>
                {inside.length || outside ? (
                  <Pressable style={{flex: 1}} onPress={() => climate.length && setCat('climate')}>
                    {inside.length ? (
                      <>
                        <Text style={styles.tempLab}>{t('INNEN')}</Text>
                        <Text style={styles.tempIn}>{deg(inside.reduce((x, i) => x + (i.t as number), 0) / inside.length)}</Text>
                      </>
                    ) : null}
                    {outside ? (
                      <>
                        <View style={[styles.tempLabRow, inside.length ? {marginTop: 4} : null]}>
                          <Text style={styles.tempLab}>{t('AUSSEN')}</Text>
                          {outside.tag ? <OutTag tag={outside.tag} /> : null}
                        </View>
                        <View style={styles.tempLabRow}>
                          <Text style={inside.length ? styles.tempOut : styles.tempIn}>{deg(outside.t as number)}</Text>
                          {canControl ? <OutGear onPress={() => setOutOpen(true)} /> : null}
                        </View>
                        {outside.tag === 'm' && outside.h !== undefined ? <Text style={styles.tempHum}>{t('Luftfeuchtigkeit {h} %', {h: Math.round(outside.h)})}</Text> : null}
                      </>
                    ) : null}
                  </Pressable>
                ) : (
                  <View style={{flex: 1}} />
                )}
                {armItem ? (
                  <View style={styles.armWrap}>
                    {/* Zeiten & Sensoren direkt links am Schild (User 24.12.) */}
                    {armItem.via === 'alarmo' ? null : <AlarmCfgButton view={rules} me={username.toLowerCase()} doors={doors} motions={motions} onSave={(r, ac) => bot && messenger.sendHome(bot, {t: 'ha-rules-set', rules: r, ac})} />}
                    <ArmShield item={armItem} openNow={openNow} me={username.toLowerCase()} nameOf={nameOf} onArm={(on, m, code) => bot && messenger.sendHome(bot, {t: 'ha-arm', on, ...(m ? {m} : {}), ...(code ? {code} : {})})} readOnly={!canControl} failed={cmdErr && cmdErr.n === armItem.n ? cmdErr.at : 0} />
                  </View>
                ) : null}
              </View>
            ) : null}

            {wet.map(i => (
              <Pressable key={i.id} style={[styles.alert, styles.alertRed]} onPress={() => setCat('opening')}>
                <Text style={styles.alertText}>
                  {'💧 '}
                  <Text style={styles.alertBold}>{t('Wasser: {name}', {name: i.a ? `${i.a} ${i.n}` : i.n})}</Text>
                </Text>
              </Pressable>
            ))}
            {openNow.map(i => (
              <Pressable key={i.id} style={styles.alert} onPress={() => setCat('opening')}>
                <Text style={styles.alertText}>
                  {i.k === 'door' ? '🚪 ' : '🪟 '}
                  <Text style={styles.alertBold}>{t('{name} offen', {name: i.a ? `${i.a} ${i.n}` : i.n})}</Text>
                </Text>
              </Pressable>
            ))}

            {windows.length || doors.length || motions.length || waters.length || alarm.length || (mon && canControl) || (locks.length && canControl) ? (
              <>
                <Text style={styles.sec}>{t('SICHERHEIT')}</Text>
                <View style={styles.orbRow}>
                  {windows.length ? (
                    <OrbButton icon="window" label={t('Fenster')} info={openW ? t('{n} offen', {n: openW}) : t('alle zu')} glow={openW ? 'warn' : undefined} onPress={() => setCat('opening')} />
                  ) : null}
                  {doors.length ? (
                    <OrbButton icon="door" label={t('Türen')} info={openD ? t('{n} offen', {n: openD}) : t('alle zu')} glow={openD ? 'warn' : undefined} onPress={() => setCat('opening')} />
                  ) : null}
                  {motions.length ? (
                    <OrbButton icon="motion" label={t('Bewegung')} info={motions.some(i => i.st === 'on') ? t('Bewegung') : t('ruhig')} onPress={() => setCat('opening')} />
                  ) : null}
                  {waters.length ? (
                    <OrbButton icon="water" label={t('Wasser')} info={wet.length ? t('nass') : t('trocken')} glow={wet.length ? 'red' : undefined} onPress={() => setCat('opening')} />
                  ) : null}
                  {alarm.length && canControl ? (
                    <OrbButton icon="alarm" label={t('Alarmanlage')} info={cats.find(c => c.k === 'alarm')?.sub} glow={cats.find(c => c.k === 'alarm')?.warn ? 'red' : undefined} onPress={() => setCat('alarm')} />
                  ) : null}
                  {locks.length && canControl ? (
                    <OrbButton icon="lock" label={t('Türschloss')} info={cats.find(c => c.k === 'lock')?.sub} glow={cats.find(c => c.k === 'lock')?.warn ? 'warn' : undefined} onPress={() => setCat('lock')} />
                  ) : null}
                  {mon && canControl ? (
                    <OrbButton icon="pulse" label={t('Überwachung')} info={monBad ? t('{n} weg', {n: monBad}) : t('alles ok')} glow={monBad ? 'red' : undefined} badge={monBad || undefined} onPress={() => setMonOpen(true)} />
                  ) : null}
                </View>
              </>
            ) : null}

            {!canControl ? (
              <Text style={[styles.emptyText, {marginTop: 14}]}>{t('Du bekommst die Meldungen dieses Zuhauses. Steuern kann nur die Familie.')}</Text>
            ) : null}
            {canControl && (net.length || fritz.length || srv || switches.length || media.length || covers.length || hasRc || say || updv) ? (
              <>
                <Text style={styles.sec}>{t('STEUERN')}</Text>
                <View style={styles.orbRow}>
                  {net.length || fritz.length || srv ? (
                    <OrbButton icon="net" label={t('Netzwerk')} info={updN && !netBad ? t('Update da') : netInfo} infoWarn={!!updN} badge={updN} glow={cats.find(c => c.k === 'net')?.warn ? 'warn' : undefined} onPress={() => setCat('net')} />
                  ) : null}
                  {switches.length ? <OrbButton icon="light" label={t('Licht')} info={t('{n} an', {n: switches.filter(isOn).length})} onPress={() => setCat('switch')} /> : null}
                  {covers.length ? <OrbButton icon="cover" label={t('Rollläden')} info={cats.find(c => c.k === 'cover')?.sub} onPress={() => setCat('cover')} /> : null}
                  {media.length ? <OrbButton icon="music" label={t('Musik & TV')} info={mediaOn.length ? t('{n} an', {n: mediaOn.length}) : t('alles aus')} onPress={() => setCat('media')} /> : null}
                  {hasRc ? <OrbButton icon="remote" label={t('Fernbed.')} onPress={() => (askRc(), setRcOpen(true))} /> : null}
                  {updv ? (
                    <OrbButton icon="ha" label="Home Assistant" info={haUpd.n ? (haUpd.sec ? t('Sicherheit') : t('{n} Updates', {n: haUpd.n})) : t('aktuell')} infoWarn={haUpd.sec} badge={haUpd.n || undefined} glow={haUpd.sec ? 'red' : undefined} onPress={() => setUpdOpen(true)} />
                  ) : null}
                  {targets.length ? (
                    <OrbButton icon="rules" label={t('Regeln')} info={auto ? t('{n} aktiv', {n: [...auto.sch, ...auto.btn].filter(x => x.en).length}) : undefined} onPress={() => setAutoOpen(true)} />
                  ) : null}
                  {say ? <OrbButton icon="say" label={t('Durchsage')} info={sayRun ? t('läuft') : !say.radios.length ? t('kein Radio') : undefined} onPress={() => (say.radios.length ? setSayOpen(true) : setRadioOpen(true))} /> : null}
                </View>
              </>
            ) : null}

            <View style={[styles.smallRow, isGlas && styles.smallRowGlas]}>
              {people.length || fritz.length ? (
                <Pressable style={({pressed}) => [styles.smallBtn, pressed && styles.pressed]} onPress={() => openNet('people')}>
                  <Orb icon="people" size={36} />
                  <View style={{flexShrink: 1}}>
                    <Text style={styles.smallLab}>{t('Zu Hause')}</Text>
                    <Text style={styles.smallInfo} numberOfLines={1}>
                      {people.length ? people.filter(p => here.find(x => x.id === p.id)?.st === 'home').map(p => p.n).join(', ') || t('niemand') : t('Handys auswählen')}
                    </Text>
                  </View>
                </Pressable>
              ) : null}
              {armItem ? (
                <Pressable style={({pressed}) => [styles.smallBtn, pressed && styles.pressed]} onPress={openRules}>
                  <Orb icon="bell" size={36} />
                  <View style={{flexShrink: 1}}>
                    <Text style={styles.smallLab}>{t('Meldungen')}</Text>
                    <Text style={styles.smallInfo} numberOfLines={1}>{t('wer bekommt was')}</Text>
                  </View>
                </Pressable>
              ) : null}
              {canControl && armItem ? (
                <Pressable style={({pressed}) => [styles.smallBtn, pressed && styles.pressed]} onPress={() => setTplOpen(true)}>
                  <Orb icon="tpl" size={36} />
                  <View style={{flexShrink: 1}}>
                    <Text style={styles.smallLab}>{t('Vorlagen')}</Text>
                    <Text style={styles.smallInfo} numberOfLines={1}>{t('für Home Assistant')}</Text>
                  </View>
                </Pressable>
              ) : null}
            </View>
            <HelpPill guide="zuhause" style={styles.helpPill} />
            {hiddenItems.length ? (
              <Pressable style={({pressed}) => [styles.hiddenRow, pressed && styles.pressed]} onPress={unhide}>
                <Text style={styles.hiddenText}>{t('Ausgeblendet: {n} · Einblenden', {n: hiddenItems.length})}</Text>
              </Pressable>
            ) : null}
            {st && !items.length ? <Text style={styles.emptyText}>{t('Home Assistant meldet noch keine Geräte, die hier angezeigt werden können.')}</Text> : null}
          </>
        )}
        {curCat && !hiddenItems.length && items.length ? (
          <Text style={styles.hint}>{curCat.k === 'switch' && canControl ? t('Tipp: lange drücken = Zeitplan, Helligkeit und Farbe.') : curCat.k === 'switch' && switches.some(i => i.lf) ? t('Tipp: lange auf eine Lampe drücken = Helligkeit und Farbe.') : t('Tipp: lange auf ein Gerät drücken, um es auszublenden.')}</Text>
        ) : null}
      </ScrollView>

      <Modal visible={!!sensor} transparent animationType="slide" onRequestClose={() => setSensor(null)}>
        <Pressable style={styles.dim} onPress={() => setSensor(null)} />
        {(() => {
          const si = all.find(i => i.id === sensor);
          if (!si) {
            return null;
          }
          const want = kindPend.find(p => p.id === si.id)?.k;
          const cnt = countPend.find(p => p.id === si.id);
          return (
            <SensorSheet
              item={{...si, k: want ?? si.k}}
              counted={cnt ? cnt.on : !(rules?.ac?.off ?? []).includes(si.id)}
              bottom={insets.bottom}
              onKind={k => setKind(si.id, k)}
              onCount={on => setCount(si.id, on)}
              extra={<EditRow onPress={() => later(() => setNameEdit(si.id))} />}
              onHide={() => {
                setSensor(null);
                setHomeHidden(si.id, true);
              }}
            />
          );
        })()}
      </Modal>

      <Modal visible={!!scanOpen} transparent animationType="slide" onRequestClose={() => (setup ? setSetup(null) : closeScan())}>
        <KeyboardAvoidingView style={styles.kav} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.dim} onPress={closeScan} />
          {setup?.k === 'zb' ? (
            <ZbPairSheet
              zb={zb}
              zbAt={zbAt}
              started={setup.at}
              admin={isAdmin && !!rules}
              entryIds={rules?.ac?.entryIds ?? []}
              bottom={insets.bottom}
              onReq={r => {
                if (r.a === 'start') {
                  setSetup({k: 'zb', at: Date.now(), sent: Date.now()});
                }
                messenger.sendHome(bot, {t: 'ha-zb', r});
              }}
              onEntry={ent => {
                if (rules) {
                  const ac = rules.ac ?? ALARM_CFG_DEFAULT; // noch nie eingestellt → Standardzeiten (60 s raus, 30 s heim)
                  messenger.sendHome(bot, {t: 'ha-rules-set', rules: rules.rules, ac: {...ac, entryIds: [...ac.entryIds.filter(x => x !== ent), ent]}});
                }
              }}
              onClose={closeScan}
              onStick={isAdmin && edit?.nozha ? () => startFlow(stickItem) : undefined}
            />
          ) : setup?.k === 'flow' ? (
            <FlowSheet
              flow={flow && flow.key === setup.item.key && flowAt >= setup.at ? flow : null}
              title={t(setup.item.n)}
              sentQ={setup.q}
              sentAt={setup.sent}
              bottom={insets.bottom}
              onStep={flowStep}
              onRetry={() => startFlow(setup.item)}
              onClose={closeScan}
              onMore={setup.item.key.startsWith('re:') ? undefined : () => setSetup(null)}
              onName={
                isAdmin
                  ? (id, n) => {
                      // erst das Einrichten-Fenster zu, dann Name & Raum (zwei Fenster gleichzeitig gehen auf dem iPhone nicht)
                      closeScan();
                      setNameFb({id, n});
                      setTimeout(() => setNameEdit(id), 450);
                    }
                  : undefined
              }
            />
          ) : (
            <ScanSheet
              started={scanOpen}
              scan={scanAt >= scanOpen ? scan : null}
              bottom={insets.bottom}
              onAdd={key => messenger.sendHome(bot, {t: 'ha-add', key})}
              zigbee={zb && zbAt >= scanOpen ? !zb.err : null}
              onPair={startPair}
              onStick={isAdmin && edit?.nozha ? () => startFlow(stickItem) : undefined}
              nostick={!!edit?.nozha}
              onLogin={isAdmin ? startFlow : undefined}
              onRooms={isAdmin ? () => (closeScan(), setRoomsOpen(true)) : undefined}
            />
          )}
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!netSheet} transparent animationType="slide" onRequestClose={() => setNetSheet(null)}>
        <Pressable style={styles.dim} onPress={() => setNetSheet(null)} />
        {netSheet === 'block' ? (
          <BlockSheet devs={netDevs} bottom={insets.bottom} onSet={(d, ok) => {
            cmd({d: 'switch', sv: ok ? 'turn_on' : 'turn_off', e: d.sw as string});
            setTimeout(askNet, 1500);
          }} />
        ) : netSheet === 'people' ? (
          <PeopleSheet devs={netDevs} people={people} bottom={insets.bottom} onChange={p => {
            setHomePeople(p);
            if (bot) {
              messenger.sendHome(bot, p.length ? {t: 'ha-req', p: p.map(x => x.id)} : {t: 'ha-req'});
            }
          }} />
        ) : null}
      </Modal>

      <SaySheet open={sayOpen} radios={radiosShown} bottom={insets.bottom} onClose={() => setSayOpen(false)} onSend={sendSay} onManage={() => (setSayOpen(false), setTimeout(() => setRadioOpen(true), 450))} />
      <MonPickSheet v={mon} open={monPick} onClose={() => setMonPick(false)} onSet={monSet} />
      <UpdateSheet item={updItem} plan={updv?.plans.find(p => p.id === updItem?.id)} onClose={() => setUpdItem(null)} onSet={updSet} />
      <TemplatesSheet open={tplOpen} bottom={insets.bottom} onClose={() => setTplOpen(false)} />
      <RadioSheet open={radioOpen} radios={radiosShown} bottom={insets.bottom} onClose={() => setRadioOpen(false)} onSet={setRadio} />
      {rc ? (
        <RemoteSheet
          view={rc}
          open={rcOpen}
          bottom={insets.bottom}
          onClose={() => setRcOpen(false)}
          onAsk={askRc}
          onKey={(d, k) => bot && messenger.sendHome(bot, {t: 'ha-rc-key', d, k})}
          onLearn={(d, k, n) => bot && messenger.sendHome(bot, {t: 'ha-rc-learn', d, k, ...(n ? {n} : {})})}
          onDel={(d, k) => bot && messenger.sendHome(bot, {t: 'ha-rc-del', d, k})}
        />
      ) : null}
      <Modal visible={!!sel} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <Pressable style={styles.dim} onPress={() => setSheet(null)} />
        {sel ? <MediaSheet item={sel} onCmd={cmd} bottom={insets.bottom} /> : null}
      </Modal>
      <Modal visible={!!schedEdit} transparent animationType="slide" onRequestClose={() => setSchedEdit(null)}>
        <Pressable style={styles.dim} onPress={() => setSchedEdit(null)} />
        {schedEdit ? (
          <SchedSheet
            init={schedEdit.init}
            ent={schedEdit.ent}
            targets={targets}
            bottom={insets.bottom}
            onSave={x => (autoSend({a: 'sch', s: x}), setSchedEdit(null))}
            onDel={id => (autoSend({a: 'del', id}), setSchedEdit(null))}
          />
        ) : null}
      </Modal>
      <Modal
        visible={!!btnEdit}
        transparent
        animationType="slide"
        onRequestClose={() => (autoSend({a: 'stop'}), setBtnEdit(null))}>
        <Pressable style={styles.dim} onPress={() => (autoSend({a: 'stop'}), setBtnEdit(null))} />
        {btnEdit ? (
          <BtnSheet
            init={btnEdit.init}
            v={auto}
            targets={targets}
            hasAlarm={!!armItem}
            bottom={insets.bottom}
            onLearn={() => autoSend({a: 'learn'})}
            onSave={x => (autoSend({a: 'btn', b: x}), setBtnEdit(null))}
            onDel={id => (autoSend({a: 'del', id}), setBtnEdit(null))}
          />
        ) : null}
      </Modal>
      <Modal visible={!!dev} transparent animationType="slide" onRequestClose={() => setDevSheet(null)}>
        <Pressable style={styles.dim} onPress={() => setDevSheet(null)} />
        {dev?.k === 'thermo' ? <ThermoSheet item={dev} onCmd={cmd} bottom={insets.bottom} extra={isAdmin ? <EditRow onPress={() => later(() => setNameEdit(dev.id))} /> : null} /> : null}
        {dev?.k === 'light' || dev?.k === 'switch' ? (
          <LightSheet
            item={dev}
            onCmd={cmd}
            bottom={insets.bottom}
            extra={
              <>
                {isAdmin ? <EditRow onPress={() => later(() => setNameEdit(dev.id))} /> : null}
                {canControl && auto && targets.some(x => x.id === dev.id) ? (
                  <SchedMini list={auto.sch.filter(x => x.ent === dev.id)} onOpen={x => later(() => setSchedEdit({init: x, ent: dev.id}))} onEn={(id, en) => autoSend({a: 'en', id, en})} />
                ) : null}
              </>
            }
            onHide={() => {
              setDevSheet(null);
              hide(dev);
            }}
          />
        ) : null}
      </Modal>
      <JumpSheet jump={jump} bottom={insets.bottom} onClose={() => setJump(null)} />
      <Modal visible={!!nameItem} transparent animationType="slide" onRequestClose={() => setNameEdit(null)}>
        <KeyboardAvoidingView style={styles.kav} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.dim} onPress={() => setNameEdit(null)} />
          {nameItem ? <NameSheet key={nameItem.id} item={nameItem} v={edit} bottom={insets.bottom} onSave={r => (editSend(r), setNameEdit(null))} /> : null}
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

// Geräte im Haus suchen (02.11., Entwurf docs/entwuerfe/zuhause-scan.png)
// 23.12.: oben „Funk-Gerät koppeln“ (zigbee: true = ZHA da, false = keins, null = noch keine Antwort), bei Geräten mit Passwort „Anmelden“
function ScanSheet({started, scan, bottom, onAdd, zigbee, onPair, onLogin, onRooms, nostick, onStick}: {
  started: number; scan: ScanResult | null; bottom: number; onAdd: (key: string) => void; zigbee: boolean | null; onPair: () => void; onLogin?: (i: ScanItem) => void; onRooms?: () => void;
  nostick?: boolean; onStick?: () => void; // kein Zigbee in Home Assistant (Punkt 6): sagen, was fehlt
}) {
  const [adding, setAdding] = useState<string[]>([]);
  const [help, setHelp] = useState<ScanItem | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => tick(x => x + 1), 500);
    return () => clearInterval(iv);
  }, []);
  const secs = (Date.now() - started) / 1000;
  const done = !!scan && !scan.running;
  const silent = !scan && secs > 15;
  const group = (how: ScanItem['how']) => (scan?.items ?? []).filter(i => i.how === how);
  const row = (i: ScanItem) => (
    <Pressable key={i.key} style={({pressed}) => [styles.scanLi, pressed && i.how === 'pw' && styles.pressed]} disabled={i.how !== 'pw'} onPress={() => setHelp(i)}>
      <Text style={styles.scanIcon}>{i.icon || '🔌'}</Text>
      <View style={{flex: 1}}>
        <Text style={styles.scanName} numberOfLines={2}>
          {t(i.n)}
        </Text>
        {i.sub || i.note ? <Text style={styles.tileSub}>{i.how === 'pw' && i.sub && i.note ? t(i.sub) + ' · ' + t(i.note) : t(i.note || (i.sub as string))}</Text> : null}
      </View>
      {i.how === 'add' ? (
        adding.includes(i.key) ? (
          <Text style={styles.scanWait}>{t('wird hinzugefügt …')}</Text>
        ) : (
          <Pressable
            style={({pressed}) => [styles.scanAdd, pressed && styles.pressed]}
            onPress={() => {
              setAdding(a => [...a, i.key]);
              onAdd(i.key);
            }}>
            <Text style={styles.scanAddText}>{t('Hinzufügen')}</Text>
          </Pressable>
        )
      ) : i.how === 'known' ? (
        <Text style={styles.scanOk}>✓</Text>
      ) : onLogin ? (
        <Pressable style={({pressed}) => [styles.scanAdd, pressed && styles.pressed]} onPress={() => onLogin(i)}>
          <Text style={styles.scanAddText}>{t('Anmelden')}</Text>
        </Pressable>
      ) : (
        <Text style={styles.scanChev}>›</Text>
      )}
    </Pressable>
  );
  if (help) {
    const h = helpText(help);
    return (
      <View style={styles.sheet}>
        <View style={styles.grab} />
        <ScrollView contentContainerStyle={{paddingBottom: bottom + 24}} bounces={false}>
          <Text style={styles.sheetTitle}>{(help.icon || '🔌') + '  ' + t(help.n)}</Text>
          <Text style={[styles.emptyText, styles.left]}>{h.intro}</Text>
          {h.steps.map((x, n) => (
            <View key={n} style={styles.helpStep}>
              <View style={styles.helpNum}>
                <Text style={styles.helpNumText}>{n + 1}</Text>
              </View>
              <Text style={styles.helpText}>{x}</Text>
            </View>
          ))}
          <Pressable style={({pressed}) => [styles.helpOk, pressed && styles.pressed]} onPress={() => setHelp(null)}>
            <Text style={styles.scanAddText}>{t('Verstanden')}</Text>
          </Pressable>
        </ScrollView>
      </View>
    );
  }
  const sections: Array<[ScanItem['how'], string]> = [
    ['add', t('NEU – MIT EINEM TIPP HINZUFÜGEN')],
    ['pw', onLogin ? t('NEU – BRAUCHT EINE ANMELDUNG') : t('NEU – BRAUCHT EIN PASSWORT')],
    ['known', t('SCHON IN DER APP')],
  ];
  return (
    <View style={styles.sheet}>
      <View style={styles.grab} />
      <ScrollView contentContainerStyle={{paddingBottom: bottom + 24}} bounces={false}>
        <Text style={styles.sheetTitle}>{t('Gerät hinzufügen')}</Text>
        {nostick ? (
          <View style={[styles.pairCard, styles.stickCard]}>
            <View style={styles.stickTop}>
              <Orb icon="zigbee" size={44} />
              <View style={{flex: 1}}>
                <Text style={[styles.pairKick, {color: '#FF9F43'}]}>{t('ES FEHLT EIN ZIGBEE-STICK')}</Text>
                <Text style={styles.pairTitle}>{t('Sensoren und Knöpfe brauchen einen Funk-Stick')}</Text>
              </View>
            </View>
            <Text style={styles.tileSub}>{t('Zum Beispiel SONOFF Zigbee Dongle oder Home Assistant Connect ZBT-2 – einfach in den Home-Assistant-Rechner stecken.')}</Text>
            {onStick ? (
              <Pressable onPress={onStick} style={({pressed}) => [styles.stickGo, pressed && styles.pressed]}>
                <Text style={styles.stickGoText}>{t('Stick ist eingesteckt – einrichten')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <Pressable onPress={onPair} disabled={zigbee === false} style={({pressed}) => [styles.pairCard, zigbee === false && styles.pairOff, pressed && styles.pressed]}>
          <Orb icon="zigbee" size={44} />
          <View style={{flex: 1}}>
            <Text style={styles.pairKick}>{t('FUNK · ZIGBEE')}</Text>
            <Text style={styles.pairTitle}>{t('Sensor oder Knopf koppeln')}</Text>
            <Text style={styles.tileSub}>{zigbee === false ? t('Dafür braucht Home Assistant einen Zigbee-Stick (ZHA).') : t('Tür, Fenster, Bewegung, Wasser, Rauch, Knöpfe, Steckdosen')}</Text>
          </View>
          </Pressable>
        )}
        <Text style={styles.sec}>{t('IM HEIMNETZ')}</Text>
        {!done ? (
          <>
            <Text style={styles.subHead}>{silent ? t('Keine Antwort') : t('Suche im Heimnetz …')}</Text>
            <Text style={[styles.emptyText, styles.left]}>
              {silent
                ? t('Das Add-on antwortet nicht. Ist in Home Assistant thalixcrypt 1.3.0 oder neuer installiert?')
                : t('Dauert etwa 20 Sekunden. Geräte, die ganz aus sind (Stecker gezogen), können nicht gefunden werden.')}
            </Text>
            {!silent ? (
              <>
                <View style={styles.radar}>
                  <View style={styles.radarIn}>
                    <View style={styles.radarDot} />
                  </View>
                </View>
                <Text style={styles.scanCount}>{(scan?.count ?? 0) === 1 ? t('Bisher gefunden: 1 Gerät') : t('Bisher gefunden: {n} Geräte', {n: scan?.count ?? 0})}</Text>
                <View style={styles.volTrack}>
                  <View style={[styles.volFill, {width: `${Math.min(95, Math.round((secs / 14) * 100))}%`}]} />
                </View>
              </>
            ) : null}
          </>
        ) : (
          <>
            <Text style={styles.subHead}>{t('Gefunden')}</Text>
            {/* Erklärung (User 02.11.: „während des Scans 23 Geräte, danach nur FRITZ!Box und Pi-hole – wo ist der Rest?“) */}
            {scan?.items.length ? (
              <Text style={[styles.emptyText, styles.left]}>
                {(scan.count === 1 ? t('1 Gerät im Heimnetz') : t('{n} Geräte im Heimnetz', {n: scan.count})) +
                  ' – ' +
                  (scan.items.length === 1 ? t('1 davon kennt Home Assistant.') : t('{m} davon kennt Home Assistant.', {m: scan.items.length})) +
                  ' ' +
                  t('Handys, Computer & Co. lassen sich hier nicht steuern und stehen deshalb nicht in der Liste.')}
              </Text>
            ) : null}
            {scan?.msg ? <Text style={[styles.emptyText, styles.left]}>{t(scan.msg)}</Text> : null}
            {!scan?.items.length && !scan?.msg ? (
              <Text style={[styles.emptyText, styles.left]}>{t('{n} Geräte im Netz, aber keine, die sich hier steuern lassen.', {n: scan?.count ?? 0})}</Text>
            ) : null}
            {sections.map(([how, label]) =>
              group(how).length ? (
                <View key={how}>
                  <Text style={styles.sec}>{label}</Text>
                  <View style={styles.scanList}>{group(how).map(row)}</View>
                </View>
              ) : null,
            )}
          </>
        )}
        {onRooms ? (
          <Pressable style={({pressed}) => [styles.roomsLink, pressed && styles.pressed]} onPress={onRooms}>
            <Text style={styles.roomsLinkText}>{t('Räume verwalten') + ' ›'}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

// Erklärung für Geräte, die man in Home Assistant selbst einrichtet (02.11., Entwurf docs/entwuerfe/tuya-hinweis.png)
export function helpText(i: ScanItem): {intro: string; steps: string[]} {
  const done = t('Fertig – das Gerät erscheint hier unter „Zuhause“.');
  const open = t('Home Assistant im Browser öffnen → Einstellungen → Geräte & Dienste.');
  if (i.help === 'tuya') {
    return {
      intro: t('Ein Gerät mit Tuya-Technik (z. B. WLAN-Steckdose, Lampe, LED-Streifen). Es wird mit deinem Smart-Life-Konto verbunden – das geht nur in Home Assistant selbst.'),
      steps: [
        open,
        t('Oben bei „Entdeckt: Tuya“ auf Hinzufügen.'),
        t('In der Smart-Life-App: Ich → Zahnrad → Konto → den Benutzercode abschreiben und in Home Assistant eintragen.'),
        t('Den QR-Code mit der Smart-Life-App scannen und bestätigen.'),
        done,
      ],
    };
  }
  if (i.help === 'fritz') {
    return {
      intro: t('Die FRITZ!Box braucht Benutzername und Passwort. Die gibst du nur in Home Assistant ein, nie in thalixcrypt.'),
      steps: [
        t('Am besten in der FRITZ!Box einen eigenen Benutzer anlegen: fritz.box → System → FRITZ!Box-Benutzer → Benutzer hinzufügen.'),
        open,
        t('Bei „Entdeckt“ auf Hinzufügen – oder unten rechts „Integration hinzufügen“ → FRITZ!Box Tools.'),
        t('Benutzername und Passwort eintragen.'),
        done,
      ],
    };
  }
  if (i.help === 'tapo') {
    return {
      intro: t('Eine Steckdose oder Lampe von TP-Link Tapo. Home Assistant braucht dafür E-Mail und Passwort deines Tapo-Kontos – die gibst du nur in Home Assistant ein, nie in thalixcrypt.'),
      steps: [
        t('In der Tapo-App: Ich → Drittanbieter-Dienste → „Drittanbieter-Kompatibilität“ einschalten (sonst lässt sich die Steckdose nicht steuern).'),
        open,
        t('Bei „Entdeckt: TP-Link Smart Home“ auf Hinzufügen – oder unten rechts „Integration hinzufügen“ → TP-Link Smart Home.'),
        t('E-Mail und Passwort deines Tapo-Kontos eintragen.'),
        done,
      ],
    };
  }
  if (i.help === 'pihole') {
    return {
      intro: t('Pi-hole braucht ein App-Passwort. Das gibst du nur in Home Assistant ein, nie in thalixcrypt.'),
      steps: [
        t('Im Pi-hole (Browser: pi.hole/admin) unter Einstellungen → Web-Oberfläche/API ein App-Passwort erzeugen.'),
        open,
        t('Unten rechts „Integration hinzufügen“ → Pi-hole.'),
        t('Adresse des Pi-hole und das App-Passwort eintragen.'),
        done,
      ],
    };
  }
  return {
    intro: t('Dieses Gerät braucht ein Passwort oder ein Konto. Das gibst du nur in Home Assistant ein, nie in thalixcrypt.'),
    steps: [open, t('Bei „Entdeckt“ auf Hinzufügen – oder unten rechts „Integration hinzufügen“ und das Gerät suchen.'), t('Den Schritten in Home Assistant folgen.'), done],
  };
}

// ---------- FRITZ!Box (02.11., Entwurf docs/entwuerfe/zuhause-fritzbox-2.png)
const nf = (x?: number) => (x === undefined ? '–' : decimal(x));
function InetCard({item: i}: {item: HaItem}) {
  const on = i.st === 'on';
  const days = i.since ? Math.floor((Date.now() - i.since) / 86400e3) : -1;
  const hours = i.since ? Math.floor((Date.now() - i.since) / 3600e3) : -1;
  const pct = (v?: number, max?: number) => `${Math.min(100, Math.max(2, max && v !== undefined ? (v / max) * 100 : 0))}%` as const;
  return (
    <View style={styles.card}>
      <View style={styles.row0}>
        <View style={[styles.connDot, {backgroundColor: on ? '#4fd17a' : colors.dangerBright}]} />
        <Text style={styles.rowTitle}>{on ? t('Internet verbunden') : t('Internet getrennt')}</Text>
      </View>
      {on && i.since ? (
        <Text style={styles.tileSub}>
          {days >= 2 ? t('seit {n} Tagen ohne Unterbrechung', {n: days}) : days === 1 ? t('seit 1 Tag ohne Unterbrechung') : t('seit {n} Std. ohne Unterbrechung', {n: Math.max(0, hours)})}
        </Text>
      ) : null}
      {on ? (
        <View style={styles.speed}>
          {([['↓', i.dn, i.dmax], ['↑', i.up, i.umax]] as const).map(([a, v, max]) => (
            <View key={a} style={{flex: 1}}>
              <Text style={styles.tileSub}>{t('{a} gerade', {a})}</Text>
              <Text style={styles.speedVal}>
                {nf(v)} <Text style={styles.unit}>MBit/s</Text>
              </Text>
              <View style={styles.sbar}>
                <View style={[styles.sbarFill, {width: pct(v, max)}]} />
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {i.dmax ? <Text style={[styles.tileSub, {marginTop: 8}]}>{t('Dein Anschluss: bis {d} ↓ / {u} ↑ MBit/s', {d: i.dmax, u: i.umax ?? '–'})}</Text> : null}
      {i.mon !== undefined ? (
        <View style={styles.usage}>
          <Text style={styles.usageText}>{t('Diesen Monat: {d} GB ↓ · {u} GB ↑', {d: nf(i.mon), u: nf(i.monU)})}</Text>
          <Text style={styles.usageText}>{t('Heute: {d} GB', {d: nf(i.day)})}</Text>
        </View>
      ) : null}
      {i.mon !== undefined && i.from && new Date(i.from).getMonth() === new Date().getMonth() && new Date(i.from).getDate() > 1 ? (
        <Text style={[styles.tileSub, {marginTop: 4}]}>{t('gezählt ab {d}', {d: new Date(i.from).toLocaleDateString(dateLocale(), {day: 'numeric', month: 'numeric'})})}</Text>
      ) : null}
    </View>
  );
}

// Pi-hole (02.11., Entwurf docs/entwuerfe/zuhause-pihole.png)
const n0 = (x?: number) => (x === undefined ? '–' : x.toLocaleString(dateLocale()));
// Gefährliche Knöpfe (FRITZ!Box neu starten/aktualisieren): 2 s halten, Karte füllt sich und zählt herunter,
// danach „✓ … ausgelöst“ für 3 Minuten. Früher loslassen = nichts passiert.
const HOLD_MS = 2000;
function HoldCard({color, icon, title, sub, done, doneSub, onFire}: {color: string; icon: string; title: string; sub: string; done: string; doneSub: string; onFire: () => void}) {
  const fill = useRef(new Animated.Value(0)).current;
  const [left, setLeft] = useState(0);
  const [firedAt, setFiredAt] = useState(0);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const t0 = useRef(0);
  const fired = firedAt > 0 && Date.now() - firedAt < 180000;
  useEffect(() => {
    if (!firedAt) return;
    const id = setTimeout(() => setFiredAt(0), 180000);
    return () => clearTimeout(id);
  }, [firedAt]);
  useEffect(() => () => {
    if (tick.current) clearInterval(tick.current);
  }, []);
  const stopTick = () => {
    if (tick.current) clearInterval(tick.current);
    tick.current = null;
    setLeft(0);
  };
  const start = () => {
    if (fired) return;
    t0.current = Date.now();
    setLeft(2);
    tick.current = setInterval(() => setLeft(Math.max(1, Math.ceil((HOLD_MS - (Date.now() - t0.current)) / 1000))), 100);
    Vibration.vibrate(15);
    Animated.timing(fill, {toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: false}).start(({finished}) => {
      if (!finished) return;
      stopTick();
      Vibration.vibrate(80);
      setFiredAt(Date.now());
      onFire();
      Animated.timing(fill, {toValue: 0, duration: 400, delay: 600, useNativeDriver: false}).start();
    });
  };
  const cancel = () => {
    if (!tick.current) return;
    stopTick();
    fill.stopAnimation();
    Animated.timing(fill, {toValue: 0, duration: 200, useNativeDriver: false}).start();
  };
  const width = fill.interpolate({inputRange: [0, 1], outputRange: ['0%', '100%']});
  return (
    <Pressable onPressIn={start} onPressOut={cancel} disabled={fired} style={[styles.card, styles.row, {borderColor: color, borderWidth: 1.5, overflow: 'hidden'}]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {width, backgroundColor: color + '40'}]} />
      <Text style={[styles.rowIcon, {color}]}>{fired ? '✓' : icon}</Text>
      <View style={{flex: 1}}>
        <Text style={[styles.rowTitle, {color}]}>{fired ? done : left ? t('Halten … {n}', {n: left}) : title}</Text>
        <Text style={styles.tileSub}>{fired ? doneSub : sub}</Text>
      </View>
    </Pressable>
  );
}

function PiholeCard({item: i, onCmd, onHide}: {item: HaItem; onCmd: (c: HaCmd) => void; onHide: () => void}) {
  const on = i.st === 'on';
  if (i.bad) {
    return (
      <Pressable style={[styles.card, styles.row, styles.redRow]} onLongPress={onHide}>
        <Text style={styles.rowIcon}>🛡️</Text>
        <View style={{flex: 1}}>
          <Text style={[styles.rowTitle, styles.red]}>{t('Pi-hole antwortet nicht')}</Text>
          <Text style={styles.tileSub}>{t('Seiten im Haus laden evtl. nicht')}</Text>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable style={[styles.card, {marginTop: 9}]} onLongPress={onHide}>
      <View style={styles.row0}>
        <Text style={[styles.rowIcon, {marginRight: 10}]}>🛡️</Text>
        <View style={{flex: 1}}>
          <Text style={styles.rowTitle}>Pi-hole</Text>
          <Text style={styles.tileSub}>{on ? t('Werbefilter an') : t('Werbefilter aus')}</Text>
        </View>
        {on ? (
          <Pressable hitSlop={8} onPress={() => onCmd({d: 'pi_hole', sv: 'disable', e: i.id})}>
            <Text style={styles.link}>{t('5 Min. aus')}</Text>
          </Pressable>
        ) : null}
        <Switch
          value={on}
          onValueChange={v => onCmd({d: 'switch', sv: v ? 'turn_on' : 'turn_off', e: i.id})}
          trackColor={{false: colors.line, true: colors.neonGreen + '88'}}
          thumbColor={on ? colors.neonGreen : colors.iconMuted}
        />
      </View>
      {i.blk !== undefined || i.q !== undefined ? (
        <View style={styles.usage}>
          <View style={{flex: 1}}>
            <Text style={styles.speedVal}>{n0(i.blk)}</Text>
            <Text style={styles.tileSub}>{i.pct !== undefined ? t('heute geblockt ({p} %)', {p: i.pct}) : t('heute geblockt')}</Text>
          </View>
          <View style={{flex: 1}}>
            <Text style={styles.speedVal}>{n0(i.q)}</Text>
            <Text style={styles.tileSub}>{i.cl !== undefined ? t('Anfragen · {n} Geräte', {n: i.cl}) : t('Anfragen')}</Text>
          </View>
        </View>
      ) : null}
      {i.upd ? (
        // Update-Kasten (01.12., Entwurf docs/entwuerfe/zuhause-update-hinweis.png): Home Assistant kann Pi-hole nicht selbst aktualisieren
        <View style={styles.phUpd}>
          <Text style={styles.phUpdTitle}>{'↑ ' + (i.upd > 1 ? t('{n} Updates verfügbar', {n: i.upd}) : t('Update verfügbar'))}</Text>
          {(i.uv ?? []).map(v => (
            <Text key={v} style={styles.phUpdVer}>
              {v}
            </Text>
          ))}
          <Text style={styles.phUpdHow}>
            {t('Einspielen direkt am Pi-hole:')} <Text style={styles.phUpdCode}>pihole -up</Text> {t('eingeben. Dauert 2–3 Minuten, so lange kurz kein Internet im Haus.')}
          </Text>
          <Pressable onPress={() => openHelp('pihole-update')} hitSlop={8} accessibilityRole="link">
            <Text style={styles.phUpdLink}>{t('So geht’s ›')}</Text>
          </Pressable>
        </View>
      ) : null}
    </Pressable>
  );
}

function BlockSheet({devs, bottom, onSet}: {devs: HaNetDev[] | null; bottom: number; onSet: (d: HaNetDev, ok: boolean) => void}) {
  const [q, setQ] = useState('');
  const [mine, setMine] = useState<Record<string, boolean>>({}); // sofort umschalten, bis die neue Liste da ist
  const list = (devs ?? []).filter(d => d.sw && (!q || d.n.toLowerCase().includes(q.toLowerCase())));
  const row = (d: HaNetDev) => {
    const ok = mine[d.id] ?? d.ok !== false;
    return (
      <View key={d.id} style={styles.scanLi}>
        <View style={{flex: 1}}>
          <Text style={styles.scanName} numberOfLines={1}>
            {d.n}
          </Text>
          <Text style={[styles.tileSub, !ok && styles.red]}>{!ok ? t('gesperrt') : d.home ? t('online') : t('nicht zu Hause')}</Text>
        </View>
        <Switch
          value={ok}
          onValueChange={v => {
            setMine(m => ({...m, [d.id]: v}));
            onSet(d, v);
          }}
          trackColor={{false: colors.dangerBright, true: '#4fd17a'}}
          thumbColor="#fff"
          ios_backgroundColor={colors.dangerBright}
        />
      </View>
    );
  };
  const home = list.filter(d => d.home).sort((a, b) => a.n.localeCompare(b.n));
  const away = list.filter(d => !d.home).sort((a, b) => a.n.localeCompare(b.n));
  return (
    <View style={styles.sheet}>
      <View style={styles.grab} />
      <ScrollView contentContainerStyle={{paddingBottom: bottom + 24}} keyboardShouldPersistTaps="handled">
        <Text style={styles.sheetTitle}>{t('Internet sperren')}</Text>
        <Text style={[styles.emptyText, styles.left]}>{t('Gesperrte Geräte bleiben im WLAN, kommen aber nicht mehr ins Internet. Gilt sofort.')}</Text>
        <TextInput style={styles.search} value={q} onChangeText={setQ} placeholder={t('Gerät suchen')} placeholderTextColor={colors.textSecondary} />
        {!devs ? <Text style={[styles.emptyText, styles.left]}>{t('Lade Geräte …')}</Text> : null}
        {home.length ? <Text style={styles.sec}>{t('GERADE ZU HAUSE')}</Text> : null}
        {home.length ? <View style={styles.scanList}>{home.map(row)}</View> : null}
        {away.length ? <Text style={styles.sec}>{t('NICHT ZU HAUSE')}</Text> : null}
        {away.length ? <View style={styles.scanList}>{away.map(row)}</View> : null}
        <Text style={[styles.tileSub, {marginTop: 10}]}>{t('Grün = Internet erlaubt · Rot = gesperrt')}</Text>
      </ScrollView>
    </View>
  );
}

function PeopleSheet({devs, people, bottom, onChange}: {devs: HaNetDev[] | null; people: HomePerson[]; bottom: number; onChange: (p: HomePerson[]) => void}) {
  const [q, setQ] = useState('');
  const chosen = new Set(people.map(p => p.id));
  const others = (devs ?? []).filter(d => !chosen.has(d.id) && (!q || d.n.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => Number(b.home) - Number(a.home) || a.n.localeCompare(b.n));
  const nameOf = (id: string) => devs?.find(d => d.id === id)?.n || id;
  return (
    <View style={styles.sheet}>
      <View style={styles.grab} />
      <ScrollView contentContainerStyle={{paddingBottom: bottom + 24}} keyboardShouldPersistTaps="handled">
        <Text style={styles.sheetTitle}>{t('Wer wird angezeigt?')}</Text>
        <Text style={[styles.emptyText, styles.left]}>{t('Wähle die Handys, die oben unter „Zu Hause“ stehen sollen, und gib ihnen einen kurzen Namen. Gespeichert nur in deiner App.')}</Text>
        {people.length ? (
          <View style={[styles.scanList, {marginTop: 12}]}>
            {people.map(p => (
              <View key={p.id} style={styles.scanLi}>
                <Pressable hitSlop={8} onPress={() => onChange(people.filter(x => x.id !== p.id))} style={[styles.cb, styles.cbOn]}>
                  <Text style={styles.cbText}>✓</Text>
                </Pressable>
                <View style={{flex: 1}}>
                  <Text style={styles.tileSub} numberOfLines={1}>
                    {nameOf(p.id)}
                  </Text>
                  <TextInput
                    style={styles.nick}
                    defaultValue={p.n}
                    maxLength={20}
                    placeholder={t('Name')}
                    placeholderTextColor={colors.textSecondary}
                    onEndEditing={e => {
                      const n = e.nativeEvent.text.trim();
                      if (n && n !== p.n) {
                        onChange(people.map(x => (x.id === p.id ? {...x, n} : x)));
                      }
                    }}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : null}
        <TextInput style={styles.search} value={q} onChangeText={setQ} placeholder={t('Gerät suchen')} placeholderTextColor={colors.textSecondary} />
        {!devs ? <Text style={[styles.emptyText, styles.left]}>{t('Lade Geräte …')}</Text> : null}
        {others.length ? (
          <View style={[styles.scanList, {marginTop: 10}]}>
            {others.map(d => (
              <Pressable
                key={d.id}
                disabled={people.length >= 12}
                style={({pressed}) => [styles.scanLi, pressed && styles.pressed]}
                onPress={() => onChange([...people, {id: d.id, n: d.n.slice(0, 20)}])}>
                <View style={styles.cb} />
                <View style={{flex: 1}}>
                  <Text style={styles.scanName} numberOfLines={1}>
                    {d.n}
                  </Text>
                  <Text style={styles.tileSub}>{d.home ? t('online') : t('nicht zu Hause')}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Text style={[styles.tileSub, {marginTop: 10}]}>{t('Hinweis: Handys merken manchmal erst nach einigen Minuten, dass sie zu Hause sind.')}</Text>
      </ScrollView>
    </View>
  );
}

// Panikknopf (User 24.12., Entwurf docs/entwuerfe/panikknopf.png „Passt“): Sirene 3 s halten → heult sofort los (das Add-on
// stellt „laut“ + 10 Min. ein), Balken füllt sich und zählt herunter, loslassen = abbrechen; läuft sie, genügt ein Tipp zum Ausschalten.
const PANIC_MS = 3000;
const PANIC_RUN = 600e3;
const panicAt = new Map<string, number>(); // wann ich ausgelöst habe (nur Speicher, für „noch m:ss“)
function PanicCard({item: i, onCmd}: {item: HaItem; onCmd: (c: HaCmd) => void}) {
  const fill = useRef(new Animated.Value(0)).current;
  const [left, setLeft] = useState(0);
  const [, setNow] = useState(0);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const t0 = useRef(0);
  const offIn = useRef(0);
  const at = panicAt.get(i.id);
  const fresh = !!at && Date.now() - at < 15000; // bis der neue Stand vom Zuhause da ist
  const running = i.st === 'on' || fresh;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => () => {
    if (tick.current) clearInterval(tick.current);
  }, []);
  const stopTick = () => {
    if (tick.current) clearInterval(tick.current);
    tick.current = null;
    setLeft(0);
  };
  const start = () => {
    if (running) return;
    t0.current = Date.now();
    setLeft(3);
    tick.current = setInterval(() => setLeft(Math.max(1, Math.ceil((PANIC_MS - (Date.now() - t0.current)) / 1000))), 100);
    Vibration.vibrate(15);
    Animated.timing(fill, {toValue: 1, duration: PANIC_MS, easing: Easing.linear, useNativeDriver: false}).start(({finished}) => {
      if (!finished) return;
      stopTick();
      Vibration.vibrate(80);
      panicAt.set(i.id, Date.now());
      onCmd({d: 'siren', sv: 'turn_on', e: i.id});
      fill.setValue(0);
    });
  };
  const cancel = () => {
    if (!tick.current) return;
    stopTick();
    fill.stopAnimation();
    Animated.timing(fill, {toValue: 0, duration: 200, useNativeDriver: false}).start();
  };
  const width = fill.interpolate({inputRange: [0, 1], outputRange: ['0%', '100%']});
  if (running) {
    const rest = at ? Math.max(0, PANIC_RUN - (Date.now() - at)) : 0;
    const mmss = `${Math.floor(rest / 60e3)}:${String(Math.floor((rest % 60e3) / 1000)).padStart(2, '0')}`;
    const hhmm = at ? new Date(at).toLocaleTimeString(dateLocale(), {hour: '2-digit', minute: '2-digit'}) : '';
    return (
      <View style={[styles.card, ps.card, ps.run]}>
        <View style={styles.row0}>
          <View style={[ps.ico, {backgroundColor: PANIC_RED}]}>
            <Text style={ps.icoText}>🚨</Text>
          </View>
          <View style={{flex: 1}}>
            <Text style={[ps.title, {color: '#FF6B62'}]}>{t('Sirene läuft')}</Text>
            <Text style={styles.tileSub}>{at && rest > 0 ? t('Panikknopf · noch {t} Min.', {t: mmss}) : t('Panikknopf')}</Text>
          </View>
        </View>
        <Text style={ps.ex}>{(at ? t('Ausgelöst von dir um {t} Uhr.', {t: hhmm}) + ' ' : '') + t('Ein Tipp genügt zum Ausschalten.')}</Text>
        <Pressable
          onPressIn={() => (offIn.current = Date.now())}
          onPress={() => {
            // der Finger, der gerade 3 s gehalten hat, liegt noch hier – sein Loslassen darf nicht ausschalten
            if (at && offIn.current <= at) return;
            panicAt.delete(i.id);
            onCmd({d: 'siren', sv: 'turn_off', e: i.id});
          }}
          style={({pressed}) => [ps.btn, ps.off, pressed && styles.pressed]}>
          <Text style={[ps.btnText, {color: '#fff'}]}>{t('Ausschalten')}</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={[styles.card, ps.card]}>
      <View style={styles.row0}>
        <View style={ps.ico}>
          <Text style={ps.icoText}>🚨</Text>
        </View>
        <View style={{flex: 1}}>
          <Text style={ps.title}>{t('Panikknopf')}</Text>
          <Text style={styles.tileSub}>{i.n + ' · ' + t('bereit')}</Text>
        </View>
      </View>
      <Text style={ps.ex}>{t('3 Sekunden gedrückt halten: Die Sirene heult sofort los – laut, bis zu 10 Minuten oder bis du sie ausschaltest. Unabhängig von der Alarmanlage.')}</Text>
      <Pressable onPressIn={start} onPressOut={cancel} style={ps.btn}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {width, backgroundColor: PANIC_RED}]} />
        <Text style={[ps.btnText, left ? {color: '#fff'} : null]}>{left ? t('Halten … noch {n}', {n: left}) : t('3 Sek. halten')}</Text>
      </Pressable>
      {left ? <Text style={ps.foot}>{t('Loslassen = abbrechen. Der Balken ist voll, wenn die 3 Sekunden um sind.')}</Text> : null}
    </View>
  );
}
const PANIC_RED = '#FF453A';
const ps = StyleSheet.create({
  card: {marginTop: 9},
  run: {borderColor: PANIC_RED, borderWidth: 1.5, backgroundColor: 'rgba(255,69,58,0.12)'},
  ico: {width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,69,58,0.16)', alignItems: 'center', justifyContent: 'center', marginRight: 12},
  icoText: {fontSize: 22},
  title: {color: colors.textPrimary, fontSize: 18, fontWeight: '800'},
  ex: {color: colors.textPrimary, opacity: 0.85, fontSize: 14, lineHeight: 20, marginTop: 12, marginBottom: 14},
  btn: {height: 56, borderRadius: 16, borderWidth: 2, borderColor: PANIC_RED, overflow: 'hidden', alignItems: 'center', justifyContent: 'center'},
  off: {backgroundColor: PANIC_RED, borderWidth: 0},
  btnText: {color: '#FF6B62', fontSize: 17, fontWeight: '900'},
  foot: {color: colors.textSecondary, fontSize: 12.5, textAlign: 'center', marginTop: 9},
});

// Alarmanlage: Umschalten nur mit 2 s Halten (nicht aus Versehen); Sirene mit kurzem Tipp (User 24.12.)
function AlarmCard({item: i, onCmd}: {item: HaItem; onCmd: (c: HaCmd) => void}) {
  const armed = i.k === 'alarm' ? i.st.startsWith('armed') || i.st === 'triggered' : i.st === 'on';
  const label = i.k === 'alarm' ? (armed ? t('Scharf') : t('Unscharf')) : armed ? t('Sirene an') : t('Sirene aus');
  const action = i.k === 'alarm' ? (armed ? t('Unscharf schalten') : t('Scharf schalten')) : armed ? t('Ausschalten') : t('Einschalten');
  return (
    <View style={[styles.card, styles.alarm]}>
      <Text style={styles.alarmIcon}>🛡️</Text>
      <View style={{flex: 1}}>
        <Text style={styles.alarmTitle}>{label}</Text>
        <Text style={styles.tileSub}>{i.k === 'alarm' ? i.n + ' · ' + t('2 s halten') : i.n}</Text>
      </View>
      <Pressable
        delayLongPress={2000}
        onPress={i.k === 'siren' ? () => onCmd({d: 'siren', sv: armed ? 'turn_off' : 'turn_on', e: i.id}) : undefined}
        onLongPress={i.k === 'alarm' ? () => onCmd({d: 'alarm_control_panel', sv: armed ? 'alarm_disarm' : 'alarm_arm_away', e: i.id}) : undefined}
        style={({pressed}) => [styles.pill, pressed && styles.pillPressed]}>
        <Text style={styles.pillText}>{action}</Text>
      </Pressable>
    </View>
  );
}

function MediaSheet({item: i, onCmd, bottom}: {item: HaItem; onCmd: (c: HaCmd) => void; bottom: number}) {
  const on = isOn(i);
  const mp = (sv: string, x?: number | string) => onCmd({d: 'media_player', sv, e: i.id, ...(x !== undefined ? {x} : {})});
  return (
    <View style={styles.sheet}>
      <View style={styles.grab} />
      {/* so hoch wie nötig; bei vielen Sendern bis fast oben und dann scrollbar */}
      <ScrollView contentContainerStyle={{paddingBottom: bottom + 24}} bounces={false}>
      <View style={styles.sheetHead}>
        <View style={styles.sheetIcon}>
          <Text style={{fontSize: 22}}>{mediaIcon(i)}</Text>
        </View>
        <View style={{flex: 1}}>
          <Text style={styles.sheetTitle} numberOfLines={1}>
            {i.n}
          </Text>
          <Text style={styles.tileSub}>{on ? [t('An'), srcLabel(i.src), i.mute ? t('stumm') : ''].filter(Boolean).join(' · ') : t('Aus')}</Text>
        </View>
        <Pressable style={[styles.pwBig, on && styles.pwBigOn]} onPress={() => mp(on ? 'turn_off' : 'turn_on')} accessibilityLabel={on ? t('Ausschalten') : t('Einschalten')}>
          <Text style={[styles.pwBigText, on && styles.onText]}>⏻</Text>
        </Pressable>
      </View>
      {on && i.title ? (
        <View style={styles.now}>
          <Text style={styles.tileSub}>{t('Läuft gerade')}</Text>
          <Text style={styles.nowText}>{i.title}</Text>
        </View>
      ) : null}
      {on ? (
        <View style={styles.vol}>
          {i.mute !== undefined ? (
            <Pressable
              style={[styles.volBtn, i.mute && styles.muteOn]}
              onPress={() => mp('volume_mute', i.mute ? 0 : 1)}
              accessibilityLabel={i.mute ? t('Ton an') : t('Stumm')}>
              <Text style={styles.muteIcon}>{i.mute ? '🔇' : '🔊'}</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.volBtn} onPress={() => mp('volume_down')} accessibilityLabel={t('Leiser')}>
            <Text style={styles.volBtnText}>−</Text>
          </Pressable>
          <View style={styles.volTrack}>
            <View style={[styles.volFill, {width: `${Math.round((i.vol ?? 0) * 100)}%`}, i.mute && styles.volMuted]} />
          </View>
          <Pressable style={styles.volBtn} onPress={() => mp('volume_up')} accessibilityLabel={t('Lauter')}>
            <Text style={styles.volBtnText}>+</Text>
          </Pressable>
        </View>
      ) : null}
      {on && i.srcs?.length ? (
        <>
          <Text style={styles.sec}>{t('QUELLE')}</Text>
          <View style={styles.chips}>
            {i.srcs.map(s => (
              <Pressable key={s} style={[styles.chip, s === i.src && styles.chipOn]} onPress={() => mp('select_source', s)}>
                <Text style={[styles.chipText, s === i.src && styles.onText]}>{srcLabel(s)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      {i.fav?.length ? (
        <>
          {/* Favoriten aus dem Radio (User 01.11.): Tipp = Sender starten, schaltet das Radio auch ein */}
          <Text style={styles.sec}>{t('FAVORITEN (aus dem Radio)')}</Text>
          <View style={styles.grid}>
            {i.fav.map((f, n) => {
              const playing = on && !!i.title && i.title.toLowerCase().includes(f.toLowerCase());
              return (
                <Pressable key={n} style={({pressed}) => [styles.fav, styles.half, playing && styles.favOn, pressed && styles.pressed]} onPress={() => mp('play_preset', n + 1)}>
                  <Text style={styles.favName} numberOfLines={2}>
                    {f}
                  </Text>
                  <Text style={styles.tileSub}>{t('Platz {n}', {n: n + 1})}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
      </ScrollView>
    </View>
  );
}

const mediaIcon = (i: HaItem) => (/tv|fernseh|samsung/i.test(i.n + i.id) ? '📺' : /radio|kenwood|frontier/i.test(i.n + i.id) ? '📻' : '🔊');
const WEATHER: Record<string, string> = {
  sunny: '☀️ sonnig', 'clear-night': '🌙 klar', partlycloudy: '⛅ teils bewölkt', cloudy: '☁️ bewölkt', rainy: '🌧 Regen', pouring: '🌧 starker Regen',
  snowy: '❄️ Schnee', 'snowy-rainy': '🌨 Schneeregen', fog: '🌫 Nebel', windy: '💨 windig', lightning: '⚡ Gewitter', 'lightning-rainy': '⛈ Gewitter', hail: '🌨 Hagel',
};
const weatherText = (s: string) => {
  const w = WEATHER[s];
  return w ? w.slice(0, w.indexOf(' ') + 1) + t(w.slice(w.indexOf(' ') + 1)) : s;
};

const styles = StyleSheet.create({
  helpPill: {alignSelf: 'center', marginTop: 12, marginBottom: 4},
  helpLeft: {marginTop: 4, marginBottom: 12},
  newHead: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  joinWrap: {marginHorizontal: -14},
  authLost: {marginHorizontal: 0, marginTop: 4},
  container: {flex: 1, backgroundColor: colors.background},
  title: {color: colors.textPrimary, fontSize: 31, fontWeight: '800', letterSpacing: -0.8, paddingHorizontal: 16, marginTop: 6, marginBottom: 2},
  headRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  searchOrb: {marginTop: 8, marginRight: 2, borderRadius: 22},
  bellBadge: {position: 'absolute', top: -4, right: -6, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  bellBadgeText: {color: colors.onNeon, fontSize: 11, fontWeight: '900'},
  topCard: {flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, borderRadius: 24, paddingVertical: 14, paddingHorizontal: 16},
  tempLab: {color: colors.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 1.4},
  tempIn: {color: colors.textPrimary, fontSize: 36, fontWeight: '900', letterSpacing: -1},
  tempOut: {color: colors.textPrimary, fontSize: 26, fontWeight: '900', opacity: 0.85},
  tempLabRow: {flexDirection: 'row', alignItems: 'center'},
  tempHum: {color: colors.textSecondary, fontSize: 12.5, marginTop: 1},
  alertRed: {backgroundColor: 'rgba(255,59,48,0.14)', borderColor: '#FF3B30'},
  orbRow: {flexDirection: 'row', flexWrap: 'wrap', rowGap: 14},
  smallRow: {flexDirection: 'row', justifyContent: 'center', gap: 22, marginTop: 20, flexWrap: 'wrap'},
  smallRowGlas: {backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 10, rowGap: 14, boxShadow: 'inset 0px 1px 0px rgba(255,255,255,0.10)'},
  smallBtn: {flexDirection: 'row', alignItems: 'center', gap: 9, maxWidth: '48%'},
  smallLab: {color: colors.textPrimary, fontSize: 13, fontWeight: '800'},
  smallInfo: {color: colors.textSecondary, fontSize: 11},
  rcGlobe: {marginTop: 8, marginRight: 2, borderRadius: 26, boxShadow: '0px 6px 16px rgba(0,0,0,0.45)'},
  conn: {flexDirection: 'row', alignItems: 'center', marginHorizontal: 2, marginBottom: 12},
  connDot: {width: 7, height: 7, borderRadius: 4, marginRight: 6},
  connText: {fontSize: 12.5, fontWeight: '600', flexShrink: 1},
  orbGroup: {flexDirection: 'row', alignItems: 'center'},
  humans: {position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 4, textAlign: 'center', color: colors.textSecondary, fontSize: 12.5, fontWeight: '600', fontVariant: ['tabular-nums']},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4, marginTop: 16, marginBottom: 7, marginHorizontal: 2},
  alert: {backgroundColor: 'rgba(255,138,31,0.12)', borderWidth: 1.5, borderColor: '#FF8A1F', borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 6},
  alertText: {color: colors.textPrimary, fontSize: 14},
  alertBold: {color: '#FFB066', fontWeight: '800'},
  grid: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9},
  half: {width: '48.6%'},
  card: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 12},
  // Fehlerhinweise (24.11.)
  errCard: {backgroundColor: 'rgba(242,166,90,0.12)', borderColor: 'rgba(242,166,90,0.55)', borderWidth: 1.5, padding: 14, marginBottom: 10},
  errRed: {backgroundColor: 'rgba(226,59,59,0.12)', borderColor: 'rgba(226,59,59,0.55)'},
  errTitle: {color: colors.textPrimary, fontSize: 15.5, fontWeight: '800', marginBottom: 4},
  errText: {color: colors.statusBar === 'dark-content' ? '#8A5200' : '#FFC27A', fontSize: 13, lineHeight: 19},
  errRedText: {color: colors.statusBar === 'dark-content' ? '#A11D1D' : '#FF9C93'},
  errBtn: {height: 40, borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(242,166,90,0.55)', alignItems: 'center', justifyContent: 'center', marginTop: 10},
  errBtnText: {color: colors.textPrimary, fontSize: 14, fontWeight: '800'},
  errHelp: {color: colors.warning, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 12},
  errX: {color: colors.textSecondary, fontSize: 16, fontWeight: '700'},
  // neuer Kontakt (24.11.): Tür oder Fenster?
  newCard: {borderColor: colors.neonGreen, borderWidth: 1.5, padding: 14, marginBottom: 10},
  newTag: {color: colors.accentText, fontSize: 11, fontWeight: '900', letterSpacing: 1.5},
  newName: {color: colors.textPrimary, fontSize: 16, fontWeight: '800', marginTop: 4},
  newText: {color: colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 4},
  newRow: {flexDirection: 'row', gap: 8, marginTop: 12},
  newBtn: {flex: 1, height: 42, borderRadius: 12, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  newBtnText: {color: colors.onNeon, fontSize: 14, fontWeight: '800'},
  newLater: {flex: 0.8, backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.line},
  newLaterText: {color: colors.textPrimary, fontSize: 14, fontWeight: '700'},
  card0: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, overflow: 'hidden'},
  cardLabel: {color: colors.textSecondary, fontSize: 12.5},
  big: {color: colors.textPrimary, fontSize: 30, fontWeight: '800', letterSpacing: -0.5, marginTop: 3},
  hum: {color: '#7fc8ff', fontSize: 13, marginTop: 1},
  weather: {color: colors.textSecondary, fontSize: 13, marginTop: 1},
  li: {flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 13, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, gap: 10},
  liText: {color: colors.textPrimary, fontSize: 14.5, flex: 1},
  liVal: {color: colors.textSecondary, fontSize: 13.5},
  warn: {color: '#FF9F43', fontWeight: '800'},
  link: {color: colors.accentText, fontWeight: '800', fontSize: 13.5, marginRight: 4},
  dot: {width: 8, height: 8, borderRadius: 4},
  tile: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 12, minHeight: 100},
  tileOn: {backgroundColor: colors.neonGreen, borderColor: colors.accentText},
  tileIcon: {fontSize: 20},
  tileName: {color: colors.textPrimary, fontSize: 15, fontWeight: '800', marginTop: 8},
  tileSub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 2},
  onText: {color: colors.onNeon},
  onSub: {color: '#2c3a10'},
  pw: {position: 'absolute', right: 10, top: 10, width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', zIndex: 1},
  pwOn: {backgroundColor: 'rgba(0,0,0,0.15)'},
  rcGo: {position: 'absolute', right: 16, top: 12, fontSize: 22, color: colors.textSecondary},
  pwText: {color: colors.accentText, fontSize: 15, fontWeight: '900'},
  bar: {height: 6, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.18)', marginTop: 9, overflow: 'hidden'},
  barFill: {height: '100%', backgroundColor: colors.onNeon, borderRadius: 3},
  alarm: {flexDirection: 'row', alignItems: 'center', gap: 12},
  alarmIcon: {fontSize: 24},
  alarmTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '800'},
  pill: {borderWidth: 1.5, borderColor: colors.accentText, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 11},
  pillPressed: {backgroundColor: colors.neonGreen + '33'},
  pillText: {color: colors.accentText, fontWeight: '800', fontSize: 13},
  pressed: {opacity: 0.7},
  scanBtn: {borderWidth: 1.5, borderColor: colors.accentText, borderRadius: 16, paddingVertical: 12, alignItems: 'center', marginTop: 22},
  scanBtnText: {color: colors.accentText, fontWeight: '800', fontSize: 15},
  left: {textAlign: 'left'},
  radar: {width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: colors.accentText + '55', alignSelf: 'center', marginTop: 24, marginBottom: 8, alignItems: 'center', justifyContent: 'center'},
  radarIn: {width: 76, height: 76, borderRadius: 38, borderWidth: 2, borderColor: colors.accentText + '88', alignItems: 'center', justifyContent: 'center'},
  radarDot: {width: 24, height: 24, borderRadius: 12, backgroundColor: colors.neonGreen},
  scanCount: {color: colors.textPrimary, fontSize: 14, textAlign: 'center', marginVertical: 12},
  scanList: {backgroundColor: colors.background, borderRadius: 16, overflow: 'hidden'},
  scanLi: {flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line},
  scanIcon: {fontSize: 20, width: 26, textAlign: 'center'},
  scanName: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '700'},
  scanAdd: {backgroundColor: colors.neonGreen, borderRadius: 11, paddingVertical: 8, paddingHorizontal: 11},
  scanAddText: {color: colors.onNeon, fontWeight: '800', fontSize: 13},
  people: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  person: {flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12},
  personAway: {opacity: 0.5},
  personDot: {width: 10, height: 10, borderRadius: 5},
  personText: {color: colors.textPrimary, fontWeight: '700', fontSize: 14},
  row: {flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 9},
  row0: {flexDirection: 'row', alignItems: 'center'},
  rowIcon: {fontSize: 18},
  rowTitle: {color: colors.textPrimary, fontWeight: '800', fontSize: 15},
  red: {color: '#ff8a7a'},
  redRow: {borderColor: '#ff6b5b', borderWidth: 1.5},
  updRow: {borderColor: '#ECFF00', borderWidth: 1.5},
  speed: {flexDirection: 'row', gap: 14, marginTop: 9},
  sbar: {height: 5, borderRadius: 3, backgroundColor: colors.line, marginTop: 5, overflow: 'hidden'},
  sbarFill: {height: '100%', backgroundColor: colors.neonGreen},
  phUpd: {marginTop: 14, borderWidth: 1.5, borderColor: '#FF9A3C', backgroundColor: 'rgba(255,154,60,0.10)', borderRadius: 14, padding: 12},
  phUpdTitle: {color: '#FF9A3C', fontSize: 15, fontWeight: '800'},
  phUpdVer: {color: colors.textPrimary, fontSize: 13.5, marginTop: 4},
  phUpdHow: {color: colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 8},
  phUpdCode: {fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', color: colors.textPrimary, fontWeight: '700'},
  phUpdLink: {color: colors.textPrimary, fontSize: 14, fontWeight: '800', marginTop: 9},
  unit: {color: colors.textSecondary, fontSize: 13, fontWeight: '600'},
  speedVal: {color: colors.textPrimary, fontSize: 19, fontWeight: '900', marginTop: 2},
  usage: {flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingTop: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line},
  usageText: {color: colors.textPrimary, fontSize: 12.5},
  search: {marginTop: 12, backgroundColor: colors.background, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, color: colors.textPrimary, fontSize: 15},
  cb: {width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: colors.iconMuted, alignItems: 'center', justifyContent: 'center'},
  cbOn: {backgroundColor: colors.neonGreen, borderColor: colors.accentText},
  cbText: {color: colors.onNeon, fontWeight: '900', fontSize: 15},
  nick: {color: colors.accentText, fontSize: 15, fontWeight: '800', paddingVertical: 2},
  scanChev: {color: colors.textSecondary, fontSize: 22, fontWeight: '600'},
  helpStep: {flexDirection: 'row', gap: 10, marginTop: 12},
  helpNum: {width: 24, height: 24, borderRadius: 12, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  helpNumText: {color: colors.onNeon, fontWeight: '800', fontSize: 13},
  helpText: {flex: 1, color: colors.textPrimary, fontSize: 14.5, lineHeight: 20},
  helpOk: {marginTop: 20, backgroundColor: colors.neonGreen, borderRadius: 14, paddingVertical: 12, alignItems: 'center'},
  scanWait: {color: colors.textSecondary, fontSize: 12.5},
  scanOk: {color: '#4fd17a', fontSize: 16, fontWeight: '800'},
  hiddenRow: {alignSelf: 'center', marginTop: 22, paddingVertical: 8, paddingHorizontal: 14},
  hiddenText: {color: colors.accentText, fontSize: 14, fontWeight: '700'},
  hint: {color: colors.textSecondary, fontSize: 12.5, textAlign: 'center', marginTop: 22},
  empty: {alignItems: 'center', padding: 22, marginTop: 10, marginBottom: 12},
  pairBtn: {alignSelf: 'stretch', height: 52, borderRadius: 16, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 20},
  pairBtnText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  pairBtn2: {alignSelf: 'stretch', height: 46, borderRadius: 15, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 10},
  pairBtn2Text: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  pairOld: {color: colors.textSecondary, fontSize: 13, marginTop: 6, marginBottom: 8, marginLeft: 4},
  emptyHead: {color: colors.textPrimary, fontSize: 18, fontWeight: '800', marginTop: 12, textAlign: 'center'},
  emptyText: {color: colors.textSecondary, fontSize: 14.5, lineHeight: 20, textAlign: 'center', marginTop: 8},
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.55)'},
  kav: {flex: 1},
  dimmed: {opacity: 0.75},
  armWrap: {flexDirection: 'row', alignItems: 'center', gap: 6},
  subHead: {color: colors.textPrimary, fontSize: 16, fontWeight: '800'},
  pairCard: {flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, borderWidth: 1.5, borderColor: colors.neonGreen, backgroundColor: 'rgba(189,252,77,0.08)', padding: 12, marginTop: 12},
  pairOff: {borderColor: colors.line, backgroundColor: 'transparent', opacity: 0.7},
  stickCard: {flexDirection: 'column', alignItems: 'stretch', borderColor: '#FF9F43', backgroundColor: 'rgba(255,159,67,0.08)'},
  stickTop: {flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6},
  stickGo: {marginTop: 12, borderRadius: 14, backgroundColor: colors.neonGreen, paddingVertical: 13, alignItems: 'center'},
  stickGoText: {color: colors.onNeon, fontSize: 15, fontWeight: '900'},
  pairKick: {color: colors.accentText, fontSize: 11, fontWeight: '900', letterSpacing: 1.2},
  pairTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '800', marginTop: 2},
  fav: {backgroundColor: colors.surface, borderRadius: 12, padding: 10},
  favOn: {borderWidth: 2, borderColor: colors.accentText},
  favName: {color: colors.textPrimary, fontSize: 14, fontWeight: '700'},
  sheet: {maxHeight: '88%', backgroundColor: isGlass ? colors.sheet : colors.surfaceAlt, // deckend (Glas: vorher schien die Seite durch, 24.12.)
    borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 12, paddingHorizontal: 18, borderTopWidth: 1, borderColor: colors.line},
  grab: {width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 14},
  sheetHead: {flexDirection: 'row', alignItems: 'center', gap: 12},
  sheetIcon: {width: 48, height: 48, borderRadius: 14, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  sheetTitle: {color: colors.textPrimary, fontSize: 19, fontWeight: '900'},
  pwBig: {width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: colors.accentText, alignItems: 'center', justifyContent: 'center'},
  pwBigOn: {backgroundColor: colors.neonGreen},
  pwBigText: {color: colors.accentText, fontSize: 19, fontWeight: '900'},
  now: {marginTop: 14, backgroundColor: colors.background, borderRadius: 16, padding: 12},
  nowText: {color: colors.textPrimary, fontSize: 16, fontWeight: '700', marginTop: 2},
  vol: {flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14},
  volBtn: {width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center'},
  muteOn: {backgroundColor: colors.neonGreen},
  muteIcon: {fontSize: 18},
  volMuted: {opacity: 0.3},
  volBtnText: {color: colors.accentText, fontSize: 22, fontWeight: '800'},
  volTrack: {flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden'},
  volFill: {height: '100%', backgroundColor: colors.neonGreen},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 7},
  catHead: {flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4},
  back: {color: colors.accentText, fontSize: 34, fontWeight: '600', marginTop: -2},
  catTitle: {paddingHorizontal: 0, flex: 1, marginTop: 0},
  chipRow: {marginTop: 10, marginBottom: 12, marginHorizontal: -14},
  chipRowIn: {paddingHorizontal: 14, gap: 7},
  catChip: {borderRadius: 999, paddingVertical: 8, paddingHorizontal: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line},
  catTile: {minHeight: 108},
  catWarn: {borderColor: '#FF8A1F', borderWidth: 1.5},
  catChev: {position: 'absolute', right: 12, top: 10, color: colors.textSecondary, fontSize: 20, fontWeight: '600'},
  roomsLink: {alignSelf: 'center', marginTop: 18, paddingVertical: 6},
  roomsLinkText: {color: colors.accentText, fontWeight: '800', fontSize: 14.5},
  room: {color: colors.accentText, fontSize: 13, fontWeight: '800', marginTop: 4, marginBottom: 7, marginHorizontal: 2},
  roomBox: {marginBottom: 12},
  sum: {flexDirection: 'row', gap: 9, marginBottom: 6},
  sumBox: {flex: 1, paddingVertical: 10},
  sumNum: {color: colors.textPrimary, fontSize: 21, fontWeight: '900'},
  chip: {borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: colors.surface},
  chipOn: {backgroundColor: colors.neonGreen},
  chipText: {color: colors.textPrimary, fontSize: 13, fontWeight: '800'},
});
