# RideCheck Evaluatie

Mijn eerlijke mening? RideCheck is ondertussen een serieus softwareproject geworden met een bijzonder sterk productidee. Het stadium van een eenvoudige persoonlijke weerapp ben je ruimschoots voorbij.

Tegelijk denk ik dat je op een punt gekomen bent waarop méér functionaliteit het product niet noodzakelijk beter maakt.

Ik heb de volledige repository bekeken, de architectuur, de gebruikersinterface aan de hand van de screenshots, de documentatie, de scoringslogica en de testinfrastructuur. Ook de 49 testbestanden, de Worker-build en de lokale runtimecontrole slagen.

## Mijn globale beoordeling

| Onderdeel | Beoordeling |
|---|---:|
| Productidee | 9/10 |
| Onderscheidend vermogen | 9/10 |
| Functionaliteit | 9/10 |
| Technische architectuur | 8/10 |
| Privacy en gegevensverwerking | 9/10 |
| Testinfrastructuur | 8,5/10 |
| Documentatie | 9/10 |
| Gebruikersinterface | 7/10 |
| Onderhoudbaarheid | 6,5/10 |
| Praktijkvalidatie van de scores | Nog onvoldoende aangetoond |

*Dit is uiteraard mijn kwalitatieve beoordeling, geen onafhankelijk gemeten kwaliteitscertificaat.*

## 1. Wat ik bijzonder sterk vind

### Je lost een echt probleem op

Een fietser wil uiteindelijk antwoord op een paar eenvoudige vragen:

- Kan ik vandaag fietsen?
- Wanneer vertrek ik het best?
- Neem ik de koersfiets, gravelbike of MTB?
- Ga ik nat worden?
- Hoe modderig liggen de paden?
- In welke richting vertrek ik voor rugwind op de terugweg?
- Wat trek ik aan?

RideCheck brengt die beslissingen samen. Dat vind ik de grootste verdienste van het project.

### De combinatie van Onroad en Offroad is je sterkste troef

Het voorbeeld op je eigen dashboard illustreert dat uitstekend.

| Dezelfde rit, hetzelfde weer | Score |
|---|---:|
| Onroad | 🟢 90 |
| Offroad | 🟡 59 |

Het regent niet, het asfalt is droog, maar de onverharde paden liggen er nog slecht bij.

Precies daar zit voor mij de meerwaarde van RideCheck. Een klassieke weersvoorspelling laat de fietser zelf die vertaalslag maken.

De combinatie van bodemvocht, verdamping, historische neerslag, grondsoort en asfaltopdroging is inhoudelijk interessant en goed doordacht.

### De lokale Belgische verfijning

De combinatie van:

- vier weermodellen;
- Buienradar;
- officiële KMI-grondmetingen;
- METAR-waarnemingen;
- lokale grondsoorten;
- specifieke wind- en vertrekadviezen;

maakt het project bijzonder relevant voor fietsers in België en de Benelux.

Ik zou die regionale expertise zelfs sterker uitspelen in de positionering van het project.

### Het open karakter

Gratis, MIT-licentie, geen registratie, geen advertenties, lokale voorkeuren, transparante berekeningen en aandacht voor gegevensdeling bij GPX-routes.

Dat is een uitstekende combinatie. Ik zou daar zo weinig mogelijk aan veranderen.

## 2. Waar ik mij het meeste zorgen over maak

### De wetenschappelijke nauwkeurigheid is nog onvoldoende aangetoond

Dit is mijn belangrijkste inhoudelijke kritiek.

Je hebt ondertussen een behoorlijk geavanceerd empirisch model gebouwd. De documentatie legt de formules uitstekend uit. Maar ik vind in de repository geen systematische vergelijking tussen voorspellingen en werkelijk waargenomen terreinomstandigheden.

Waarom bijvoorbeeld:

- 0,85 punten per nat uur?
- Een grondfactor van 1,12 voor leem?
- Een winterbonus van precies 6 punten?
- Een spoorneerslagvloer van 0,08 mm?
- Een asfaltstraf van 32 punten?
- Een METAR-station op maximaal 45 km afstand?

Het zijn verdedigbare modelkeuzes. Alleen is hun voorspellende waarde nog niet aangetoond.

Een luchthaven op 35 km afstand kan motregen registreren terwijl het in Grimbergen droog blijft. Drie weermodellen kunnen het met elkaar eens zijn en gezamenlijk verkeerd zitten.

Ik zou daarom voorzichtig zijn met de indruk van exacte nauwkeurigheid die een score van bijvoorbeeld 83/100 geeft.

