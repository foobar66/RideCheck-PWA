# Aanvullende RideCheck-tests

## Installatie

Pak deze zip **in de bestaande map `tests`** uit. De zip bevat bewust geen extra bovenliggende map `tests`, geen broncode en geen afhankelijkheden. De bestandsnamen hebben de prefix `ridecheck-` zodat ze normale bestaande testnamen niet overschrijven. Controleer bij eerdere installatie eerst of dezelfde bestanden al bestaan.

Structuur na uitpakken:

```text
project/
  package.json
  public/
    engine.js
    app.js
  tests/
    ridecheck-*.test.mjs
    ridecheck-support/
      engine.mjs
      gpx.mjs
    LEESMIJ-aanvullende-tests.md
```

Voer vanuit de projectmap uit:

```sh
npm test
```

Alleen deze aanvullingen uitvoeren:

```sh
node --test tests/ridecheck-*.test.mjs
```

Geen extra npm-pakketten nodig. Gebruik een recente Node.js-versie (Node 22 of hoger aanbevolen). Het bestaande script uit de dump (`node --test tests/*.test.mjs`) neemt alle zeven nieuwe testbestanden automatisch mee.

## Welke tests zijn toegevoegd?

124 tests, verdeeld over zeven bestanden:

- `ridecheck-conversions.test.mjs`: alle 16 kompasrichtingen, hoeknormalisatie, Beaufort-grenswaarden, onbekende WMO-codes en Belgische richtingankers.
- `ridecheck-mud.test.mjs`: regenvensters van 3 uur tot 7 dagen, droge en verzadigde bodem, diepere bodemlagen, verdamping, oude winterregen, bevriezing, opdooi, ontbrekende reeksen en onveranderde invoer.
- `ridecheck-scores-windows.test.mjs`: onroad/offroad-scores, modderdrempels, vorst, mist, dagregen, actieve regen, scoregrenzen, niet-aansluitende uren, jaarwisseling, duisternis, ontbrekende metingen en modelonzekerheid.
- `ridecheck-consensus-kmi.test.mjs`: mediaan versus uitschieters, ontbrekende modellen, historische regen behouden, radar-overrides, onweer/motregen en conservatieve KMI-observatieblending.
- `ridecheck-time-air-wind.test.mjs`: zomer-/wintertijd, tijdzonefallback, schrikkeldagen, radardatum rond middernacht, EAQI- en pollendrempels, dominante pollen en draaiende/kalmerende wind.
- `ridecheck-network-payload.test.mjs`: geocoding, URL-encoding, taalfallback, HTTP-fouten, timeouts, annuleren, optionele bronuitval, radaraggregatie en het volledige publieke weerresultaat met vaste tijd en lokale fixtures.
- `ridecheck-gpx.test.mjs`: afstand in meters, koers, datumgrens, tegen-/zij-/rugwind op 60°/120°-grenzen, onbekende versus windstille metingen, wind per rit-uur en behoud van afstand/hoogtemeters bij routevakken.

## Testaanpak

De verwachtingen volgen de regels en drempels in de aangeleverde code; dit is regressiedekking, geen onafhankelijke validatie van het meteorologische model.

Publieke rekenfuncties worden rechtstreeks geïmporteerd uit `public/engine.js`. Voor niet-geëxporteerde engine-functies leest de testhulp hetzelfde echte bronbestand en evalueert het in een geïsoleerde Node-context. Alleen de `export`-syntax wordt daarin verwijderd; de berekeningen worden niet gekopieerd of vervangen.

Voor GPX worden twee aaneengesloten functieblokken uit `public/app.js` gelezen. Zo blijven de geteste berekeningen uit de echte broncode komen, zonder de volledige browserinterface te starten. Als deze functies worden verplaatst of hernoemd, geeft de testhulp een duidelijke fout en moet de selectie worden aangepast. De enkele browser-/scherminstellingen die deze functies nodig hebben worden expliciet geleverd.

Netwerkverzoeken zijn gemockt. Geen echte API's, accounts, abonnementen of internetverbinding nodig. Mocks zijn per testcontext geïsoleerd; er worden geen globale fetch- of datuminstellingen buiten die context gewijzigd. De volledige payloadtests gebruiken een vaste klok.

## Verificatie en grenzen

Alle 124 tests zijn uitgevoerd met het bestaande `npm test`-script op de bronbestanden uit `volledige_code_dump.txt`: 124 geslaagd, 0 mislukt, 0 overgeslagen. De dump bevatte geen bestaande tests; de combinatie met jouw lokale tests kon dus niet worden gecontroleerd.

Niet gedekt: Cloudflare Worker-handlers (niet in de dump), echte upstream-API-contracten, browserweergave/interactie, GPX-XML-parsing in een browser, installatie/offlinegedrag van de service worker en end-to-end gebruikersflows. Hiervoor zijn de ontbrekende servercode of aparte browser-/integratietests nodig. Deze zip verandert de productiecode en package.json niet.
