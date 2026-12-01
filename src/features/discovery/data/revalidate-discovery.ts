import { revalidatePath } from "next/cache"
import { normalizeTags, topicHref } from "@/shared/lib/topics"

export function revalidateProfilePaths(profileIds: Array<string | null | undefined>) {
	// 작성자 이름·공개 상태는 프로필의 sitemap 포함 여부에도 영향을 준다.
	revalidatePath("/curators") // Official Spoonie editorial profiles are surfaced here.
	revalidatePath("/sitemap.xml")
	revalidatePath("/llms.txt")
	for (const profileId of new Set(profileIds.filter((value): value is string => Boolean(value)))) {
		revalidatePath(`/profile/${profileId}`)
	}
}

export function revalidateDiscoveryBatch(args: {
	items: Array<{ itemId: string; tags?: string[] }>
	profileIds?: Array<string | null | undefined>
}) {
	const paths = new Set<string>()
	for (const { itemId, tags } of args.items) {
		paths.add(`/recipes/${itemId}`)
		paths.add(`/posts/${itemId}`)
		for (const tag of normalizeTags(tags).slice(0, 40)) paths.add(topicHref(tag))
	}
	for (const route of ["/", "/search", "/recipes"]) paths.add(route)
	for (const route of paths) revalidatePath(route)
	revalidateProfilePaths(args.profileIds ?? [])
}

export function revalidateDiscoveryPaths(args: {
	itemId: string
	profileIds?: Array<string | null | undefined>
	tags?: string[]
}) {
	revalidateDiscoveryBatch({ items: [args], profileIds: args.profileIds })
}
