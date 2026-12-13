# Modelul de date și API

Schema inițială și [modelul extins](#modelul-extins) se aplică în ordine. [Contractele extinse](#contracte-api-extinse) acoperă programe, șabloane, calendare, antrenori și progres.

Sursele schemei sunt [migrațiile SQL](../backend/migrations/). Se folosește PostgreSQL, UUID generat de DB (sesiunea de autentificare primește UUID din Node), momente `timestamptz` și greutăți `numeric(8,2)` în kg. Momentele sunt absolute; API-ul le serializează ISO 8601 UTC. Fusul orar al profilului controlează afișarea și gruparea zilnică.

## ERD al incrementului

```mermaid
erDiagram
    USERS ||--o{ AUTH_SESSIONS : authenticates
    USERS ||--o{ WORKOUT_SESSIONS : owns
    USERS ||--o{ PERSONAL_RECORDS : owns
    MUSCLE_GROUPS ||--o{ EXERCISES : groups
    WORKOUT_SESSIONS ||--o{ SESSION_EXERCISES : contains
    EXERCISES ||--o{ SESSION_EXERCISES : performed_as
    SESSION_EXERCISES ||--o{ PERFORMED_SETS : contains
    EXERCISES ||--o{ PERSONAL_RECORDS : has
    PERFORMED_SETS ||--o| PERSONAL_RECORDS : supports
    WORKOUT_SESSIONS ||--o{ PR_EVENTS : generates
    EXERCISES ||--o{ PR_EVENTS : has
    PERFORMED_SETS ||--o| PR_EVENTS : triggers
```

## Tabele și constrângeri

| Tabel | Date și reguli |
| --- | --- |
| `users` | `id`, email unic normalizat lowercase, hash parolă, `display_name` 1–80 caractere, `timezone` implicit UTC, `created_at`. API-ul verifică fusul orar IANA. |
| `auth_sessions` | `id`, `user_id`, `expires_at`, `revoked_at` opțional, `csrf_token_hash`. Nu conține JWT-ul brut. |
| `muscle_groups` | UUID și nume unic. Șapte grupe inițiale. |
| `exercises` | UUID, grupă principală FK, `user_id` nul pentru catalogul standard și obligatoriu pentru exercițiile personale, nume unic în catalog sau per titular, `type` din `barbell`, `dumbbell`, `machine`, `cable`, `bodyweight`, `other`. Cele 34 de exerciții standard au ghiduri în interfață. |
| `workout_sessions` | UUID, proprietar FK, `name_snapshot`, status `in_progress`/`completed`, început și final opțional. CHECK impune prezența finalului exact pentru status completed. |
| `session_exercises` | UUID, sesiune FK, exercițiu FK, `exercise_name_snapshot`, poziție pozitivă unică în sesiune. O sesiune rapidă are un singur exercițiu, la poziția 1. |
| `performed_sets` | UUID, exercițiu din sesiune FK, număr 1–100 unic în exercițiul sesiunii, greutate 0–9999,99 kg, repetări întregi 1–1000. PUT face upsert după exercițiu–număr. |
| `personal_records` | UUID, utilizator/exercițiu FK cu pereche UNIQUE, greutatea maximă, seria-sursă FK unică, momentul obținerii. |
| `pr_events` | UUID, sesiune/exercițiu FK cu pereche UNIQUE, seria-sursă FK unică, greutatea veche opțională, greutatea nouă, moment. Reprezintă evenimentul istoric chiar dacă recordul curent este depășit. |
| `schema_migrations` | Nume fișier SQL unic, momentul aplicării. Administrat de runner. |

FK-urile împiedică referințele inexistente. Exercițiile folosite nu se șterg prin API. Numele sesiunii/exercițiului sunt copii istorice. Migrația 002 adaugă programele și calendarul fără a reinterpreta sesiunile rapide existente. Descrierile în română și identificatorii fotografiilor externe sunt în `frontend/src/guides.ts`.

Indexuri explicite: sesiuni pe `(user_id, completed_at DESC)`, sesiuni de autentificare pe utilizator, exerciții pe grupă și `session_exercises(exercise_id,session_id)`. Cheile unice creează și indexurile necesare pentru upsert-uri.

## Persistență, PR și integritate

Migrațiile se aplică cu `npm run db:migrate`; seed-ul cu `npm run db:seed`. Ambele sunt repetabile. Docker păstrează datele în volumul `pushr_data`; `db:local` le păstrează în `.local-postgres/` ignorat de Git. Testele au propriul cluster temporar și nu citesc baza aplicației. Profilul Compose `backup` scrie în `pushr_backups`. [Comenzile de verificare](../README.md#backup-opțional-pentru-baza-din-docker-compose) folosesc o bază separată.

Toate valorile greutate/volum sunt calculate și agregate în SQL, apoi transmise ca șiruri zecimale exacte (`"65.00"`, `"1195.00"`). Browserul le convertește doar pentru afișare/grafic.

Finalizarea folosește tranzacție, lock pe sesiune și advisory lock pe perechea utilizator–exercițiu. Se alege maximul, apoi prima poziție/serie la egalitate. Upsert-ul actualizează PR numai la greutate strict mai mare; prima performanță, inclusiv 0 kg, este record inițial. Evenimentul și starea completed sunt salvate atomic. Egalitatea nu creează eveniment. Modificările de serii folosesc același lock pe sesiune și sunt respinse după finalizare. Proprietatea și apartenența seriei sunt verificate în serviciu; FK-urile individuale singure nu exprimă toate aceste relații de autorizare.

Volum = suma `weight_kg × reps` din seriile salvate; în dashboard/progres intră doar sesiuni completed. Volumul din detaliul unei sesiuni în curs este etichetat „salvat”. Maximele se calculează separat pe exercițiu. Filtrele opționale de perioadă folosesc data finalizării. PR-urile rămân valabile pentru întreaga activitate.

## Convenții API

Prefix `/api/v1`, JSON, aceeași origine. Exceptând health/register/login, rutele necesită cookie JWT și sesiune activă. Toate scrierile cer `Origin: APP_ORIGIN`; scrierile autentificate cer și `X-CSRF-Token`. API-ul nu acceptă un proprietar furnizat de client.

Listele paginate: `{ items, page, pageSize, total }`, `page` implicit 1, `pageSize` implicit 20 și maximum 100. `page` maxim 100000. `records`, `muscle-groups` și `stats/progress` sunt array-uri nepaginate pentru acest prototip; nu se presupune același contract pentru ele.

| Metodă / rută | Intrare | Răspuns |
| --- | --- | --- |
| GET `/health` | — | 200 `{status:"ok"}` după o interogare DB |
| POST `/auth/register` | `email`, `password` 12–128 caractere, `displayName` | 201 profil; nu setează sesiune |
| POST `/auth/login` | `email`, `password` | 200 `{user,csrfToken}` și cookie JWT |
| POST `/auth/logout` | — | 204, revocare DB și ștergere cookie |
| GET `/auth/csrf` | — | 200 `{csrfToken}` |
| GET `/me` | — | 200 `{id,email,displayName,timezone,isTrainer}` |
| PATCH `/me` | `displayName`, `timezone` | 200 profil actualizat |
| PUT `/me/trainer` | `{}`, CSRF | 200 profil cu `isTrainer=true`, inclusiv la repetare |
| GET `/exercise-db` | `name?`, `bodyParts?`, `equipments?`, `after?` | `{items,total,next}`, maximum 12 rezultate solicitate |
| GET `/exercise-db/:ref` | ID extern | Exercițiu cu instrucțiuni, GIF, grupe și echipament. Erorile 404, 429 și 503 sunt raportate separat. |
| GET `/muscle-groups` | — | 200 `[{id,name}]` |
| POST `/exercises` | `name`, `muscleGroupId`, `type`, `exerciseDbId?` | 201 exercițiu personal, 409 la duplicat |
| GET `/exercises/options` | — | Lista de opțiuni proprii și standard cu ID, nume și tip |
| GET `/achievements` | — | Lista realizărilor cu `code` și `earnedAt` |
| GET `/exercises` | `standardOnly=true` sau `assignable=true` opțional, `search?`, `muscleGroupId?`, `type?`, `page?`, `pageSize?` | Listă paginată `{id,name,type,muscleGroupId,muscleGroup,personal,exerciseDbId}` |
| POST `/sessions` | `exerciseId` | 201 detaliu sesiune rapidă |
| GET `/sessions` | `status?`, `page?`, `pageSize?` | Listă descrescătoare după finalizare sau, pentru sesiunile în curs, după început |
| GET `/sessions/:id` | UUID | Detaliu cu exerciții, serii, volum, `newRecords` |
| PUT `/sessions/:id/exercises/:sessionExerciseId/sets/:setNumber` | `weightKg` șir zecimal, `reps` număr întreg | 200 detaliul actualizat, atât la creare cât și la înlocuire |
| DELETE `/sessions/:id/exercises/:sessionExerciseId/sets/:setNumber` | Număr serie | 204; numai sesiuni în curs |
| POST `/sessions/:id/complete` | — | 200 detaliu finalizat; repetarea returnează același rezultat |
| GET `/records` | `exerciseId?` | Array `{id,exerciseId,name,bestWeightKg,achievedAt,reps}` |
| GET `/stats/summary` | — | `{sessions,records,volume,maxWeightKg}`, maxim nul fără exercițiu selectat, număr de recorduri pentru întreaga activitate |
| GET `/stats/progress` | `exerciseId` obligatoriu | Array `{day,maxWeightKg,volume,sessions}` pe zi în fusul profilului |

În cod, parametrul rutei seriilor se numește `exerciseId`, dar reprezintă **ID-ul din session_exercises**, returnat în detaliul sesiunii, nu ID-ul exercițiului din catalog. Aceste identități nu sunt interschimbabile.

Exemplu de salvare:

```json
{"weightKg":"65.00","reps":6}
```

Coduri: 400 JSON malformat, 401 lipsă/expirare/revocare autentificare, 403 origine/CSRF invalid, 404 resursă absentă sau inaccesibilă, 409 email duplicat ori sesiune deja finalizată, 413 corp prea mare, 422 câmpuri/parametri invalizi ori sesiune goală, 429 limitare autentificare, 500 eroare internă generică.

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Verifică datele introduse.",
    "fields": {"reps":"Too small: expected number to be >=1"}
  },
  "requestId": "uuid"
}
```

Mesajul general și erorile operaționale sunt în română; unele detalii tehnice de validare Zod sunt încă în engleză. API-ul respinge parametrii de filtrare necunoscuți, pentru a evita rezultate înșelătoare.

## Modelul extins

### ERD pentru programe, calendar și antrenori

Diagrama extinde schema prototipului. Pentru MVP se adaugă programele, zilele, exercițiile planificate și legătura cu sesiunea. După MVP se adaugă rolul de antrenor, asocierile și calendarul. Relațiile existente pentru autentificare, serii și PR-uri rămân cele din prima diagramă.

```mermaid
erDiagram
    USERS ||--o| TRAINERS : trainer_role
    TRAINERS ||--o{ TRAINER_CLIENTS : invites
    USERS ||--o{ TRAINER_CLIENTS : client
    USERS ||--o{ PROGRAMS : owns
    TRAINER_CLIENTS |o--o{ PROGRAMS : assigns
    PROGRAMS ||--|{ PROGRAM_DAYS : contains
    PROGRAM_DAYS ||--|{ PLANNED_EXERCISES : orders
    EXERCISES ||--o{ PLANNED_EXERCISES : selected
    USERS ||--o{ CALENDAR_ENTRIES : owns
    TRAINER_CLIENTS |o--o{ CALENDAR_ENTRIES : schedules
    PROGRAM_DAYS ||--o{ CALENDAR_ENTRIES : scheduled_as
    USERS ||--o{ WORKOUT_SESSIONS : performs
    PROGRAM_DAYS |o--o{ WORKOUT_SESSIONS : source
    CALENDAR_ENTRIES |o--o| WORKOUT_SESSIONS : starts
    WORKOUT_SESSIONS ||--|{ SESSION_EXERCISES : snapshots
    EXERCISES ||--o{ SESSION_EXERCISES : performed_as
```

### MVP — programe și sesiuni (CF-04–12)

Tabelele noi folosesc `id` UUID ca PK, dacă nu se precizează altfel. Coloanele sunt obligatorii, cu excepțiile indicate. Identificatorii zilelor rămân stabili la editare.

| Tabel | Date și reguli |
| --- | --- |
| `programs` | `user_id` FK către titular, `name` nenul și nevid, `description` opțională. `UNIQUE(id, user_id)` pentru verificarea proprietății prin FK compusă. |
| `program_days` | `program_id` și `user_id` referă împreună `programs(id, user_id)`. `name` de 1–120 caractere, `weekday` opțional (1–7, luni–duminică), `archived_at` opțional, `position` pozitivă unică între zilele active ale programului, `UNIQUE(id, user_id)`. |
| `planned_exercises` | `program_day_id` și `exercise_id` FK, `position` pozitivă unică în zi, `target_sets` și `target_reps` întregi strict pozitivi. |
| `workout_sessions` | Se adaugă `program_day_id` opțional. FK compusă cu `user_id` către ziua titularului. `name_snapshot` păstrează numele zilei la pornire. |
| `session_exercises` | Se adaugă `target_sets` și `target_reps`. Ambele lipsesc la sesiunile rapide sau sunt ambele prezente și pozitive. Numele, ordinea și țintele se copiază la pornire. |

Salvarea validează într-o singură tranzacție că programul are cel puțin o zi și fiecare zi are cel puțin un exercițiu. O zi referită de o sesiune se păstrează în arhivă la eliminarea din editor. Seriile efective se salvează exclusiv în `performed_sets`. O țintă fără rezultate nu produce volum sau PR.

I5 folosește `completed_at` pentru istoric și progres. Filtrul de exercițiu selectează seriile efectuate pentru exercițiul cerut. Volumul însumează produsele greutate × repetări, iar frecvența numără sesiuni distincte pe zi sau săptămână, chiar dacă același exercițiu apare la mai multe poziții. Maximul perioadei se calculează separat de PR-ul curent din `personal_records`.

### După MVP — asocieri și calendar (CF-13, CF-17–21)

| Tabel | Date și reguli |
| --- | --- |
| `trainers` | `user_id` PK și FK către `users`. Prezența rândului acordă rolul de antrenor. Orice titular își poate folosi calendarul fără acest rol. |
| `trainer_clients` | `trainer_id` FK către `trainers`, `client_id` FK către `users`, conturi distincte. `status` și `invited_at` obligatorii. `responded_at` și `ended_at` se completează la răspuns și la încheiere. `UNIQUE(id, client_id)`. |
| `programs` | Se adaugă `association_id` opțional pentru planul atribuit de un antrenor. `user_id` identifică titularul planului, inclusiv atunci când acesta este client. Pentru CF-13, `is_template` implicit fals distinge șabloanele de programele utilizabile. |
| `calendar_entries` | `user_id`, `program_day_id`, `scheduled_date` de tip `date` și `association_id` opțional pentru programarea făcută de antrenor. FK către `program_days(id, user_id)` și `UNIQUE(id, user_id, program_day_id)`. Se permit mai multe antrenamente în aceeași zi. |
| `workout_sessions` | Se adaugă `calendar_entry_id` opțional și unic. Prezența lui impune `program_day_id` nenul. FK compusă către `calendar_entries(id, user_id, program_day_id)` pentru aceeași persoană și zi de program. |

O invitație pornește în `pending`. Acceptarea o trece în `active`, refuzul în `declined`, iar încetarea unei asocieri active în `ended`. Un index unic parțial pe `(trainer_id, client_id)` pentru `pending` și `active` previne dublurile. O nouă invitație după încheiere primește alt ID. Rândul vechi se păstrează pentru identificarea autorului planurilor.

În `programs` și `calendar_entries`, perechea `(association_id, user_id)` referă `trainer_clients(id, client_id)`. Valoarea nulă a asocierii indică o resursă creată de titular. Serverul verifică separat starea asocierii și dreptul de modificare. Aplicarea unui șablon creează o copie a programului, zilelor și exercițiilor cu ID-uri noi pentru fiecare beneficiar (RB-12). Șablonul nu se programează direct.

### Citirea calendarului și integritatea datelor

1. Se selectează programările titularului după `scheduled_date`, cu index pe `(user_id, scheduled_date)`. Data reprezintă ziua aleasă în calendarul titularului, fără conversie la miezul nopții în fusul antrenorului.
2. Pentru fiecare programare se caută sesiunea prin `calendar_entry_id`. În lipsa ei se afișează „Planificat” și țintele din program. În prezența ei se afișează starea și copia din sesiune, o singură dată, la data programată.
3. Se adaugă sesiunile cu `calendar_entry_id` nul după data locală a `started_at`, inclusiv sesiunile rapide existente. Există un index pe `(user_id, started_at)`. O sesiune încheiată după miezul nopții poate aparține altei zile în statistici.
4. Mutarea și anularea sunt permise numai înainte de pornire. Anularea elimină doar programarea. Eliminarea din editor a unei zile cu programări neîncepute se respinge cu 409 până la rezolvarea acestora.

Migrațiile se aplică întâi pe o copie de test cu sesiuni rapide. Coloanele opționale pentru sursă, programare și ținte rămân nule pe rândurile vechi. Nu se creează retroactiv planuri, asocieri sau rezultate.

## Contracte API extinse

Se păstrează prefixul `/api/v1`, autentificarea, protecția CSRF și convențiile de eroare ale prototipului. Rutele personale folosesc întotdeauna contul autentificat. Pentru intervale, `from` și `to` sunt date locale `YYYY-MM-DD`, ambele incluse în interfață. Serverul folosește începutul zilei următoare ca limită exclusivă (RB-07). Un interval inversat produce 422.

### MVP — planificare, istoric și progres

| Metodă / rută | Intrare | Răspuns |
| --- | --- | --- |
| GET `/programs`, GET `/programs/:id` | Paginare și filtru opțional `template=true/false` pentru listă | 200 listă personală sau program cu zile, exerciții ordonate și ținte |
| POST `/programs`, PUT `/programs/:id` | `name`, `description?`, `days[]` cu nume, zi opțională și `exercises[]` cu `exerciseId`, `targetSets`, `targetReps`. Ordinea rezultă din liste. La editare se păstrează ID-urile zilelor existente. La creare, `isTemplate: true` definește un șablon. Un corp cu doar `templateId` creează un program independent. | 201 la creare, 200 la actualizare integrală |
| POST `/sessions` | Exact o sursă dintre `exerciseId`, `programDayId` și, după MVP, `calendarEntryId` | 201 sesiune cu exerciții și ținte sau 200 la reluarea sesiunii existente |
| GET `/sessions?status=completed` | `from?`, `to?`, paginare | 200 istoric descrescător după finalizare, cu număr de exerciții și volum |
| GET `/stats/summary`, GET `/stats/progress` | `from?`, `to?`, `exerciseId` obligatoriu pentru progres | 200 indicatori și serii zilnice în formatul existent pentru selecție |
| GET `/stats/frequency` | `from`, `to`, `exerciseId?` | 200 listă de săptămâni cu data zilei de luni și numărul sesiunilor din interval |

### După MVP — calendar și antrenori

| Metodă / rută | Intrare | Răspuns |
| --- | --- | --- |
| GET `/calendar` | `from`, `to` | 200 fus orar și intrări cu dată, nume, stare, ținte, `calendarEntryId` și `sessionId` când există |
| POST `/calendar`, PATCH `/calendar/:id` | `programDayId` și `scheduledDate` la creare, doar `scheduledDate` la mutare | 201 sau 200 programare |
| DELETE `/calendar/:id` | — | 204 la anulare, 409 dacă antrenamentul a început |
| GET `/associations` | Contul autentificat | 200 invitații și asocieri proprii cu `id`, rolul participantului, numele celeilalte persoane, starea și `clientId` pentru selectarea unui client activ |
| POST `/associations` | `email` al unui cont existent, doar pentru antrenor | 201 invitație în așteptare, 409 la dublură |
| PATCH `/associations/:id` | `action` dintre `accept`, `decline` (destinatar) sau `end` (oricare participant activ) | 200 asociere actualizată, 409 pentru tranziție invalidă |
| GET `/clients/:clientId/calendar` | `from`, `to` | 200 calendarul clientului în fusul acestuia, cu țintele programărilor |
| GET `/clients/:clientId/sessions`, GET `/clients/:clientId/sessions/:id` | Filtre de istoric pentru listă | 200 istoric sau detaliu cu ținte și serii salvate, doar pentru consultare |
| GET, POST `/clients/:clientId/programs`, GET, PUT `/clients/:clientId/programs/:id` | Aceeași structură ca la programe, limitată la planurile atribuite prin asocierea activă. La creare se poate trimite `templateId` pentru copierea unui șablon propriu în locul definirii manuale. | 200 listă, detaliu sau actualizare, 201 la creare |
| POST `/clients/:clientId/calendar`, PATCH, DELETE `/clients/:clientId/calendar/:id` | Aceleași câmpuri ca la calendarul personal, pentru planurile și programările atribuite de antrenor | 201, 200 sau 204 |

`:clientId` indică persoana selectată. Serverul determină asocierea activă din acest ID și identitatea antrenorului autentificat. Nu acceptă `userId` sau `associationId` din corpul planului. O resursă străină sau o asociere inactivă produce 404. Pornirea, salvarea seriilor și finalizarea folosesc exclusiv rutele personale. [Arhitectura](architecture.md) detaliază autorizarea și tranzacțiile, iar [testarea](testing.md) descrie verificările efectuate.

### Exerciții personale și consecvență

Migrația 003 separă exercițiile personale de catalogul standard. Titularul poate selecta exercițiile proprii în programe și sesiuni rapide. Exercițiile personale introduse manual rămân private. Numele dintr-un antrenament rămân vizibile la consultarea acestuia de către antrenorul asociat.

Tabelul `achievements` are cheia primară `(user_id, code)` și data `earned_at`. Finalizarea verifică pragul `three_days` sub blocare tranzacțională per utilizator. Se numără datele locale distincte de finalizare în fusul profilului. După trei zile, realizarea rămâne salvată. Conturile eligibile la migrare o primesc la data migrării.

Migrația 004 adaugă `exercises.exercise_db_id` și `association_id`. La atribuirea unui program sau a unui șablon, serverul creează o copie a exercițiului legat de ExerciseDB în contul clientului, în aceeași tranzacție. O asociere reutilizează propria copie. Dacă numele este deja folosit, se adaugă un sufix. Cheia externă compusă impune corespondența dintre asociere și titular. Încetarea accesului lasă copia și istoricul la client. GIF-urile și instrucțiunile externe se citesc în timp real.
