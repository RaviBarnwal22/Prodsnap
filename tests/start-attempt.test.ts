import { describe, it, expect, vi, beforeEach } from "vitest"

const { getUser, prisma, canAttemptCategory, logEvent } = vi.hoisted(() => ({
    getUser: vi.fn(),
    prisma: {
        practiceQuestion: { findUnique: vi.fn() },
        practiceSubmission: { count: vi.fn() },
    },
    canAttemptCategory: vi.fn(),
    logEvent: vi.fn(),
}))
vi.mock("@/lib/auth", () => ({ getUser }))
vi.mock("@/lib/prisma", () => ({ prisma }))
vi.mock("@/lib/subscription", () => ({ canAttemptCategory }))
vi.mock("@/lib/analytics", () => ({ logEvent }))

import { NextRequest } from "next/server"
import { POST } from "@/app/api/start-attempt/route"

const start = (body: unknown) =>
    POST(new NextRequest("https://prodsnap.in/api/start-attempt", { method: "POST", body: JSON.stringify(body) }))

beforeEach(() => {
    vi.resetAllMocks()
    getUser.mockResolvedValue({ id: "u1" })
    prisma.practiceQuestion.findUnique.mockResolvedValue({ id: "q1", category: "RCA" })
    prisma.practiceSubmission.count.mockResolvedValue(0)
    canAttemptCategory.mockResolvedValue({ canAttempt: true, attemptsUsed: 1, attemptsRemaining: 4, isPremium: false })
})

describe("POST /api/start-attempt", () => {
    it("requires a session", async () => {
        getUser.mockResolvedValue(null)
        expect((await start({ questionId: "q1" })).status).toBe(401)
    })

    it("lets a free user within the limit start a new case", async () => {
        const res = await start({ questionId: "q1" })
        expect(res.status).toBe(200)
        expect(logEvent).toHaveBeenCalledWith("practice_started", "/practice", "u1", "RCA")
    })

    it("stops a new case at the free limit, so the upgrade prompt shows before any writing", async () => {
        canAttemptCategory.mockResolvedValue({ canAttempt: false, attemptsUsed: 5, attemptsRemaining: 0, isPremium: false })
        const res = await start({ questionId: "q1" })
        expect(res.status).toBe(403)
        expect((await res.json()).error).toBe("Attempt limit reached")
    })

    it("still lets that user reopen a case they have answered, to revise it", async () => {
        canAttemptCategory.mockResolvedValue({ canAttempt: false, attemptsUsed: 5, attemptsRemaining: 0, isPremium: false })
        prisma.practiceSubmission.count.mockResolvedValue(1)
        expect((await start({ questionId: "q1" })).status).toBe(200)
    })

    it("takes the category from the stored case, not from the request", async () => {
        await start({ questionId: "q1", category: "BEHAVIORAL" })
        expect(logEvent).toHaveBeenCalledWith("practice_started", "/practice", "u1", "RCA")
    })

    it("still accepts a category alone, from a page loaded before questionId was sent", async () => {
        const res = await start({ category: "RCA" })
        expect(res.status).toBe(200)
        expect(canAttemptCategory).toHaveBeenCalledWith("RCA")
    })

    it("rejects a request with no case", async () => {
        expect((await start({})).status).toBe(400)
        prisma.practiceQuestion.findUnique.mockResolvedValue(null)
        expect((await start({ questionId: "missing" })).status).toBe(404)
    })
})
