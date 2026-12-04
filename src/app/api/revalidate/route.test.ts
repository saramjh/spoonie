import { beforeEach, describe, expect, it, vi } from "vitest"
const mocks = vi.hoisted(() => ({ user: vi.fn(), items: vi.fn(), profile: vi.fn(), invalidate: vi.fn(), profileInvalidate: vi.fn() }))
vi.mock("@/shared/infra/supabase-server", () => ({ createSupabaseRouteHandlerClient: async () => ({ auth: { getUser: mocks.user }, from: (table: string) => ({ select: () => table === "profiles" ? { eq: () => ({ maybeSingle: mocks.profile }) } : { in: mocks.items } }) }) }))
vi.mock("@/features/discovery/data/revalidate-discovery", () => ({ revalidateDiscoveryBatch: mocks.invalidate, revalidateProfilePaths: mocks.profileInvalidate }))
import { POST } from "./route"
const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const id2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const owner = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
const req = (body: object) => new Request("https://spoonie.kr/api/revalidate", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body) })
beforeEach(() => {
  vi.clearAllMocks()
  mocks.user.mockResolvedValue({data:{user:{id:owner}}})
  mocks.profile.mockResolvedValue({data:{public_id:"public-owner"}})
  mocks.items.mockResolvedValue({data:[],error:null})
})
describe("post-delete invalidation", () => {
  it("preserves each deleted item's prior topics, without looking up absent rows or unrelated IDs", async () => {
    const response = await POST(req({itemIds:[id,id2],previousTagsByItem:{[id]:["김치","김치"],[id2]:["된장"],other:["ignored"]}}))
    expect(response.status).toBe(200)
    expect(mocks.items).toHaveBeenCalledTimes(1)
    expect(mocks.invalidate).toHaveBeenCalledWith({items:[{itemId:id,itemType:undefined,tags:["김치"]},{itemId:id2,itemType:undefined,tags:["된장"]}],profileIds:[owner,"public-owner"]})
  })
  it("rejects excessive caller-supplied old-tag fanout before any database calls", async () => {
    const tags = Array.from({length:20},(_,i)=>`태그${i}`)
    expect((await POST(req({itemIds:[id,id2],previousTagsByItem:{[id]:tags,[id2]:tags}}))).status).toBe(400)
    expect(mocks.user).not.toHaveBeenCalled()
    expect(mocks.invalidate).not.toHaveBeenCalled()
  })
  it("retains ownership checks before accepting previous tags", async () => {
    mocks.items.mockResolvedValueOnce({data:[{id,user_id:"other",tags:["김치"],item_type:"recipe"}],error:null})
    expect((await POST(req({itemIds:[id],previousTagsByItem:{[id]:["김치"]}}))).status).toBe(403)
    expect(mocks.invalidate).not.toHaveBeenCalled()
  })
  it("does not change legacy single-item previous and current tag behavior", async () => {
    mocks.items.mockResolvedValueOnce({data:[{id,user_id:owner,tags:["현재"],item_type:"recipe"}],error:null})
    expect((await POST(req({itemId:id,previousTags:["이전"]}))).status).toBe(200)
    expect(mocks.invalidate).toHaveBeenCalledWith({items:[{itemId:id,itemType:"recipe",tags:["현재","이전"]}],profileIds:[owner,"public-owner"]})
  })
})
