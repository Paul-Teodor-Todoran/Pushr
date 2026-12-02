# Arhitectura implementată

## Scopul incrementului

Pushr este un monolit modular cu frontend separat: React/TypeScript/Tailwind, API REST Express/TypeScript și PostgreSQL. Incrementul livrează conturi/profil, catalog și PR tracking bazat pe sesiuni rapide cu un exercițiu. Păstrează stack-ul și regulile RB-01–06; planificarea din documentația inițială nu este încă implementată. Nu există servicii simulate în fluxul aplicației.

```mermaid
flowchart LR
    Browser[React + TypeScript + Tailwind]
    Router[React Router: cont, dashboard, catalog, PR, sesiuni, profil]
    Charts[Recharts + tabel accesibil]
    HTTP[Express /api/v1]
    Guard[JWT + sesiune DB + Origin + CSRF]
    Auth[Conturi / scrypt]
    Catalog[Catalog / filtre / paginare]
    Sessions[Sesiuni / serii / finalizare]
    Progress[Recorduri / agregări SQL]
    DB[(PostgreSQL)]
    Browser --> Router
    Router --> Charts
    Router <-->|JSON, cookie HttpOnly| HTTP
    HTTP --> Guard
    Guard --> Auth & Catalog & Sessions & Progress
    Auth & Catalog & Sessions & Progress --> DB
```

## Componente

| Componentă | Fișiere / responsabilitate |
| --- | --- |
| Interfață | `frontend/src/pages/`: formulare, pagini, filtre, sesiuni, profil și stări de încărcare/eroare/listă goală. Catalogul afișează exclusiv text, fără imagini. |
| Navigare și layout | `main.tsx`: pagini private, revenire după login, sidebar desktop și navigare inferioară mobilă. Pagina Recorduri este încărcată separat pentru a amâna încărcarea Recharts. |
| Client API | `api.ts`: fetch same-origin, erori structurate, token CSRF numai în memorie, invalidarea contului la expirarea sesiunii. Nu persistă rezultate sau JWT în browser. |
| Autentificare UI | `auth.tsx`: restabilește profilul și CSRF după reîncărcare; eroarea de rețea are reîncercare distinctă de utilizator neautentificat. |
| Strat HTTP | `backend/src/app.ts`, `http.ts`: parsare JSON, Helmet, Origin, garduri de autentificare/CSRF, request ID, coduri HTTP și erori fără stack trace. |
| Conturi | `modules/auth.ts`: register/login/logout, profil, sesiuni, hash adaptiv și limitare autentificare. |
| Catalog | `modules/catalog.ts`: filtre cumulative, căutare literală fără wildcard-uri și paginare. |
| Sesiuni | `modules/sessions.ts`: sesiune rapidă, salvare/reluare/ștergere serii, snapshot nume, finalizare și evenimente PR. |
| Progres | `modules/progress.ts`: recorduri curente și agregări din sesiunile finalizate. |
| Date | `database/`: pool `pg`, tranzacții, runner de migrații și seed. Interogări parametrizate și constrângeri DB. |

## Flux complet și tranzacții

1. Utilizatorul se înregistrează. API-ul validează și salvează contul; înregistrarea nu autentifică automat.
2. Login verifică hash-ul, creează sesiunea DB și setează JWT-ul în cookie. Răspunsul conține profilul și tokenul CSRF.
3. Browserul cere exercițiile și creează o sesiune rapidă prin `POST /sessions` cu `exerciseId`. Sesiunea și copia numelui exercițiului sunt create atomic.
4. Fiecare serie se salvează prin PUT idempotent. UPDATE/DELETE blochează rândul sesiunii și permit editarea numai în `in_progress`. Reîncărcarea citește datele din DB; rândurile nesalvate sunt marcate și protejate cu avertizare la navigare.
5. Finalizarea blochează sesiunea cu `FOR UPDATE`, verifică existența seriilor, alege maximul și prima serie la egalitate. Advisory lock pe utilizator–exercițiu serializează sesiunile concurente, inclusiv primul PR. `UNIQUE` și upsert-ul condiționat impun un singur record curent și actualizare numai la greutate strict mai mare.
6. Actualizarea PR, evenimentul și `completed_at` se salvează într-o singură tranzacție. O eroare anulează toate modificările finalizării, păstrând seriile salvate anterior. Repetarea finalizării returnează evenimentele deja salvate.
7. Recordurile, istoricul, dashboard-ul și graficul citesc datele contului autentificat. Graficul are tabel complementar. Nu se afișează puncte sau performanțe fictive.

