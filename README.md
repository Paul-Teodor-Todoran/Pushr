# Pushr

**Track. Improve. Repeat.** Aplicație web pentru urmărirea performanțelor la antrenamente, cu interfață în română și identitatea alb/mov din [wireframe-uri](docs/wireframes/README.md).

## Prototipul implementat

- **Conturi:** înregistrare, autentificare, deconectare, profil editabil (nume și fus orar). Parole de minimum 12 caractere, hash scrypt, JWT în cookie HttpOnly, sesiuni revocabile de 60 de minute, CSRF și limitarea încercărilor de autentificare.
- **Biblioteca de exerciții:** 34 de exerciții standard, căutare după nume, filtre cumulative după grupă musculară și echipament/tip, paginare. Carduri text fără imagini.
- **PR tracker:** sesiuni rapide pentru un exercițiu, adăugare/modificare/ștergere de serii în curs, salvare și reluare, finalizare, istoric, recorduri personale și evoluția maximului zilnic. PR-ul este greutatea externă maximă efectuată, nu o estimare de 1RM. Egalitatea nu creează un PR nou.
- **Dashboard:** număr de sesiuni finalizate, volum salvat, exerciții cu PR și activitate recentă. Toate valorile provin din API; conturile noi nu au rezultate fictive.

Flux complet: **creare cont → login → alegere exercițiu → salvare serii → finalizare → PR/istoric/grafic**, cu persistență reală în PostgreSQL. Reîncărcarea paginii recuperează seriile salvate; finalizarea este tranzacțională și idempotentă.

Acesta este un increment al proiectului descris în cerințe. Workout Planner, sesiuni cu mai multe exerciții, ținte planificate, filtre pe interval și frecvență săptămânală rămân pentru iterațiile următoare. Sesiunea rapidă este sursa PR-urilor în acest increment. Sesiunile finalizate sunt doar pentru consultare.

## Stack și structură

| Componentă | Tehnologii |
| --- | --- |
| `frontend/` | React 19, TypeScript, Vite 7, Tailwind CSS 4, React Router, Recharts, Lucide |
| `backend/` | Node.js, Express 5, TypeScript, Zod, JWT, `pg` |
| Persistență | PostgreSQL, migrații SQL versionate, seed idempotent |
| Teste | Node test runner, Supertest, PostgreSQL temporar prin `embedded-postgres` |

Versiunile instalate sunt fixate în `package-lock.json`. Sunt necesare **Node.js 22.12+** (verificat cu 24.13) și npm. PostgreSQL poate rula prin Docker, instalare proprie sau comanda locală de mai jos. Nu se folosește localStorage ca bază de date.

## Instalare și rulare

Din rădăcina repository-ului:

```powershell
npm ci
Copy-Item .env.example .env
```

Pe Linux/macOS, copierea se face cu `cp .env.example .env`. Fișierul `.env` este ignorat de Git. Schimbă `JWT_SECRET` cu un secret aleator de minimum 32 de caractere înainte de găzduire.

**1. Pornește o singură variantă de PostgreSQL.**

Varianta fără Docker (terminal separat, păstrat deschis):

```powershell
npm run db:local
```

Aceasta pornește PostgreSQL 18 local la portul 5432, folosind credențialele din `.env`. Baza este păstrată în `.local-postgres/` între porniri. Comanda este exclusiv pentru dezvoltare; folosește dependențele dev. În Linux trebuie rulată ca utilizator obișnuit, nu root. Pentru un cluster local existent nu schimba parola din `.env` fără a o schimba și în PostgreSQL.

Alternativ, cu Docker Desktop pornit:

```powershell
docker compose up -d --wait
```

Compose pornește PostgreSQL 17 cu volum persistent `pushr_data`. Nu porni simultan ambele variante pe 5432. Dacă folosești o instalare proprie, creează baza și configurează `DATABASE_URL` în `.env`.

**2. În alt terminal, inițializează și pornește aplicația:**

```powershell
npm run db:migrate
npm run db:seed
npm run dev
```

Deschide **http://localhost:5173**. Folosește exact această origine, conform `APP_ORIGIN`; `127.0.0.1` este o origine diferită pentru validarea cererilor de scriere. Vite trimite `/api` către Express la `127.0.0.1:3001`. Migrarea și seed-ul pot fi repetate fără duplicate. Seed-ul creează doar catalogul, fără cont implicit sau performanțe inventate. Creează cont din interfață.

`Ctrl+C` oprește aplicația; în terminalul `db:local`, oprește baza. Datele salvate rămân. Pentru varianta Docker, `docker compose stop` oprește serviciul păstrând volumul.

## Probă funcțională

1. Creează contul „Alex”, `alex@example.com`, parolă `Pushr-demo-2026!`, apoi autentifică-te.
2. În Exerciții, caută `Bench`, selectează `Piept` și `Bară`. Apare Bench Press, fără imagine.
3. În Recorduri → Înregistrează performanță, selectează Bench Press.
4. Adaugă și salvează seriile `60 kg × 8`, `65 kg × 6`, `65 kg × 5`.
5. Reîncarcă pagina: cele trei serii salvate trebuie să existe. Finalizează sesiunea.
6. Rezultatul este PR `65 kg` și volum `1.195 kg × repetări`. Recordul, istoricul și graficul trebuie să afișeze datele contului.
7. O sesiune ulterioară cu `65 kg` nu generează un record nou; `70 kg` îl îmbunătățește.

0 kg este permis pentru exerciții fără greutate externă. Limite: maximum 100 de serii/sesiune, 0–9999,99 kg cu două zecimale și 1–1000 repetări/serie. Butonul de finalizare cere ca toate rândurile introduse să fie salvate sau eliminate.

## Verificări și build

```powershell
npm run typecheck
npm test
npm run build
```

Testele pornesc o bază temporară separată pe portul 15439 și nu folosesc `DATABASE_URL` sau datele aplicației. `TEST_PG_PORT` poate schimba portul. Pentru rezultate și verificările vizuale încă necesare, vezi [docs/testing.md](docs/testing.md).

Pentru a proba build-ul local, oprește serverul dev, setează `APP_ORIGIN=http://localhost:3001` în mediul terminalului sau `.env`, apoi:

```powershell
npm start
```

Deschide `http://localhost:3001`. Express servește `frontend/dist` și API-ul din aceeași origine. La revenirea la `npm run dev`, restabilește `APP_ORIGIN=http://localhost:5173`. Pentru găzduire: `NODE_ENV=production`, `APP_ORIGIN` cu HTTPS, secret propriu, PostgreSQL administrat și reverse proxy HTTPS către API-ul care ascultă pe loopback. Cookie-ul primește `Secure` în producție. Nu este inclus un deployment public.

## Documentație

- [Arhitectura implementată](docs/architecture.md)
- [Model de date și contract API](docs/data-model.md)
- [Testare, rezultate și limitări](docs/testing.md)
- [Cerințele întregului MVP](docs/requirements.md)
- [Scenarii de utilizare țintă](docs/use-cases.md)
- [Wireframe-uri și navigare](docs/wireframes/README.md)
- [Planul de implementare](docs/implementation-plan.md)

## Echipa

| Membru | Contact | Responsabilități |
| --- | --- | --- |
| Todoran Paul | paul.todoran05@e-uvt.ro | Project Management, QA, Fullstack Dev |
| Tatarasanu Timea | timea.tatarasanu05@e-uvt.ro | Frontend Dev, Designer |
| Solia Anemona | anemona.solia05@e-uvt.ro | Backend Dev, DB Dev |
