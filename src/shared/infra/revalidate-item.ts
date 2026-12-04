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

export async function revalidateItemPages(ids: string[], previousTagsByItem: Readonly<Record<string, readonly string[]>> = {}): Promise<boolean> {
  const unique = [...new Set(ids.filter(Boolean))]
  const results: boolean[] = []
  let itemIds: string[] = []
  let previous: Record<string, readonly string[]> = {}
  let tagBudget = 0
  async function flush() {
    if (!itemIds.length) return
    results.push(await requestRevalidation({ itemIds, ...(Object.keys(previous).length ? { previousTagsByItem: previous } : {}) }))
    itemIds = []
    previous = {}
    tagBudget = 0
  }
  for (const id of unique) {
    const tags = [...new Set(previousTagsByItem[id] ?? [])].filter(tag => tag.length <= 80).slice(0, 30)
    if (itemIds.length === 10 || tagBudget + tags.length > 30) await flush()
    itemIds.push(id)
    if (tags.length) previous[id] = tags
    tagBudget += tags.length
  }
  await flush()
  return results.every(Boolean)
}
