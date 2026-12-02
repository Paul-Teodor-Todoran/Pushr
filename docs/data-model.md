# Modelul de date și API implementate

Sursa executabilă a schemei este [`backend/migrations/001_initial.sql`](../backend/migrations/001_initial.sql). Se folosește PostgreSQL, UUID generat de DB (sesiunea de autentificare primește UUID din Node), momente `timestamptz` și greutăți `numeric(8,2)` în kg. Momentele sunt absolute; API-ul le serializează ISO 8601 UTC. Fusul orar al profilului controlează afișarea și gruparea zilnică.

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
| `exercises` | UUID, grupă principală FK, nume unic, `type` din `barbell`, `dumbbell`, `machine`, `cable`, `bodyweight`. 34 de exerciții în seed, fără imagini. |
| `workout_sessions` | UUID, proprietar FK, `name_snapshot`, status `in_progress`/`completed`, început și final opțional. CHECK impune prezența finalului exact pentru status completed. |
| `session_exercises` | UUID, sesiune FK, exercițiu FK, `exercise_name_snapshot`, poziție pozitivă unică în sesiune. Incrementul creează un singur exercițiu/sesiune, la poziția 1. |
| `performed_sets` | UUID, exercițiu din sesiune FK, număr 1–100 unic în exercițiul sesiunii, greutate 0–9999,99 kg, repetări întregi 1–1000. PUT face upsert după exercițiu–număr. |
| `personal_records` | UUID, utilizator/exercițiu FK cu pereche UNIQUE, greutatea maximă, seria-sursă FK unică, momentul obținerii. |
| `pr_events` | UUID, sesiune/exercițiu FK cu pereche UNIQUE, seria-sursă FK unică, greutatea veche opțională, greutatea nouă, moment. Reprezintă evenimentul istoric chiar dacă recordul curent este depășit. |
| `schema_migrations` | Nume fișier SQL unic, momentul aplicării. Administrat de runner. |

FK-urile împiedică referințele inexistente. Exercițiile folosite nu se șterg prin API. Numele sesiunii/exercițiului sunt copii istorice. În acest increment nu există tabele pentru programe/zile sau ținte planificate; vor fi adăugate prin migrații noi, fără a reinterpreta sesiunile rapide existente. Nu se include încă descriere de exercițiu, deoarece catalogul solicitat este textual și compact.

Indexuri explicite: sesiuni pe `(user_id, completed_at DESC)`, sesiuni de autentificare pe utilizator, exerciții pe grupă și `session_exercises(exercise_id,session_id)`. Cheile unice creează și indexurile necesare pentru upsert-uri.

## Persistență, PR și integritate

Migrațiile se aplică cu `npm run db:migrate`; seed-ul cu `npm run db:seed`. Ambele sunt repetabile. Docker păstrează datele în volumul `pushr_data`; `db:local` le păstrează în `.local-postgres/` ignorat de Git. Testele au propriul cluster temporar și nu citesc baza aplicației. Nu există mecanism de backup implementat.

Toate valorile greutate/volum sunt calculate și agregate în SQL, apoi transmise ca șiruri zecimale exacte (`"65.00"`, `"1195.00"`). Browserul le convertește doar pentru afișare/grafic.

Finalizarea folosește tranzacție, lock pe sesiune și advisory lock pe perechea utilizator–exercițiu. Se alege maximul, apoi prima poziție/serie la egalitate. Upsert-ul actualizează PR numai la greutate strict mai mare; prima performanță, inclusiv 0 kg, este record inițial. Evenimentul și starea completed sunt salvate atomic. Egalitatea nu creează eveniment. Modificările de serii folosesc același lock pe sesiune și sunt respinse după finalizare. Proprietatea și apartenența seriei sunt verificate în serviciu; FK-urile individuale singure nu exprimă toate aceste relații de autorizare.

Volum = suma `weight_kg × reps` din seriile salvate; în dashboard/progres intră doar sesiuni completed. Volumul din detaliul unei sesiuni în curs este etichetat „salvat”. Maximele se calculează separat pe exercițiu. Toate statisticile implementate acoperă întreaga activitate; nu acceptă încă intervale calendaristice.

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
| GET `/me` | — | 200 `{id,email,displayName,timezone}` |
| PATCH `/me` | `displayName`, `timezone` | 200 profil actualizat |
| GET `/muscle-groups` | — | 200 `[{id,name}]` |
| GET `/exercises` | `search?`, `muscleGroupId?`, `type?`, `page?`, `pageSize?` | Listă paginată `{id,name,type,muscleGroupId,muscleGroup}` |
| POST `/sessions` | `exerciseId` | 201 detaliu sesiune rapidă |
| GET `/sessions` | `status?`, `page?`, `pageSize?` | Listă personală descrescătoare după început |
| GET `/sessions/:id` | UUID | Detaliu cu exerciții, serii, volum, `newRecords` |
| PUT `/sessions/:id/exercises/:sessionExerciseId/sets/:setNumber` | `weightKg` șir zecimal, `reps` număr întreg | 200 detaliul actualizat, atât la creare cât și la înlocuire |
| DELETE `/sessions/:id/exercises/:sessionExerciseId/sets/:setNumber` | Număr serie | 204; numai sesiuni în curs |
| POST `/sessions/:id/complete` | — | 200 detaliu finalizat; repetarea returnează același rezultat |
| GET `/records` | `exerciseId?` | Array `{id,exerciseId,name,bestWeightKg,achievedAt,reps}` |
| GET `/stats/summary` | — | `{sessions,records,volume}`, toate sesiunile finalizate |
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

Mesajul general și erorile operaționale sunt în română; unele detalii tehnice de validare Zod sunt încă în engleză. API-ul respinge parametrii de filtrare necunoscuți, inclusiv intervalele încă neimplementate, pentru a evita rezultate înșelătoare.
