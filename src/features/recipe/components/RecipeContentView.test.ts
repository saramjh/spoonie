import { it, expect } from "vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import RecipeContentView from "./RecipeContentView"

it("shows a discoverable quantity adjust entry, accessible help and preparation count", () => {
  const html = renderToStaticMarkup(createElement(RecipeContentView, {
    initialServings: 2,
    ingredients: [{name:"감자",amount:300,unit:"g"},{name:"밀가루",amount:50,unit:"g"}],
    steps: [],
  }))
  expect(html).toContain("가진 재료 양에 맞추기")
  expect(html).toContain("한 재료의 양만 입력하면")
  expect(html).toContain("나머지도 자동 계산돼요.")
  expect(html).toContain("border border-border bg-paper")
  expect(html).toContain("hover:bg-paper-tint")
  expect(html).not.toContain("보유량 기준")
  expect(html).not.toContain("보유량으로 재료량 맞추기")
  expect(html).toContain("재료 준비 0/2")
  expect(html).toContain('aria-label="인분 늘리기 안내"')
  expect(html).toContain("2인분")
  expect(html).not.toContain("맞추기 끝내기")
  expect(html).not.toContain('id="adjust-reference-amount"')
})

it("does not offer a ratio adjustment without a second ingredient or a positive source value", () => {
  const html = renderToStaticMarkup(createElement(RecipeContentView, {
    initialServings: 1,
    ingredients: [{name:"소금",amount:0,unit:"약간"}],
    steps: [],
  }))
  expect(html).not.toContain("보유량으로 재료량 맞추기")
})

it("shows compact proper fractions without changing the underlying ingredient amount", () => {
  const html = renderToStaticMarkup(createElement(RecipeContentView, {
    initialServings: 1,
    ingredients: [{ name: "김", amount: 6 + 2 / 3, unit: "장" }, { name: "물", amount: 50, unit: "ml" }],
    steps: [],
  }))
  expect(html).toContain("6⅔")
  expect(html).not.toContain("6 2/3")
  expect(html).toContain("50")
})


it("uses approximate practical amounts and never false zero for very small scaled ingredients", () => {
  const html = renderToStaticMarkup(createElement(RecipeContentView, {
    initialServings: 1,
    ingredients: [
      { name: "김", amount: 1 / 7, unit: "장" },
      { name: "소금", amount: 0.001, unit: "g" },
      { name: "물", amount: 12.6, unit: "ml" },
    ],
    steps: [],
  }))
  expect(html).toContain("약 ⅛")
  expect(html).toContain("아주 조금")
  expect(html).not.toContain("아주 조금g")
  expect(html).not.toContain("&lt;0.1")
  expect(html).toContain("약 13")
})
