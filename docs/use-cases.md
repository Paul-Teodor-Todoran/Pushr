# Scenarii de utilizare

Scenariile descriu comportamentul propus și pot fi folosite ca teste de acceptanță după implementare. Actorul principal este utilizatorul; backend-ul validează și persistă datele. Identificatorii CF/CNF/RB trimit la [cerințe](requirements.md).

## UC-01 — Înregistrare, autentificare și profil

**Scop:** obținerea accesului la spațiul personal. **Cerințe:** CF-01–03, CNF-01–03. **Precondiții:** aplicația și API-ul sunt disponibile; emailul de test nu există. **Declanșator:** vizitatorul selectează „Creează cont”.

1. Utilizatorul introduce numele „Alex”, un email de test valid și o parolă de minimum 12 caractere, apoi trimite formularul.
2. Sistemul validează datele, creează contul și afișează confirmarea cu acces la autentificare.
3. Utilizatorul se autentifică folosind aceleași date.
4. Sistemul stabilește sesiunea și deschide dashboard-ul personal gol.
5. Utilizatorul deschide profilul, schimbă numele în „Alex Fitness” și fusul orar în `Europe/Bucharest`, apoi salvează.
6. Utilizatorul se deconectează și se autentifică din nou.

**Alternative și erori:** emailul deja folosit produce 409 și nu creează un al doilea cont; câmpurile invalide sunt marcate; parola greșită produce 401 cu mesaj generic; o eroare de rețea permite reîncercarea fără pierderea câmpurilor nesensibile.

**Postcondiții:** există un singur cont, cu profilul actualizat și parolă stocată ca hash.

**Verificare:** numele și fusul orar persistă după pasul 6; o cerere protejată făcută cu sesiunea revocată primește 401; nu sunt returnate hash-uri de parolă în răspunsurile API.

## UC-02 — Crearea și modificarea unui program

**Scop:** planificarea unei zile de antrenament reutilizabile. **Cerințe:** CF-04–06. **Precondiții:** utilizator autentificat; biblioteca conține Bench Press și Incline Dumbbell Press, asociate grupei „Piept”. **Declanșator:** selectarea „Program nou” din „Programe”.

1. Utilizatorul denumește programul „Push/Pull/Legs”.
2. Adaugă ziua „Push”, pentru luni.
3. Deschide selectorul de exerciții și filtrează după „Piept”.
4. Adaugă Bench Press cu 3 serii a câte 8 repetări și Incline Dumbbell Press cu 3 serii a câte 10 repetări.
5. Salvează programul și îl redeschide din listă.
6. Schimbă repetările planificate pentru Bench Press la 10 și salvează.

**Alternative și erori:** zero serii sau repetări este respins fără salvare parțială; o căutare fără rezultate afișează o stare goală; închiderea selectorului fără confirmare nu adaugă exerciții; la părăsirea formularului modificat se solicită confirmarea abandonării.

**Postcondiții:** programul aparține utilizatorului și conține ziua și exercițiile în ordinea aleasă.

**Verificare:** reîncărcarea paginii arată 3 × 10 pentru Bench Press și 3 × 10 pentru Incline Dumbbell Press; alt cont nu poate citi sau modifica acest program personal, nici prin apel direct al API-ului.

## UC-03 — Înregistrarea unui antrenament și actualizarea PR

**Scop:** salvarea unei sesiuni reale și detectarea unui record. **Cerințe:** CF-07–11, RB-02–06. **Precondiții:** utilizator autentificat, program cu Bench Press; există o sesiune finalizată anterioară cu maximul de 60 kg pentru acest exercițiu. **Declanșator:** selectarea „Începe antrenamentul” pentru o zi a programului.

1. Sistemul creează o sesiune în curs, cu copia exercițiilor și țintelor planificate.
2. Utilizatorul introduce și salvează trei serii Bench Press: 60 kg × 8, 65 kg × 6 și 65 kg × 5.
3. Sistemul confirmă salvarea seriilor; acestea pot fi regăsite după reîncărcarea paginii.
4. Utilizatorul selectează „Finalizează antrenamentul”.
5. Sistemul finalizează sesiunea, calculează volumul și actualizează PR-ul într-o tranzacție.
6. Aplicația deschide rezumatul și evidențiază noul PR de 65 kg.

**Alternative și erori:** greutatea negativă sau repetările zero sunt respinse, iar sesiunea rămâne în curs; finalizarea fără serii este respinsă; la pierderea conexiunii, interfața marchează datele nesalvate și permite reîncercarea; repetarea finalizării returnează același rezumat. O serie ulterioară egală cu 65 kg nu creează un PR nou.

**Postcondiții:** există o singură sesiune finalizată; PR-ul este 65 kg și trimite la prima serie care a atins această valoare în sesiune.

**Verificare:** volumul Bench Press al sesiunii este `60 × 8 + 65 × 6 + 65 × 5 = 1.195 kg·repetări`; istoricul conține cele trei serii; două cereri de finalizare nu dublează datele. Schimbarea programului nu modifică rezultatele sesiunii.

## UC-04 — Consultarea istoricului și progresului

**Scop:** evaluarea performanței într-o perioadă. **Cerințe:** CF-10–12, RB-04–07. **Precondiții:** cont cu două sesiuni finalizate Bench Press, pe 2 și 5 noiembrie 2026, fiecare cu o singură serie: 60 kg × 8, respectiv 65 kg × 6; nicio altă sesiune în interval. **Declanșator:** deschiderea „Istoric”, apoi „Progres”.

