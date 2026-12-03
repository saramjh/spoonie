import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

const source = readFileSync(resolve(import.meta.dirname, "page.tsx"), "utf8")

describe("public recipe ISR efficiency", () => {
  it("reuses anonymous HTML for 30 minutes without coupling it to request cookies", () => {
    expect(source).toContain("export const revalidate = 1800")
    expect(source).toContain("generateStaticParams")
    expect(source).not.toMatch(/(?:cookies|headers|connection)\s*\(/)
  })
})