## Autentificare și protecție

- Hash scrypt cu salt aleator de 16 bytes, N=32768, r=8, p=1 și cheie de 64 bytes; comparație cu `timingSafeEqual`. Pentru email necunoscut se execută aceeași verificare costisitoare pe un hash dummy.
- JWT HS256 semnat, issuer/audience explicite, UUID pentru utilizator și sesiune, expirare 60 minute. Fiecare cerere verifică și sesiunea nerevocată/neexpirată din PostgreSQL.
- Cookie `pushr_session`, `HttpOnly`, `SameSite=Lax`, path `/api/v1`; `Secure` în producție. Logout revocă sesiunea și elimină cookie-ul. Nu există refresh tokens.
- Toate scrierile, inclusiv register/login, verifică `Origin` exact cu `APP_ORIGIN`. Scrierile autentificate cer `X-CSRF-Token`. Tokenul este derivat cu HMAC din ID-ul sesiunii, iar DB păstrează doar hash-ul său. `GET /auth/csrf` îl recuperează după reload fără a roti sesiunea.
- Răspunsuri API `Cache-Control: no-store`; limită JSON 16 KB; validare Zod și SQL parametrizat. Conturile și datele private nu acceptă un `userId` ales de client.
- Register/login împart limita de 20 de cereri/15 minute/IP per proces. Contorul nu este distribuit și se resetează la restart; pentru scalare se va folosi un store partajat. Configurația curentă nu are `trust proxy`: în spatele proxy-ului, IP-ul poate fi cel al proxy-ului. Configurarea IP-ului real trebuie adaptată infrastructurii înainte de expunere publică.
- Loguri JSON: ID cerere, metodă, cale, status, durată. Fără corp, parole, emailuri sau cookie-uri. Erorile interne au mesaj generic.

## Rulare și comunicare

Dezvoltare: Vite la `http://localhost:5173`, proxy `/api` spre Express `127.0.0.1:3001`, PostgreSQL la portul configurat. Originile alternative sunt respinse intenționat. Configurația este încărcată din `.env` la rădăcină sau din mediul procesului.

Build: `backend/dist` și `frontend/dist`. `npm start` servește interfața și API-ul prin Express sub aceeași origine. În public este necesar reverse proxy HTTPS și configurarea originii/secretului. API-ul ascultă pe loopback; niciun furnizor de găzduire nu este ales sau configurat.

Migrațiile sunt comenzi explicite, nu rulează implicit la pornirea API-ului. Runner-ul folosește tranzacție și advisory lock; `schema_migrations` înregistrează fișierele executate. Seed-ul poate fi repetat. `db:local` este doar un launcher de dezvoltare pentru un PostgreSQL real, cu date persistente; API-ul folosește același driver ca pentru Docker sau o bază administrată.

## Limite

Planificarea și logger-ul cu mai multe exerciții nu sunt livrate. Statisticile sunt pentru întreaga activitate, cu maxim/volum/sesiuni pe zi pentru exercițiul selectat, grupate în fusul orar al profilului. Selectarea intervalelor și frecvența săptămânală din MVP sunt viitoare. Nu există editare după finalizare, funcționare offline, recuperare parolă, verificare email sau backup automat. Testele de integrare probează tranzacții și izolare; nu certifică performanța sau compatibilitatea vizuală în toate browserele.
