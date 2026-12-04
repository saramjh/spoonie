export function normalizeTopicTag(value: string): string {
	return value.trim().replace(/^#+/, "").replace(/\s+/g, " ")
}

// URL 파라미터는 DB 태그와 별개인 외부 입력이다. 백슬래시·제어 문자는
// PostgREST 배열 필터를 깨므로 조회 전에 거절한다.
export function isValidPublicTopicTag(tag: string): boolean {
	return tag.length > 0 && !/[\\\u0000-\u001f\u007f]/.test(tag)
}

export function normalizeTags(values: readonly string[] | null | undefined): string[] {
	const seen = new Set<string>()
	const result: string[] = []
	for (const value of values ?? []) {
		const normalized = normalizeTopicTag(value)
		if (!normalized) continue
		const key = normalized.toLocaleLowerCase("ko-KR")
		if (seen.has(key)) continue
		seen.add(key)
		result.push(normalized)
	}
	return result
}

export function topicHref(tag: string): string {
	return `/topics/${encodeURIComponent(normalizeTopicTag(tag))}`
}
