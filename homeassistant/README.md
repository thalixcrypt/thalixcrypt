# thalixcrypt – Home-Assistant-Add-on

Quelle: `src/` (nutzt den Verschlüsselungs-Kern aus `../cipher/src`). Bauen: `npm install && node build.mjs`
→ `thalixcrypt/bot.js`. Das Add-on selbst ist der Ordner `thalixcrypt/` (Home Assistant baut das Docker-Bild auf dem Raspberry Pi).

Lokal testen: `THX_DATA=<ordner mit options.json> THX_HA_URL=ws://localhost:8123 THX_HA_TOKEN=… node thalixcrypt/bot.js`
