import { cache } from "react"
import { createSupabasePublicClient } from "@/shared/infra/supabase-public"
import { fetchItemDetail, ItemNotFoundError } from "./item-detail"

// Only the anonymous public snapshot is shared, for a single server render.
// React cache does not extend ISR freshness or cache signed-in viewer state.
export const loadPublicItemDetail = cache(async (itemId: string) => {
  try {
    const item = await fetchItemDetail(createSupabasePublicClient(), itemId, { withViewer: false, publicOnly: true })
    return item.is_public === true ? item : null
  } catch (error) {
    if (!(error instanceof ItemNotFoundError)) console.error("Initial item load error:", error)
    return null
  }
})
