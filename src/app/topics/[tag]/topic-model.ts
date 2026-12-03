export type TopicRow = {
	id: string
	user_id: string
	item_type: "recipe" | "post"
	title: string | null
	description: string | null
	content: string | null
	image_urls: string[] | null
	thumbnail_index: number | null
	servings: number | null
	cooking_time_minutes: number | null
	tags: string[] | null
	cited_recipe_ids: string[] | null
	created_at: string
	profiles: { public_id: string | null; display_name: string | null; username: string | null } | { public_id: string | null; display_name: string | null; username: string | null }[] | null
}


export const PAGE_SIZE = 50

export function topicItemTitle(item: TopicRow): string {
  if (item.title?.trim()) return item.title.trim()
  const body = (item.content || item.description || "").replace(/\s+/g, " ").trim()
  return body ? body.slice(0, 48) : item.item_type === "recipe" ? "레시피" : "레시피드"
}

export function topicAuthorName(item: TopicRow): string {
  const profile = Array.isArray(item.profiles) ? item.profiles[0] : item.profiles
  return profile?.display_name || profile?.username || "사용자"
}