Je geautomatiseerde tests bewijzen vooral dat de software de gekozen regels correct uitvoert. De volgende uitdaging is bewijzen dat die regels de werkelijkheid goed beschrijven.

### Ik zou nu een praktijkvalidatie starten

Bijvoorbeeld gedurende drie maanden, met een eenvoudig logboek.

| Datum | Voorspeld asfalt | Werkelijk asfalt | Modderindex | Werkelijk terrein |
|---|---|---|---:|---|
| Rit 1 | Droog | Droog | 32 | Licht vochtig |
| Rit 2 | Nat | Licht vochtig | 61 | Modderig |
| Rit 3 | Licht vochtig | Nat | 48 | Plassen |

*Fictieve voorbeeldgegevens.*

Na 50 à 100 ritten kun je al interessante patronen ontdekken. Vooral als je voorspellingen bewaart zoals ze vóór vertrek beschikbaar waren.

Dan kun je onderzoeken of METAR werkelijk verbetering brengt, of het droogmodel te optimistisch is en of de modderindex anders reageert in de winter dan in de zomer.

Dat zou ik momenteel waardevoller vinden dan nog een extra weerprovider toevoegen.

## 3. De gebruikersinterface is stilaan te druk

Ik heb de dashboards en GPX-schermen bekeken. Ze zijn verzorgd, herkenbaar en consequent vormgegeven. De donkere modus, kleurcodering en vergelijkingstabellen werken visueel goed.

Toch staat er ontzettend veel informatie tegelijk op het hoofdscherm.

Je hebt ondertussen onder andere:

- Ritbriefing
- Beste fietsmoment
- Uurtijdlijn
- Twee scores
- Neerslaggrafiek
- Moddertrend
- Windkompas
- Kleding
- Uitrusting
- Voeding
- Luchtkwaliteit
- Pollen
- Persoonlijke grenzen
- Vijfdaagse voorspelling

Als enthousiaste fietser en ontwikkelaar begrijp ik waarom je elk onderdeel hebt toegevoegd. Een nieuwe gebruiker moet echter vrij veel informatie verwerken.

Ik zou bovenaan één zeer duidelijke conclusie presenteren.

> ### 🟢 Morgen uitstekend voor de koersfiets
>
> 09:00 – 11:00 · 2 uur
>
> Droog tijdens je rit · 12 °C · 3 Bft  
> Vertrek richting ZZW voor rugwind terug.
>
> 🛣️ Onroad 90 · 🌲 Offroad 59  
> De bospaden zijn nog vochtig door eerdere regen.
>
> `[Bekijk details]` `[Vergelijk vertrekmomenten]`

Daaronder kan alle bestaande rijkdom beschikbaar blijven.

De slimme ritplanner met zijn vergelijkingstabel vind ik overigens een van de beste schermen van het project. Die maakt verschillen tussen opties onmiddellijk begrijpelijk.

Mijn beoordeling van de interface is gebaseerd op de beschikbare desktopscreenshots en broncode. Ik heb de actuele mobiele ervaring niet interactief kunnen testen.

## 4. Technisch zit het fundament goed

Ik vind de keuze voor een lichte PWA met vanilla JavaScript en Cloudflare Workers verstandig.

Je hebt:

- geen zwaar frontendframework;
- geen verplichte database voor gebruikersgegevens;
- nauwelijks externe softwareafhankelijkheden;
- lokale opslag en offline fallback;
- begrensde upstream-aanvragen;
- automatische tests en CI;
- een duidelijke scheiding tussen browser en Worker.

De Worker-build bedraagt ongeveer 11 KiB gecomprimeerd. Dat is mooi compact voor de functionaliteit die hij levert.

Ik zie momenteel geen overtuigende reden om het project naar React, Vue of een andere infrastructuur te migreren.

### Maar `app.js` begint een probleem te worden

| Bestand | Regels code |
|---|---:|
| `public/app.js` | 8.166 |
| `public/engine.js` | 2.545 |
| `public/index.html` | 2.125 |
| `src/index.ts` | 1.288 |
| `public/sw.js` | 141 |

`app.js` is ondertussen ongeveer 490 KiB groot en bevat vrijwel de volledige interactieve applicatie.

Daar zitten onder andere de gebruikersinterface, GPX-analyse, vertalingen, scoreberekeningen, weeradviezen, voorkeuren en netwerkafhandeling samen.

Dat maakt toekomstige wijzigingen steeds risicovoller.

