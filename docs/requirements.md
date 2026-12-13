# Cerințe

## Prioritizare și scop

Se folosește MoSCoW: **Must** este obligatoriu pentru MVP, **Should** este o extensie recomandată după MVP, **Could** este opțional dacă există timp, iar **Won't** este exclus din această etapă. Ordinea implementării nu elimină din MVP cerințele Must.

## Cerințe funcționale

| ID | Prioritate | Cerință | Criteriu de acceptanță |
| --- | --- | --- | --- |
| CF-01 | Must | Înregistrare cu nume, email și parolă. | Un email valid, unic și o parolă de minimum 12 caractere creează un cont; emailul duplicat este respins fără cont suplimentar. |
| CF-02 | Must | Autentificare și deconectare. | Datele corecte permit accesul; datele greșite produc un mesaj generic; după deconectare, sesiunea nu mai permite cereri protejate. |
| CF-03 | Must | Vizualizarea și actualizarea profilului. | Utilizatorul schimbă numele afișat și fusul orar, iar valorile persistă după reautentificare. |
| CF-04 | Must | Bibliotecă de exerciții. | Lista poate fi filtrată cumulativ după grupa musculară și tip; lipsa rezultatelor are mesaj dedicat. Fiecare exercițiu standard are descriere, fotografii și acces la un GIF. Exercițiile ExerciseDB pot fi căutate și selectate în programe și sesiuni. |
| CF-05 | Must | Crearea și modificarea programelor. | Un program salvat cu nume și zile de antrenament poate fi redeschis și modificat de proprietar. |
| CF-06 | Must | Configurarea exercițiilor planificate. | Pentru fiecare zi se pot selecta și ordona exerciții, cu număr întreg pozitiv de serii și repetări. |
| CF-07 | Must | Pornirea unei sesiuni dintr-o zi de program. | Sesiunea primește o copie a configurației zilei; modificarea ulterioară a programului nu schimbă sesiunea. |
| CF-08 | Must | Înregistrarea și salvarea seriilor efectuate. | Greutatea și repetările valide persistă; valorile invalide sunt respinse atât în interfață, cât și în API. |
| CF-09 | Must | Finalizarea unei sesiuni. | O sesiune cu cel puțin o serie validă apare o singură dată în istoric și contribuie la statistici. |
| CF-10 | Must | Consultarea istoricului. | Lista afișează sesiunile finalizate descrescător după dată; detaliile includ exercițiile și toate seriile efectuate. |
| CF-11 | Must | Calcularea și evidențierea PR. | O greutate strict mai mare decât maximul anterior actualizează PR; egalitatea nu generează un record nou. |
| CF-12 | Must | Dashboard de progres. | Exercițiul și perioada selectate determină greutatea maximă, volumul și frecvența; lipsa datelor este afișată explicit. |
| CF-13 | Should | Șabloane distincte de antrenament. | Aplicarea unui șablon produce o copie editabilă fără modificarea originalului. |
| CF-14 | Should | Compararea a două perioade. | Aceiași indicatori sunt calculați pentru intervalele selectate, cu tratarea perioadei fără date. |
| CF-15 | Could | Exerciții personalizate. | Un exercițiu creat este accesibil doar proprietarului și poate fi selectat în programele sale. |
| CF-16 | Could | Realizări pentru consecvență. | Un prag documentat de sesiuni finalizate acordă o realizare o singură dată. |
| CF-17 | Should | Rol de antrenor. | Titularul activează rolul prin „Devino antrenor” în Profil. Un cont de antrenor păstrează accesul la propriile programe, calendar și sesiuni și are o secțiune separată „Clienți”. Rolul singur nu acordă acces la datele altui cont. |
| CF-18 | Should | Asocierea conturilor de client. | Antrenorul poate invita mai mulți clienți. Fiecare poate accepta sau refuza invitația. Doar acceptarea activează asocierea, iar oricare dintre părți o poate încheia. |
| CF-19 | Should | Consultarea antrenamentelor unui client. | Pentru clientul selectat, antrenorul poate consulta calendarul, istoricul și detaliile sesiunilor, inclusiv exercițiile, greutățile și repetările salvate. Schimbarea clientului afișează exclusiv datele persoanei selectate. |
| CF-20 | Should | Planificarea antrenamentelor pentru un client. | Antrenorul configurează zile, exerciții și ținte conform CF-04–06, apoi programează o zi în calendarul clientului. Clientul vede planul și poate începe, relua și finaliza sesiunea conform CF-07–09. |
| CF-21 | Should | Calendar personal pentru toate conturile. | Fiecare utilizator poate alege o dată pentru un antrenament din programul său și îl poate muta sau anula înainte de începere. Calendarul afișează antrenamentele planificate, în curs și finalizate, inclusiv sesiunile fără programare. Nu este necesară asocierea cu un antrenor. |

## Reguli de business pentru MVP

