# Code- en testcoveragebeoordeling

## Oordeel

De bestaande suite heeft een goede basis voor scores, modder, conversies, GPX,
vertalingen en service-workerstrategieën. De dekking is **nog niet voldoende om de hele
applicatie als goed getest te beschouwen**. Het aantal geslaagde tests alleen is daarvoor
geen goede maatstaf: ontbrekende Worker-code wordt als skip afgehandeld, takdekking is
beperkt en veel frontendtests testen losse uit de bron geëxtraheerde functies.

## Uitgevoerde controles

De 36 tekstbestanden uit de dump zijn onder een tijdelijke map gereconstrueerd. Geen
ontbrekende productiecode, iconen of configuratie is verzonnen of van internet opgehaald.
De originele `npm test`-opdracht is uitgevoerd, plus twee identieke Node-coverageopdrachten
vóór/na de toevoeging, uitsluitend gericht op `public/engine.js`.
Alle netwerkverzoeken in de nieuwe tests zijn gemockt; er zijn geen live weerdiensten gebruikt.

| Controle | Voor | Na |
|---|---:|---:|
| Reguliere tests totaal | 261 | 321 |
| Geslaagd | 225 | 285 |
| Gefaald | 0 | 0 |
| Overgeslagen | 36 | 36 |
| Engine regeldekking | 84,25% | 96,23% |
| Engine takdekking (branch coverage) | 57,01% | 67,02% |
| Engine functiedekking | 77,78% | 91,78% |

De 60 nieuwe reguliere tests afzonderlijk: 60 geslaagd, 0 gefaald, 0 overgeslagen.
De twee afzonderlijke foutreproducties: 0 geslaagd, 2 gefaald, zoals verwacht op de huidige code.
Deze twee zijn niet meegerekend in de bovenstaande tabel.

## Wat is toegevoegd?

- `tests/coverage-aq-consensus.test.mjs`: soortspecifieke pollen-grenzen voor berk, els,
  bijvoet en ambrosia; dominante soort op ernst versus hoeveelheid; nul versus ontbrekende
  pollen; kortere meetreeksen; twaalf gevaarlijke WMO-codes; onweeruitschieters; WMO-selectie;
  radargrenzen inclusief afronding; consensuskoppeling op tijdstempel; bronimmutabiliteit.
- `tests/coverage-network-lifecycle.test.mjs`: timer/abortlistener-opruiming bij succes,
  HTTP-, JSON- en netwerkfouten; gelijktijdige timeout en bewuste abort; ongeldige JSON bij
  vier optionele bronnen. Timers worden expliciet aangestuurd, zonder timingafhankelijke wachttijden.
- `tests/coverage-payload-integration.test.mjs`: echte module-import en volledige
  payloadverwerking voor modelmediaan, sneeuw, KMI, radar en alle vijf AQI-categorieën;
  afwijkende geocodingresultaten en JSON-fouten.

De radarclassificatie gebruikt eerst twee-decimalenafronding: 0,079 wordt 0,08 mm en
0,499 wordt 0,50 mm. De tests leggen dit bestaande gedrag expliciet vast; het is niet als
productiefout bestempeld. Productbeleid voor deze grenzen moet je afzonderlijk bepalen.

## Aangetoonde codeproblemen

### 1. Ontbrekende coördinaten worden 0,0

In `public/engine.js`, `geocodeLocations()`, gebruikt het filter
`Number.isFinite(Number(r.latitude))` en hetzelfde voor longitude.
`Number(null)` en `Number('')` zijn beide 0. Daardoor worden naamrecords zonder echte
coördinaten opgenomen als geldige plaatsen op 0,0.

De afzonderlijke regressietest verwacht dat null/lege coördinaten worden afgewezen en
behoudt een werkelijk numerieke `0,0`-locatie als controle. Huidige uitvoer: drie locaties;
verwacht: alleen de werkelijk geldige locatie.

