const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { setup, enter } = require('./ritual-fixtures.cjs');
const { halls } = require('../data/online-sansa.json');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const errors = [];
    const spokenRequests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (/\/recitation-[^/]+\.mp3/.test(request.url())) spokenRequests.push(request.url());
    });
    await setup(page);
    await page.clock.install();
    const caption = page.locator('#hallRecitationCaption');
    for (const hall of halls) {
      await enter(page, hall.id);
      await page.locator('#hallAutoStart').click();
      await page.clock.fastForward(41000);
      assert(!(await page.locator('#ritualParticipate').isVisible()));
      assert.match(await page.locator('#hallGuide').textContent(), /천천히 절해 보세요/);
      await page.clock.fastForward(60000);
      await page.waitForFunction(() => SansaDharmaHall.experience.activeTrack?.id === 'moktak' && !SansaDharmaHall.media.paused);
      assert.equal(await caption.textContent(), hall.recitation.phrase);
      assert(await caption.isVisible());
      assert.deepEqual(await page.evaluate(() => ({
        loop: SansaDharmaHall.media.loop,
        volume: SansaDharmaHall.media.volume < 0.15
      })), { loop: true, volume: true });
      assert(!(await page.locator('#ritualParticipate').isVisible()));
      await page.locator('#ritualToggle').click();
      assert(await page.evaluate(() => SansaDharmaHall.media.paused));
      assert(await caption.isVisible());
      await page.locator('#ritualToggle').click();
      await page.locator('#ritualNext').click();
      assert(!(await caption.isVisible()));
      assert.equal(await page.evaluate(() => SansaDharmaHall.media.loop && !SansaDharmaHall.media.paused), false);
      await page.evaluate(() => closeDharmaHall());
    }

    await enter(page, 'geungnak', 'free');
    await page.locator('#hallQuickStart').click();
    await page.evaluate(() => SansaDharmaHall.perform('navigate', 3));
    assert(await caption.isVisible());
    assert.equal(await page.evaluate(() => SansaDharmaHall.experience.activeTrack), null);
    await page.evaluate(() => {
      const sound = document.getElementById('hallSoundMode');
      sound.value = 'soft';
      sound.dispatchEvent(new Event('change'));
    });
    await page.waitForFunction(() => SansaDharmaHall.experience.activeTrack?.id === 'moktak');
    await page.locator('#hallPrimaryAction').click();
    assert(!(await caption.isVisible()));
    assert.equal(await page.evaluate(() => SansaDharmaHall.experience.freeStep), 4);
    await page.evaluate(() => closeDharmaHall());

    await page.evaluate(() => {
      SansaOnlineSansa.enter('geungnak', { kind: 'scheduled', startAt: SansaClock.now() - 110000, duration: 300 });
      SansaDharmaHall.perform('seat');
    });
    assert(await caption.isVisible());
    await page.waitForFunction(() => SansaDharmaHall.experience.activeTrack?.id === 'moktak');
    assert(!(await page.locator('#ritualParticipate').isVisible()));
    await page.evaluate(() => closeDharmaHall());
    assert(await page.evaluate(() => SansaDharmaHall.media.paused));

    assert.deepEqual(spokenRequests, []);
    assert.deepEqual(errors, []);
    console.log('PASS six halls: caption, soft looping moktak, hands-free, pause and exit; free and scheduled participation without spoken requests');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
