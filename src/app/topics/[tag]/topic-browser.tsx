"use client"

import {useEffect,useState,type MouseEvent} from "react"
import {useSearchParams} from "next/navigation"
import {createSupabaseBrowserClient} from "@/shared/infra/supabase-client"
import {topicHref} from "@/shared/lib/topics"
import {IntentLink,Photo,RelativeTime,StateSheet} from "@/components/kit"
import {PAGE_SIZE,topicItemTitle,topicAuthorName,type TopicRow} from "./topic-model"

export function TopicRows({items}:{items:TopicRow[]}) {
  return <div className="mt-3">{items.map(item => {
    const thumb = item.image_urls?.[item.thumbnail_index ?? 0] || item.image_urls?.[0]
    const href = `/${item.item_type === "recipe" ? "recipes" : "posts"}/${item.id}`
    return <IntentLink key={item.id} href={href} className="flex min-h-24 items-center gap-3 border-b border-border py-3">
      <span className="relative aspect-[3/2] w-[105px] flex-none overflow-hidden rounded-lg bg-muted">
        {thumb && <Photo src={thumb} sizes="105px" alt="" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-label font-semibold text-ink">{topicItemTitle(item)}</span>
        {item.item_type === "recipe" && (item.servings || item.cooking_time_minutes) &&
          <span className="mt-1 block text-meta text-ink-soft">
            {[item.servings ? String(item.servings)+"인분" : null,item.cooking_time_minutes ? String(item.cooking_time_minutes)+"분":null].filter(Boolean).join(" · ")}
          </span>}
        <span className="mt-1 block text-meta text-ink-soft">{topicAuthorName(item)} · <RelativeTime iso={item.created_at} compact /></span>
        {item.item_type === "post" && item.content && <span className="mt-1 line-clamp-2 block text-body text-ink-soft">{item.content}</span>}
      </span>
    </IntentLink>
  })}</div>
}

export function parseTopicPage(value:string|null):number {
  const parsed = Number.parseInt(value || "1",10)
  return Number.isFinite(parsed) && parsed>0 ? Math.min(parsed,10000) : 1
}

// Keep query-only tab/page changes client-side, without a fresh Netlify RSC request.
// Native href stays valid for middle clicks, new tabs and progressive navigation.
export function navigateTopic(event:MouseEvent<HTMLAnchorElement>,href:string) {
  if (event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  window.history.pushState(null,"",href)
}

const QUERY_COLUMNS = "id, user_id, item_type, title, description, content, image_urls, thumbnail_index, servings, cooking_time_minutes, tags, cited_recipe_ids, created_at, profiles!user_id(public_id, display_name, username)"

export function TopicBrowser({tag,initialRecipes,initialPosts,totalRecipes,totalPosts}:{tag:string,initialRecipes:TopicRow[],initialPosts:TopicRow[],totalRecipes:number,totalPosts:number}) {
  const searchParams = useSearchParams()
  const tab = searchParams.get("tab") === "post" ? "post" : "recipe"
  const page = parseTopicPage(searchParams.get("page"))
  const maxPages = Math.max(1, Math.ceil((tab==="recipe" ? totalRecipes : totalPosts)/PAGE_SIZE))
  const currentPage = Math.min(page,maxPages)
  const key = `${tab}:${currentPage}`
  const [pages,setPages] = useState<Record<string,TopicRow[]>>({"recipe:1":initialRecipes,"post:1":initialPosts})
  const [errors,setErrors] = useState<Record<string,boolean>>({})
  const [retry,setRetry] = useState(0)
  const items=pages[key]

  useEffect(() => {
    if (pages[key] || errors[key]) return
    let live=true
    const offset=(currentPage-1)*PAGE_SIZE
    void createSupabaseBrowserClient().from("items")
      .select(QUERY_COLUMNS).eq("is_public",true).eq("item_type",tab).contains("tags",[tag])
      .order("created_at",{ascending:false}).order("id",{ascending:false})
      .range(offset,offset+PAGE_SIZE-1)
      .then(({data,error})=>{
        if(!live)return
        if(error){setErrors(prev=>({...prev,[key]:true}));return}
        setPages(prev=>({...prev,[key]:(data??[]) as unknown as TopicRow[]}))
      })
    return ()=>{live=false}
  },[pages,errors,key,tab,currentPage,tag,retry])

  const base=topicHref(tag)
  const tabHref=(kind:"recipe"|"post")=>kind==="recipe" ? base : `${base}?tab=post`
  const pageHref=(next:number)=>tabHref(tab)+(next===1?"":(tab==="recipe"?"?page=":"&page=")+next)
  const link=(href:string,label:string,selected:boolean)=>
    <a href={href} onClick={event=>navigateTopic(event,href)} aria-current={selected?"page":undefined}
      className={"-mb-px flex h-12 min-w-0 flex-1 items-center justify-center border-b-2 text-label font-semibold "+(selected?"border-primary text-orange-ink":"border-transparent text-ink-soft")}>{label}</a>
  return <>
    <nav aria-label="주제별 보기" className="flex border-b border-border bg-paper">
      {link(tabHref("recipe"),"레시피",tab==="recipe")}
      {link(tabHref("post"),"레시피드",tab==="post")}
    </nav>
    {errors[key] ? <div role="alert" className="py-8 text-center text-label">목록을 불러오지 못했어요. <button className="underline" onClick={()=>{setErrors(prev=>{const next={...prev};delete next[key];return next});setRetry(v=>v+1)}}>다시 시도</button></div>
      : !items ? <div role="status" className="py-8 text-center text-meta text-ink-soft">목록을 불러오는 중...</div>
      : items.length ? <TopicRows items={items} />
      : <StateSheet title={tab==="recipe"?"이 주제의 레시피가 없어요":"이 주제의 레시피드가 없어요"} body="다른 종류의 요리 기록도 확인해 보세요." />}
    {maxPages>1&&<nav className="flex min-h-11 items-center justify-between px-1 text-label" aria-label="주제 페이지 이동">
      {currentPage>1?<a href={pageHref(currentPage-1)} onClick={event=>navigateTopic(event,pageHref(currentPage-1))}>이전</a>:<span/>}
      <span className="text-meta text-ink-soft">{currentPage}/{maxPages}</span>
      {currentPage<maxPages?<a href={pageHref(currentPage+1)} onClick={event=>navigateTopic(event,pageHref(currentPage+1))}>다음</a>:<span/>}
    </nav>}
  </>
}
