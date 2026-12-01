const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://spoonie.kr").replace(/\/+$/, "")
const SECRET = process.env.PUSH_WEBHOOK_SECRET

// Only a confirmed empty due queue may skip the Next.js function invocation.
// Fail open on config, network or query errors so the existing retry path remains intact.
async function hasDueSources(now = new Date(), request = fetch) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) return true
  try {
    const endpoint = new URL('/rest/v1/content_onboarding_sources', url)
    endpoint.searchParams.set('select', 'id')
    endpoint.searchParams.set('or', `(processing_status.eq.queued,and(processing_status.eq.failed,or(next_retry_at.is.null,next_retry_at.lte.${now.toISOString()})))`)
    endpoint.searchParams.set('limit', '1')
    const response = await request(endpoint, {
      headers: { apikey: key, Authorization: 'Bearer ' + key },
      signal: AbortSignal.timeout(2000),
    })
    if (!response.ok) return true
    const rows = await response.json()
    return !Array.isArray(rows) || rows.length > 0
  } catch {
    return true
  }
}

exports.handler = async () => {
  if (!SECRET) {
    console.error("process-onboarding-sources: PUSH_WEBHOOK_SECRET missing")
    return { statusCode: 500, body: "missing secret" }
  }

  if (!(await hasDueSources())) {
    return { statusCode: 200, body: JSON.stringify({ ok: true, processed: 0, results: [], skipped: 'empty due queue' }) }
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 25_000)

  try {
    const response = await fetch(APP_URL + "/api/partner-onboarding/process", {
      method: "POST",
      headers: { Authorization: "Bearer " + SECRET },
      signal: controller.signal,
    })
    const body = await response.text()
    if (!response.ok) {
      console.error("process-onboarding-sources failed", response.status, body)
    }
    return { statusCode: response.status, body }
  } catch (error) {
    console.error("process-onboarding-sources failed", error)
    return { statusCode: 500, body: "processing failed" }
  } finally {
    clearTimeout(timeout)
  }
}

exports._hasDueSources = hasDueSources
