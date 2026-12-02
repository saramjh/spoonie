// 레시피 분량 표기.
// 무게와 부피(g, ml 등)는 정수로 반올림하고, 컵·큰술·개처럼 세는 단위는 부엌에서 쓰는 분수로 보여 준다.

const METRIC_UNITS = new Set(["g", "kg", "mg", "ml", "mL", "l", "L", "cc", "그램", "밀리리터", "리터"])

const FRACTIONS: Array<[number, string]> = [
	[1 / 4, "1/4"],
	[1 / 3, "1/3"],
	[1 / 2, "1/2"],
	[2 / 3, "2/3"],
	[3 / 4, "3/4"],
]

const FRACTION_TOLERANCE = 0.04

function trimDecimal(value: number, digits: number): string {
	return String(Number(value.toFixed(digits)))
}

export function formatAmount(amount: number, unit?: string | null): string {
	if (!Number.isFinite(amount) || amount <= 0) return ""

	if (unit && METRIC_UNITS.has(unit.trim())) {
		return amount < 10 ? trimDecimal(amount, 1) : String(Math.round(amount))
	}

	const whole = Math.floor(amount)
	const rest = amount - whole
	if (rest < FRACTION_TOLERANCE) return String(whole)
	if (1 - rest < FRACTION_TOLERANCE) return String(whole + 1)

	const fraction = FRACTIONS.find(([value]) => Math.abs(rest - value) < FRACTION_TOLERANCE)
	if (fraction) return whole > 0 ? `${whole} ${fraction[1]}` : fraction[1]

	return amount < 10 ? trimDecimal(amount, 1) : String(Math.round(amount))
}

// 계산용 원본값이나 JSON-LD의 ASCII 표기(formatAmount)는 건드리지 않는다.
// 화면은 조리 가능한 분수/소수만 보여 주고 반올림 시 "약"을 명시한다.
const DISPLAY_FRACTIONS: Array<[number, string]> = [
	[1 / 8, "⅛"], [1 / 4, "¼"], [1 / 3, "⅓"], [3 / 8, "⅜"],
	[1 / 2, "½"], [5 / 8, "⅝"], [2 / 3, "⅔"], [3 / 4, "¾"], [7 / 8, "⅞"],
]
const DISPLAY_FRACTION_TOLERANCE = 0.035
const DISPLAY_MINIMUM = 0.1

export function formatDisplayAmount(amount: number, unit?: string | null): string {
	if (!Number.isFinite(amount) || amount <= 0 || amount > Number.MAX_SAFE_INTEGER) return ""

	// 부등호나 임의의 측정치를 제시하지 않고 조리자가 이해할 수 있는 자연어로 표현한다.
	if (amount < DISPLAY_MINIMUM) return "아주 조금"

	const near = (value: number) => Math.abs(amount - value) <= Math.max(1e-9, amount * 1e-12)
	const approximate = (value: number, text: string) => near(value) ? text : `약 ${text}`

	if (unit && METRIC_UNITS.has(unit.trim())) {
		const digits = amount < 10 ? 1 : 0
		const shown = Number(amount.toFixed(digits))
		return approximate(shown, String(shown))
	}

	const whole = Math.floor(amount)
	const remainder = amount - whole
	if (near(whole)) return String(whole)
	if (near(whole + 1)) return String(whole + 1)

	const fraction = DISPLAY_FRACTIONS.reduce<[number, string] | null>((best, item) =>
		!best || Math.abs(remainder - item[0]) < Math.abs(remainder - best[0]) ? item : best, null)
	if (fraction && near(whole + fraction[0])) return `${whole || ""}${fraction[1]}`

	// 입력 자체가 0.1·1.3처럼 이미 간결한 정확한 소수라면 분수로 억지 변환하지 않는다.
	const tenths = Number(amount.toFixed(1))
	if (near(tenths)) return String(tenths)

	if (remainder < DISPLAY_FRACTION_TOLERANCE) return `약 ${whole}`
	if (1 - remainder < DISPLAY_FRACTION_TOLERANCE) return `약 ${whole + 1}`
	if (fraction && Math.abs(remainder - fraction[0]) < DISPLAY_FRACTION_TOLERANCE)
		return `약 ${whole || ""}${fraction[1]}`

	// 조리 중 긴 무한소수 대신 최대 두 자리(1 미만), 그 외 한 자리로 제한한다.
	const digits = amount < 1 ? 2 : 1
	const shown = Number(amount.toFixed(digits))
	return approximate(shown, String(shown))
}

// 화면상의 극소량은 단위를 붙이지 않는다. ("아주 조금개"/"아주 조금g" 방지)
// 실제 입력 필드·계산값·JSON-LD의 단위는 그대로 사용한다.
export function formatDisplayUnit(amount: number, unit?: string | null): string {
	return Number.isFinite(amount) && amount > 0 && amount < DISPLAY_MINIMUM ? "" : unit ?? ""
}

export function formatCookingTime(minutes: number | null | undefined): string | null {
	if (!minutes || minutes <= 0) return null
	const hours = Math.floor(minutes / 60)
	const rest = minutes % 60
	if (hours === 0) return `${rest}분`
	return rest === 0 ? `${hours}시간` : `${hours}시간 ${rest}분`
}
