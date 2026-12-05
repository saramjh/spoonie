import { cache, Suspense } from "react"
import { publicTopicFingerprint, TOPIC_CACHE_MARKER } from "@/shared/lib/public-topic-cache.mjs"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { fetchPublicTopicItems } from "@/features/discovery/data/public-assets"
import { isValidPublicTopicTag, normalizeTopicTag, topicHref } from "@/shared/lib/topics"
import { serializeJsonLd } from "@/shared/lib/json-ld"
import { TopicBrowser, TopicRows } from "./topic-browser"
import { PAGE_SIZE, summarizeTopic, topicItemTitle } from "./topic-model"

function routeTag(value: string): string {
  try { return normalizeTopicTag(decodeURIComponent(value)) }
  catch { return normalizeTopicTag(value) }
}

// One public snapshot per render: metadata and HTML share counts and both
// first pages, instead of repeating independent queries for the same tag.
const loadTopic = cache(async (tag: string) => {
  const rows = await fetchPublicTopicItems(tag)
  return { ...summarizeTopic(tag, rows), fingerprint: await publicTopicFingerprint(rows) }
})

// The canonical public page must not read request searchParams/cookies/headers.
// Query-only tab and paging state belongs in TopicBrowser, keeping ISR cacheable.
// Topic edits/release invalidate this path immediately; the 10-minute fallback avoids needless repeated ISR invocations.
export const revalidate = 600
export async function generateStaticParams() { return [] }

type TopicProps = { params: Promise<{tag: string}> }

export async function generateMetadata({params}: TopicProps): Promise<Metadata> {
  const {tag: rawTag} = await params
  const tag = routeTag(rawTag)
  if (!isValidPublicTopicTag(tag)) return {title:"주제 - Spoonie", robots:{index:false,follow:true}}
  try {
    const { totalRecipes: recipes, totalPosts: posts, indexable, fingerprint } = await loadTopic(tag)
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://spoonie.kr"
    return {
      title: `${tag} 요리·레시피 이야기 - Spoonie`,
      description: `${tag}에 관한 공개 레시피 ${recipes}개와 레시피드 ${posts}개를 함께 봅니다. 요리법과 실제 음식·주방 경험을 한 주제에서 연결합니다.`,
      alternates: {canonical: `${baseUrl}${topicHref(tag)}`},
      robots: indexable ? {index:true,follow:true,googleBot:{"max-image-preview":"large","max-snippet":-1}} : {index:false,follow:true},
      ...(fingerprint ? { other: { [TOPIC_CACHE_MARKER]: fingerprint } } : {}),
      openGraph: {title:`${tag} - Spoonie`,description:`${tag} 공개 요리·레시피 모음`,type:"website",siteName:"Spoonie"}
    }
  } catch { return {title:`${tag} - Spoonie`,robots:{index:false,follow:true}} }
}

export default async function TopicPage({params}: TopicProps) {
  const {tag: rawTag} = await params
  const tag = routeTag(rawTag)
  if (!isValidPublicTopicTag(tag)) notFound()
  const { totalRecipes, totalPosts, initialRecipes, initialPosts } = await loadTopic(tag)
  if (totalRecipes + totalPosts === 0) notFound()
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://spoonie.kr"
  const schema = {
    "@context":"https://schema.org","@type":"CollectionPage",
    url:`${baseUrl}${topicHref(tag)}`,name:`${tag} 요리·레시피 이야기`,
    about:{"@type":"Thing",name:tag},
    mainEntity:{"@type":"ItemList",itemListElement:initialRecipes.map((item,index)=>({
      "@type":"ListItem",position:index+1,url:`${baseUrl}/recipes/${item.id}`,name:topicItemTitle(item)
    }))}
  }
  return <>
    <section className="mx-auto w-full max-w-[448px] px-4 pb-24 pt-5">
      <h1 className="text-title font-semibold text-ink">#{tag}</h1>
      <p className="mb-5 mt-2 text-label text-ink-soft">같은 주제로 남긴 요리와 이야기</p>
      <Suspense fallback={<>
        <nav aria-label="주제별 보기" className="flex border-b border-border bg-paper">
          <a href={topicHref(tag)} className="-mb-px flex h-12 min-w-0 flex-1 items-center justify-center border-b-2 border-primary text-label font-semibold text-orange-ink">레시피</a>
          <a href={`${topicHref(tag)}?tab=post`} className="-mb-px flex h-12 min-w-0 flex-1 items-center justify-center border-b-2 border-transparent text-label font-semibold text-ink-soft">레시피드</a>
        </nav>
        <TopicRows items={initialRecipes} />
        {totalRecipes > PAGE_SIZE && <nav aria-label="주제 페이지 이동" className="flex min-h-11 items-center justify-end px-1 text-label"><a href={`${topicHref(tag)}?page=2`}>다음</a></nav>}
      </>}>
        <TopicBrowser tag={tag} initialRecipes={initialRecipes} initialPosts={initialPosts} totalRecipes={totalRecipes} totalPosts={totalPosts} />
      </Suspense>
    </section>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html: serializeJsonLd(schema)}} />
  </>
}