Ik zou geleidelijk evolueren naar bijvoorbeeld:

```text
public/
├── app.js
├── engine/
│   ├── weather.js
│   ├── consensus.js
│   ├── observations.js
│   ├── mud.js
│   ├── asphalt.js
│   └── scoring.js
├── ui/
│   ├── dashboard.js
│   ├── planner.js
│   ├── advice.js
│   └── preferences.js
├── gpx/
│   ├── parser.js
│   ├── analysis.js
│   ├── map.js
│   └── elevation.js
└── i18n/
```

Gewone JavaScript-modules volstaan daarvoor.

### Dubbele scoringslogica is het grootste technische risico

Momenteel worden delen van de scoreberekening zowel in `engine.js` als in `app.js` uitgevoerd.

Dat verklaart ook waarom je expliciete parity tests nodig hebt om te controleren of beide implementaties hetzelfde resultaat opleveren.

Ik zou uiteindelijk één centrale berekening laten teruggeven:

```json
{
  "score": 68,
  "penalties": [...],
  "caps": [...],
  "observations": [...],
  "explanation": [...]
}
```

De interface kan daaruit rechtstreeks de score, uitleg en detailberekeningen opbouwen.

Eén wijziging aan een scoringsregel hoeft dan maar op één plaats te gebeuren.

## 5. Een concreet voorbeeld van het groeiende complexiteitsprobleem

Tijdens deze bredere evaluatie heb ik opnieuw een inconsistentie gevonden en gereproduceerd.

Voor een rit van 09.00 tot 11.00 uur:

| Uurslot | Neerslag volgens alle vier modellen |
|---|---:|
| 09.00 | 1,0 mm |
| 10.00 | 0,0 mm |
| 11.00 | 0,0 mm |

De app toont tegelijkertijd:

- Rit: 0,0 mm
- Hoge betrouwbaarheid (alle 4 weermodellen voorspellen regen)

De oorzaak zit in [`app.js`](https://github.com/foobar66/RideCheck-PWA/blob/main/public/app.js#L1127-L1146). De betrouwbaarheidsindicator gebruikt andere uurslots dan de berekening van de ritneerslag.

Alle bestaande tests slagen desondanks.

Dit is voor mij illustratief voor de huidige ontwikkelingsfase. De afzonderlijke onderdelen zijn uitgebreid getest, maar hun onderlinge samenhang wordt steeds moeilijker te bewaken.

Ik zou bovendien de term ‘Hoge betrouwbaarheid’ vervangen door ‘Sterke overeenstemming tussen de modellen’. Dat beschrijft nauwkeuriger wat je daadwerkelijk meet.

## 6. Wat ik voorlopig niet meer zou toevoegen

Ik zou persoonlijk een tijdelijke featurestop invoeren.

Geen extra:

- weersmodellen;
- meteorologische parameters;
- scorecorrecties zonder praktijkgegevens;
- fietsprofielen;
- grafieken;
- dashboards;
- adviestypes.

Je hebt al voldoende functionaliteit om een betekenisvolle gebruikersgroep te bedienen.

Het risico bestaat dat je een bijzonder uitgebreid product bouwt waarin de belangrijkste vraag steeds moeilijker terug te vinden is.

## 7. Wat ik de komende maanden zou doen

| Prioriteit | Actie | Impact |
|---|---|---|
| 1 | Scores vergelijken met echte ritten | Zeer hoog |
| 2 | Inconsistenties tussen adviezen wegwerken | Zeer hoog |
| 3 | Hoofdscherm vereenvoudigen | Zeer hoog |
| 4 | Scoringslogica centraliseren | Hoog |
| 5 | `app.js` geleidelijk modulariseren | Hoog |
| 6 | Geautomatiseerde browsertests toevoegen | Hoog |
| 7 | Vijf à tien andere fietsers de app laten gebruiken | Zeer hoog |
| 8 | Nieuwe functionaliteit op basis van hun feedback | Later |

Vooral die andere fietsers lijken me interessant. Laat ze zonder uitleg de app openen en observeer of ze binnen tien seconden kunnen bepalen wanneer ze het best vertrekken en welke fiets ze moeten nemen.

## Mijn eindconclusie

Ik vind RideCheck een oprecht goed en origineel project, met voldoende inhoudelijke diepgang om ook buiten je eigen gebruik interessant te zijn.

Wat mij het meest overtuigt is de combinatie van meteorologie, terreinomstandigheden en praktische fietsbeslissingen. De aandacht voor modder en asfalt geeft het project een eigen identiteit.