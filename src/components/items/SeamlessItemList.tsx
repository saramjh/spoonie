"use client"

import { useRef, useCallback, useEffect, useLayoutEffect, useState } from "react"
import { usePosts } from "@/features/feed/hooks/usePosts"
import PostCard from "./PostCard"
import { feedPeriod } from "@/features/feed/domain/feed-period"
import { useHydrated } from "@/hooks/useHydrated"
import PostCardSkeleton from "./PostCardSkeleton"


import { createSupabaseBrowserClient } from "@/shared/infra/supabase-client"
import { Button } from "@/components/ui/button"
import Link from "@/components/kit/NavigationLink"
import { useSessionStore } from "@/store/sessionStore"
import type { ServerFeedData } from "@/features/feed/data/server-data"
import { usePageVisibility } from "@/hooks/usePageVisibility"
import { shouldSignalNewFeedItem } from "@/features/feed/domain/feed-realtime"
import { scrollHomeToTop, takeHomeReturn, restoreHomePosition } from "@/shared/lib/home-scroll"
import { shouldRequestNextFeedPage } from "@/features/feed/domain/feed-pagination"

interface SeamlessItemListProps {
  // null이면 브라우저가 첫 페이지를 조회한다.
  initialData?: ServerFeedData | null
}

export default function SeamlessItemList({ initialData }: SeamlessItemListProps) {
  // 시간 덩어리 이름의 "오늘"은 화면이 뜬 뒤 기준으로 (미리 만든 홈과의 불일치 방지)
  const now = useHydrated() ? new Date() : null
  const { feedItems, isLoading, isLoadingMore, isError, setSize, isReachingEnd, mutate: swrMutate, refreshLatest } = usePosts(initialData)
  const observerElem = useRef<HTMLDivElement>(null)
  // IntersectionObserver can re-fire before SWR has committed its next-page size.
  const pageRequestPending = useRef(false)
  useEffect(() => {
    if (!isLoadingMore) pageRequestPending.current = false
  }, [isLoadingMore, feedItems.length])
  const newestKnownCreatedAt = useRef<string | null>(feedItems[0]?.created_at ?? null)
  const [hasNewItems, setHasNewItems] = useState(false)
  const [isRefreshingLatest, setIsRefreshingLatest] = useState(false)

  const supabase = createSupabaseBrowserClient()

  // 탭으로 돌아오면 기존 SWR 피드를 다시 받아 놓는다. Realtime은 화면을 보고 있을 때
  // "새 글이 생겼다"는 신호만 전달하고 실제 피드 데이터는 계속 이 조회 경로가 소유한다.
  usePageVisibility({ revalidateKeys: ['items|', 'comments_'] })

  useEffect(() => {
    newestKnownCreatedAt.current = feedItems[0]?.created_at ?? null
  }, [feedItems])

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null

    const subscribe = () => {
      if (document.hidden || channel) return

      const activeChannel = supabase
        .channel("home-feed:new-items")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "items", filter: "is_public=eq.true" },
          (payload) => {
            if (shouldSignalNewFeedItem("INSERT", payload.new, newestKnownCreatedAt.current)) {
              setHasNewItems(true)
            }
          }
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "items", filter: "is_public=eq.true" },
          (payload) => {
            if (shouldSignalNewFeedItem("UPDATE", payload.new, newestKnownCreatedAt.current)) {
              setHasNewItems(true)
            }
          }
        )

      channel = activeChannel
      activeChannel.subscribe((status, error) => {
        if (status === "SUBSCRIBED") {
          // 첫 연결·자동 재연결 때 한 행만 확인한다. WebSocket이 끊긴 동안의 이벤트는 재생되지 않는다.
          // 기준 피드가 아직 로드되지 않았으면 비교하지 않아 첫 방문의 오탐을 막는다.
          if (document.hidden || !newestKnownCreatedAt.current) return
          void supabase
            .from("items")
            .select("created_at")
            .eq("is_public", true)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle()
            .then(({ data, error: queryError }) => {
              if (queryError) {
                console.warn("Home feed: latest item check failed:", queryError.message)
                return
              }
              if (channel !== activeChannel || document.hidden || !data) return
              if (shouldSignalNewFeedItem("UPDATE", { is_public: true, created_at: data.created_at }, newestKnownCreatedAt.current)) {
                setHasNewItems(true)
              }
            })
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          // Realtime SDK가 채널을 자동 재연결한다. 성공 시 위 단건 확인으로 누락을 복구한다.
          console.warn("Home feed: realtime connection interrupted:", status, error?.message ?? "")
        }
      })
    }

    const unsubscribe = () => {
      if (!channel) return
      void supabase.removeChannel(channel)
      channel = null
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        unsubscribe()
        return
      }

      // 기존에 받은 알림은 사용자가 최신 피드를 실제로 열 때만 지운다.
      subscribe()
    }

    subscribe()
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      unsubscribe()
    }
  }, [supabase])


  // 사용자 상태. 가입은 스크롤 도중이 아니라 좋아요·기록처럼 행동하는 순간에만 권한다 (PRODUCT.md 비회원 정책)
  // 공통 레이아웃의 로그인 이벤트를 그대로 받는다. 홈에서 중복 인증 조회를 하지 않는다.
  const currentUser = useSessionStore((state) => state.session)
  const loadingUser = useSessionStore((state) => state.isInitialLoad)

  useLayoutEffect(() => {
    if (loadingUser) return
    const target = takeHomeReturn(currentUser?.id ?? "guest")
    if (!target) return
    let frame = 0
    const stop = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("wheel", stop)
      window.removeEventListener("touchstart", stop)
      window.removeEventListener("keydown", stop)
      window.removeEventListener("pointerdown", stop)
    }
    const deadline = performance.now() + 1200
    // Run after Next's native history restoration as well as before paint.
    // Wait briefly for cached paginated cards if the route initially suspends.
    const restore = () => {
      const done = restoreHomePosition(target)
      if (done || performance.now() > deadline) stop()
      else frame = requestAnimationFrame(restore)
    }
    restoreHomePosition(target)
    frame = requestAnimationFrame(restore)
    window.addEventListener("wheel", stop, { passive: true })
    window.addEventListener("touchstart", stop, { passive: true })
    window.addEventListener("keydown", stop)
    window.addEventListener("pointerdown", stop)
    return stop
  }, [loadingUser, currentUser?.id])

  const handleShowNewItems = useCallback(async () => {
    if (isRefreshingLatest) return

    setIsRefreshingLatest(true)
    try {
      await refreshLatest()
      setHasNewItems(false)
      scrollHomeToTop()
    } catch (error) {
      console.error("❌ Home feed: failed to load latest items:", error)
    } finally {
      setIsRefreshingLatest(false)
    }
  }, [isRefreshingLatest, refreshLatest])

  const handleObserver = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      const target = entries[0]
      if (shouldRequestNextFeedPage(target.isIntersecting, isReachingEnd, isLoadingMore || isLoading, pageRequestPending.current)) {
        pageRequestPending.current = true
        void setSize((currentSize) => currentSize + 1)
      }
    },
    [setSize, isReachingEnd, isLoadingMore, isLoading]
  )

  useEffect(() => {
    const option = {
      root: null,
      rootMargin: "20px",
      threshold: 0,
    }
    const observer = new IntersectionObserver(handleObserver, option)
    if (observerElem.current) observer.observe(observerElem.current)
    return () => observer.disconnect()
  }, [handleObserver])

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4">
        <p className="text-ink-soft">데이터를 불러오는 중 오류가 발생했습니다.</p>
        <Button 
          variant="outline" 
          onClick={() => swrMutate()}
          disabled={isLoading}
        >
          다시 시도
        </Button>
      </div>
    )
  }

  // SSR 데이터가 없을 때만 초기 skeleton을 보여준다.
  if (isLoading && feedItems.length === 0 && !initialData) {
    return (
      <div className="space-y-8 px-3 py-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <PostCardSkeleton key={i} />
        ))}
      </div>
    )
  }

  return (
    <div className="w-full">
      <div className="sr-only" aria-live="polite">{hasNewItems ? "새 글이 있습니다." : ""}</div>

      {hasNewItems && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-40 -translate-x-1/2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="pointer-events-auto min-h-11 border-border bg-paper shadow-sheet"
            onClick={handleShowNewItems}
            disabled={isRefreshingLatest}
            aria-label="새 글이 있습니다. 최신 글 보기"
          >
            {isRefreshingLatest ? "새 글 불러오는 중" : "새 글이 올라왔어요 · 보기"}
          </Button>
        </div>
      )}

      <div className="space-y-8 px-3 py-4">
        {feedItems.map((item, index) => {
          // 첫 카드 한 장만 high priority로 두어 초기 이미지끼리 대역폭을 경쟁하지 않게 한다.
          const isPriorityPost = index === 0
          // 시간 덩어리가 바뀌는 곳에 이름을 달아 피드에 리듬을 준다 (오늘 / 어제 / 이번 주 / 이번 달 / 년월)
          const period = feedPeriod(item.created_at, now)
          const showPeriod = index === 0 || feedPeriod(feedItems[index - 1].created_at, now) !== period
          
          return (
            <div key={item.id || item.item_id} data-home-feed-item={item.id || item.item_id}>
              {showPeriod && <h2 className={`px-1 pb-2 text-meta font-semibold text-ink-soft ${index === 0 ? "" : "pt-3"}`}>{period}</h2>}
              <PostCard 
                item={item} 
                currentUser={currentUser}
                priority={isPriorityPost}
                onItemUpdate={() => { swrMutate(); }}
              />
            </div>
          )
        })}
      </div>

      {/* 무한 스크롤 로딩 */}
      {!isReachingEnd && (
        <div ref={observerElem} className="flex justify-center py-8">
          {isLoading || isLoadingMore ? (
            <div className="w-full space-y-8 px-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <PostCardSkeleton key={i} />
              ))}
            </div>
          ) : (
            <div className="text-center text-ink-soft">
              스크롤해서 더 보기
            </div>
          )}
        </div>
      )}

      {/* 끝 표시 */}
      {isReachingEnd && feedItems.length > 0 && (
        <div className="text-center py-8 text-ink-soft">
          모든 게시물을 확인했습니다
        </div>
      )}

      {/* 빈 상태 */}
      {feedItems.length === 0 && !isLoading && (
        <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4">
          <h3 className="text-title text-ink">아직 게시물이 없어요</h3>
          <p className="text-ink-soft text-center">
            첫 번째 레시피나 레시피드를 작성해보세요!
          </p>
          <div className="flex gap-2">
            <Link href="/recipes/new">
              <Button variant="default">레시피 작성</Button>
            </Link>
            <Link href="/posts/new">
              <Button variant="outline">레시피드 작성</Button>
            </Link>
          </div>
        </div>
      )}
    </div>
  )
} 