# Familjeåtkomst: förslag för godkännande

## Läget den 30 november 2026

Efter användarens särskilda godkännande applicerades den reviderade migrationen i produktion som `20261130121932_family_access_requests`. Skrivskyddad kontroll direkt efteråt visade en familj, två medlemmar och 22 födelsedagar, samt en ny tom ansökningstabell med RLS. Anonyma besökare kan varken läsa tabellen eller anropa databasfunktionen för ansökan direkt. Den första begäran om att driftsätta `family-access` stoppades av automatisk godkännandegranskning, eftersom godkännandet då endast gällde databasen. Efter ett nytt uttryckligt godkännande för alla tre återstående produktionssteg driftsattes funktionen. Ett test med ogiltig syntetisk familjekod fick förväntat svar utan att skapa en ansökan; obehörigt godkännande nekades. Inloggningsmejlet sparades med både länk och kod och verifierades efter omladdning. GitHub Pages är ännu inte uppdaterad.

Supabase-kopplingen gav live-migrationen ett nytt versionsnummer. De lokala migrationsfilerna har döpts om för att matcha de fyra versionsnummer som finns i produktion. Innehållet har inte ändrats vid namnbytet. GitHub Pages-arbetsgången kör ingen databasmigration.

## Kontrollerad nulägesbild (endast läsning)

- En familj, två medlemmar varav en administratör, 22 födelsedagar.
- Familjen har redan en delningskod. Koden ger inte läsbehörighet till familjedata.
- RLS skyddar familjer, medlemskap, händelser och födelsedagar. Endast befintliga familjemedlemmar kan läsa familjedata; klienter kan inte själva skriva medlemskap.
- Inga Edge Functions eller Supabase-utvecklingsgrenar fanns vid granskningen. Skrivskyddad kontroll den 29 november visade fortfarande ingen driftsatt Edge Function eller tabell för familjeansökningar. Familjen har fortfarande två medlemmar och 22 födelsedagar.
- Den publicerade GitHub Pages-arbetsgången körs bara vid push till `main` eller manuellt startad körning. Denna arbetsgren påverkar därför inte sidan.
- Skrivskyddad kontroll i live-dashboarden den 29 november: Free-plan, öppen registrering av, e-postbekräftelse på, e-postinloggning och Magic Link/OTP på, egen SMTP på. Site URL är `https://jip-hub.github.io/arshjul/` och redirect-listan tillåter `https://jip-hub.github.io/arshjul/**`. Den nuvarande Magic Link/OTP-mallen innehåller bara `{{ .ConfirmationURL }}`, inte `{{ .Token }}`; kodinloggning från installerad app kräver att mallen uppdateras vid release. Mejlleverans till riktiga adresser har inte omprovats här.

## Beslutad design

1. Administratören kopierar en vanlig länk i appen och delar den i Messenger. Länken innehåller familjens befintliga delningskod.
2. Släktingen anger namn och egen e-postadress. En publik Edge Function tar emot ansökan och skriver den med servernyckel. Formuläret kan inte läsa ansökningar eller familjedata.
3. Enbart administratören ser ansökningarna genom RLS och kan godkänna eller avslå i appen.
4. Vid godkännande verifierar Edge Function administratörens session och familjeroll, skapar eller återanvänder Auth-användaren, skriver ett vanligt medlemskap och skickar en engångslänk via befintlig Auth-e-post. Öppen Auth-registrering förblir avstängd.
5. RLS kräver både medlemskap, bekräftad e-post och tidigare inloggning innan familjedata kan läsas. Länken i Messenger ger aldrig dataåtkomst.

Med stängd öppen registrering avvisar Supabase Auth engångskod till ett nytt, ännu obekräftat konto. Servern skapar därför ett godkänt konto utan lösenord med Auths e-postflagga satt, men RLS öppnar ingen familjedata förrän kontot faktiskt har loggat in med koden som skickas till adressen. Den första kodinloggningen bevisar kontroll över e-postadressen. Ett redan existerande, obekräftat Auth-konto kan kräva separat utredning och ska inte markeras bekräftat automatiskt.

Safari och en iPhone-app från hemskärmen har separata sessionslager. En inloggningslänk som öppnas i Safari loggar därför inte automatiskt in hemskärmsappen. Samma Auth-mejl innehåller en engångskod som skrivs direkt i hemskärmsappen. Därefter lagras och återställs sessionen i den appens eget lager.

