import { describe, it, expect } from "vitest"
import { cleanChallenge } from "@/lib/ai/follow-up"
import { MAX_FOLLOWUP_QUESTION_CHARS } from "@/lib/constants"

describe("cleanChallenge", () => {
    it("strips labels, quotes, markdown and reasoning blocks models add", () => {
        expect(cleanChallenge('<think>the weakest part is scope</think>**Interviewer:** "Engineering needs six months. What ships in six weeks?"'))
            .toBe("Engineering needs six months. What ships in six weeks?")
    })

    it("rejects output that is not a usable question", () => {
        expect(cleanChallenge("")).toBeNull()
        expect(cleanChallenge("Great answer, well done.")).toBeNull()
        expect(cleanChallenge("Why?")).toBeNull()
    })

    it("cuts an overlong reply at a question mark, never mid-word", () => {
        const long = `${"Consider this. ".repeat(20)}What do you cut first? ${"More text here. ".repeat(40)}`
        const out = cleanChallenge(long)!
        expect(out.length).toBeLessThanOrEqual(MAX_FOLLOWUP_QUESTION_CHARS)
        expect(out.endsWith("What do you cut first?")).toBe(true)
        expect(cleanChallenge("x".repeat(MAX_FOLLOWUP_QUESTION_CHARS + 50) + "?")).toBeNull()
    })
})
