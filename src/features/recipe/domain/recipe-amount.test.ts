import { describe, expect, it } from "vitest"
import { formatAmount, formatDisplayAmount } from "./recipe-amount"

describe("readable kitchen fractions", () => {
  it.each([
    [0.25, "¼"], [1 / 3, "⅓"], [0.5, "½"], [2 / 3, "⅔"], [0.75, "¾"],
    [1.5, "1½"], [6 + 2 / 3, "6⅔"], [3.25, "3¼"], [10.75, "10¾"],
  ])("renders %s as %s instead of an ASCII slash", (quantity, expected) => {
    expect(formatDisplayAmount(quantity, "장")).toBe(expected)
  })

  it("keeps machine-readable amounts and original precision rules unchanged", () => {
    expect(formatAmount(6 + 2 / 3, "장")).toBe("6 2/3")
    expect(formatAmount(0.5, "컵")).toBe("1/2")
    expect(formatDisplayAmount(12.6, "g")).toBe("13")
    expect(formatDisplayAmount(3.25, "ml")).toBe("3.3")
    expect(formatDisplayAmount(2.1, "장")).toBe("2.1")
    expect(formatDisplayAmount(Number.NaN, "장")).toBe("")
    expect(formatDisplayAmount(0, "장")).toBe("")
  })
})
