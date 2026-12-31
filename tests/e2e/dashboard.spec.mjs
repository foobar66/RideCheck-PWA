import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

function forecast(leuven) {
  const time = Array.from({ length: 312 }, (_, i) =>
    new Date(Date.UTC(2026, 5, 8, i)).toISOString().slice(0, 16));
  const days = time.filter(t => t.endsWith('T00:00')).map(t => t.slice(0, 10));
  const fill = value => time.map(() => value);
  const temperature = leuven ? 8 : 18;
  return {
    timezone: 'Europe/Brussels',
    hourly: {
      time,
      temperature_2m: fill(temperature),
      apparent_temperature: fill(temperature),
      relative_humidity_2m: fill(leuven ? 95 : 60),
      precipitation: fill(leuven ? 1 : 0),
      weather_code: fill(leuven ? 61 : 2),
      wind_speed_10m: time.map(t => leuven ? 32 : t === '2026-06-15T14:00' ? 30 : 12),
      wind_gusts_10m: fill(40),
      wind_direction_10m: fill(270),
      shortwave_radiation: fill(300),
      visibility: fill(10000),
      et0_fao_evapotranspiration: fill(0),
      soil_moisture_0_to_1cm: fill(0.34),
      soil_moisture_1_to_3cm: fill(0.34),
      soil_moisture_3_to_9cm: fill(0.34),
    },
    daily: {
      time: days,
      sunrise: days.map(d => d + 'T06:00'),
      sunset: days.map(d => d + 'T21:00'),
      temperature_2m_min: days.map(() => temperature - 3),
      temperature_2m_max: days.map(() => temperature + 3),
    },
  };
}

test.beforeEach(async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date('2026-06-15T10:00:00Z'));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const params = url.searchParams;
    if (url.hostname === 'geocoding-api.open-meteo.com') {
      if (params.get('name') !== 'Leuven') return route.fulfill({ json: { results: [] } });
      return route.fulfill({ json: { results: [
        { name: 'Leuven', latitude: 50.879, longitude: 4.701, country_code: 'BE' },
      ] } });
    }
    if (url.hostname === 'api.open-meteo.com' && !params.has('models') && !params.has('minutely_15')) {
      const lat = Number(params.get('latitude'));
      const lon = Number(params.get('longitude'));
      if (lat === 50.934 && lon === 4.372) return route.fulfill({ json: forecast(false) });
      if (lat === 50.879 && lon === 4.701) return route.fulfill({ json: forecast(true) });
      return route.fulfill({ status: 400, json: { error: 'Onbekende testlocatie' } });
    }
    if (url.origin === baseURL && !url.pathname.startsWith('/api/')) {
      const asset = url.pathname === '/' ? '/index.html' : url.pathname;
      return route.fulfill({ path: fileURLToPath(new URL('../../public' + asset, import.meta.url)) });
    }
    // Geen aanvullende waarnemingen van radar, KMI, METAR of andere modellen.
    return route.fulfill({ json: {} });
  });
  await page.goto('/');
  await expect(page.locator('#headerMeta')).toContainText('Grimbergen · Nu · ⛅ Half bewolkt (18°C');
});

function panel(page, mode) {
  return page.locator('.card-subpanel').filter({ has: page.locator(`#${mode}InfoBtn`) });
}

async function checkScores(page, hours, onroad, offroad) {
  for (const [mode, score] of Object.entries({ onroad, offroad })) {
    const value = panel(page, mode).locator('.big-score');
    await expect(value).toBeVisible();
    await expect(value).toHaveText(new RegExp(`^${score} / 100 \\(${hours}u\\)`));
  }
}

test('openen toont locatie, weer en beide ritscores', async ({ page }) => {
  await expect(page.locator('#locationBtn')).toHaveText(/Grimbergen/);
  await expect(page.locator('#headerMeta')).toBeVisible();
  await expect(page.getByText('Half bewolkt · 18.0°C')).toBeVisible();
  await checkScores(page, 2, 100, 79);
});

test('ritduur van één naar drie uur verandert scores en beste tijdvenster', async ({ page }) => {
  const duration = page.getByLabel('Ritduur', { exact: true });
  await duration.selectOption('1');
  await checkScores(page, 1, 100, 79);
  await expect(page.locator('.best-banner')).toContainText('13:00 – 14:00 (1u, droog)');

  // De rit vanaf 12:00 omvat nu ook de sterkere wind om 14:00.
  await duration.selectOption('3');
  await checkScores(page, 3, 87, 73);
  await expect(page.locator('.best-banner')).toContainText('15:00 – 18:00 (3u, droog)');
});

