import type { SupabaseClient } from "@supabase/supabase-js"
import { createSupabasePublicClient } from "@/shared/infra/supabase-public"

export type PublicDiscoveryItem = {
	id: string
	user_id: string
	item_type: "recipe" | "post"
	created_at: string
	updated_at: string | null
	title: string | null
	description: string | null
	content: string | null
	image_urls: string[] | null
	thumbnail_index: number | null
	cover_focal?: { x: number; y: number } | null
	tags: string[] | null
	cited_recipe_ids: string[] | null
	servings?: number | null
	cooking_time_minutes?: number | null
}

const PAGE_SIZE = 500
const COLUMNS = "id, user_id, item_type, created_at, updated_at, title, description, content, image_urls, thumbnail_index, cover_focal, tags, cited_recipe_ids, servings, cooking_time_minutes"

type PublicDiscoveryFilters = { itemType?: "recipe" | "post"; tag?: string; userId?: string }

// Reuse the inventory projection for topic SEO and add only the author fields
// that were previously queried again for the initial recipe/post lists.
export type PublicTopicItem = PublicDiscoveryItem & {
	servings: number | null
	cooking_time_minutes: number | null
	profiles: { public_id: string | null; display_name: string | null; username: string | null } | { public_id: string | null; display_name: string | null; username: string | null }[] | null
}

async function fetchPublicRows<T>(filters: PublicDiscoveryFilters, supabase: SupabaseClient, columns: string, exactCount = false): Promise<T[]> {
	const rows: T[] = []
	let from = 0
	let total: number | null = null
	while (true) {
		let query = supabase
			.from("items")
			.select(columns, exactCount && from === 0 ? { count: "exact" } : undefined)
			.eq("is_public", true)
			.order("created_at", { ascending: false })
			.order("id", { ascending: false })
			.range(from, from + PAGE_SIZE - 1)

		if (filters.itemType) query = query.eq("item_type", filters.itemType)
		if (filters.tag) query = query.contains("tags", [filters.tag])
		if (filters.userId) query = query.eq("user_id", filters.userId)

		const { data, error, count } = await query
		if (error) throw error
		if (exactCount && from === 0 && typeof count === "number") total = count
		const batch = (data ?? []) as unknown as T[]
		if (!batch.length) break
		rows.push(...batch)
		// Respect actual response size, including a database cap below PAGE_SIZE.
		from += batch.length
		if (total !== null && from >= total) break
	}
	return rows
}

export function fetchAllPublicDiscoveryItems(
	filters: PublicDiscoveryFilters = {},
	supabase: SupabaseClient = createSupabasePublicClient()
): Promise<PublicDiscoveryItem[]> {
	return fetchPublicRows<PublicDiscoveryItem>(filters, supabase, COLUMNS)
}

export function fetchPublicTopicItems(tag: string, supabase: SupabaseClient = createSupabasePublicClient()): Promise<PublicTopicItem[]> {
	return fetchPublicRows<PublicTopicItem>({ tag }, supabase, `${COLUMNS}, profiles!user_id(public_id, display_name, username)`, true)
}
