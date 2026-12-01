// Real browser regression: third-party food photos must survive deep scrolling
// when the installed Spoonie PWA service worker actually controls the page.
const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')

const base = process.env.SPOONIE_QA_URL?.replace(/\/$/, '')
if (!base) throw new Error('SPOONIE_QA_URL is required')
const steps = Number(process.env.SPOONIE_FEED_SCROLL_STEPS || 40)
// Hosted CI egress occasionally receives non-image error pages from Wikimedia
// (Chromium ERR_BLOCKED_BY_ORB). Exercise SW route ownership deterministically
// in CI, while the normal/default local and production test uses real origins.
const fixtureImages = process.env.SPOONIE_QA_FIXTURE_IMAGES === '1'
const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==',
  'base64',
)

async function main() {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}),
  })
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    const fixtureRequests = []
    if (fixtureImages) {
      await context.route('**/*', async (route) => {
        const request = route.request()
        const url = new URL(request.url())
        if (request.resourceType() === 'image' && url.origin !== new URL(base).origin &&
          url.hostname !== 'dtyiyzfftsewpckfkqmo.supabase.co') {
          fixtureRequests.push(url.href)
          await route.fulfill({ status: 200, contentType: 'image/png', body: onePixelPng })
        } else {
          await route.continue()
        }
      })
    }
    const page = await context.newPage()
    const initial = await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 30000 })
    assert.equal(initial.status(), 200)
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 })
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 20000 })

    const failures = []
    const interceptedThirdParty = []
    page.on('requestfailed', (request) => {
      if (request.resourceType() === 'image') failures.push({ url: request.url(), error: request.failure()?.errorText })
    })
    page.on('response', (response) => {
      if (response.request().resourceType() !== 'image') return
      if (response.status() >= 400) failures.push({ url: response.url(), status: response.status() })
      const url = new URL(response.url())
      if (url.origin !== base && url.hostname !== 'dtyiyzfftsewpckfkqmo.supabase.co' && response.fromServiceWorker()) {
        interceptedThirdParty.push(response.url())
      }
    })

    for (let i = 0; i < steps; i++) {
      await page.evaluate(() => window.scrollBy(0, 675))
      await page.waitForTimeout(380)
    }
    await page.waitForTimeout(1100)
    const images = await page.locator('main img[alt]').evaluateAll((nodes) =>
      nodes.filter((node) => node.alt).map((node) => ({
        alt: node.alt, src: node.currentSrc || node.src,
        complete: node.complete, width: node.naturalWidth,
      }))
    )
    const broken = images.filter((image) => image.complete && image.width === 0)
    const loaded = images.filter((image) => image.width > 0)
    const cachedThirdParty = await page.evaluate(async () => {
      const cache = await caches.open('static-image-assets')
      const requests = await cache.keys()
      return requests.map((request) => request.url).filter((url) => new URL(url).origin !== location.origin)
    })
    console.log(JSON.stringify({ controlled: true, cards: images.length, loaded: loaded.length,
      broken: broken.slice(0, 8), failures: failures.slice(0, 8), cachedThirdParty: cachedThirdParty.slice(0, 8),
      interceptedThirdParty: interceptedThirdParty.slice(0, 8), fixtureImages,
      fixtureRequests: fixtureRequests.length }))
    assert.ok(images.length >= 25, 'the test must actually paginate beyond the first feed page')
    assert.ok(loaded.length >= 20, 'the majority of visible/visited food images must have decoded')
    if (fixtureImages) {
      assert.ok(fixtureRequests.length >= 20, 'the browser, not the SW, must fetch third-party photos')
    }
    assert.deepEqual(broken, [], 'no food image may be broken while scrolling with a controlling service worker')
    assert.deepEqual(failures, [], 'cross-origin image requests must not be failed by the service worker')
    assert.deepEqual(cachedThirdParty, [], 'external food photos must bypass the Workbox image cache')
    assert.deepEqual(interceptedThirdParty, [], 'external food photos must bypass the service worker entirely')
    console.log('PASS PWA-controlled deep feed: food images render with no failed requests or external Workbox caching')
    await context.close()
  } finally {
    await browser.close()
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1 })
