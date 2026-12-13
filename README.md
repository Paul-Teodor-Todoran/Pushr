# Pushr

**Track. Improve. Repeat.**

Pushr este o aplicație web pentru înregistrarea antrenamentelor de forță și urmărirea progresului. Utilizatorii pot salva seriile efectuate, consulta istoricul sesiunilor și urmări recordurile personale pentru fiecare exercițiu. Interfața este în limba română.

## Funcționalități

- **Cont și profil:** înregistrare, autentificare, deconectare și actualizarea numelui afișat și a fusului orar.
- **Bibliotecă de exerciții:** 34 de exerciții standard și exerciții personale organizate în șapte grupe musculare, cu căutare după nume, filtre după grupă și echipament și paginare.
- **Programe și șabloane** cu zile, exerciții ordonate și ținte de serii și repetări. Un șablon se copiază într-un program independent.
- **Calendar personal** pentru programare, mutare și anulare, cu acces la sesiunile în curs și la rezultate.
- **Înregistrarea performanțelor** în sesiuni rapide sau cu mai multe exerciții. La pornire se păstrează o copie a planului.
- **Istoric** cu filtre după stare și perioadă, volum și detalii pentru fiecare exercițiu.
- **Antrenori și clienți** cu invitații în aplicație, acceptare, refuz și retragerea accesului.
- **Recorduri personale:** evidența celei mai mari greutăți externe ridicate pentru fiecare exercițiu și a îmbunătățirilor înregistrate la finalizarea sesiunilor.
- **Dashboard și progres** cu indicatori pentru ultimele 30 de zile, comparația a două perioade, grafice și tabele pentru maxime, volum și frecvență săptămânală.
- **Consecvență** cu o realizare acordată o singură dată după sesiuni finalizate în trei zile calendaristice distincte în fusul profilului.

Recordul personal (PR) reprezintă greutatea externă maximă ridicată într-o serie cu cel puțin o repetare. Un record se actualizează doar la depășirea greutății anterioare. Volumul se calculează ca suma produselor dintre greutate și repetări. Statisticile de progres includ sesiunile finalizate, iar gruparea pe zile respectă fusul orar din profil.

## Tehnologii și structură

Proiectul este organizat ca un monorepo cu npm workspaces. Interfața React comunică cu un API REST Express, iar datele sunt stocate în PostgreSQL.

| Componentă | Tehnologii | Director |
| --- | --- | --- |
| Frontend | React 19, TypeScript, Vite 7, Tailwind CSS 4, React Router, Recharts, Lucide | `frontend/` |
| Backend | Node.js, Express 5, TypeScript, Zod, JWT, node-postgres (`pg`) | `backend/` |
| Bază de date | PostgreSQL, migrații SQL și catalog inițial de exerciții | `backend/migrations/`, `backend/src/database/` |
| Teste de integrare | Node.js test runner, Supertest, `embedded-postgres` | `backend/test/` |
| Documentație | Arhitectură, model de date, cerințe, scenarii de utilizare și wireframe-uri | `docs/` |

Autentificarea folosește parole protejate cu scrypt și JWT în cookie HttpOnly, cu sesiuni revocabile de 60 de minute. API-ul validează datele de intrare și originea cererilor, aplică protecție CSRF pentru operațiile autentificate de scriere și limitează încercările de autentificare. Detaliile sunt descrise în [documentația de arhitectură](docs/architecture.md).

## Instalare și rulare locală

### Cerințe

- Node.js **22.12 sau mai recent** și npm.
- PostgreSQL, disponibil prin launcher-ul local inclus, Docker Compose sau o instalare existentă.

Comenzile de mai jos se execută din rădăcina proiectului.

### 1. Instalarea dependențelor

```powershell
npm ci
Copy-Item .env.example .env
```

Pe Linux și macOS, folosește `cp .env.example .env` pentru copiere. Fișierul `.env` conține configurația locală și este ignorat de Git.

### 2. Pornirea bazei de date

Alege una dintre variantele următoare.

**PostgreSQL local, fără Docker:**

```powershell
npm run db:local
```

Comanda pornește PostgreSQL 18 folosind conexiunea din `.env`. Păstrează terminalul deschis cât timp folosești aplicația. Datele sunt păstrate în `.local-postgres/` între porniri. Launcher-ul este destinat dezvoltării și trebuie rulat ca utilizator non-root pe Linux. Pentru un cluster deja inițializat, modificarea parolei din `.env` trebuie însoțită de actualizarea ei în PostgreSQL.

**PostgreSQL prin Docker Compose:**

```powershell
docker compose up -d --wait
```

Configurația inclusă pornește PostgreSQL 17 pe portul `5432` și păstrează datele în volumul `pushr_data`. Valorile implicite corespund fișierului `.env.example`. Dacă setezi `POSTGRES_PASSWORD`, actualizează și parola din `DATABASE_URL`.