Ansökningar är unika per familj och e-postadress. Servern begränsar försök per IP-hash och per familj, och formuläret har ett dolt botfält. Ett målmedvetet angrepp mot en offentlig länk kan fortfarande kräva CAPTCHA eller att delningskoden byts; någon sådan extern tjänst behövs inte för första familjelanseringen.

Godkännande sker i separata Auth-, databas- och e-postanrop. En enda transaktion över dessa system är inte möjlig. Flödet låser ansökan villkorligt, återanvänder redan skapad Auth-användare och medlemskap vid återförsök samt visar ett tydligt återförsöksläge. Ett avbrott precis efter e-postleverans kan medföra en extra engångslänk vid återförsök; endast den senaste bör användas. Ingen service role-nyckel finns i frontend eller versionshistoriken.

## Verifierat i kostnadsfri lokal testmiljö

- Supabase CLI 3.4 med experimentell native stack på Apple Silicon startar lokalt utan Docker eller betald Supabase-gren. PostgreSQL, Auth, Edge Functions och Mailpit körs endast mot `127.0.0.1`. Inga riktiga uppgifter eller utgående mejl används.
- `supabase test db`: 28 pgTAP-kontroller passerar, inklusive RLS och avskilda ansökningar.
- `node tests/local-integration.mjs`: stängd registrering, syntetisk admin, ansökan och dubblett, otillåten läsning/beslut, godkännande, Mailpit-kod, separat installerad session, återställning efter omstart, familjedata först efter kodinloggning, avslag och idempotent godkännande passerar.
- `node --test tests/family-access-workflow.test.mjs`: 6 arbetsflödestester passerar, inklusive fel och återförsök.
- `node tests/local-mobile-browser.mjs`: Chrome på 390 px mobilbredd visar ingen horisontell rullning; instruktioner, manifest och alla ikoner levereras. En vanlig tillfällig Chrome-profil med Pixel 9-profil läser manifestet utan fel och rapporterar inga installationshinder. Android-liknande skärmbredd och simulerat fristående appläge visar korrekt layout, döljer installationshjälpen och skickar kodinmatningen till Auth-klienten. Simulerat iPhone-appläge visar rätt inloggningshjälp och skickar kodinmatningen till Auth-klienten. Detta är webbläsarkontroller, inte fysiska enhetstester.
- Integrationen upptäckte och rättade två fel: tjänsterollen saknade uttryckliga tabellrättigheter i den striktare lokala konfigurationen, och ett obekräftat Auth-konto kunde inte få OTP när öppen registrering är avstängd.

Den lokala native stacken är experimentell. Testerna behöver CLI 3.4 och tillfälligt installerade Node-bibliotek; de innehåller inga verkliga familjeuppgifter. CLI-utskrift från `stack status` innehåller lokala nycklar och ska aldrig sparas i loggar eller GitHub.

## Acceptans före familjelansering

1. **iPhone, installerad app:** Öppna länken i Safari, lägg till Årshjulet på hemskärmen och öppna ikonen. Begär mejl i appen, öppna mejlet i Mail/Safari och skriv koden i hemskärmsappen. Kontrollera att privat data syns, stäng appen helt och öppna igen; sessionen och datan ska finnas kvar. Kontrollera även att en länk som öppnats i Safari inte felaktigt utlovas som inloggning i hemskärmsappen.
2. **iPhone-layout:** Kontrollera på en fysisk iPhone med Dynamic Island att rubrik, inloggningsfält, årshjul, dialogrutor och knappar inte ligger under statusfältet, ön eller hemindikatorn; kontrollera både stående läge och öppet tangentbord.
3. **Android:** Installera från Chrome, kontrollera ikon och fristående läge, logga in med kod, stäng och öppna igen.
4. **Familjesäkerhet:** Bekräfta i isolerad miljö med syntetiska adresser att anonym/sökande/vanlig medlem inte kan läsa ansökningskön eller bevilja sig själv åtkomst, att avslagen ansökan inte får data och att godkänd men ännu inte kodinloggad person inte får familjedata.
5. **Produktionsförberedelse:** Läs av faktiska Auth-inställningar, tillåten GitHub Pages-redirect och e-postmall. Publicera e-postmallen med `{{ .Token }}` tillsammans med kodflödet; utan den kan en installerad iPhone-app inte använda kodinloggningen. Verifiera sedan ett syntetiskt sluttest på publicerad version före delning av familjelänken.

### Fysiskt iPhone-omprov 29 november 2026

