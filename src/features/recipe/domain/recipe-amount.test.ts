import { describe, expect, it } from "vitest"
import { formatAmount, formatDisplayAmount, formatDisplayUnit } from "./recipe-amount"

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
    expect(formatDisplayAmount(12.6, "g")).toBe("약 13")
    expect(formatDisplayAmount(3.25, "ml")).toBe("약 3.3")
    expect(formatDisplayAmount(2.1, "장")).toBe("2.1")
    expect(formatDisplayAmount(Number.NaN, "장")).toBe("")
    expect(formatDisplayAmount(0, "장")).toBe("")
  })
})


describe("practical finite ingredient quantities", () => {
  it.each([
    [1 / 7, "장", "약 ⅛"],
    [Math.SQRT2, "장", "약 1.4"],
    [1.27, "컵", "약 1¼"],
    [0.3, "컵", "0.3"],
    [0.1, "개", "0.1"],
    [10.5, "장", "10½"],
    [20.1, "장", "20.1"],
    [0.00001, "g", "아주 조금"],
    [1 / 11, "장", "아주 조금"],
    [0.05, "ml", "아주 조금"],
    [1.02, "컵", "약 1"],
    [2.00000000000001, "장", "2"],
    [100.75, "장", "100¾"],
  ] as const)("caps %s %s to practical UI text %s", (amount, unit, expected) => {
    expect(formatDisplayAmount(amount, unit)).toBe(expected)
  })

  it("never renders false zero, NaN, Infinity or repeating tails for positive finite values", () => {
    const samples = Array.from({ length: 1000 }, (_, index) => (index + 1) / 997)
    for (const amount of samples) {
      for (const unit of ["장", "g", "큰술"]) {
        const text = formatDisplayAmount(amount, unit)
        expect(text).toBeTruthy()
        expect(text).not.toBe("0")
        expect(text).not.toMatch(/NaN|Infinity|e[+-]\d+/i)
        expect(text).not.toMatch(/\.\d{3,}/)
      }
    }
  })

  it("rejects nonfinite, nonnumeric and unsafe runtime values without throwing", () => {
    for (const bad of [NaN, Infinity, -Infinity, -1, 0, Number.MAX_VALUE, "5" as unknown as number]) {
      expect(formatDisplayAmount(bad, "장")).toBe("")
    }
  })

  it("keeps original numbers intact for calculations and machine-readable metadata", () => {
    const exact = 1 / 7
    expect(formatDisplayAmount(exact, "장")).toBe("약 ⅛")
    expect(exact * 7).toBeCloseTo(1, 12)
    expect(formatAmount(10.5, "장")).toBe("10 1/2") // Existing JSON-LD fraction stays unchanged
    expect(formatAmount(10.1, "장")).toBe("10") // Existing large-count rounding stays unchanged
    expect(formatDisplayAmount(10.1, "장")).toBe("10.1")
  })
})


describe("tiny amounts in plain Korean", () => {
  it.each(["개", "장", "g", "mL", "큰술", "컵"])("does not append %s to an unmeasurable tiny amount", (unit) => {
    expect(formatDisplayAmount(0.01, unit) + formatDisplayUnit(0.01, unit)).toBe("아주 조금")
  })

  it("retains all normal units and precision while preserving the raw input", () => {
    expect(formatDisplayAmount(0.1, "개") + formatDisplayUnit(0.1, "개")).toBe("0.1개")
    expect(formatDisplayAmount(1 / 7, "장") + formatDisplayUnit(1 / 7, "장")).toBe("약 ⅛장")
    expect(formatDisplayAmount(50, "mL") + formatDisplayUnit(50, "mL")).toBe("50mL")
    expect(formatAmount(0.01, "g")).toBe("0") // Existing machine-readable formatter not changed here
  })
})
