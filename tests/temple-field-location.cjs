const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');
const { route } = require('./atlas-fixtures.cjs');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ ...devices['Galaxy S9+'], serviceWorkers: 'block' });
    page.setDefaultTimeout(8000);
    await route(page);
    await page.goto('https://sansanote.com/');
    await page.waitForFunction(() => window.resolveTempleVerifyPointForField && window.SansaPersonalCards);
    await page.clock.install();
    await page.evaluate(async () => {
      startLocalMode();
      auth = mockAuth;
      db = mockDB;
      await mockSignIn('A');
      localMode = false;
      currentUid = 'A';
      dispatchEvent(new Event('sansaaccountchange'));
      currentDetailId = 'bongeunsa-test';
      destinations[currentDetailId] = { name: '봉은사', region: '수도권', lat: 37.515, lng: 127.057 };
      window.fieldCalls = [];
      window.fieldClears = [];
      ensureKakao = () => {};
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          getCurrentPosition(ok, error, options) {
            fieldCalls.push({ ok, error, options });
          },
          watchPosition(ok, error, options) {
            fieldCalls.push({ ok, error, options });
            return fieldCalls.length;
          },
          clearWatch(id) {
            fieldClears.push(id);
          }
        }
      });
      addVisitRecord(true);
    });
    assert.deepEqual(await page.evaluate(() => fieldCalls.map(call => call.options.enableHighAccuracy)), [false, true, true]);
    await page.evaluate(() => fieldCalls[1].ok({
      coords: { latitude: 37.515, longitude: 127.057, accuracy: 12 },
      timestamp: Date.now()
    }));
    for (let i = 0; i < 4; i++) await page.clock.fastForward(2600);
    await page.waitForFunction(() => Object.values(destinations['bongeunsa-test'].visits || {}).some(visit => visit.verified));
    assert.deepEqual(await page.evaluate(() => fieldClears), [3]);
    await page.evaluate(() => closePilgrimageAchievement());

    await page.evaluate(() => {
      ensureKakao = callback => callback(false);
      addVisitRecord(true);
      const timestamp = Date.now();
      fieldCalls[3].ok({ coords: { latitude: 37.515, longitude: 127.057, accuracy: 250 }, timestamp });
      fieldCalls[4].ok({ coords: { latitude: 37.515, longitude: 127.057, accuracy: 12 }, timestamp: timestamp - 60000 });
      fieldCalls[5].ok({ coords: { latitude: NaN, longitude: 127.057, accuracy: 12 }, timestamp });
    });
    await page.clock.fastForward(20100);
    assert.match(await page.locator('#pilgrimGpsCheck h3').textContent(), /GPS 정확도가 아직 낮아요/);
    assert.equal(await page.evaluate(() => Object.keys(destinations['bongeunsa-test'].visits).length), 1);
    assert.equal(await page.locator('#pilgrimVerifyBtn').isEnabled(), true);

    await page.evaluate(() => {
      finishPilgrimageGpsCheck();
      addVisitRecord(true);
      fieldCalls[7].ok({
        coords: { latitude: 37.55, longitude: 127.057, accuracy: 12 },
        timestamp: Date.now()
      });
    });
    await page.clock.fastForward(20100);
    assert.match(await page.locator('#pilgrimGpsCheck h3').textContent(), /인증 범위 밖/);
    assert.equal(await page.evaluate(() => Object.keys(destinations['bongeunsa-test'].visits).length), 1);

    await page.evaluate(() => {
      finishPilgrimageGpsCheck();
      addVisitRecord(true);
    });
    await page.clock.fastForward(20100);
    assert.match(await page.locator('#pilgrimGpsCheck h3').textContent(), /GPS 위치를 아직 확인하지 못했어요/);
    assert.equal(await page.locator('#pilgrimVerifyBtn').isEnabled(), true);
    await page.evaluate(() => {
      finishPilgrimageGpsCheck();
      destinations = { 'bongeunsa-test': destinations['bongeunsa-test'] };
      localStorage.removeItem('sansaNearbyLastPosition_v3');
      window.nearbyStart = fieldCalls.length;
    });
    const entry = page.getByRole('button', { name: '현장 인증과 수호카드 모으기' });
    await entry.click();
    assert(await page.getByRole('heading', { name: '현장 인증 · 수호카드 모으기' }).isVisible());
    await page.evaluate(() => {
      fieldCalls[nearbyStart].ok({
        coords: { latitude: 37.516745, longitude: 127.057, accuracy: 13 },
        timestamp: Date.now()
      });
    });
    const nearby = page.locator('#nearbyTempleBody .nearby-card').filter({ hasText: '봉은사' });
    assert.match(await nearby.locator('.nearby-distance').textContent(), /194m/);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert(await nearby.evaluate(card => {
        const actions = card.querySelector('.nearby-card-actions').getBoundingClientRect();
        const detail = card.querySelector('.nearby-detail-btn').getBoundingClientRect();
        const verify = card.querySelector('.nearby-verify-btn').getBoundingClientRect();
        return Math.abs(verify.right - actions.right) < 2 && detail.right < verify.left && verify.height >= 44;
      }), 'verification button has its own right-aligned touch target at ' + width + 'px');
    }
    await nearby.getByRole('button', { name: '현장 인증하기' }).click();
    await page.evaluate(() => fieldCalls.at(-2).ok({
      coords: { latitude: 37.516745, longitude: 127.057, accuracy: 13 },
      timestamp: Date.now()
    }));
    await page.waitForFunction(() => Object.keys(destinations['bongeunsa-test'].visits).length === 2);

    await page.evaluate(() => { closePilgrimageAchievement(); closeDetail(); });
    await entry.click();
    await page.locator('#nearbyTempleOverlay').getByRole('button', { name: '수호카드 도감' }).click();
    assert(await page.locator('#pilgrimCollectionOverlay.show').isVisible());
    await page.evaluate(() => closePilgrimCollection());
    await entry.click();
    await page.getByRole('button', { name: '절 이름으로 찾기' }).click();
    assert(await page.locator('#catalogOverlay.show').isVisible());
    await page.evaluate(() => closeCatalogOverlay());
    for (const [mode, query, overlay] of [
      ['temple', '봉은사', '#detailOverlay'],
      ['mountain', '지리산', '#mDetailOverlay']
    ]) {
      await page.evaluate(mode => openCatalogOverlay(mode), mode);
      await page.locator('#catalogSearch').fill(query);
      await page.locator('#catalogList .catalog-copy').filter({ hasText: query }).first().click();
      await page.locator(overlay + '.show').waitFor();
      if (mode === 'temple') await page.evaluate(() => { closeDetail(); closeCatalogOverlay(); });
    }
    console.log('PASS Galaxy Chromium: GPS and timeout handling, direct 194m Bongeunsa verification, temple and mountain card navigation');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
