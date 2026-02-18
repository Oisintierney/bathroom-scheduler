# Tierney's Shower Cleaning Rotation (MariaDB + Node/Express + Prisma)

QR-vriendelijke app voor 1 huishouden om bij te houden wie de douche moet schoonmaken.

## Vast ingestelde setup

- Huishouden: `Tierney's Cleaning Schedule`
- Leden: Ryndellionio → Oisin → John → Carl → Thijn
- Laatst schoongemaakt door Ryndellionio op `2026-01-20`
- Volgende beurt opent `2026-01-27`, deadline `2026-02-03`

De seed gebeurt automatisch bij server start (geen handmatige setup).
Aanpassen kan via `backend/src/config.ts`.

## Regels

- Als iemand afrondt op datum **X**:
  - De volgende beurt opent op **X + 7 dagen**.
  - Deadline is **X + 14 dagen**.

## Snel starten

### 1) Alles in 1 commando (lokale backend)

PowerShell (Windows):

```powershell
powershell -ExecutionPolicy Bypass -File .\dev.ps1
```

Bash (macOS/Linux/WSL):

```bash
./dev.sh
```

Dit start MariaDB via Docker, zet `backend/.env` klaar, installeert dependencies, en start de backend.

### Of stap-voor-stap

### 1) MariaDB starten

```bash
docker compose up -d
```

Adminer draait op `http://localhost:8080`.

- System: **MySQL**
- Server: **db** (als je Adminer via docker gebruikt) of **127.0.0.1** (als je lokaal verbindt)
- Username: `bathroom`
- Password: `bathroompass`
- Database: `bathroom`

### 2) Backend starten

```bash
cd backend
cp .env.example .env
npm install
npm run db:push
npm run dev
```

Open daarna: `http://localhost:3000`

Bij het openen zie je meteen de status en de rotatie. Kies je naam om te kunnen afvinken.

## VM / internet (aanrader)

Gebruik Docker op je VM met Caddy voor HTTPS.

1) Zet je domein naar de VM IP (A/AAAA record).
2) Open firewall poorten 80 en 443.
3) Start de stack:

```bash
DOMAIN=your-domain.example.com JWT_SECRET=change-me docker compose -f docker-compose.vm.yml up -d
```

Zonder domein kun je tijdelijk alleen HTTP gebruiken:

```bash
DOMAIN=:80 docker compose -f docker-compose.vm.yml up -d
```

Dan is de app bereikbaar via `http://<VM-IP>`.

Tip: verander `JWT_SECRET` naar een lange random string.

### VM zonder domein (IP + HTTP)

Als je Plesk of een andere webserver op poort 80/443 draait, gebruik dan een aparte poort:

```bash
JWT_SECRET=change-me docker compose -f docker-compose.vm.ip.yml up -d
```

Open poort 3000 in je VM firewall en ga naar `http://<VM-IP>:3000`.

## Scripts

- `npm run dev` – start de API + serveert de frontend
- `npm run db:push` – maakt/actualiseert tabellen vanuit Prisma schema (geen migrations)
- `npm run db:studio` – Prisma Studio

## Structuur

- `backend/src` – Express API
- `backend/prisma/schema.prisma` – database schema
- `backend/public` – simpele frontend (vanilla HTML/JS)

## Let op

Security is bewust simpel gehouden (JWT zonder wachtwoord) en bedoeld voor lokaal gebruik.
