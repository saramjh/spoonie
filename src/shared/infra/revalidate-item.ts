// Preserve the post-commit revalidation opportunity even for private items:
// an earlier public->private invalidation may have failed, leaving stale public HTML.
async function requestRevalidation(body: object): Promise<boolean> {
  const attempt = async (): Promise<{ ok: boolean; retryable: boolean }> => {
    try {
      const response = await fetch("/api/revalidate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        keepalive: true,
      })
      return { ok: response.ok, retryable: response.status === 429 || response.status >= 500 }
    } catch {
      return { ok: false, retryable: true }
    }
  }
  let result = await attempt()
  if (!result.ok && result.retryable) result = await attempt() // One bounded transient retry.
  if (!result.ok) console.warn("Spoonie public cache invalidation failed; ISR fallback remains active")
  return result.ok
}

export function revalidateItemPage(itemId: string | null | undefined, previousTags: string[] = []): Promise<boolean> {
  if (!itemId) return Promise.resolve(false)
  return requestRevalidation({ itemId, previousTags })
}

export function revalidateMyProfilePage() {
  void requestRevalidation({ profile: true })
}

export async function revalidateItemPages(ids: string[]): Promise<boolean> {
  const unique = [...new Set(ids.filter(Boolean))]
  const results: boolean[] = []
  for (let start = 0; start < unique.length; start += 10) {
    results.push(await requestRevalidation({ itemIds: unique.slice(start, start + 10) }))
  }
  return results.every(Boolean)
}