### 2. Te oude KMI-luchtvochtigheid beïnvloedt huidige slot

In `applyKmiObservations()` past de fallback de vochtigheid van `kmiRaw.hours[0]` toe
wanneer de actuele waarneming ontbreekt, zonder te controleren of deze waarneming van
het direct voorafgaande uur is. De broncommentaar noemt juist dat direct voorafgaande uur.

De afzonderlijke regressietest geeft een waarneming van 06:00 mee voor een actueel slot
van 10:00. Huidige uitvoer: 99%; verwacht zonder recente waarneming: de bestaande 60%.

Productiecode is niet gewijzigd: de opdracht betreft beoordeling en aanvullende tests.

## Belangrijke beperkingen en resterende gaten

1. **Worker niet beoordeelbaar.** `src/index.ts` staat niet in de dump. Alle 36 tests in
   `worker-api.test.mjs` worden overgeslagen. De loader vangt iedere importfout af, waardoor
   ook syntax- of andere importproblemen verborgen kunnen worden achter skips. De gebruikte
   Node-versie is nieuw genoeg; in deze controle is het concrete probleem het ontbrekende bestand.
   De API-handlerdekking is niet meetbaar uit dit materiaal, niet bewezen voldoende.
2. **Geen totaalpercentage voor de app.** De percentages hierboven gelden uitsluitend
   voor de engine. Helpers geladen via `vm`, `new Function` en losse bronextracties worden
   niet betrouwbaar aan alle originele frontendbronregels toegeschreven. Het standaardrapport
   bevat ook testhelpers en mist andere productiebronnen; dat totaal is geen appcoverage.
3. **Geen echte browser-eindtotest.** De bestaande frontend-/GPX-/service-workertests geven
   nuttige gedragscontrole met mocks, maar testen niet de volledige app met echte DOM,
   navigatie, import/export, browseropslag en service-workerregistratie samen. Een browserrun
   van de originele app is niet uitgevoerd; de dump mist onder meer Worker/configuratie en
   binaire iconen. Deze controle introduceert daarom geen onbeproefde browsertests.
4. **Takdekking blijft 67,02%.** Resterende meetgaten omvatten onder meer timezonefallback,
   fetch-abort/timeoutpaden, minutely-nowcast, enkele KMI-/pollen-/consensusalternatieven en
   wind-/score-/dagoverzichtpaden. Sommige daarvan zijn wel via bestaande VM-tests getest;
   niet iedere gerapporteerde ongedekte regel betekent dat gedrag volledig ongetest is.
5. **Iconen niet gecontroleerd.** De bestaande assettest slaat PNG-bestanden expliciet over;
   de twee iconen ontbreken in de dump. Publicatie/insteleerbaarheid is hiermee niet bewezen.
6. **Geen mutatietestrun.** Dit rapport bewijst dat de asserties op de geleverde code slagen
   en twee fouten reproduceren, niet dat iedere mogelijke codefout door de suite wordt ontdekt.

## Prioriteiten voor een betrouwbare kwaliteitsgrens

1. Lever de echte Worker-code/configuratie en iconen aan; laat importproblemen CI blokkeren
   in plaats van alle API-tests te skippen. Voer de bestaande Worker-tests opnieuw uit.
2. Herstel de twee aangetoonde bugs en neem hun regressietests op in de standaardtestopdracht.
3. Meet frontendcode met brongekoppelde instrumentatie in een echte browser en test de
   belangrijkste flows: locatie zoeken, GPX laden, ritadvies, taalwissel en offline herladen.
4. Verhoog daarna de relevante takdekking. Een startdoel van 80% takdekking is een voorstel,
   geen universele kwaliteitsgarantie; veiligheidskritische grenzen en foutpaden wegen zwaarder.

De zip bevat nieuwe tests, de ongewijzigde engine-testhelper, instructies, dit rapport en
uitvoerlogs. De ontbrekende applicatiebestanden zijn niet vervangen door stand-ins.
