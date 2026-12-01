import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const config = readFileSync(resolve(process.cwd(), 'next.config.mjs'), 'utf8')
const updater = readFileSync(resolve(__dirname, 'ServiceWorkerUpdater.tsx'), 'utf8')

describe('Service Worker registration race safety', () => {
  it('disables unguarded Workbox-window auto register while retaining PWA caching', () => {
    expect(config).toMatch(/register:\s*false/)
    expect(config).toMatch(/cacheOnFrontEndNav:\s*false/)
    expect(config).toMatch(/document:\s*["']\/offline\.html["']/)
    expect(config).toMatch(/extendDefaultRuntimeCaching:\s*true/)
    expect(config).toMatch(/runtimeCaching:\s*\[/)
    expect(config).not.toMatch(/url\.hostname === SUPABASE_HOST/)
  })
  it('registers the generated PWA worker with a native browser API and guards blocked results', () => {
    expect(updater).toMatch(/navigator\.serviceWorker\.register\(["']\/sw\.js["']/)
    expect(updater).toMatch(/if\s*\(!active\s*\|\|\s*!reg\)\s*return/)
    expect(updater).toMatch(/addEventListener\(["']controllerchange["']/)
  })
})


describe("standalone offline fallback", () => {
  it("uses a precacheable static document without Next hydration scripts", () => {
    const offline = readFileSync(resolve(process.cwd(), "public/offline.html"), "utf8")
    expect(config).toMatch(/document:\s*["']\/offline\.html["']/)
    expect(offline).toContain("인터넷 연결을 확인해 주세요")
    expect(offline).toContain("href=\"/\"")
    expect(offline).not.toMatch(/<script\b/i)
  })
})
