# thalixcrypt für Home Assistant im Docker-Container

Für alle, die Home Assistant als Container betreiben und deshalb keine Add-ons haben.
Mit Home Assistant OS oder Supervised nimm bitte das Add-on: https://thalixcrypt.de/zuhause

1. **Laden:** `curl -fsSL https://thalixcrypt.de/docker/thalixcrypt-docker.tgz | tar xz && cd thalixcrypt-docker && cp .env.example .env && chmod 600 .env`
2. **Zugangsschlüssel anlegen:** In Home Assistant als Administrator auf dein Profil → Sicherheit → „Langlebige Zugangstoken“ → Token erstellen. Adresse und Token in die Datei `.env` eintragen.
3. **Starten:** `docker compose up -d --build`
4. **Verbinden:** In Home Assistant erscheint die Mitteilung „Mit thalixcrypt verbinden“. Den Code in der App unter „Zuhause“ eingeben. Er steht auch in `docker compose logs`.

**Update:** Schritt 1 ohne `cp` und `chmod` wiederholen, dann `docker compose up -d --build`. Deine `.env` und die Daten bleiben.

**Gut zu wissen**
- Der Token gibt vollen Zugriff auf Home Assistant. Er bleibt in deiner `.env` und wird nur an deinen Home Assistant geschickt.
- Ohne Supervisor gibt es keine Updates für Home Assistant selbst und keine Add-ons in der App.
- `network_mode: host` geht nur unter Linux. Unter Docker Desktop (Windows, Mac) findet die Gerätesuche nichts, Meldungen und Steuern gehen trotzdem.

---

# thalixcrypt for Home Assistant in a Docker container

For everyone running Home Assistant as a container, without add-ons.
On Home Assistant OS or Supervised please use the add-on: https://thalixcrypt.de/home/setup

1. **Download:** `curl -fsSL https://thalixcrypt.de/docker/thalixcrypt-docker.tgz | tar xz && cd thalixcrypt-docker && cp .env.example .env && chmod 600 .env`
2. **Create an access token:** In Home Assistant as an administrator: your profile → Security → Long-lived access tokens → Create token. Put address and token into `.env`.
3. **Start:** `docker compose up -d --build`
4. **Connect:** Home Assistant shows the notification “Connect with thalixcrypt”. Enter the code in the app under “Home”. It is also in `docker compose logs`.

**Update:** repeat step 1 without `cp` and `chmod`, then `docker compose up -d --build`. Your `.env` and data stay.

**Good to know**
- The token gives full access to Home Assistant. It stays in your `.env` and is only sent to your Home Assistant.
- Without a Supervisor there are no updates for Home Assistant itself and no add-ons in the app.
- `network_mode: host` only works on Linux. With Docker Desktop (Windows, Mac) the device search finds nothing; alerts and control still work.
