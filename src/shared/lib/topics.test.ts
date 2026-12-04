import { describe, expect, it } from "vitest"
import { isValidPublicTopicTag, normalizeTags, normalizeTopicTag, topicHref } from "./topics"

describe("topics", () => {
	it("#와 공백을 정리하고 중복 태그를 제거한다", () => {
		expect(normalizeTags([" #카레 ", "카레", " 집밥  요리 "])).toEqual(["카레", "집밥 요리"])
	})
	it("실제 한국어 태그는 유지하고 잘못된 URL의 백슬래시·제어 문자는 차단한다", () => {
		expect(isValidPublicTopicTag("유자차")).toBe(true)
		expect(isValidPublicTopicTag("여름 과일")).toBe(true)
		expect(isValidPublicTopicTag("생강레몬유자차\\")).toBe(false)
		expect(isValidPublicTopicTag("\\")).toBe(false)
		expect(isValidPublicTopicTag("foo\\}bar")).toBe(false)
		expect(isValidPublicTopicTag("a\u0000b")).toBe(false)
		expect(isValidPublicTopicTag("")).toBe(false)
	})
	it("한글 주제 URL을 안전하게 만든다", () => {
		expect(normalizeTopicTag("##여름 과일")).toBe("여름 과일")
		expect(topicHref("여름 과일")).toBe(`/topics/${encodeURIComponent("여름 과일")}`)
	})
})
