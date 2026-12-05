// Shared by the Next renderer and Netlify Edge. Cache eligibility is deliberately
// limited to small complete public snapshots; no personalized data or long-lived
// browser cache. Changes to any selected field invalidate the fingerprint.
export const PUBLIC_DISCOVERY_COLUMNS = "id, user_id, item_type, created_at, updated_at, title, description, content, image_urls, thumbnail_index, cover_focal, tags, cited_recipe_ids, servings, cooking_time_minutes"
export const PUBLIC_TOPIC_COLUMNS = PUBLIC_DISCOVERY_COLUMNS + ", profiles!user_id(public_id, display_name, username)"
export const TOPIC_CACHE_MAX_ROWS = 12
export const TOPIC_CACHE_MAX_BYTES = 131072
export const TOPIC_CACHE_MARKER = "spoonie-public-topic-snapshot"

/** @param {unknown[]} rows */
export async function publicTopicFingerprint(rows) {
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > TOPIC_CACHE_MAX_ROWS) return null
  const stable = JSON.stringify(rows, (_key, value) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
    }
    return value
  })
  const bytes = new TextEncoder().encode(stable)
  if (bytes.byteLength > TOPIC_CACHE_MAX_BYTES) return null
  const digest = await crypto.subtle.digest("SHA-256", bytes)
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("")
}