1. Utilizatorul deschide istoricul și selectează sesiunea din 5 noiembrie.
2. Sistemul afișează Bench Press, 65 kg și 6 repetări, cu starea finalizată.
3. Utilizatorul deschide „Progres”, selectează Bench Press și perioada 1–7 noiembrie 2026 inclusiv, în fusul orar al profilului.
4. Sistemul afișează seria temporală și indicatorii calculați pentru selecție.
5. Utilizatorul alege un interval fără sesiuni.

**Alternative și erori:** intervalul cu început după sfârșit este respins; datele inaccesibile altui cont produc 404; eșecul API afișează „Reîncearcă”, fără a prezenta valori vechi drept rezultate curente.

**Postcondiții:** consultarea nu modifică datele salvate.

**Verificare:** pentru 1–7 noiembrie, maximul este 65 kg, volumul este `480 + 390 = 870 kg·repetări`, iar frecvența este 2 sesiuni în săptămâna selectată. Pentru intervalul gol apare „Nu există date pentru perioada selectată”, fără record inventat și fără grafic cu puncte fictive.

## UC-05 — Calendarul personal

**Scop:** programarea și urmărirea antrenamentelor după MVP, pentru orice cont. **Cerințe:** CF-05–10, CF-21, RB-06–09. **Precondiții:** utilizator autentificat cu programul din UC-02, fără asociere cu un antrenor. **Declanșator:** deschiderea „Calendar”.

1. Utilizatorul selectează 2 noiembrie 2026, alege „Programează antrenament” și selectează ziua „Push” din „Push/Pull/Legs”.
2. Sistemul afișează „Push — Planificat” la data aleasă, cu exercițiile și țintele din program.
3. Utilizatorul mută antrenamentul pe 3 noiembrie, apoi îl începe în acea zi din calendar.
4. După salvarea primei serii, utilizatorul revine în calendar și selectează „Continuă sesiunea” pentru aceeași intrare.
5. Utilizatorul finalizează antrenamentul conform UC-03 și deschide rezultatul din calendar.

**Alternative și erori:** anularea înainte de pornire elimină doar programarea respectivă. O sesiune rapidă începută fără programare apare și ea în calendar. O eroare la reprogramare păstrează data salvată anterior.

**Postcondiții:** calendarul și istoricul deschid aceeași sesiune finalizată. Ziua reutilizabilă „Push” rămâne disponibilă în program.

**Verificare:** după reîncărcare, antrenamentul apare o singură dată pe 3 noiembrie și nu mai apare pe 2 noiembrie. Se repetă scenariul în calendarul propriu al unui antrenor și în cel al unui client asociat, cu aceleași rezultate.

## UC-06 — Asocierea unui client cu un antrenor

**Scop:** acordarea și retragerea accesului la antrenamente după MVP. **Cerințe:** CF-01–03, CF-17–19, CNF-01, RB-10–11. **Precondiții:** un antrenor și doi utilizatori, Alex și Maria, au conturi distincte. Antrenorul a activat rolul din „Profil → Devino antrenor”. **Declanșator:** antrenorul selectează „Invită client” din „Clienți”.

1. Antrenorul introduce adresa de email a lui Alex și trimite invitația. Repetă operația pentru Maria.
2. Alex deschide „Profil”, verifică numele antrenorului și acceptă invitația. Maria o refuză.
3. Antrenorul poate deschide calendarul și istoricul lui Alex. Nu are acces la antrenamentele Mariei.
4. Alex selectează „Încheie asocierea” în profil și confirmă.

**Alternative și erori:** o invitație în așteptare nu acordă acces. Retrimiterea nu dublează o asociere activă. Antrenorul poate încheia asocierea din lista de clienți.

**Postcondiții:** Alex își păstrează programele, calendarul și rezultatele. Antrenorul pierde accesul la ele.

**Verificare:** înainte de acceptare și după încetarea asocierii, cererile directe ale antrenorului pentru calendarul și sesiunile lui Alex primesc 404, inclusiv dintr-o sesiune de autentificare deja deschisă.

## UC-07 — Planificarea și consultarea antrenamentelor unui client

**Scop:** urmărirea separată a planului și a rezultatelor fiecărui client după MVP. **Cerințe:** CF-04–10, CF-17–21, CNF-01, RB-07–12. **Precondiții:** Alex și Maria au fiecare o asociere activă cu același antrenor. **Declanșator:** antrenorul selectează „Alex” din „Clienți”.

1. Antrenorul deschide calendarul lui Alex și selectează 5 noiembrie 2026.
2. În editorul din UC-02, configurează pentru Alex ziua „Push” cu Bench Press, 3 serii a câte 8 repetări, și salvează programarea.
3. Alex deschide antrenamentul din calendarul personal, vede ținta de 3 × 8 și înregistrează seriile din UC-03.
4. După finalizare, antrenorul deschide antrenamentul din calendarul lui Alex și compară ținta cu seriile efectuate. Același rezultat este disponibil în istoricul lui Alex.
5. Antrenorul trece la Maria pentru aceeași dată, apoi revine la calendarul personal.

**Alternative și erori:** dacă folosește un șablon (CF-13), antrenorul editează doar copia lui Alex. Modificarea planului după pornire nu schimbă copia preluată de sesiune. Dacă asocierea încetează în timpul editării, salvarea este respinsă și planul clientului rămâne neschimbat.

**Postcondiții:** sesiunea și rezultatele aparțin exclusiv lui Alex. Antrenorul poate consulta seriile salvate, fără a le modifica.

**Verificare:** detaliul arată ținta de 3 × 8 și seriile de 60 kg × 8, 65 kg × 6 și 65 kg × 5. Antrenamentul lipsește din calendarele Mariei și antrenorului. Încercările antrenorului de a modifica seriile sau de a finaliza o sesiune în curs a lui Alex primesc 404.
