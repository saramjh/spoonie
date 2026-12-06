import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { beginHomeReturn, recentHomeReturn, restoreHomePosition, saveHomeReturn, takeHomeReturn } from "./home-scroll"

const card = (id: string, top: number, bottom: number) => ({
  dataset: { homeFeedItem: id },
  getBoundingClientRect: () => ({ top, bottom }),
})

describe("home feed history restoration", () => {
  let state: Record<string, unknown>
  let location: { pathname: string }
  let cards: ReturnType<typeof card>[]
  let scrollTo: ReturnType<typeof vi.fn>
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(10000)
    state = { __NA: true, existing: "preserved" }
    location = { pathname: "/" }
    cards = [card("old", -500, 20), card("visible", -20, 480)]
    scrollTo = vi.fn()
    vi.stubGlobal("window", { location, scrollY: 1200, innerHeight: 800, scrollTo })
    vi.stubGlobal("history", { get state() { return state }, replaceState: (next: typeof state) => { state = next } })
    vi.stubGlobal("document", { querySelectorAll: () => cards, documentElement: { scrollHeight: 5000 } })
  })
  afterEach(() => {
    beginHomeReturn(null)
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it("retains Next history state and restores the same card despite a changed feed height", () => {
    saveHomeReturn("guest")
    expect(state.existing).toBe("preserved")
    expect(state.__NA).toBe(true)
    expect(beginHomeReturn("guest")).toBe(true)
    expect(recentHomeReturn("guest")).toBe(true)
    const target = takeHomeReturn("guest")
    expect(target).not.toBeNull()
    cards = [card("visible", 190, 690)]
    expect(restoreHomePosition(target!)).toBe(true)
    expect(scrollTo).toHaveBeenCalledWith({ top: 1410, left: 0, behavior: "instant" })
    expect(takeHomeReturn("guest")).toBeNull()
  })

  it("does not reuse another viewer or another history entry", () => {
    saveHomeReturn("viewer-a")
    expect(beginHomeReturn("viewer-b")).toBe(false)
    expect(takeHomeReturn("viewer-b")).toBeNull()
    state = { __NA: true }
    expect(beginHomeReturn("viewer-a")).toBe(false)
    expect(takeHomeReturn("viewer-a")).toBeNull()
  })

  it("allows the old position but not a stale-data reuse after five minutes", () => {
    saveHomeReturn("guest")
    vi.advanceTimersByTime(300001)
    expect(beginHomeReturn("guest")).toBe(false)
    expect(recentHomeReturn("guest")).toBe(false)
    expect(takeHomeReturn("guest")).not.toBeNull()
  })

  it("waits for the original card instead of jumping into an incomplete feed", () => {
    saveHomeReturn("guest")
    beginHomeReturn("guest")
    const target = takeHomeReturn("guest")!
    cards = [card("other", 200, 600)]
    expect(restoreHomePosition(target)).toBe(false)
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it("does not restore on a new forward navigation or while auth is unresolved", () => {
    saveHomeReturn("guest")
    beginHomeReturn("guest")
    location.pathname = "/recipes/example"
    saveHomeReturn("guest")
    expect(takeHomeReturn("guest")).toBeNull()
    location.pathname = "/"
    expect(beginHomeReturn(null)).toBe(false)
  })
})