Pentru o instalare PostgreSQL existentă, creează baza de date și actualizează `DATABASE_URL`. Variantele locală și Docker folosesc implicit același port; rulează o singură instanță pe acel port.

### 3. Inițializarea și pornirea aplicației

Într-un alt terminal:

```powershell
npm run db:migrate
npm run db:seed
npm run dev
```

Aplicația este disponibilă la **http://localhost:5173**. Vite redirecționează cererile `/api` către backend, care ascultă la `127.0.0.1:3001`.

Folosește adresa configurată în `APP_ORIGIN`: `localhost` și `127.0.0.1` sunt origini diferite la validarea cererilor. Migrațiile și popularea catalogului pot fi repetate. Catalogul inițial conține doar exercițiile; primul cont se creează din interfață.

Pentru oprire, folosește `Ctrl+C` în terminalele aplicației și bazei locale sau `docker compose stop` pentru baza din Docker. Datele sunt păstrate.

## Configurare

Aplicația citește variabilele din mediul procesului sau din fișierul `.env` de la rădăcina proiectului. Configurația inițială se găsește în [`.env.example`](.env.example).

| Variabilă | Rol | Valoare pentru dezvoltare |
| --- | --- | --- |
| `DATABASE_URL` | Conexiunea PostgreSQL | `postgres://pushr:pushr_local@127.0.0.1:5432/pushr` |
| `JWT_SECRET` | Secretul de semnare JWT, minimum 32 de caractere | Valoare locală inclusă în `.env.example`; de înlocuit înainte de găzduire |
| `APP_ORIGIN` | Originea acceptată pentru operațiile de scriere | `http://localhost:5173` |
| `PORT` | Portul backend-ului | `3001` |
| `NODE_ENV` | Modul de execuție: `development`, `test` sau `production` | `development` |

## Utilizare

1. Creează un cont și autentifică-te.
2. Din **Recorduri**, selectează **Înregistrează performanță** și alege un exercițiu.
3. Adaugă seriile, introdu greutatea și repetările, apoi salvează fiecare serie.
4. Finalizează sesiunea pentru a actualiza recordurile și statisticile.
5. Consultă rezultatele în **Dashboard**, **Recorduri** și **Istoric**. Sesiunile în curs pot fi reluate din istoric.

De exemplu, o sesiune cu seriile `60 kg × 8`, `65 kg × 6` și `65 kg × 5` are un volum de **1.195 kg × repetări** și o greutate maximă de **65 kg**. Aceasta devine record personal dacă este prima performanță pentru exercițiu sau depășește recordul existent.

Fiecare exercițiu dintr-o sesiune acceptă maximum 100 de serii, cu greutăți între 0 și 9999,99 kg, la cel mult două zecimale, și între 1 și 1000 de repetări pe serie. La finalizare se salvează automat seriile completate. O serie incompletă sau o eroare de salvare oprește finalizarea. Câmpurile planificate lăsate goale nu devin rezultate. Sesiunile finalizate sunt disponibile doar pentru consultare.

### Programe și calendar

Din **Programe → Program nou**, adaugă zile și selectează exercițiile din bibliotecă. După salvare poți porni o zi direct sau o poți adăuga în **Calendar**. Ziua săptămânii este orientativă. O programare poate fi mutată sau anulată până la pornire. Sesiunile fără programare apar la data începerii, iar progresul se calculează la data finalizării.

### Antrenor și invitații

1. În **Profil → Antrenori și clienți** apasă **Devino antrenor**. Poți continua să folosești calendarul și programele tale. Rolul este permanent în această versiune.
2. În **Clienți → Invită client** introdu adresa de email a unui alt cont Pushr și apasă **Trimite invitația**.
3. Destinatarul vede invitația în aplicație, în **Profil → Antrenori**, unde alege **Acceptă** sau **Refuză**. Nu se trimite email.
4. După acceptare, antrenorul poate deschide calendarul și istoricul clientului, poate crea un program sau copia un șablon și programa o zi. Doar clientul înregistrează seriile și finalizează sesiunea. Oricare dintre cei doi poate încheia asocierea. Datele rămân la client.

### Biblioteca și ghidurile de execuție

