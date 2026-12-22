# RideCheck aanvullende tests

Pak deze ZIP **binnen de bestaande `tests/` directory** uit. De ZIP bevat uitsluitend nieuwe `.test.mjs` bestanden en deze README; er wordt geen applicatiecode aangepast.

Uitvoeren vanuit de repository-root:

```sh
npm test
```

Gebruikt de ingebouwde Node.js test runner (`node:test`), zonder extra dependencies of echte netwerkoproepen.

- `engine-core.test.mjs`: windrichtingen, Beaufort-grenzen, WMO-veiligheidscodes, modderindex, vorst/opdooi, onroad/offroad scores, richtingsankers.
- `engine-network.test.mjs`: geocoding met gemockte fetch, validatie, taal-fallback en HTTP-fouten.

De tests importeren `../public/engine.js` en veronderstellen dus dat de `tests/` directory direct onder de repository-root staat. Dit pakket is getest tegen de `engine.js` uit de aangeleverde code-dump (12/12 geslaagd), niet tegen eventuele latere wijzigingen in je repository.

Aanbevolen volgende testlaag: integratietests voor `buildRideCheckPayload` (mock Open-Meteo/KMI/radar), GPX-parser/reverse en service-worker offline cache. Die vereisen uitgebreidere browser-/fetch-fixtures en zijn bewust niet als oppervlakkige tests toegevoegd.
