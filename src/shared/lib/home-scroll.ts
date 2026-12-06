const HOME_SCROLL_DURATION_MS = 280

export function scrollHomeToTop() {
	const startY = window.scrollY
	if (startY <= 0) return

	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
		window.scrollTo({ top: 0, left: 0 })
		return
	}

	const startedAt = performance.now()
	const animate = (now: number) => {
		const progress = Math.min((now - startedAt) / HOME_SCROLL_DURATION_MS, 1)
		const eased = 1 - Math.pow(1 - progress, 4)
		window.scrollTo({ top: Math.round(startY * (1 - eased)), left: 0 })
		if (progress < 1) requestAnimationFrame(animate)
	}

	requestAnimationFrame(animate)
}


// Only coordinates/identity of the visible card live in memory. SWR remains the
// owner of feed data, including mutations and viewer-scoped cache invalidation.
const RETURN_KEY = "spoonieHomeReturn"
const RECENT_MS = 5 * 60 * 1000
type HomeReturn = { token: string; viewer: string; at: number; y: number; item: string | null; top: number }
let saved: HomeReturn | null = null
let pending: HomeReturn | null = null

export function saveHomeReturn(viewer: string | null) {
  pending = null
  if (window.location.pathname !== "/" || viewer === null) return
  const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-home-feed-item]"))
  const card = cards.find(node => node.getBoundingClientRect().bottom > 70)
  try {
    const token = crypto.randomUUID()
    // Preserve Next's existing history state; this does not navigate or fetch.
    history.replaceState({ ...history.state, [RETURN_KEY]: token }, "")
    saved = { token, viewer, at: Date.now(), y: window.scrollY,
      item: card?.dataset.homeFeedItem ?? null, top: card?.getBoundingClientRect().top ?? 0 }
  } catch { saved = null }
}

export function beginHomeReturn(viewer: string | null) {
  pending = window.location.pathname === "/" && saved &&
    history.state?.[RETURN_KEY] === saved.token && viewer === saved.viewer ? saved : null
  return Boolean(pending && Date.now() - pending.at < RECENT_MS)
}

export function recentHomeReturn(viewer: string) {
  return Boolean(pending && pending.viewer === viewer && Date.now() - pending.at < RECENT_MS)
}

export function takeHomeReturn(viewer: string) {
  const target = pending?.viewer === viewer ? pending : null
  pending = null
  return target
}

export function restoreHomePosition(target: HomeReturn) {
  const card = target.item ? Array.from(document.querySelectorAll<HTMLElement>("[data-home-feed-item]"))
    .find(node => node.dataset.homeFeedItem === target.item) : null
  if (target.item && !card) return false
  const top = card ? window.scrollY + card.getBoundingClientRect().top - target.top : target.y
  if (top > document.documentElement.scrollHeight - window.innerHeight + 2) return false
  window.scrollTo({ top: Math.max(0, top), left: 0, behavior: "instant" })
  return true
}
