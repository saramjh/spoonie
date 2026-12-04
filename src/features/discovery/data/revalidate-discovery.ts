import { revalidatePath } from "next/cache"
import { isValidPublicTopicTag, normalizeTags, topicHref } from "@/shared/lib/topics"

type ContentType = "recipe" | "post"

function revalidateAuthorPages(profileIds: Array<string | null | undefined>) {
  for (const profileId of new Set(profileIds.filter((value): value is string => Boolean(value)))) {
    revalidatePath(`/profile/${profileId}`)
  }
}

function revalidateSearchAssets() {
  revalidatePath("/sitemap.xml")
  revalidatePath("/llms.txt")
}

export function revalidateProfilePaths(profileIds: Array<string | null | undefined>) {
  // This directory renders official curator profile metadata, not recipe items.
  revalidatePath("/curators")
  revalidateSearchAssets()
  revalidateAuthorPages(profileIds)
}

export function revalidateDiscoveryBatch(args: {
  items: Array<{ itemId: string; tags?: string[]; itemType?: ContentType }>
  profileIds?: Array<string | null | undefined>
}) {
  const paths = new Set<string>()
  for (const { itemId, tags, itemType } of args.items) {
    // When a deleted item's type is unknown, retain both old invalidations.
    if (itemType !== "post") paths.add(`/recipes/${itemId}`)
    if (itemType !== "recipe") paths.add(`/posts/${itemId}`)
    for (const tag of normalizeTags(tags).filter(isValidPublicTopicTag).slice(0, 40)) paths.add(topicHref(tag))
  }
  // /recipes is a static client-side RecipeBook; it does not contain cached items.
  for (const route of ["/", "/search"]) paths.add(route)
  for (const route of paths) revalidatePath(route)
  revalidateSearchAssets()
  revalidateAuthorPages(args.profileIds ?? [])
}

export function revalidateDiscoveryPaths(args: {
  itemId: string
  profileIds?: Array<string | null | undefined>
  tags?: string[]
  itemType?: ContentType
}) {
  revalidateDiscoveryBatch({ items: [args], profileIds: args.profileIds })
}