test('wisselen tussen onroad en offroad vervangt score en advies', async ({ page }) => {
  const modal = page.locator('#scoreInfoModal');
  const final = modal.getByRole('row').filter({ hasText: 'Eindscore' });
  const road = 'Droog, rustig en ideaal fietsweer';
  const trail = 'ondergrond bijna opgedroogd';
  await page.locator('#onroadInfoBtn').click();
  await expect(final).toContainText('100 / 100 · Uitstekend');
  await expect(modal).toContainText(road);

  await modal.getByRole('button', { name: /Offroad/ }).click();
  await expect(modal).toHaveAccessibleName(/Offroad-scoring/);
  await expect(final).toContainText('79 / 100 · Goed');
  await expect(modal).toContainText(trail);
  await expect(modal).not.toContainText(road);
  await expect(modal).toContainText('Modder-index (22/100)');

  await modal.getByRole('button', { name: /Onroad/ }).click();
  await expect(modal).toHaveAccessibleName(/Onroad-scoring/);
  await expect(final).toContainText('100 / 100 · Uitstekend');
  await expect(modal).toContainText(road);
  await expect(modal).not.toContainText(trail);
  await expect(modal).not.toContainText('Modder-index (22/100)');
});

test('score-uitleg onderbouwt de dashboardscore met de windcorrectie', async ({ page }) => {
  await page.locator('#durSelect').selectOption('3');
  const dashboard = panel(page, 'onroad').locator('.big-score');
  await expect(dashboard).toHaveText(/^87 \/ 100/);
  const score = (await dashboard.innerText()).split(' (')[0];
  await page.locator('#onroadInfoBtn').click();
  const modal = page.locator('#scoreInfoModal');
  await expect(modal).toHaveAccessibleName(/Onroad-scoring.*12:00 \(3u\)/);
  await expect(modal.getByRole('row').filter({ hasText: 'Basisscore' })).toContainText('100');
  await expect(modal.getByRole('row').filter({ hasText: 'Wind (30 km/u)' })).toHaveText(/−13$/);
  await expect(modal).not.toContainText('Backend-afstemming');
  await expect(modal.getByRole('row').filter({ hasText: 'Eindscore' })).toContainText(score);
  await modal.getByRole('button', { name: /volledige berekening/ }).click();
  await expect(modal).toContainText('Wegdek & droogmodel per uur');
  await expect(modal.getByRole('row').filter({ hasText: 'Eindscore' })).toContainText(score);
});

test('locatie zoeken vervangt het weer, de scores en het advies van Grimbergen', async ({ page }) => {
  const onroad = panel(page, 'onroad').locator('.advice-text');
  const offroad = panel(page, 'offroad').locator('.advice-text');
  await checkScores(page, 2, 100, 79);
  await expect(onroad).toContainText('Droog en snel asfalt');
  await expect(offroad).toContainText('Goede grip');

  await page.locator('#locationBtn').click();
  await page.locator('#locSearchInput').fill('Leuven');
  await page.locator('#locSearchBtn').click();
  await page.locator('#locSearchResults').getByText(/Leuven/).click();

  await expect(page.locator('#locationBtn')).toContainText('Leuven');
  await expect(page.locator('#headerMeta')).toContainText('Leuven · Nu · 🌧️ Lichte regen (8°C');
  await expect(page.locator('#headerMeta')).not.toContainText(/Grimbergen|Half bewolkt|18°C/);
  await checkScores(page, 2, 13, 1);
  await expect(onroad).toContainText('Actieve regen (1.0 mm/u) met plassen');
  await expect(offroad).toContainText('kies liever asfalt of jaagpaden');
  await expect(page.locator('#app')).not.toContainText(/Droog en snel asfalt|Goede grip/);
});

test('rechtsklik toont het aangeklikte uur en behoudt de ritselectie', async ({ page }) => {
  const slot = page.locator('.slot-btn').nth(2);
  const modal = page.locator('#slotIconModal');
  await slot.hover();
  await expect(slot).toHaveAttribute('title', /14:00 · .+ Bft, klik rechts om te zien waarom dit icoon wordt getoond$/);
  await slot.click({ button: 'right' });
  await expect(modal).toHaveAccessibleName(/Waarom dit icoon.*14:00/);
  await expect(modal).toBeVisible();
  await expect(slot).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(slot).toBeFocused();
  await slot.click();
  await expect(slot).toHaveAttribute('aria-pressed', 'true');
});

test.describe('tijdlijn met aanraakscherm', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('lang indrukken opent geen icoonuitleg en tikken selecteert een slot', async ({ page }) => {
    const slot = page.locator('.slot-btn').nth(2);
    const modal = page.locator('#slotIconModal');
    await slot.scrollIntoViewIfNeeded();
    await page.clock.install({ time: new Date('2026-06-15T10:00:00Z') });
    await slot.dispatchEvent('pointerdown', { pointerType: 'touch' });
    await page.clock.runFor(800);
    await expect(modal).toBeHidden();
    await slot.evaluate(el => el.dispatchEvent(new PointerEvent('contextmenu', {
      pointerType: 'touch', button: 2, bubbles: true, cancelable: true,
    })));
    await slot.dispatchEvent('pointerup', { pointerType: 'touch' });
    await expect(modal).toBeHidden();
    await slot.tap();
    await expect(slot).toHaveAttribute('aria-pressed', 'true');
  });
});
