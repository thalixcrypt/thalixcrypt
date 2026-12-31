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

// Englisch (29.12.2026, Fund beim Durchspielen als englischer Nutzer: „Schlucht“ und „Nelke“ zum Abschreiben): eigene Liste,
// ebenfalls 1024 einfache Wörter. Gilt für alle App-Sprachen außer Deutsch. Der Server kennt nur den Prüfwert → alte
// Schlüssel mit deutschen Wörtern gehen weiter.
export const WORDS_EN = `
acorn acrobat actor adventure airport alarm album alley almond alphabet amber anchor angel animal ankle answer
antelope apple apricot apron aquarium arch arena armchair arrow artichoke artist asteroid atlas atom attic autograph
autumn avocado axle baboon backpack badge badger bagel bakery balcony bamboo banana bandage banjo bank barbecue barn
barrel basil basket bassoon beach beacon beagle beam bean bear beard beaver bedroom beetle bell belt bench berry
bicycle bird birthday biscuit bison blackbird blanket blender blizzard blossom blouse blueberry blueprint board boat
bobcat bonfire book bookcase boomerang boot border bottle boulder bouquet bowl bowtie box boxer bracelet branch
brass bread breeze brick bridge broccoli bronze brook broom brother brush bubble bucket buckle budget buffalo bugle
builder bulb bulldozer bumper bunny bus butter butterfly button cabbage cabin cable cactus cafe cake calendar camel
camera camp canal canary candle candlestick candy canoe canvas canyon cape captain caramel caravan cardinal cargo
carnival carpet carrot cart cartoon cashew castle cat caterpillar cattle cauliflower cave ceiling celery cello
cement center cereal chain chair chalk chameleon champion chandelier channel chapel chapter charcoal cheese cheetah
chef cherry chess chestnut chimney chipmunk chive chocolate cider cinema cinnamon circle circus citrus city clarinet
classroom clay cliff clock closet cloud clover clown coach coal coast coaster cobbler cobra cocoa coconut coffee
coin colander collar comb comet comic compass computer concert conductor cookie copper coral cork corner cosmos
cottage couch cougar country cousin cover coyote crab cradle crane crate crater crayon cream creek cricket crocodile
croissant crossword crow crown cruise crystal cube cuckoo cucumber cupboard cupcake currant curtain cushion cyclone
cymbal daisy dancer dandelion dawn daylight decimal deck deer delta dentist desert desk dessert diagram diamond
diary dice digger dinner dinosaur diver dock doctor dog doll dolphin dome domino donkey door doorbell dough dragon
dragonfly drawer dream dress drizzle drum duck dumpling dune dust eagle earth easel echo eclipse eggplant elbow
electron elephant elevator elk ember emerald emu engine envelope espresso estuary evening evergreen explorer eyebrow
fabric factory fairy falcon family farmer feather fence fern ferret ferry festival fiber fiddle field fig finch
finger fire firefly fireplace firewood fish fjord flag flame flamingo flannel flashlight flask flock flood floor
flour flower flute foam fog folder footprint forest fork fossil fountain fox frame freezer friend frog frost fruit
fudge funnel furnace gadget galaxy gallery garage garden garlic gate gazelle gecko gem geyser giant ginger giraffe
glacier glass glider globe glove glue goat goblet gold golf gondola goose gopher gorilla grain granite grape
grapefruit grasshopper gravel gravity greenhouse grill guitar gull guppy gutter gym hail hallway hammer hamster
handle harbor hare harvest hat hawk hazel hazelnut headlight heart hedge hedgehog helmet hen herb heron hibiscus
highway hiker hill hippo holiday hollow honey hook hopscotch horizon hornet hotel hour hourglass house hummingbird
hunter hut hydrant hyena iceberg icicle igloo iguana index ink inkwell insect iris iron ivory ivy jackal jacket
jaguar jam jar jasmine jelly jellyfish jersey jewel jigsaw journal journey judge juggler juice jukebox jungle
juniper kangaroo kayak kelp kernel ketchup kettle keyboard keyhole kingdom kingfisher kiosk kitchen kite kitten kiwi
knee knight knob koala label ladder ladle ladybug lagoon lake lantern laptop lark lasso laundry lava lavender lawn
leaf leather lemon lemonade lemur lentil leopard letter lettuce library lighthouse lightning lilac lily lime
limestone linen lion lizard llama lobster locker locket log lotus lullaby lumber lynx macaroni machine mackerel
magnet magpie mammoth mandolin mango mansion maple marigold market marmalade marsh mask mattress meadow medal melody
melon mermaid metal meteor midnight milk milkshake mill minnow mint mirror mitten model mole mongoose monkey monsoon
moose morning mosaic moss motel moth motor mountain mouse muffin mug mulberry mural muscle museum mushroom music
mustard napkin nature necklace nectar needle neighbor nest newt nickel night noodle north nose notebook novel number
nurse nut nutmeg oak oasis oatmeal oboe ocean octopus office olive omelet onion opera orange orbit orchard orchid
organ origami ostrich otter oven owl package paddle painter palace palm pancake panda panel panther papaya paper
paprika parachute parade parakeet parcel parrot parsley pasta pastry patchwork path patio peach peacock pearl pebble
pelican pencil penguin pepper peppermint perfume periscope petal pheasant piano pickle picnic pigeon pillow pilot
pine pineapple pinecone pirate pistachio pizza planet plank plate platform platypus plow plum pocket poet polar
polish pomegranate pond pony poodle popcorn poppy porch porcupine portrait possum postcard potato pottery powder
prairie present pretzel prince prism projector propeller pudding puddle pumpkin puppet puppy purple puzzle pyramid
quail quarry quartz quicksand quilt quiver raccoon radar radish raft railway rain rainbow raisin rake ranch
raspberry rattle raven recipe reef rhino rhubarb ribbon rice river road robin robot rocket rooster rose rowboat ruby
rudder ruler saddle safari saffron sailor salad salmon salt sandal sandcastle sandwich sapphire satellite saturn
sauce saxophone scallop scarf school scissors scooter scorpion screw sculptor seagull seahorse seal season seaweed
seed seesaw sequoia sesame shadow shampoo shark sheep shelf shell shepherd shield shirt shoe shovel shower shrimp
shuttle signal silk silver singer sink skate sketch skirt skylark skyscraper sled sleeve slipper sloth smoke snail
snake sneaker snorkel snow snowflake snowman soap soccer sock sofa spaghetti sparrow spatula spice spider spinach
spiral sponge spoon sprout spruce square squash squid squirrel stable stadium staircase stamp star starfish station
statue steam sticker stone stool stopwatch storm stove strawberry street string studio submarine subway sugar
suitcase summer sundial sunflower sunrise sunset surfer swallow swamp swan sweater swing syrup table tadpole tailor
tambourine tangerine tango tape tapestry target tavern taxi teacher teapot teaspoon telescope temple tennis tent
termite terrace theater thimble thistle thread thumb thunder tiger timber toadstool toast toaster tomato tongue
toolbox tooth topaz torch tornado tortoise toucan towel tractor traffic trail train trampoline treasure tree
treehouse triangle tricycle trophy trousers truck truffle trumpet tuba tugboat tulip tuna tundra tunnel turban
turkey turnip turtle tuxedo twig twilight typewriter unicorn uniform universe valley vanilla vase velvet vessel vine
vinegar viola violet violin visitor volcano voyage waffle wagon waiter wallet walrus wardrobe warehouse watch water
waterfall watermelon wax weasel weather weaver wedding whale wheat wheel wheelbarrow whistle wildflower willow
windmill window winter wizard wolf wombat wood woodpecker wool workshop wreath wrench xylophone yacht yard yarn
yogurt yolk zebra zeppelin zipper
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

export function makeRecoveryWords(lang: string = 'de'): string[] {
  const pool = [...(lang === 'de' ? WORDS : WORDS_EN)];
  const out: string[] = [];
  for (let i = 0; i < 12; i++) {
    out.push(pool.splice(randomIndex(pool.length), 1)[0]);
  }
  return out;
}