Den gamla hemskärmsikonen visade inte testetiketten och hämtade inte den uppdaterade lokala sidan. En separat lokal installation, `Årshjulet TEST D`, fick därför en unik manifestidentitet och synlig etikett `TEST 26/11 D`. iPhone hade testrotcertifikatet installerat men full tillit avstängd; efter att full tillit aktiverats öppnade Safari den lokala HTTPS-sidan. Testservern skickar hela den befintliga certifikatkedjan och `Cache-Control: no-store`.

Omprovet från den nya hemskärmsikonen är godkänt för kodformuläret, rubrikens placering, navigeringen, inloggning med syntetisk medlem och återöppning efter att appen stängts helt i appväxlaren. Testetiketten syntes. Sessionen, kalenderposterna och korrekt layout fanns kvar efter återöppning. Den lokala familjen innehåller tre syntetiska medlemmar, två födelsedagar (februari och maj) och två andra testhändelser (december), vilket motsvarade det som visades på iPhone. Inga riktiga familjeuppgifter eller privata e-postadresser finns i testkontona.

Kvar före familjelansering: fysisk Android-installation och återöppning när en Android-telefon finns tillgänglig, eventuella iPhone-dialogers skärmytor, uppdatering av live-mejlmallen med kod efter separat godkännande samt ett separat beslut om övriga produktionsändringar. Androids installationskrav och layout har passerat i Chrome-testet, men ingen fysisk Android-telefon fanns tillgänglig den 29 november. Vid detta testtillfälle hade inga produktionsändringar eller externa publiceringar gjorts.

## Databasvarningen den 30 november 2026

Två begäranden om samma databasändring avböjdes; den andra skulle inte ha skickats oförändrad. Skrivskyddad kontroll efteråt bekräftade att ansökningstabellen fortfarande inte finns och att de två befintliga medlemmarna och 22 födelsedagarna är kvar. Inga senare produktionssteg har körts.

Den lokala migrationen har därefter skrivits om. Den nya privata spamskyddstabellen får en ny rad per godkänt försök; funktionen varken raderar gamla rader eller uppdaterar en räknare. Ett lås per familj gör gränserna på högst fem försök per IP-hash och 30 försök per familj under en rullande timme säkra även vid samtidiga anrop. Nekade försök skapar inga rader. Gamla försök ligger kvar och tar därför plats över tid; följ lagringsutrymmet på Free-planen och besluta separat om gallring behövs. Ingen automatisk uppgradering eller extern betaltjänst ingår.

Verifierat lokalt den 30 november: den reviderade migrationen lades på en separat nyskapad Supabase-kopia och databasen byggdes om med den slutliga filen. Samtliga 35 databastester passerade, däribland spärr vid försök 6 från samma IP-hash, spärr vid försök 31 mot samma familj och läsbegränsning för ansökningar. Sex befintliga arbetsflödestester för godkännande, återförsök och mejlfel passerade också. Detta ersätter inte ett separat sista kontrollvarv efter en eventuell produktionsrelease.

Migrationen skapar fortfarande nya ansökningstabeller och behörigheter samt ersätter två hjälpfunktioner för att kräva bekräftad e-post och tidigare inloggning. Den innehåller inga direkta borttagningar av familjer, medlemskap, händelser eller födelsedagar. Främmande nycklars `ON DELETE`-regler, en trigger `BEFORE UPDATE` och behörigheten `GRANT UPDATE` beskriver framtida beteende och kan fortfarande ge en allmänt formulerad säkerhetsvarning. Ingen ny produktionsbegäran ska skickas innan den ändrade filen har testats lokalt och användaren har fått se den konkreta skillnaden.

## Efter uttryckligt godkännande

1. Slutför kvarvarande Android- och iPhone-dialogkontroller mot en isolerad testmiljö eller lokalt nät med syntetiska uppgifter.
2. Migrationen är applicerad, funktionen är driftsatt och live-mallen för Magic Link/OTP innehåller både länk och kod. Öppen registrering är fortsatt avstängd.
3. Slå samman arbetsgrenen med `main` så att GitHub Pages får den riktiga appen utan testetikett. Gör ett syntetiskt sluttest av ansökan, godkännande, mejlkod, installerad app och befintlig familjedata innan administratören kopierar familjelänken till Messenger.

Rollback för webbgränssnittet är återgång av GitHub Pages-commit. Databasmigrationen är additiv; den lämnar befintliga familjedata orörda. Ta bort funktionen eller stoppa den publika länken vid ett problem. Återställ inte medlemskap eller födelsedagar som del av rollback.
