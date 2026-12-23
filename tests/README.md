# Aanvullende RideCheck-tests

Deze bundel hoort bij `volledige_code_dump.txt`. Er is geen app geïmporteerd of productiecode gewijzigd.
Getest met Node.js v24.24.0; gebruik minimaal Node 22.18 voor de bestaande Worker-tests.
Er zijn geen extra packages nodig voor deze tests.

## Bestanden plaatsen

Pak deze zip uit in de hoofdmap van je originele RideCheck-project. Voeg de bestanden onder
`tests/` en `known-bugs/` toe; bewaar je bestaande tests en `public/`-bestanden.
`tests/engine.mjs` is de ongewijzigde helper uit je dump, meegeleverd voor de drie nieuwe testbestanden.
De zip bevat niet de volledige applicatie: `public/engine.js` uit je eigen project is nodig.

## Uitvoeren

Alleen de 60 nieuwe tests (allemaal geslaagd op de aangeleverde code):

```sh
node --test tests/coverage-*.test.mjs
```

Alle bestaande en nieuwe reguliere tests:

```sh
npm test
```

Dekking van de engine meten, zonder testhelpers in het percentage:

```sh
node --experimental-test-coverage --test-coverage-include='public/engine.js' --test tests/*.test.mjs
```

De Worker-code ontbreekt in de dump. Voorkom een schijnbaar groene CI door eerst de import te
controleren; dit commando faalt terecht totdat je de echte Worker-broncode hebt teruggezet:

```sh
node --input-type=module -e "await import('./src/index.ts')"
npm test
```

Gebruik in CI afzonderlijke stappen of verbind de twee opdrachten met `&&`, zodat een
mislukte import de teststap blokkeert. Deze importcontrole vervangt geen Worker-tests.

## Afzonderlijke foutreproducties

```sh
node --test known-bugs/input-and-stale-observation.mjs
```

Deze twee tests **falen op de huidige productiecode**. Dit is gecontroleerd en geen fout in
het testpakket: ze leggen ongewenst gedrag vast. Ze staan bewust buiten `tests/*.test.mjs`,
zodat de bestaande testopdracht niet ongemerkt een andere betekenis krijgt. Neem ze na de
productiefixes op in de reguliere suite; ze mogen niet permanent buiten CI blijven.

1. Geocoding accepteert `null` en lege strings als geldige coördinaten `0,0`.
2. Een vier uur oude KMI-waarneming verhoogt de actuele luchtvochtigheid van 60 naar 99.
   De broncommentaar beschrijft een fallback voor het direct voorgaande uur, niet voor oude uren.

Zie `COVERAGE-RAPPORT.md` voor de beoordeling en beperkingen.
