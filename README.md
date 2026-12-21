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

- Backup: `docker cp gasca-istanbul:/data/db.json ./backup-$(date +%F).json`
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
