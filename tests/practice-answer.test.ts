import { describe, it, expect } from "vitest"
import { countAnswerWords, joinSteps, splitSteps, scoreLabel, biggestGap } from "@/lib/practice-answer"
import { getRubric } from "@/lib/ai/rubrics"
import { MAX_CLARIFYING_QUESTION_CHARS, MAX_FOLLOWUP_QUESTION_CHARS } from "@/lib/constants"

const CATEGORIES = [
    "AI_PRODUCT", "CONSUMER_PRODUCT_DESIGN", "STRATEGY", "METRICS", "GROWTH_RETENTION",
    "TECH_ACUMEN", "GTM", "BEHAVIORAL", "RCA", "GUESTIMATES",
]

describe("countAnswerWords", () => {
    it("counts words and ignores stray punctuation", () => {
        expect(countAnswerWords("Goal: grow weekly rides - by 10% , fast.")).toBe(7)
        expect(countAnswerWords("   ")).toBe(0)
    })

    it("does not count the headings the guided form adds", () => {
        const text = joinSteps(["Goal & scope", "Users"], ["Grow weekly rides.", "Parents of teens."])
        expect(countAnswerWords(text)).toBe(6)
    })

    it("cannot be padded past the minimum with empty step headings", () => {
        const labels = getRubric("CONSUMER_PRODUCT_DESIGN").dimensions.map((d) => d.label)
        const onlyHeadings = labels.map((l, i) => `**${i + 1}. ${l}**`).join("\n\n")
        expect(countAnswerWords(onlyHeadings)).toBe(0)
    })
})

describe("joinSteps / splitSteps", () => {
    const labels = ["Goal & scope", "Users", "Pain points"]

    it("round-trips guided answers, including multi-line steps", () => {
        const values = ["Grow podcast listening.", "", "They don't know what to try.\nEpisodes feel long."]
        expect(splitSteps(joinSteps(labels, values), labels.length)).toEqual(values)
    })

    it("leaves out steps with nothing written", () => {
        expect(joinSteps(labels, ["A", "  ", "C"])).toBe("**1. Goal & scope**\nA\n\n**3. Pain points**\nC")
    })

    it("returns null for an answer that was not written step by step", () => {
        expect(splitSteps("I would start by segmenting users.", 3)).toBeNull()
    })

    // Anything it cannot place exactly would be lost from the boxes, so it gives
    // up and the form shows the whole text in one box instead.
    it("returns null rather than drop text it cannot place", () => {
        expect(splitSteps("**1. Goal**\nA\n\n**9. Other**\nZ", 3)).toBeNull()
        expect(splitSteps("Intro first.\n**1. Goal**\nA", 3)).toBeNull()
    })
})

describe("scoreLabel", () => {
    it("uses the plain labels", () => {
        expect([0, 1, 2, 3, 4, 5].map(scoreLabel)).toEqual(
            ["Missing", "Barely there", "Started", "Developing", "Interview-ready", "Exceptional"])
    })

    it("rounds and clamps odd input", () => {
        expect(scoreLabel(3.6)).toBe("Interview-ready")
        expect(scoreLabel(-2)).toBe("Missing")
        expect(scoreLabel(9)).toBe("Exceptional")
        expect(scoreLabel(Number.NaN)).toBe("Missing")
    })
})

describe("biggestGap", () => {
    const keys = ["discovery_and_framing", "user_segmentation", "pain_points"]

    it("picks the lowest-scoring dimension, first on ties, never overall", () => {
        expect(biggestGap({ overall: 0, discovery_and_framing: 3, user_segmentation: 1, pain_points: 1 }, keys))
            .toEqual({ key: "user_segmentation", score: 1 })
    })

    it("treats a dimension the grader left out as missing", () => {
        expect(biggestGap({ overall: 3, discovery_and_framing: 3, pain_points: 4 }, keys))
            .toEqual({ key: "user_segmentation", score: 0 })
    })

    it("returns null with no dimensions", () => {
        expect(biggestGap({ overall: 2 }, [])).toBeNull()
    })
})

describe("rubric step copy", () => {
    it.each(CATEGORIES)("%s has six steps, each with a label, hint, example and fix", (category) => {
        const rubric = getRubric(category)
        expect(rubric.dimensions).toHaveLength(6)
        expect(rubric.dimensions[0].key).toBe("discovery_and_framing")
        for (const d of rubric.dimensions) {
            expect(d.label.length).toBeGreaterThan(2)
            expect(d.hint.length).toBeGreaterThan(10)
            expect(d.example.startsWith("e.g. ")).toBe(true)
            expect(d.fix.length).toBeGreaterThan(10)
        }
        expect(new Set(rubric.dimensions.map((d) => d.label)).size).toBe(6)
    })

    it.each(CATEGORIES)("%s offers starter questions that fit the interviewer's limit", (category) => {
        const { clarifyingQuestions } = getRubric(category)
        expect(clarifyingQuestions.length).toBeGreaterThanOrEqual(2)
        for (const q of clarifyingQuestions) expect(q.length).toBeLessThanOrEqual(MAX_CLARIFYING_QUESTION_CHARS)
    })

    it.each(CATEGORIES)("%s has a fallback follow-up challenge", (category) => {
        const { fallbackChallenge } = getRubric(category)
        expect(fallbackChallenge.endsWith("?")).toBe(true)
        expect(fallbackChallenge.length).toBeLessThanOrEqual(MAX_FOLLOWUP_QUESTION_CHARS)
    })

    it("keeps AI product cases on the design rubric's keys, so grading is unchanged", () => {
        expect(getRubric("AI_PRODUCT").dimensions.map((d) => d.key))
            .toEqual(getRubric("CONSUMER_PRODUCT_DESIGN").dimensions.map((d) => d.key))
        expect(getRubric("AI_PRODUCT").dimensions.map((d) => d.guidance))
            .toEqual(getRubric("CONSUMER_PRODUCT_DESIGN").dimensions.map((d) => d.guidance))
    })
})
