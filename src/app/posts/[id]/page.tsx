import { Metadata } from 'next'
import { createSupabasePublicClient } from '@/shared/infra/supabase-public'
import { notFound } from 'next/navigation'
import { fetchItemDetail, ItemNotFoundError } from '@/features/feed/data/item-detail'
import { fetchItemPoll } from '@/features/recipe/domain/item-poll'
import PostDetailClient from './PostDetailClient'
import PostSchema from '@/components/ai-search-optimization/PostSchema'
import BreadcrumbSchema, { createBreadcrumbs } from '@/components/ai-search-optimization/BreadcrumbSchema'
import { isSearchIndexableRecipeed, publicContentText, publicContentTitle } from '@/features/discovery/domain/search-exposure'

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  // 존재하지 않는 ID로 온 크롤러 URL은 PostgREST에 보내지 않는다.
  if (!UUID.test(params.id)) return {
    title: '레시피드 - Spoonie',
    description: '요리와 관련된 이야기를 공유하는 Spoonie입니다.',
    robots: { index: false, follow: true },
  }
  try {
    const supabase = createSupabasePublicClient()
    
    const { data: post, error } = await supabase
      .from('items')
      .select(`
        title, 
        description, 
        content,
        image_urls, 
        thumbnail_index,
        created_at,
        tags,
        cited_recipe_ids,
        profiles!user_id(display_name, username)
      `)
      .eq('id', params.id)
      .eq('item_type', 'post')
      .eq('is_public', true)
      .single()

    if (error || !post) {
      return { 
        title: '레시피드 - Spoonie',
        description: '요리와 관련된 이야기를 공유하는 Spoonie입니다.',
        robots: { index: false, follow: true }, // 공개 글이 아니거나 없는 주소
      }
    }

    const profileData = Array.isArray(post.profiles) ? post.profiles[0] : post.profiles
    const indexable = isSearchIndexableRecipeed(post)
    const authorName = profileData?.display_name || profileData?.username || '사용자'
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://spoonie.kr'
    const postTitle = publicContentTitle(post)
    // 공유 이미지: 작성자가 고른 대표 사진. 사진이 없으면 1200×630 기본 이미지
    const coverUrl = post.image_urls?.[post.thumbnail_index ?? 0] || post.image_urls?.[0]
    const imageUrl = coverUrl || `${baseUrl}/og-default.png`
    
    const cleanDescription = (
      publicContentText(post.description)
      || publicContentText(post.content)
      || (post.tags?.length ? `${post.tags.slice(0, 3).join(', ')}에 관한 사진·요리 기록` : '')
      || 'Spoonie에 공개된 음식·요리 기록입니다.'
    ).slice(0, 160)

    const seoTitle = `${postTitle} - ${authorName}님의 레시피드 | Spoonie`
    
    const keywords = [
      postTitle,
      ...(post.tags || []),
      '레시피드',
      '요리 이야기',
      '음식',
      '일상',
      authorName
    ].filter(Boolean).join(', ')

    return {
      title: seoTitle,
      description: cleanDescription,
      keywords,
      
      openGraph: {
        title: `${postTitle} - Spoonie`,
        description: cleanDescription,
        images: [{ 
          url: imageUrl,
          // 실제 사진 크기는 제각각이라, 크기를 아는 기본 이미지일 때만 적는다
          ...(coverUrl ? {} : { width: 1200, height: 630 }),
          alt: `${postTitle} - ${authorName}님의 레시피드`
        }],
        type: 'article',
        authors: [authorName],
        publishedTime: post.created_at,
        section: '레시피드',
        siteName: 'Spoonie',
      },
      
      twitter: {
        card: 'summary_large_image',
        title: seoTitle,
        description: cleanDescription,
        images: [imageUrl],
      },
      
      // 공개 레시피드는 공통 자동 정책으로 검색 랜딩 여부를 판정한다.
      // 좋아요·팔로워 같은 인기값은 쓰지 않아 새 글/소규모 작성자가 불리해지지 않는다.
      robots: indexable
        ? { index: true, follow: true, googleBot: { 'max-image-preview': 'large', 'max-snippet': -1 } }
        : { index: false, follow: true },
      
      // 정규 URL 설정
      alternates: {
        canonical: `${baseUrl}/posts/${params.id}`,
      },
      
      // Article Schema 힌트
      other: {
        'article:author': authorName,
        'article:section': '레시피드',
        'article:tag': post.tags?.join(', ') || '',
      },
    }
  } catch (error) {
    // 에러 로깅 및 안전한 fallback
    console.error('❌ Post metadata generation failed:', error)
    return { 
      title: '레시피드 - Spoonie',
      description: '요리와 관련된 이야기를 공유하는 Spoonie입니다.',
      robots: { index: false, follow: true },
    }
  }
}

// 공개 글은 첫 방문 때 한 번 만들어 CDN에 두고 10분마다 갱신한다 (작성자가 고치면 /api/revalidate로 즉시 갱신).
// 로그인 정보를 읽지 않으므로 서버 함수가 방문마다 실행되지 않는다. 내 좋아요·저장 상태는 브라우저가 채운다.
export const revalidate = 600

export async function generateStaticParams() {
  return []
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// 공개 데이터만 조회한다. 비공개 글이나 없는 글이면 null → 브라우저가 로그인 세션으로 다시 조회한다 (작성자는 자기 비공개 글을 본다)
async function loadInitialItem(itemId: string) {
  try {
    return await fetchItemDetail(createSupabasePublicClient(), itemId, { withViewer: false })
  } catch (error) {
    if (!(error instanceof ItemNotFoundError)) console.error("Initial item load error:", error)
    return null
  }
}

export default async function PostDetailPage(props: Props) {
  const params = await props.params;
  if (!UUID.test(params.id)) notFound()
  const initialItem = await loadInitialItem(params.id)
  const initialPoll = initialItem?.is_public
    ? await fetchItemPoll(createSupabasePublicClient(), params.id).catch(() => null)
    : null
  // JSON-LD comments must reflect real visible public replies, not the count-only
  // detail payload. Only fetch for posts with replies; cap markup size at 50.
  const schemaComments = initialItem?.is_public && (initialItem.comments_count ?? 0) > 0
    ? await createSupabasePublicClient()
        .from('comments')
        .select('content, created_at, user:profiles!user_id(display_name, username, public_id)')
        .eq('item_id', params.id)
        .eq('is_deleted', false)
        .order('created_at', { ascending: true })
        .limit(50)
    : null
  if (schemaComments?.error) console.error('Post schema comments unavailable:', schemaComments.error)
  const publicComments = (schemaComments?.data ?? []).map((comment) => ({
    ...comment,
    user: Array.isArray(comment.user) ? comment.user[0] ?? null : comment.user,
  }))

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://spoonie.kr'
  const breadcrumbs = initialItem?.title
    ? createBreadcrumbs.postDetail(initialItem.title, params.id)
    : createBreadcrumbs.home()

  return (
    <>
      <BreadcrumbSchema items={breadcrumbs} />
      {initialItem && <PostSchema item={initialItem} baseUrl={baseUrl} comments={publicComments} />}
      <PostDetailClient params={params} initialItem={initialItem} initialPoll={initialPoll} />
    </>
  )
}
