# Godkänd appikon, version 2

Utseendet godkändes av användaren den 1 december 2026. Godkännandet gäller
utseendet. Publicering kräver ett separat uttryckligt godkännande.

## Underlag och avgränsning

- `arshjulet-approved-v2.png` är exakt den godkända förhandsvisningen.
- Hjulet fyller cirka 86 procent av bildbredden, med tolv färgsektorer och
  klockan kvar i mitten. Färgerna är starkare än i föregående ikon.
- Kodunderlaget är den publicerade `main`-versionen
  `1dcae273c7742014e220d21cede9558c48eac0ed`. Dess träd
  `9e76a6751422d29c155ddf75f536a9a55f66b326` matchar exakt det lokala
  kodunderlaget före ikonändringen (`a93ca7c`).
- Ingen ändring av appens JavaScript, databaskoppling, användarkonton,
  behörigheter, familjedata eller appidentitet ingår.
- `index-dev.html` är en äldre utvecklingsfil. Ikonändringen gäller den
  aktuella publiceringsfilen `index.html`; den äldre filen skrivs inte över.

## Export och publiceringsfiler

Kör `node scripts/generate-app-icons.mjs` på macOS med Node.js och det
inbyggda verktyget `sips`. Ingen extern tjänst eller kostnad behövs.
Skriptet ersätter den gamla pastellgeneratorn och exporterar samma godkända
bild utan att generera om utseendet.

- `icons/icon-180.png`: iPhone/iPad.
- `icons/icon-192.png` och `icons/icon-512.png`: vanliga manifestikoner.
- `icons/icon-maskable-512.png`: samma bild med extra marginal, för Androids
  beskärning. Hela det färgade hjulet ligger inom den cirkulära säkra zonen.
- `icons/arshjulet.svg`: den godkända 512-bilden inbäddad i en fristående
  SVG, så att den befintliga favicon-sökvägen behålls.
- Ikon- och manifesthänvisningar får `?v=2` för att skilja filversionerna.
- Publiceringsarbetsgången kopierar även den nya Android-varianten.
- Manifestets `id`, `start_url`, `scope`, namn och visningsläge är oförändrade.

Maskable-zon: https://www.w3.org/TR/appmanifest/#icon-masks

## Utförda kontroller

Godkänt den 1 december 2026:

- Exporterade PNG-filer har rätt mått: 180, 192 respektive 512 pixlar och
  saknar genomskinlighet.
- Exporten innehåller tolv färgsektorer, kontrollerat genom sampling runt
  det färgade hjulet.
- Android-hjulets yttersta tydligt färgade pixel ligger på radien 200,45
  pixlar, inom den säkra radien 204,8 pixlar på en bild om 512 pixlar.
- Alla ikonfiler som manifestet hänvisar till ingår i publiceringspaketet.
- SVG-filen innehåller samma PNG som den godkända 512-exporten.
- HTML skiljer sig från underlaget enbart i tre versionsangivelser för
  ikoner och manifest. Appidentitet och övriga manifestfält är oförändrade.
- Exporterad 180-ikon och Android-variant har granskats visuellt.
- `node --check scripts/generate-app-icons.mjs` och `git diff --check` passerar.

Ett automatiserat webbläsartest kunde inte köras: körmiljön tillåter varken
en lokal testserver eller start av en separat Chrome-process. Detta är inte
ett godkänt webbläsar- eller fysiskt enhetstest. Hur en redan installerad
hemskärmsikon uppdateras återstår att kontrollera efter godkänd publicering.
Ingen åtgärd som raderar en installerad app eller dess session ingår.

## Kvarvarande arbete, i beslutad ordning

1. Invänta användarens uttryckliga godkännande för att publicera enbart
   ikonändringen. Efter publicering: kontrollera levererade filer och ikonen.
2. Säkerställ automatiskt årsskifte även när appen ligger vilande över nyår.
3. Skapa en separat publik LinkedIn-demo med fiktiva uppgifter, helt utan
   koppling till familjens databas.

Punkt 2 och 3 är inte implementerade i den här ikonändringen. Ingen
produktionsändring eller extern publicering har genomförts.
