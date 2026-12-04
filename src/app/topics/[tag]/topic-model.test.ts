import { describe, expect, it } from "vitest"
import { PAGE_SIZE, summarizeTopic, topicAuthorName, type TopicRow } from "./topic-model"

function item(id: number, kind: TopicRow["item_type"], overrides: Partial<TopicRow> = {}): TopicRow {
  return { id: String(id), user_id: "author", item_type: kind, title: "김치", description: null, content: null, image_urls: null, thumbnail_index: null, servings: 2, cooking_time_minutes: 10, tags: ["김치"], cited_recipe_ids: null, created_at: "2026-12-01", profiles: {public_id:"owner",display_name:"작성자",username:"owner"}, ...overrides }
}

describe("public topic snapshot parity", () => {
  it("keeps both kinds, stable ordering, exact totals, author labels and first-page caps", () => {
    const rows = Array.from({length:110}, (_,i) => item(i,i%2===0?"recipe":"post"))
    const topic = summarizeTopic("김치", rows)
    expect(topic.totalRecipes).toBe(55)
    expect(topic.totalPosts).toBe(55)
    expect(topic.initialRecipes).toEqual(rows.filter(i=>i.item_type==="recipe").slice(0,PAGE_SIZE))
    expect(topic.initialPosts).toEqual(rows.filter(i=>i.item_type==="post").slice(0,PAGE_SIZE))
    expect(topicAuthorName(topic.initialRecipes[0])).toBe("작성자")
    expect(topic.indexable).toBe(true)
  })
  it("preserves index eligibility independently of listing eligibility", () => {
    expect(summarizeTopic("김치",[item(1,"recipe"),item(2,"post",{title:"테스트"})])).toMatchObject({totalRecipes:1,totalPosts:1,indexable:false})
    expect(summarizeTopic("김치",[item(1,"recipe"),item(2,"recipe",{user_id:"other"})]).indexable).toBe(true)
    expect(summarizeTopic("오늘",Array.from({length:4},(_,i)=>item(i,"recipe"))).indexable).toBe(false)
  })
})