- RB-01: fiecare utilizator are acces exclusiv la propriile programe, sesiuni, statistici și PR-uri. Biblioteca standard este comună și se consultă fără a fi modificată de utilizatori.
- RB-02: greutățile se exprimă în kg și se salvează ca valori zecimale nenegative; repetările și numărul planificat de serii sunt întregi strict pozitivi. Înregistrarea a 0 kg este permisă pentru exerciții fără încărcare externă.
- RB-03: PR în MVP înseamnă cea mai mare greutate externă efectuată într-o serie cu minimum o repetare, pentru același utilizator și exercițiu. Nu se estimează 1RM și nu se compară exerciții diferite. Prima performanță constituie recordul inițial.
- RB-04: volumul este suma `greutate_kg × repetări` pentru seriile salvate ale sesiunilor finalizate din selecție. Pentru exercițiile fără încărcare externă, această măsură are valoarea zero și nu exprimă efortul corporal.
- RB-05: frecvența este numărul de sesiuni finalizate pe zi/săptămână în interval; cu filtru de exercițiu se numără doar sesiunile care îl conțin.
- RB-06: sesiunile au starea `in_progress` sau `completed`. Seriile pot fi schimbate doar în sesiuni în curs. Finalizarea este atomică și repetarea ei nu dublează sesiunea sau PR-ul. Editarea/ștergerea sesiunilor finalizate este amânată după MVP.
- RB-07: datele sunt stocate în UTC. Intervalele calendaristice se interpretează în fusul orar al profilului, cu început inclusiv și sfârșit exclusiv. Pentru data finală selectată în UI se folosește începutul zilei următoare ca limită exclusivă.

## Reguli de business după MVP — calendar și relația antrenor–client

- RB-08: calendarul personal este disponibil și antrenorului pentru propriile antrenamente. O programare leagă o zi de program de o dată din calendarul titularului, în fusul orar al acestuia (RB-07). Ziua săptămânii din editor este orientativă și nu generează automat programări recurente.
- RB-09: „Planificat” descrie o programare fără sesiune începută. La pornire, sesiunea preia o copie a exercițiilor și țintelor (CF-07). Aceeași intrare permite apoi reluarea sesiunii sau consultarea rezultatului, fără dublare. Sesiunile fără programare apar la data începerii. Numai sesiunile finalizate contribuie la istoricul rezultatelor, statistici și PR-uri.
- RB-10: pentru CF-19–20, singura excepție de la accesul exclusiv din RB-01 este o asociere activă, verificată pe server la fiecare cerere (CNF-01). Antrenorul poate consulta antrenamentele clientului și poate crea și modifica planurile și programările pe care i le-a atribuit. Nu poate modifica programele personale ale clientului, introduce serii sau finaliza sesiuni în locul lui.
- RB-11: clientul păstrează planurile atribuite, programările, sesiunile și rezultatele în contul propriu. Încetarea asocierii retrage imediat accesul antrenorului, fără ștergerea datelor clientului. Antrenamentele unui client nu contribuie la indicatorii antrenorului sau ai altui client.
- RB-12: la folosirea unui șablon (CF-13), fiecare client primește o copie distinctă a planului. Modificarea țintelor pentru un client nu afectează șablonul sau planurile celorlalți clienți.

## Cerințe nefuncționale

Pragurile de performanță sunt ținte de acceptanță propuse, care vor fi măsurate după implementare.

| ID | Prioritate | Cerință | Verificare propusă |
| --- | --- | --- | --- |
| CNF-01 | Must | Izolarea datelor și autorizare pe server. | Cererile neautorizate ale utilizatorului B pentru ID-urile private ale lui A returnează 404 și nu modifică date. După MVP se verifică și limitele asocierii din RB-10–11. |
| CNF-02 | Must | Protejarea autentificării. | Parole stocate doar ca hash adaptiv cu salt; JWT cu expirare de 60 minute, verificarea semnăturii și revocare la logout; limitare a încercărilor de login. |
| CNF-03 | Must | Transport și validare sigure. | În mediul public se folosește HTTPS; cookie-ul de sesiune este HttpOnly, Secure și SameSite; cererile de scriere verifică originea și un token CSRF; interogările SQL sunt parametrizate. |
| CNF-04 | Must | Integritatea datelor. | Cheile externe și constrângerile resping date invalide; un eșec în finalizare nu lasă sesiune finalizată fără actualizarea PR-ului. |
| CNF-05 | Must | Interfață responsive și accesibilă. | Fluxurile principale funcționează la lățimi de 360, 768 și 1440 px, fără scroll orizontal; formularele au etichete, focus vizibil și sunt operabile cu tastatura. |
| CNF-06 | Must | Erori clare și protejarea informațiilor. | Formularele păstrează datele introduse după erori; API-ul nu expune parole, tokenuri sau stack trace-uri în răspunsuri/loguri. |
| CNF-07 | Must | Mentenabilitate și verificare. | Module separate pe domenii, migrații versionate și verificări de tipuri, build și teste critice înaintea integrării. |
| CNF-08 | Should | Timp de răspuns predictibil. | p95 sub 500 ms pentru citiri și sub 1 s pentru finalizare, la 20 utilizatori concurenți și 10.000 de sesiuni în baza de test, fără latența rețelei client. |
| CNF-09 | Should | Recuperarea datelor. | Backup zilnic în mediul găzduit și probă de restaurare într-o bază separată înainte de livrare. |
| CNF-10 | Should | Compatibilitate. | Scenariile de acceptanță trec pe versiunile stabile Chrome, Firefox și Edge disponibile la momentul livrării. |

## Excluderi (Won't)

Diagnostic medical, recomandări clinice automate, generare de programe pe baza evaluărilor medicale, integrare cu dispozitive fitness, rețea socială, plăți și funcționare offline completă. Extensiile necesită reprioritizare explicită.
