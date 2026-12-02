# Testarea prototipului

## Mediu și comenzi

Verificări efectuate la 2 decembrie 2026 pe Windows, Node.js 24.13.0 și npm 11.6.2. Testele folosesc un PostgreSQL 18.1 real, temporar, lansat de `embedded-postgres`, și Supertest asupra aplicației Express. Nu există un substitut in-memory pentru SQL și nu sunt folosite conturile/baza de dezvoltare.

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

`npm test` inițializează un cluster separat în directorul temporar al sistemului, aplică migrația și seed-ul de două ori, execută scenariile și oprește clusterul. Nu necesită `.env` sau un PostgreSQL instalat separat. Port implicit 15439; pentru un port ocupat/rezervat:

```powershell
$env:TEST_PG_PORT='15440'
npm test
```

Pe Linux folosește un utilizator non-root. Primul `npm ci` necesită acces la registry pentru dependențe și binarele PostgreSQL ale platformei. La o întrerupere brutală pot rămâne directoare temporare; acestea nu sunt baza aplicației. Nu rula două suite simultan pe același port.

## Date de probă și scenarii automate

Conturile de test au emailuri UUID `test-…@example.com`, numele „Alex” și parola fictivă `Test-only-password-123`. Fiecare scenariu primește o aplicație nouă cu limitator propriu; baza temporară este comună, dar utilizatorii sunt distincți. Catalogul conține 34 de exerciții și șapte grupe.

| Scenariu | Date / verificări | Rezultat |
| --- | --- | --- |
| Migrare și seed repetabile | Două aplicări, un singur rând în `schema_migrations`, exact 34 de exerciții | Trecut |
| Conturi și profil | Register invalid 422, email duplicat normalizat 409, parolă greșită 401, cookie HttpOnly/SameSite, recuperare CSRF, profil/fus orar salvat și regăsit la login, logout revocă accesul, hash fără parolă brută | Trecut |
| Catalog | `Piept` + `barbell` + `bench` → Bench Press; căutare fără rezultat; pagină/tip invalide respinse | Trecut |
| Flux PR și istoric | Sesiune anterioară 60×8; apoi 60×8, 65×6, 65×5: trei serii recitite, volum 1195.00, PR 65.00 susținut de prima serie de 65 kg; repetarea finalizării identică; 65×4 nu produce PR; completed nu permite modificare/ștergere; agregări numai din finalizate | Trecut |
| Izolare și validare serii | B nu poate citi/finaliza/modifica sesiunea lui A (404); sesiune goală 422; greutate negativă, 3 zecimale, zero/fractional reps respinse; PUT repetat păstrează o serie; DELETE funcțional; 0 kg poate fi PR inițial | Trecut |
| Concurență | Finalizări simultane pentru 70 și 80 kg, plus repetarea celei de 80: un PR de 80 kg și un singur eveniment pentru sesiunea de 80 | Trecut |
| Rollback tranzacțional | Trigger de test provoacă eroare la inserarea evenimentului de 333 kg: răspuns generic 500, sesiunea rămâne în curs, seria există, PR-ul nu apare; după eliminarea trigger-ului, reîncercarea reușește | Trecut |
| JWT și expirare | Cookie cu JWT modificat și sesiune DB expirată → 401 | Trecut |
| Erori HTTP / limitare | Origin absent/străin 403, JSON malformat 400, rută absentă 404, prag de login 429 | Trecut |

Rezultat final al suitei: **9 teste trecute, 0 eșuate**. Testul de rollback produce intenționat un log `request_failed`; acesta nu reprezintă un eșec al suitei și nu expune mesajul SQL în răspuns.

Verificarea TypeScript trece pentru ambele proiecte. Build-ul backend/frontend trece, cu pagina de recorduri/grafic încărcată separat și fără avertismentul inițial de chunk mare. Verificarea HTTP a confirmat 200 pentru pagina dev, ruta frontend `/records` din build, asset-urile JS/CSS și health check-ul bazei de date în ambele moduri. Aceste verificări nu execută JavaScript-ul interfeței într-un browser. Nu este configurat încă un linter separat. Nu se declară UC-02 sau UC-04 integral validate: ele includ funcții din etapele viitoare. UC-01 este acoperit la nivel API; UC-03 este verificat cu sesiune rapidă, fără program-sursă.

## Verificări manuale de efectuat în browser

Accesul browser automat nu a fost disponibil: host-ul browserului nu a putut fi accesat, iar fallback-ul Chrome a fost oprit de instrument deoarece URL-ul ferestrei nu putea fi confirmat. **Nu sunt declarate trecute teste vizuale, teste de click end-to-end în browser sau măsurători la 360/768/1440 px.** CSS-ul include breakpoint-uri responsive, dar acestea necesită verificare vizuală.

Urmează fluxul de probă din [README](../README.md), apoi:

1. La 360, 768 și 1440 px verifică login/register, dashboard, filtre, recorduri, formularul de serii și profilul: fără scroll orizontal; navigare inferioară pe mobil și sidebar pe desktop.
2. Confirmă că biblioteca nu conține imagini de exerciții. Filtrele și căutarea trebuie să se combine și să reseteze pagina.
3. Navighează cu Tab/Shift+Tab/Enter. Etichetele, focusul, afișarea parolei și mesajele de eroare trebuie să fie accesibile. Verifică și cu un cititor de ecran.
4. Introdu parole diferite în formularul de înregistrare; nu trebuie trimis contul. După înregistrare, login-ul trebuie să păstreze emailul și să arate confirmarea.
5. Salvează o serie și reîncarcă pagina; apoi închide/redeschide aplicația cu aceeași bază. Datele salvate trebuie să rămână. Părăsește un formular modificat și verifică avertizarea.
6. Întrerupe rețeaua în timpul salvării: valorile introduse trebuie păstrate, eroarea afișată și reîncercarea posibilă. Un eșec de citire nu trebuie afișat drept listă goală.
7. Finalizează sesiunea: formularul devine doar pentru consultare, iar PR-ul/graficul/tabelul reflectă datele. Reîncarcă și verifică logout/login și cont nou fără performanțe fictive.

## Probleme întâlnite și limite

- Sandbox-ul inițial a blocat procesele copil (`EPERM`); testele și build-ul au rulat cu permisiunea necesară.
- Windows a refuzat portul inițial 55439 cu `Permission denied`; portul de test a fost mutat la 15439 și suitele au trecut.
- Motorul Docker Desktop nu rula; aplicația și testele au folosit PostgreSQL local real. Fișierul Compose este furnizat, dar pornirea prin Docker nu a fost probată în acest mediu.
- Nu există probe de încărcare p95, backup/restaurare, HTTPS public sau matrice completă Chrome/Firefox/Edge. Țintele CNF-08–10 nu sunt certificate.
- Sesiunile rapide au un exercițiu, maximum 100 de serii. Nu există planner, intervale de progres, frecvență săptămânală, editare a sesiunilor finalizate, recuperare parolă sau funcționare offline.
- Unele detalii de validare Zod rămân în engleză. Rate limiting-ul este per proces, fără store distribuit. Migrarea datelor între versiunile majore PostgreSQL nu este automatizată.
