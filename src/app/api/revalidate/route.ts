import { NextResponse } from "next/server"
import { createSupabaseRouteHandlerClient } from "@/shared/infra/supabase-server"
import { isValidPublicTopicTag, normalizeTags } from "@/shared/lib/topics"
import { revalidateDiscoveryBatch, revalidateProfilePaths } from "@/features/discovery/data/revalidate-discovery"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// 미리 만든 페이지를 즉시 다시 만든다.
// - { itemId }: 작성자가 글을 고치거나 지우거나 공개 범위를 바꿨을 때 → 그 글의 상세와 작성자 프로필
// - { profile: true }: 내 프로필(이름·사진·소개)을 바꿨을 때 → 내 프로필
// 로그인한 본인 것만 허용한다. 이미 지워진 글은 주인을 확인할 수 없지만, 다시 만들어도 "없는 글"이 될 뿐이라 허용한다.
export async function POST(request: Request) {
	const body = await request.json().catch(() => null)
	const itemId = typeof body?.itemId === "string" ? body.itemId : ""
	const profileOnly = body?.profile === true
	const batch = Array.isArray(body?.itemIds)
	const rawIds: unknown[] = batch ? body.itemIds : [itemId]
	if (!profileOnly && (rawIds.length === 0 || rawIds.length > 10 || rawIds.some(id => typeof id !== "string" || !UUID.test(id)))) {
		return NextResponse.json({ error: "invalid item" }, { status: 400 })
	}
	const itemIds = [...new Set(rawIds as string[])]
	const validPreviousTags = (value: unknown): string[] => Array.isArray(value)
		? normalizeTags(value.filter((tag: unknown): tag is string => typeof tag === "string" && tag.length <= 80)).filter(isValidPublicTopicTag).slice(0, 30)
		: []
	const previousTags = validPreviousTags(body?.previousTags)
	const previousTagsByItem = batch && body?.previousTagsByItem && typeof body.previousTagsByItem === "object" && !Array.isArray(body.previousTagsByItem)
		? body.previousTagsByItem as Record<string, unknown> : {}

	if (batch && itemIds.reduce((count, id) => count + validPreviousTags(previousTagsByItem[id]).length, 0) > 30) {
		return NextResponse.json({ error: "too many previous tags" }, { status: 400 })
	}

	const supabase = await createSupabaseRouteHandlerClient()
	const {
		data: { user },
	} = await supabase.auth.getUser()
	if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 })

	// 내 프로필 경로 (공개 아이디와 내부 아이디 두 주소 모두)
	const { data: me } = await supabase.from("profiles").select("public_id").eq("id", user.id).maybeSingle()
	const profileIds = [user.id, me?.public_id]

	if (profileOnly) {
		revalidateProfilePaths(profileIds)
		return NextResponse.json({ revalidated: true })
	}

	// One bounded lookup per deletion batch; retain the original ownership and missing-row behavior.
	const { data: items, error } = await supabase.from("items").select("id, user_id, tags, item_type, is_public").in("id", itemIds)
	if (error) return NextResponse.json({ error: "lookup failed" }, { status: 500 })
	if (items?.some(item => item.user_id !== user.id)) return NextResponse.json({ error: "forbidden" }, { status: 403 })
	const byId = new Map((items ?? []).map(item => [item.id, item]))
	const affected = itemIds.map(id => ({
    itemId: id,
    itemType: byId.get(id)?.item_type === "recipe" || byId.get(id)?.item_type === "post"
      ? byId.get(id)!.item_type as "recipe" | "post" : undefined,
    tags: normalizeTags([...(byId.get(id)?.tags ?? []), ...(batch ? validPreviousTags(previousTagsByItem[id]) : previousTags)]).slice(0, 40),
  }))
	revalidateDiscoveryBatch({ items: affected, profileIds })
	return NextResponse.json({ revalidated: true, topics: new Set(affected.flatMap(item => item.tags)).size })
}