- **Exerciții → Biblioteca mea** conține 34 de exerciții cu descrieri în română și câte două fotografii încărcate la cerere din [free-exercise-db](https://github.com/yuhonas/free-exercise-db/tree/583f22e9361376e76762d4bb95129254717a6cb5/exercises). În **Poze și GIF** poți porni sau opri demonstrația. Când GIF-ul arată o variantă apropiată, descrierea explică diferența.
- **Exerciții → ExerciseDB** caută după numele în engleză și filtrează după zonă și echipament. Deschide ghidul pentru instrucțiuni în engleză, mușchi și GIF. **Adaugă în Pushr** salvează referința sub un nume ales de tine. Poți porni o sesiune rapidă sau selecta exercițiul direct în editorul de programe.
- Ghidurile se pot deschide și din calendar, sesiuni, istoric, progres și recorduri. Programele pentru clienți acceptă exercițiile standard și pe cele legate de ExerciseDB. **Exercițiu nou** creează un exercițiu personal fără demonstrație automată.
- Integrarea folosește [ExerciseDB V1](https://docs.ascendapi.com/products/edb-v1/overview) prin [serviciul gratuit](https://oss.exercisedb.dev/docs), fără cheie, pentru uz educațional. API-ul primește căutările și filtrele, iar browserul încarcă GIF-urile de la `static.exercisedb.dev`. Conform [politicii de cache](https://docs.ascendapi.com/guides/caching), persistăm doar identificatorul extern alături de datele proprii. Biblioteca locală, descrierile în română și antrenamentele rămân accesibile chiar dacă una dintre sursele externe limitează cererile.
- Browserul cere fotografiile direct de la `raw.githubusercontent.com`, fără cheie API. Fișierele media nu sunt incluse în build. [Autorii setului de date](https://github.com/yuhonas/free-exercise-db#license--attribution) precizează că licența datelor JSON nu acoperă fotografiile. Înainte de publicarea aplicației, verifică drepturile de utilizare pentru imagini.

### Backup opțional pentru baza din Docker Compose

```powershell
docker compose --profile backup up -d db backup
docker compose --profile backup run --rm backup verify
```

Serviciul creează o arhivă la pornire și apoi la fiecare 24 de ore în volumul `pushr_backups`. Rulează verificarea după terminarea primei copii. Comanda `verify` restaurează ultima arhivă într-o bază temporară separată, verifică tabelele de migrații și sesiuni și elimină baza de probă. Pentru o copie imediată folosește `docker compose --profile backup run --rm backup once`.

Acest profil acoperă serviciul `db` din Compose. Pentru găzduire, configurează o parolă proprie, monitorizarea spațiului, retenția și copierea arhivelor pe un dispozitiv separat. Ștergerea volumelor Compose elimină și arhivele locale.

## Testare și build

```powershell
npm run typecheck
npm test
npm run test:load
npm run build
```

Testele de integrare acoperă autentificarea, profilul, catalogul, salvarea seriilor, calculul recordurilor, izolarea datelor și finalizarea tranzacțională a sesiunilor, inclusiv concurența și rollback-ul.

Suita pornește o instanță PostgreSQL temporară separată, pe portul implicit `15439`, fără a utiliza baza aplicației sau fișierul `.env`. Portul poate fi schimbat prin `TEST_PG_PORT`. Pe Linux, testele trebuie rulate ca utilizator non-root. Scenariile și verificările manuale sunt descrise în [documentația de testare](docs/testing.md).

Build-ul generează `backend/dist/` și `frontend/dist/`. Pentru rularea lui locală, oprește serverul de dezvoltare, setează `APP_ORIGIN=http://localhost:3001` în `.env`, apoi execută:

```powershell
npm start
```

Deschide **http://localhost:3001**. Express servește interfața compilată și API-ul de la aceeași origine. La revenirea la modul de dezvoltare, restabilește `APP_ORIGIN=http://localhost:5173`.

Pentru găzduire, configurează `NODE_ENV=production`, un secret JWT propriu, conexiunea PostgreSQL și `APP_ORIGIN` cu adresa HTTPS a aplicației. Backend-ul ascultă pe loopback și necesită un reverse proxy pentru acces public; cookie-ul de sesiune folosește atributul `Secure` în producție. Configurarea proxy-ului și a limitării cererilor este detaliată în [documentația de arhitectură](docs/architecture.md).

## Stadiul proiectului

Sunt implementate fluxurile [UC-01–07](docs/use-cases.md). Pentru o instalare existentă, rulează `npm run db:migrate` înainte de a porni noua versiune. Migrațiile păstrează sesiunile rapide și recordurile existente.

[Verificările](docs/testing.md) acoperă API-ul, performanța locală și fluxuri în Chrome, Edge și Firefox pentru Playwright. Rămân de verificat găzduirea HTTPS și restaurarea în Docker.

## Documentație

- [Arhitectură](docs/architecture.md)
- [Model de date și API](docs/data-model.md)
- [Testare](docs/testing.md)
- [Cerințe](docs/requirements.md)
- [Scenarii de utilizare](docs/use-cases.md)
- [Wireframe-uri și navigare](docs/wireframes/README.md)
- [Plan de implementare](docs/implementation-plan.md)

## Echipa

| Membru | Contact | Responsabilități |
| --- | --- | --- |
| Todoran Paul | paul.todoran05@e-uvt.ro | Management de proiect, asigurarea calității, dezvoltare full-stack |
| Tatarasanu Timea | timea.tatarasanu05@e-uvt.ro | Dezvoltare frontend, design |
| Solia Anemona | anemona.solia05@e-uvt.ro | Dezvoltare backend, baze de date |
