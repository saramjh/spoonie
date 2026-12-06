// Verify real deep feed history navigation without replaying cached page requests.
const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const base = process.env.SPOONIE_QA_URL?.replace(/\/$/, '')
if (!base) throw new Error('SPOONIE_QA_URL is required')

async function main() {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}) })
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
    await context.addInitScript(() => {
      const removeDrawer = () => document.querySelectorAll('[data-netlify-deploy-id]').forEach(node => node.remove())
      new MutationObserver(removeDrawer).observe(document, { childList: true, subtree: true })
    })
    const page = await context.newPage()
    const requests = []
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => {
      const url = new URL(request.url())
      if (url.pathname === '/rest/v1/optimized_feed_view') requests.push(url.searchParams.get('offset') ?? '0')
    })
    await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 30000 })
    await page.waitForTimeout(3500)
    if (process.env.SPOONIE_QA_MANUAL_SCROLL === '1') await page.evaluate(() => { history.scrollRestoration = 'manual' })
    const articles = page.locator('main article')
    for (let i = 0; i < 5 && await articles.count() < 30; i++) {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.waitForTimeout(1600)
    }
    const beforeCount = await articles.count()
    assert.ok(beforeCount >= 25, 'test must reach the third feed page')
    const target = articles.nth(14).locator('a[href^="/recipes/"], a[href^="/posts/"]').first()
    await target.scrollIntoViewIfNeeded()
    await page.waitForTimeout(800)
    const href = await target.getAttribute('href')
    assert.ok(/^\/(recipes|posts)\//.test(href), 'target must be a detail route')
    const before = await target.evaluate(el => ({ y: window.scrollY, top: el.closest('article').getBoundingClientRect().top }))
    assert.ok(before.y > 2000, 'must exercise a deep scroll position')
    await target.click()
    await page.waitForURL(url => url.pathname === href, { timeout: 20000 })
    await page.locator('[data-route-feedback]').waitFor({ state: 'detached', timeout: 12000 })
    await page.waitForTimeout(1000)
    const offset = requests.length
    // Test native history and the app's detail back button independently.
    if (process.env.SPOONIE_QA_APP_BACK === '1') {
      await page.getByRole('button', { name: '뒤로 가기', exact: true }).first().click({ timeout: 15000 })
    } else await page.goBack({ timeout: 15000 })
    await page.waitForURL(url => url.pathname === '/', { timeout: 15000 })
    const returned = page.locator('main article').filter({ has: page.locator('a[href="' + href + '"]') }).first()
    await returned.waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForTimeout(1500)
    const after = await returned.evaluate(el => ({ y: window.scrollY, top: el.getBoundingClientRect().top }))
    const afterCount = await articles.count()
    const extraRequests = requests.slice(offset)
    console.log(JSON.stringify({ beforeCount, afterCount, before, after, extraRequests, errors }))
    assert.ok(afterCount >= beforeCount, 'already loaded feed pages must remain available')
    assert.ok(Math.abs(after.top - before.top) <= 60, 'restore the same card and viewport offset')
    assert.deepEqual(extraRequests, [], 'return must not refetch already loaded feed pages')
    await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name: '홈' }).click()
    await page.waitForFunction(() => window.scrollY <= 2, null, { timeout: 3000 })
    assert.deepEqual(errors, [])
    console.log('PASS deep home feed return and explicit home-to-top')
    await context.close()
  } finally { await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
