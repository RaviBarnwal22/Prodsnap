import { describe, it, expect } from "vitest"
import { MICRO_CASES, overallFromSteps } from "@/lib/demo-cases"
import { getRubric, isRubricCategory } from "@/lib/ai/rubrics"

describe("homepage demo cases", () => {
    it("each names a real rubric, with one example score per step, each 0 to 5", () => {
        for (const c of MICRO_CASES) {
            expect(isRubricCategory(c.rubric)).toBe(true)
            expect(c.exampleScores).toHaveLength(getRubric(c.rubric).dimensions.length)
            for (const s of c.exampleScores) {
                expect(Number.isInteger(s)).toBe(true)
                expect(s).toBeGreaterThanOrEqual(0)
                expect(s).toBeLessThanOrEqual(5)
            }
        }
    })

    it("have unique ids, since the hero card selects the live demo's case by id", () => {
        expect(new Set(MICRO_CASES.map((c) => c.id)).size).toBe(MICRO_CASES.length)
    })
})

describe("overallFromSteps", () => {
    it("is the rounded average, as the engine computes it", () => {
        expect(overallFromSteps([4, 3, 3, 4, 3, 2])).toBe(3)
        expect(overallFromSteps([4, 4, 3, 4, 4, 3])).toBe(4)
        expect(overallFromSteps([3, 2, 2, 3, 2, 1])).toBe(2)
        expect(overallFromSteps([])).toBe(0)
    })
})
