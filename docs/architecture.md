# Arhitectura Pushr

Prima parte descrie componentele comune și sesiunile rapide. [Planificarea și calendarul](#planificare-și-calendar) extind acest flux.

## Scopul incrementului

Pushr este un monolit modular cu frontend separat: React/TypeScript/Tailwind, API REST Express/TypeScript și PostgreSQL. Modulele pentru conturi, catalog, programe, sesiuni, progres, calendar și asocieri folosesc aceeași bază de date. Nu există servicii simulate în fluxul aplicației.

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
| Interfață | `frontend/src/pages/`: formulare, pagini, filtre, sesiuni, profil și stări de încărcare/eroare/listă goală. Componenta `ExerciseGuide` afișează descrierea locală și cere fotografiile direct de la `raw.githubusercontent.com/yuhonas/free-exercise-db/` folosind o revizie fixă. O eroare de încărcare a fotografiilor lasă accesibile descrierea și comenzile GIF. |
| Navigare și layout | `main.tsx`: pagini private, revenire după login, sidebar desktop și navigare inferioară mobilă. Paginile Recorduri și Progres sunt încărcate separat pentru a amâna încărcarea Recharts. |
| Client API | `api.ts`: fetch same-origin, erori structurate, token CSRF numai în memorie, invalidarea contului la expirarea sesiunii. Nu persistă rezultate sau JWT în browser. |
| Autentificare UI | `auth.tsx`: restabilește profilul și CSRF după reîncărcare; eroarea de rețea are reîncercare distinctă de utilizator neautentificat. |
| Strat HTTP | `backend/src/app.ts`, `http.ts`: parsare JSON, Helmet, Origin, garduri de autentificare/CSRF, request ID, coduri HTTP și erori fără stack trace. |
| Conturi | `modules/auth.ts`: register/login/logout, profil, sesiuni, hash adaptiv și limitare autentificare. |
| Catalog | `modules/catalog.ts` oferă filtre cumulative, căutare literală și paginare. |
| ExerciseDB | `modules/exercise-db.ts` validează filtrele și rezultatele, apelează numai `oss.exercisedb.dev` și limitează așteptarea la 7 secunde. Browserul încarcă GIF-uri de pe `static.exercisedb.dev`. Indisponibilitatea serviciului extern afectează doar catalogul extern și demonstrațiile. |
| Sesiuni | `modules/sessions.ts`: sesiuni rapide și planificate, salvare/reluare/ștergere serii, snapshot nume, finalizare și evenimente PR. |
| Planificare | `modules/programs.ts` și `modules/calendar.ts` gestionează programe, șabloane, ținte și programări. |
| Asocieri | `modules/associations.ts` verifică participanții și stabilește titularul în tranzacția cererii. |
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

Nu există editare după finalizare, funcționare offline, recuperare parolă, sau verificare email. Profilul opțional `backup` din Compose creează arhive PostgreSQL zilnice și permite o restaurare de probă. Testele de integrare probează tranzacții și izolare; nu certifică performanța sau compatibilitatea vizuală în toate browserele.

## Planificare și calendar

Extensiile păstrează monolitul modular, API-ul REST și baza PostgreSQL. [Modelul extins](data-model.md#modelul-extins) definește relațiile, iar [contractele API](data-model.md#contracte-api-extinse) separă operațiile personale de operațiile antrenorului pentru un client.

```mermaid
flowchart LR
    Personal[Programe și calendar personal] --> API[API REST și autentificare]
    Coach[Clienți și calendarul clientului] --> API
    API --> Access[Autorizare pe operație și titular]
    Access --> Links[Invitații și asocieri]
    Access --> Plans[Programe și ținte]
    Access --> Calendar[Calendar]
    Access --> Sessions[Sesiuni și istoric]
    Access --> Progress[Progres personal]
    Calendar --> Plans
    Calendar --> Sessions
    Links & Plans & Sessions & Progress --> DB[(PostgreSQL)]
```

### MVP — planificare, înregistrare și progres

| Etapă | Componente și responsabilități |
| --- | --- |
| I3 — Planificare | Editorul E-06 folosește catalogul E-04. Modulul de programe verifică titularul, ordinea zilelor și exercițiilor și țintele pozitive. Salvează întregul program sau anulează operația (UC-02). |
| I4 — Sesiuni și istoric | Din E-07, titularul pornește sau reia o sesiune în E-08. Modulul de sesiuni copiază ziua și exercițiile în ordinea afișată. E-10 și E-11 folosesc datele sesiunii, inclusiv după editarea programului (UC-03). |
| I5 — PR și progres | Finalizarea calculează separat maximul fiecărui exercițiu și păstrează tranzacția comună pentru sesiune, PR-uri și evenimente. E-09 și E-12 folosesc intervale în fusul titularului și frecvențe calculate din sesiuni distincte finalizate (UC-04). |

La pornirea directă dintr-o zi, serverul blochează ziua și caută o sesiune în curs a titularului pentru acea zi, fără programare. Dacă există, o returnează pentru reluare. În caz contrar, creează sesiunea și copia completă a țintelor în aceeași tranzacție. Editorul folosește aceeași blocare la modificarea zilei. Sesiunile rapide își păstrează fluxul separat.

### După MVP — calendar personal (UC-05)

Calendarul E-13 este disponibil fiecărui cont. Modulul de calendar combină programările cu sesiunile existente. O programare fără sesiune are starea de afișare „Planificat”. După pornire, starea provine din sesiunea legată. O sesiune rapidă apare direct în calendar, chiar dacă titularul nu a creat niciun program.

1. Utilizatorul alege o zi de program și o dată. API-ul verifică apartenența zilei la programul titularului și salvează programarea, fără serii, evenimente PR sau modificări ale statisticilor.
2. La pornire, API-ul verifică titularul, blochează programarea și citește ziua în aceeași tranzacție cu salvarea copiei. Două programări ale aceleiași zile pot avea sesiuni distincte. Două cereri pentru aceeași programare primesc aceeași sesiune.
3. Mutarea și anularea verifică sub aceeași blocare că sesiunea nu a început. Dacă pornirea a avut loc prima, modificarea primește 409. Dacă anularea a avut loc prima, pornirea primește 404.
4. Reluarea și finalizarea folosesc fluxul din I4–I5. Calendarul deschide rezultatul din E-11 prin ID-ul sesiunii. Finalizarea repetată nu adaugă o nouă intrare.

### După MVP — autorizarea antrenorului (UC-06–07)

Autentificarea identifică persoana care face cererea. `PUT /me/trainer` activează rolul exclusiv pentru titular și poate fi repetat. Pentru rutele personale, aceeași persoană este titularul datelor. Pentru rutele `/clients/:clientId/...`, serverul verifică rolul de antrenor, asocierea activă cu titularul selectat, resursa și operația cerută (RB-10–11). Un utilizator devine client în cadrul unei asocieri, fără un cont separat.

| Operație | Titular | Antrenor asociat |
| --- | --- | --- |
| Consultarea calendarului și a sesiunilor | Propriile antrenamente | Antrenamentele clientului selectat, inclusiv seriile salvate în curs |
| Crearea și modificarea programelor | Programele proprii, inclusiv copiile primite | Doar planurile pe care le atribuie prin asocierea activă |
| Programare, mutare și anulare | În calendarul propriu, înainte de pornire | Doar pentru planurile și programările atribuite de el, înainte de pornire |
| Pornire, modificarea seriilor și finalizare | Da, în propriul cont | Fără acces de scriere în sesiunile clientului |
| Profil, statistici și recorduri personale | Acces personal | Asocierea nu oferă acces la aceste rute personale ale clientului |

Modulul de asocieri permite doar destinatarului să accepte sau să refuze invitația. Oricare dintre participanți poate încheia o asociere activă. O invitație în așteptare permite afișarea invitației în profil, fără acces la antrenamente. Serverul verifică asocierea la fiecare cerere, fără a aștepta expirarea JWT-ului.

La citire, tranzacția blochează asocierea activă cu `FOR SHARE` pentru perechea antrenor–titular, apoi filtrează datele titularului. La scriere, tranzacția blochează mai întâi asocierea, apoi verifică resursa și autorul. Încetarea asocierii folosește aceeași blocare. O salvare ulterioară încetării primește 404. Planurile, programările și sesiunile rămân în contul clientului.

### Navigarea între calendare

Din E-14, antrenorul selectează un client. E-15 refolosește calendarul, editorul și istoricul cu numele și fusul clientului vizibile. Editorul poate porni de la un șablon propriu, copiat separat pentru fiecare client (CF-13, RB-12). Antrenorul vede țintele și rezultatele, fără comenzile de înregistrare.

La schimbarea clientului, interfața păstrează data, golește datele afișate și ignoră răspunsurile întârziate pentru persoana anterioară. La pierderea accesului, elimină detaliile clientului și oferă revenirea la listă. „Calendarul meu” revine la rutele personale. [Scenariile de testare](testing.md#scenarii-de-acceptanță) acoperă aceste treceri și verificările directe ale API-ului.
