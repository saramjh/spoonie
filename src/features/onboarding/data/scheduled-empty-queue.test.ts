/* eslint-disable @typescript-eslint/no-require-imports */
import { afterEach, describe, expect, it, vi } from "vitest"
const { _hasDueSources: hasDueSources } = require("../../../../netlify/functions/process-onboarding-sources.js")
afterEach(() => vi.unstubAllEnvs())
describe("onboarding scheduled due queue gate", () => {
  const now = new Date("2026-11-26T12:00:00Z")
  function config() {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid")
    vi.stubEnv("SUPABASE_SECRET_KEY", "test-only")
  }
  it("skips only a confirmed empty due queue and preserves queued and due failed rows", async () => {
    config()
    const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input
      void init
      return Response.json([])
    })
    expect(await hasDueSources(now, request)).toBe(false)
    const requestedUrl = new URL(String(request.mock.calls[0]?.[0]))
    expect(requestedUrl.searchParams.get("or")).toBe("(processing_status.eq.queued,and(processing_status.eq.failed,or(next_retry_at.is.null,next_retry_at.lte.2026-11-26T12:00:00.000Z)))")
    expect(requestedUrl.searchParams.get("limit")).toBe("1")
    expect(await hasDueSources(now, async () => Response.json([{ id: "due" }]))).toBe(true)
  })
  it("fails open on HTTP, malformed result and network failure", async () => {
    config()
    expect(await hasDueSources(now, async () => new Response(null, { status: 503 }))).toBe(true)
    expect(await hasDueSources(now, async () => Response.json({}))).toBe(true)
    expect(await hasDueSources(now, async () => { throw Error("offline") })).toBe(true)
  })
})
