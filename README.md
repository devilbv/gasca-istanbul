# Gașca la Istanbul pe VPS (Docker + Traefik)

Un singur container: servește aplicația și datele la `https://istanbul.webventure.digital`.
Server Node fără dependențe, datele într-un fișier JSON, actualizare în timp real.

## 1. DNS (hPanel → Domenii → webventure.digital → DNS)

Adaugă un record:

| Tip | Nume | Valoare | TTL |
|---|---|---|---|
| A | istanbul | 147.93.57.131 | 3600 |

Verifici cu `ping istanbul.webventure.digital`: trebuie să răspundă IP-ul VPS-ului.

## 2. Urci folderul pe VPS

De pe calculatorul unde ai descărcat arhiva:

```bash
scp gasca-istanbul-vps.zip root@147.93.57.131:/opt/
ssh root@147.93.57.131
cd /opt && unzip -o gasca-istanbul-vps.zip && mv gasca-vps gasca-istanbul && cd gasca-istanbul
nano .env        # schimbă doar GROUP_CODE
```

`.env` e deja completat pentru Traefik-ul tău (rețea `root_default`, certresolver `mytlschallenge`, entrypoints `web,websecure`, la fel ca la taskboard).

## 3. Pornești

```bash
docker compose up -d --build
docker logs gasca-istanbul        # „Gașca la Istanbul pe :3000 · cod grup: da · 9 înregistrări”
curl https://istanbul.webventure.digital/api/health
```

Gata: trimite în grup linkul `https://istanbul.webventure.digital` și codul.

## Utile

- Backup (date + poze): `docker cp gasca-istanbul:/data ./backup-$(date +%F)`
- Actualizare aplicație: înlocuiești `public/index.html`, apoi `docker compose up -d --build` (datele rămân în volum).
- Oprire după excursie: `docker compose down` (datele rămân) sau `docker compose down -v` (șterge și datele).

## Opțional: aplicația pe Vercel

Nu e nevoie, serverul servește deja aplicația. Dacă vrei totuși adresa de Vercel:
1. În `public/config.js` pui `apiUrl: "https://istanbul.webventure.digital"`.
2. În `.env` pui `ALLOWED_ORIGINS=https://numele-tau.vercel.app` și repornești containerul.
3. Din folderul `public`: `npx vercel --prod`.

## Actualizări prin GitHub

După ce proiectul e clonat din GitHub în `/opt/gasca-istanbul`, orice actualizare înseamnă:

```bash
cd /opt/gasca-istanbul && git pull && docker compose up -d --build
```

`.env` (codul grupului) și datele (volumul Docker) nu sunt în repo și nu sunt atinse de `git pull`.

## Ce face aplicația

- Program, Grup (anunțuri cu „Sunt aici”, sondaje cu un vot pe familie, telefoane), Mașini, Hartă (convoiul live), Bani (solduri pe familie), Locuri, Poze, Fraze, Info, Setări.
- Butonul roșu ₺: convertor lire ↔ lei ↔ euro, după cursul din Setări.
- Merge și fără internet: aplicația și ultimele date rămân în telefon, iar ce adaugi offline se trimite când revine internetul. Pozele și harta nouă au nevoie de internet.
- Pozele se micșorează în telefon înainte de urcare (max 1600 px, fără date GPS) și stau în volumul Docker, în `/data/photos`.

## Backup și actualizare automată

Instalare (o singură dată, după `git pull`):

```bash
cp /opt/gasca-istanbul/ops/gasca-istanbul.cron /etc/cron.d/gasca-istanbul && chmod 644 /etc/cron.d/gasca-istanbul
```

- La 5 minute: dacă pe GitHub e o versiune nouă, se aplică singură. Jurnal: `/var/log/gasca-autoupdate.log`.
- Zilnic la 03:30 (ora serverului): backup în `/opt/backups/gasca-istanbul`, păstrat 14 zile. Jurnal: `/var/log/gasca-backup.log`.

Restaurare dintr-un backup:

```bash
cd /tmp && tar -xzf /opt/backups/gasca-istanbul/istanbul-DATA.tar.gz
docker cp /tmp/data/. gasca-istanbul:/data/ && docker exec -u root gasca-istanbul chown -R node:node /data && docker restart gasca-istanbul
```

Oprire actualizare automată: `rm /etc/cron.d/gasca-istanbul` (oprește și backupul).
