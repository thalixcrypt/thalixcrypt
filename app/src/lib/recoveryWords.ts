// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Rettungsschlüssel: 12 Wörter (Onboarding + nachträglich im Profil).
// Seit 13.10.: 1024 deutsche Wörter (ohne Umlaute/ß, damit es beim Abtippen keine Verwechslung gibt),
// Zufall aus crypto.getRandomValues (react-native-get-random-values, siehe crypto/setup.ts), nicht Math.random.
// 12 verschiedene Wörter aus 1024 ≈ 119 Bit – nicht zu erraten. Ältere Konten (alte 32-Wörter-Liste) funktionieren
// weiter, der Server kennt nur den Prüfwert. Die Reihenfolge ist egal (Wörter werden nicht nummeriert),
// aber Wörter sollten eindeutig bleiben (Test: test/recoveryWords.test.mjs).
export const WORDS = `
Abend Abenteuer Abfahrt Absatz Achse Acker Adler Ahorn Akkord Akte Alarm Album Allee Alpen Ameise Ampel Amsel
Anfang Angel Anker Anorak Antenne Antwort Anzug Apfel Apotheke Aquarium Arbeit Archiv Arena Armband Asche Ast
Atlas Atem Auge August Auster Auto Axt Bach Backe Bad Bagger Bahn Balkon Ball Ballon Banane Band Bank Bart
Basar Bass Bast Bau Bauer Baum Becher Becken Beere Beet Berg Besen Beton Bett Beutel Biber Biene Bild Birke
Birne Bison Blatt Blech Blei Blick Blitz Block Blume Bluse Boden Bogen Bohne Boje Boot Borke Bote Brief
Brille Brise Brot Brunnen Brust Buch Buche Bucht Burg Busch Butter Clown Comic Computer Dach Dachs Damm Dampf
Daumen Decke Deich Delfin Denkmal Diamant Dichter Distel Docht Dock Dohle Dom Donner Dorf Dorn Dose Drache
Draht Dreieck Drossel Duft Dunst Dusche Ebbe Ebene Echo Ecke Efeu Eiche Eichel Eidechse Eimer Einhorn Eis
Eisberg Elch Elefant Engel Ente Erbse Erde Ernte Esche Esel Eule Fabel Fabrik Fackel Faden Fahne Falke Falter
Farbe Farn Fass Faser Feder Fee Feier Feige Feld Fell Fels Fenster Ferien Ferne Fest Feuer Fichte Figur Film
Filter Finger Fink Fisch Flagge Flamme Flasche Fleck Fliege Flocke Floh Floss Flosse Flucht Flug Flur Fluss
Flut Fohlen Folie Form Forst Foto Frage Freund Frieden Frosch Frost Frucht Funke Furche Futter Gabel Galerie
Gans Garage Garn Garten Gasse Gast Gebirge Gedicht Gefieder Geige Geist Geld Gerste Geschenk Gesicht Gewitter
Giebel Gipfel Gips Giraffe Gitarre Glanz Glas Glocke Glut Gold Gondel Gras Grat Grenze Grille Groschen Grotte
Gruppe Gurke Gurt Hafen Hafer Hagel Hahn Hai Haken Halle Hals Hammer Hand Hang Harfe Harke Hase Hasel Haube
Haufen Haus Haut Hecht Hecke Hefe Heft Heide Held Helm Hemd Hengst Herbst Herd Herde Hering Herz Heu Himmel
Hirsch Hirse Hitze Hobel Hof Hohlweg Holz Honig Horizont Horn Hose Hotel Huhn Hummel Hummer Hund Hut Idee
Igel Imker Insel Insekt Iris Jacke Jagd Jaguar Jahr Joghurt Jubel Juli Juni Juwel Kabel Kachel Kaffee Kahn
Kakao Kalb Kalender Kamel Kamera Kamin Kamm Kammer Kanal Kanne Kante Kanu Kapelle Karte Kasse Kastanie Kasten
Kater Katze Kegel Keks Kelch Keller Kerze Kessel Kette Kiefer Kies Kiesel Kino Kirsche Kissen Kiste Klang
Klee Kleid Klinge Klippe Knopf Knoten Koch Koffer Kohl Kohle Komet Kompass Konzert Kopf Korb Korn Krabbe
Kraft Kragen Kran Kranich Kranz Krebs Kreide Kreis Kreuz Krone Krug Kuchen Kugel Kunst Kupfer Kurbel Kurve
Kutsche Labor Lachs Laden Lager Lamm Lampe Land Laterne Laub Lauch Lava Lawine Leder Legende Lehm Leine
Leiter Lerche Leuchtturm Licht Lied Linde Linie Linse Lippe Liste Loch Locke Logbuch Lokal Lorbeer Lotse
Luchs Luft Lupe Magnet Mai Mais Mantel Marder Marke Markt Marmor Maske Mast Matrose Mauer Maus Medaille Meer
Mehl Meise Melodie Melone Messer Metall Milch Minze Mittag Mohn Molch Mond Moor Moos Morgen Motor Motte
Muschel Museum Musik Nacht Nadel Nagel Nase Natur Nebel Nelke Nest Netz Nordpol Notiz Nudel Nuss Oase Obst
Ofen Ohr Oktober Olive Oper Orange Orchester Orgel Ort Osten Otter Ozean Paddel Paket Palast Palme Panda
Papier Pappel Park Pass Pause Pedal Pegel Pelz Pendel Perle Pfad Pfanne Pfau Pfeffer Pfeife Pfeil Pferd
Pflanze Pflaume Pflug Pfote Pilot Pilz Pinsel Planet Platz Plakat Polster Pony Posaune Post Pracht Preis
Prinz Pudel Puder Pullover Pult Pumpe Punkt Puppe Quader Qualle Quarz Quelle Quitte Rabe Rad Radio Rahmen
Rakete Rand Rasen Rathaus Raupe Regal Regen Reh Reifen Reise Reiter Rettich Rind Ring Rinne Rippe Ritter
Robbe Rock Roggen Rohr Rolle Rose Rost Rubin Ruder Ruine Rumpf Saal Saat Sack Saft Sage Sahne Saite Salat
Salbe Salz Samen Sand Sattel Satz Sauna Schaf Schal Schale Schatten Schatz Schaukel Schaum Schere Schiff
Schild Schilf Schlamm Schleife Schloss Schlucht Schnabel Schnecke Schnee Schnur Schrank Schraube Schritt
Schule Schuppe Schwalbe Schwamm Schwan See Segel Seide Seife Seil Senf Sense Sessel Sichel Sieb Signal Silber
Sirup Socke Sofa Sommer Sonne Spaten Spatz Specht Spiegel Spiel Spinne Spitze Sprung Spur Stab Stadion Stadt
Stahl Stall Stamm Stange Stapel Star Staub Stein Stern Stiefel Stier Stift Stirn Stock Stoff Storch Strand
Strauch Strauss Strom Stube Stuhl Sturm Suppe Tafel Tag Takt Tal Tanne Tanz Tapete Tasche Tasse Taste Tau
Taube Taucher Teich Teig Teller Teppich Tiger Tinte Tisch Titel Toast Tomate Ton Topf Tor Torte Traum Traube
Treppe Tresor Trichter Trommel Trompete Truhe Tuch Tulpe Tunnel Turm Tusche Uhr Ufer Ulme Umhang Unke Urlaub
Urwald Vase Veilchen Ventil Vers Vogel Vorhang Vulkan Waage Wabe Wagen Wal Wald Wall Walnuss Walross Wand
Wange Wanne Wappen Wasser Watte Weber Wecker Weg Weide Wein Weizen Welle Welt Werft Werk Wespe Weste Wetter
Wiese Wiesel Wildnis Wind Winkel Winter Wipfel Wirbel Wolf Wolke Wolle Wort Wunder Wurm Wurzel Yak Yacht Zahl
Zahn Zange Zapfen Zauber Zaun Zebra Zeder Zelt Zettel Ziege Ziegel Zimmer Zimt Zinn Zirkus Zitrone Zucker Zug
Zunge Zweig Zwerg Zwiebel Zylinder Abzweig Achat Adresse Agentur Ahle Akazie Alge Alphorn Amulett Anemone
Anis Aprikose Arche Aroma Artist Atoll Aula Avocado Bambus Banner Barke Baron Basilikum Batterie Bernstein
Besteck Bilanz Birkhuhn Bistro Blase Blockhaus Bohrer Bolzen Bonbon Bordstein Brombeere Bronze Brosche Bude
Bunker Buntspecht Chor Chronik Dackel Dattel Daune Delta Depot Detektiv Dialog Diele Dill Dirigent Domino
Dompfaff Dosis Dozent Drehbuch Dromedar Dschungel Dudelsack Dynamo Ehering Eisvogel Elster Emblem Empore
Energie Entwurf Enzian Episode Erbe Erdbeere Erker Expedition Fasan Fassade Federball Feldweg Ferkel Festung
Fiedel Flieder Flugzeug Forelle Fregatte Frisur Fuchs Fundament Funkturm Galopp Garbe Gaukler Gazelle Gecko
Gehege Geier Gelee Genie Geranie Gerberei Geysir Ginster Gletscher Globus Gnom Gong Granit Griff Gugelhupf
Gulasch Gummi Habicht Hagebutte Halbmond Halm Hamster Handwerk Harz Haselnuss Hauptstadt Heimat Heizung
Hermelin Heuschrecke Hibiskus Himbeere Hochland Holunder Hornisse Hufeisen Hydrant Indigo Ingwer Iltis Jasmin
Jongleur Jurte Kabine Kaktus Kalk Kamille Kaninchen Kapuze Karamell Karawane Karpfen Kartoffel Kegelbahn
Kerbel Kiebitz Kiwi Klarinette Klavier Klempner Knappe Knauf Koala Kobold Kokon Kokosnuss Kolibri Komma
Kondor Konfetti Koralle Kormoran Kosmos Krake Kreisel Krokus Kuckuck Kutter Labyrinth Lagune Lakritz Lametta
Landkarte Lasso Latte Lavendel Lebkuchen Lehne Leopard Libelle Limonade Lineal Lotus Lunte Lyrik Mammut
Mandarine Mandel Manege Mango Margerite Marine Marzipan Matratze Meteor Mikado Mimose Mineral Mispel Mixer
Modell Mokka Monsun Mosaik Muskat Mustang Narzisse Nashorn Navigator Nilpferd Nougat Oboe Ocker Opal Orchidee
Orkan Oval Palette Pampelmuse Panorama Papagei Paprika Parade Pastete Pavillon Pelikan Pergament Petersilie
Pfannkuchen Pfingstrose Pflaster Pinguin Pinie Pinzette
`
  .trim()
  .split(/\s+/);

const rng = (globalThis as unknown as {crypto: {getRandomValues(a: Uint32Array): Uint32Array}}).crypto;

function randomIndex(n: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / n) * n; // ohne Verzerrung
  do {
    rng.getRandomValues(buf);
  } while (buf[0] >= limit);
  return buf[0] % n;
}

export function makeRecoveryWords(): string[] {
  const pool = [...WORDS];
  const out: string[] = [];
  for (let i = 0; i < 12; i++) {
    out.push(pool.splice(randomIndex(pool.length), 1)[0]);
  }
  return out;
}
