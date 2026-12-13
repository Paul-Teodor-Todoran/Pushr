# Testarea Pushr

Prima parte descrie verificările executate. [Scenariile de acceptanță](#scenarii-de-acceptanță) detaliază rezultatele așteptate pentru verificările automate și manuale.

## Mediu și comenzi

Verificări efectuate la 13 decembrie 2026 pe Windows, Node.js 26.13.0 și npm 11.20.0. Testele folosesc un PostgreSQL 18.1 real, temporar, lansat de `embedded-postgres`, și Supertest asupra aplicației Express. Nu există un substitut in-memory pentru SQL și nu sunt folosite conturile/baza de dezvoltare.

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

`npm test` inițializează un cluster separat în directorul temporar al sistemului, aplică migrațiile și seed-ul de două ori, execută scenariile și oprește clusterul. Nu necesită `.env` sau un PostgreSQL instalat separat. Port implicit 15439; pentru un port ocupat/rezervat:

```powershell
$env:TEST_PG_PORT='15440'
npm test
```

Pe Linux folosește un utilizator non-root. Primul `npm ci` necesită acces la registry pentru dependențe și binarele PostgreSQL ale platformei. La o întrerupere brutală pot rămâne directoare temporare; acestea nu sunt baza aplicației. Nu rula două suite simultan pe același port.

## Date de probă și scenarii automate

Conturile de test au emailuri UUID `test-…@example.com`, numele „Alex” și parola fictivă `Test-only-password-123`. Fiecare scenariu primește o aplicație nouă cu limitator propriu; baza temporară este comună, dar utilizatorii sunt distincți. Catalogul conține 34 de exerciții și șapte grupe.

| Scenariu | Date / verificări | Rezultat |
| --- | --- | --- |
| Migrare și seed repetabile | Două aplicări, patru rânduri în `schema_migrations`, exact 34 de exerciții, corespondența cu ghidurile și formatul celor 68 de URL-uri externe pentru fotografii | Trecut |
| Conturi și profil | Register invalid 422, email duplicat normalizat 409, parolă greșită 401, cookie HttpOnly/SameSite, recuperare CSRF, profil/fus orar salvat și regăsit la login, logout revocă accesul, hash fără parolă brută | Trecut |
| Catalog | `Piept` + `barbell` + `bench` → Bench Press; căutare fără rezultat; pagină/tip invalide respinse | Trecut |
| Flux PR și istoric | Sesiune anterioară 60×8; apoi 60×8, 65×6, 65×5: trei serii recitite, volum 1195.00, PR 65.00 susținut de prima serie de 65 kg; repetarea finalizării identică; 65×4 nu produce PR; completed nu permite modificare/ștergere; agregări numai din finalizate | Trecut |
| Izolare și validare serii | B nu poate citi/finaliza/modifica sesiunea lui A (404); sesiune goală 422; greutate negativă, 3 zecimale, zero/fractional reps respinse; PUT repetat păstrează o serie; DELETE funcțional; 0 kg poate fi PR inițial | Trecut |
| Concurență | Finalizări simultane pentru 70 și 80 kg, plus repetarea celei de 80: un PR de 80 kg și un singur eveniment pentru sesiunea de 80 | Trecut |
| Rollback tranzacțional | Trigger de test provoacă eroare la inserarea evenimentului de 333 kg: răspuns generic 500, sesiunea rămâne în curs, seria există, PR-ul nu apare; după eliminarea trigger-ului, reîncercarea reușește | Trecut |
| JWT și expirare | Cookie cu JWT modificat și sesiune DB expirată → 401 | Trecut |
| Erori HTTP / limitare | Origin absent/străin 403, JSON malformat 400, rută absentă 404, prag de login 429 | Trecut |
| Actualizarea schemei | O sesiune rapidă cu serie și PR din schema 001 supraviețuiește aplicării repetate a migrărilor | Trecut |
| Programe și sesiuni | Izolare, ordine, editare atomică, două porniri simultane, copie a țintelor, volum 680 și două PR-uri | Trecut |
| Istoric și progres | Interval local, maxim 65 kg, volum 870, două sesiuni, săptămână de luni, date invalide | Trecut |
| Calendar | Mutare, anulare, protejarea zilelor programate, pornire concurentă, arhivare | Trecut |
| Clienți | Activare repetabilă din profil, CSRF, acceptare și refuz, șabloane, izolare între clienți, citire fără scriere, miezul nopții în fusul clientului, încetare | Trecut |
| Exerciții personale | Izolarea bibliotecii, a sesiunilor și a șabloanelor între conturi | Trecut |
| Consecvență | Trei date distincte, o singură realizare și numărare unică a unei sesiuni cu exercițiu repetat | Trecut |
| ExerciseDB | Filtre, cursor, validarea URL-ului GIF, erori externe simulate și autentificare | Trecut |
| Ghid atribuit | Copii independente de biblioteca personală, calendar, sesiune și PR după încetarea asocierii | Trecut |

Suita a încheiat cu **18 teste trecute, 0 eșuate**. Testul de rollback produce intenționat un log `request_failed`; acesta nu reprezintă un eșec al suitei și nu expune mesajul SQL în răspuns.

Verificarea TypeScript și build-ul trec pentru ambele proiecte. Nu este configurat un linter separat.

## Verificări în browser

O probă locală în Chrome, Edge și Firefox 162 pentru Playwright, în mod headless, separată de `npm test`, a folosit build-ul servit de Express și o bază temporară. Au fost verificate activarea rolului din Profil, fotografiile și redarea GIF-ului pentru Bench Press, adăugarea unei mișcări din ExerciseDB și deschiderea acesteia în sesiunea rapidă. Au fost verificate și crearea unui exercițiu personal, selecția din catalog, programul cu două exerciții, programarea și pornirea din calendar, salvarea manuală și automată, rezumatul de 680 kg × repetări, progresul și comparația cu un interval gol. În două contexte de browser s-au verificat invitația, acceptarea și accesul antrenorului la calendar, detalii și istoric fără câmpuri de editare a seriilor.

La 360, 768 și 1440 px au fost verificate dimensiunile paginii și ale panourilor pe dashboard, editor, calendar, sesiune, detaliu, progres și istoric. Nu s-au observat depășiri orizontale în acest flux. Aceste verificări nu acoperă toate combinațiile de date, navigarea completă cu tastatura sau cititoarele de ecran.

## Verificări manuale suplimentare

Urmează fluxul de probă din [README](../README.md), apoi:

1. La 360, 768 și 1440 px verifică login/register, dashboard, filtre, recorduri, formularul de serii și profilul: fără scroll orizontal; navigare inferioară pe mobil și sidebar pe desktop.
2. Deschide un ghid standard, verifică ambele fotografii și pornește și oprește GIF-ul. Blochează încărcarea imaginilor de la `raw.githubusercontent.com` și verifică mesajul „Fotografie indisponibilă” și accesul la GIF. Filtrele și căutarea trebuie să se combine și să reseteze pagina.
3. Navighează cu Tab/Shift+Tab/Enter. Etichetele, focusul, afișarea parolei și mesajele de eroare trebuie să fie accesibile. Verifică și cu un cititor de ecran.
4. Introdu parole diferite în formularul de înregistrare; nu trebuie trimis contul. După înregistrare, login-ul trebuie să păstreze emailul și să arate confirmarea.
5. Salvează o serie și reîncarcă pagina; apoi închide/redeschide aplicația cu aceeași bază. Datele salvate trebuie să rămână. Părăsește un formular modificat și verifică avertizarea.
6. Întrerupe rețeaua în timpul salvării: valorile introduse trebuie păstrate, eroarea afișată și reîncercarea posibilă. Un eșec de citire nu trebuie afișat drept listă goală.
7. Finalizează sesiunea: formularul devine doar pentru consultare, iar PR-ul/graficul/tabelul reflectă datele. Reîncarcă și verifică logout/login și cont nou fără performanțe fictive.

## Performanță locală (CNF-08)

`npm run test:load` pornește o instanță PostgreSQL temporară pe portul `15442` (configurabil prin `LOAD_PG_PORT`). Sunt create 20 de conturi cu câte 500 de sesiuni, fiecare cu un exercițiu și o serie. Cinci runde a câte 20 de cereri simultane măsoară fiecare operație prin Supertest. Autentificarea, pregătirea datelor și serviciul extern sunt în afara măsurătorilor. Comanda eșuează dacă p95 atinge sau depășește pragul.

| Operație | p95 local (100 de cereri) | Prag |
| --- | ---: | ---: |
| Istoric | 73,2 ms | 500 ms |
| Sumar | 26,6 ms | 500 ms |
| Progres pe exercițiu | 28,5 ms | 500 ms |
| Finalizare | 23,7 ms | 1.000 ms |

## Probleme întâlnite și limite

- Sandbox-ul inițial a blocat procesele copil (`EPERM`); testele și build-ul au rulat cu permisiunea necesară.
- Windows a refuzat portul inițial 55439 cu `Permission denied`; portul de test a fost mutat la 15439 și suitele au trecut.
- Motorul Docker Desktop nu rula; aplicația și testele au folosit PostgreSQL local real. Fișierul Compose este furnizat, dar pornirea prin Docker nu a fost probată în acest mediu.
- `docker compose --profile backup config -q` și verificarea sintaxei scriptului au trecut. Rămân de probat restaurarea efectivă și HTTPS public. Proba Firefox a folosit distribuția Playwright. Matricea completă de acceptanță pe versiunile stabile rămâne de parcurs.
- Limita este de 100 de serii pe exercițiu într-o sesiune. Nu există editare după finalizare, recuperare parolă sau funcționare offline.
- Unele detalii de validare Zod rămân în engleză. Rate limiting-ul este per proces, fără store distribuit. Migrarea datelor între versiunile majore PostgreSQL nu este automatizată.

## Scenarii de acceptanță

Scenariile de mai jos extind [cazurile de utilizare](use-cases.md) și verifică [API-ul extins](data-model.md#contracte-api-extinse). Tabelul de la începutul documentului indică ce s-a verificat automat.

### MVP — programe, sesiuni și progres

| Scenariu | Date / acțiuni | Rezultat așteptat |
| --- | --- | --- |
| Migrare și compatibilitate | Se salvează o sesiune rapidă și un PR în schema prototipului, apoi se aplică de două ori migrările noi. | Se păstrează ID-urile, seriile și PR-ul. Sursa și țintele lipsesc. A doua rulare nu dublează datele. |
| Editor (UC-02) | Se salvează „Push” cu două exerciții, se schimbă ordinea și se încearcă o actualizare cu zero repetări la al doilea exercițiu. | Ordinea validă persistă. Răspunsul 422 lasă întregul program în ultima stare validă. Alt cont primește 404 la citire și modificare. |
| Copia zilei (UC-03) | Se pornește ziua cu Bench Press 3 × 8 și Incline Dumbbell Press 3 × 10. Se schimbă prima țintă în program și se reia sesiunea. | Aceeași sesiune păstrează ordinea și țintele inițiale. Exercițiile fără serii efectuate nu generează performanțe. |
| Finalizare cu mai multe exerciții | Pe un cont fără PR-uri se salvează 60 kg × 8 la primul exercițiu și 20 kg × 10 la al doilea. Se repetă finalizarea. | O singură sesiune în istoric, volum de 680 kg·repetări, două PR-uri distincte și câte un eveniment pentru fiecare. |
| Intervale (UC-04) | Se folosesc seriile din 2 și 5 noiembrie 2026 pentru perioada 1–7 noiembrie. Se repetă cu interval gol și cu date inversate. | Maxim 65 kg, volum 870 kg·repetări și două sesiuni în săptămâna selectată. Intervalul gol nu generează puncte, iar cel inversat primește 422. |

### După MVP — calendar personal (UC-05, CF-21)

Se repetă fluxul pentru un cont fără antrenor, un client asociat și un antrenor în calendarul său. Pentru fiecare se verifică datele returnate de `GET /calendar`, istoricul și indicatorii înainte și după finalizare.

| Scenariu | Date / acțiuni | Rezultat așteptat |
| --- | --- | --- |
| Programare și mutare | „Push” este programat pe 2 noiembrie și mutat pe 3 noiembrie. | O singură intrare pe 3 noiembrie, fără sesiune, volum sau PR. Ziua din program rămâne neschimbată. |
| Anulare | Se programează aceeași zi de două ori și se anulează prima intrare. | A doua programare și programul rămân disponibile. Pornirea din intrarea anulată primește 404. |
| Pornire concurentă | Două cereri `POST /sessions` cu același `calendarEntryId`, urmate de mutare și anulare. | Un singur ID de sesiune, o singură copie a țintelor. Mutarea și anularea primesc 409. |
| Reluare și finalizare | Se salvează o serie, se reîncarcă pagina, se reia sesiunea și se repetă finalizarea. | Aceeași intrare trece prin „Planificat”, „În curs” și „Finalizat”. Calendarul și istoricul deschid aceeași sesiune. |
| Limita zilei (RB-07–09) | Client în `Europe/Bucharest`, antrenor în `UTC`. Sesiune rapidă începută pe 5 noiembrie 2026 la 21:55 UTC și finalizată la 22:05 UTC. | Ambele calendare ale clientului, deschise de cei doi participanți, arată sesiunea pe 5 noiembrie. Progresul clientului o include pe 6 noiembrie, după ora locală a finalizării. |

### După MVP — antrenor și clienți (UC-06–07, CF-17–20)

Se folosesc un antrenor, doi clienți (Alex și Maria) și un cont neasociat. Fiecare verificare de acces se repetă prin API, independent de comenzile vizibile în interfață.

| Scenariu | Date / acțiuni | Rezultat așteptat |
| --- | --- | --- |
| Invitații | Antrenorul invită ambii clienți. Se repetă invitația pentru Alex. Alex acceptă, Maria refuză. | Invitația duplicată primește 409. Înainte de acceptare, accesul la antrenamente primește 404. După răspuns, doar calendarul și istoricul lui Alex sunt accesibile dintre cele două. |
| Izolare între clienți | Cu ambele asocieri active se cere sesiunea lui Alex pe ruta Mariei. Se încearcă și o programare pentru Maria cu o zi a lui Alex. | Ambele cereri primesc 404. Nu apar modificări în niciun calendar. Contul neasociat nu poate consulta datele clienților. |
| Planuri și șabloane (RB-12) | Se atribuie același șablon ambilor clienți. Se schimbă ținta numai pentru Alex. | Copiile au ID-uri distincte. Șablonul și planul Mariei păstrează țintele inițiale. Modificarea unui program personal al lui Alex de către antrenor primește 404. |
| Rezultate și permisiuni | Alex începe planul din UC-07. Antrenorul consultă seriile salvate, apoi încearcă să le modifice și să finalizeze sesiunea prin rutele personale. | Citirea prin ruta clientului reușește. Scrierile primesc 404. După finalizarea de către Alex, doar indicatorii lui includ volumul de 1.195 kg·repetări. |
| Încetarea asocierii | Alex încheie asocierea în timp ce antrenorul are editorul deschis. Se încearcă salvarea și recitirea cu sesiunea de autentificare existentă. Se repetă cu încetarea inițiată de antrenor. | Cererile ulterioare primesc 404. Alex păstrează programările, programele și rezultatele. Accesul la Maria rămâne neschimbat. |

### Verificări manuale propuse pentru E-13–15

1. La 360, 768 și 1440 px, navighează cu tastatura între date, deschide o zi liberă și programează un antrenament. Verifică focusul, etichetele de stare și revenirea din editor la data aleasă.
2. Întârzie încărcarea calendarului lui Alex și treci la Maria. Verifică numele, fusul orar și data. Răspunsul întârziat pentru Alex nu trebuie să înlocuiască datele Mariei.
3. Revino la „Calendarul meu” și verifică separarea antrenamentelor personale. După încetarea unei asocieri, redeschide legătura către client și verifică mesajul „Resursa nu a fost găsită”.
