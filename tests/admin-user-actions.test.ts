import { describe, it, expect, vi, beforeEach } from "vitest"

const { getUser, isOwner, prisma } = vi.hoisted(() => ({
    getUser: vi.fn(),
    isOwner: vi.fn(),
    prisma: { practiceSubmission: { findMany: vi.fn() } },
}))
vi.mock("@/lib/auth", () => ({ getUser, isOwner }))
vi.mock("@/lib/prisma", () => ({ prisma }))

import { getUserSubmissionsForAdmin } from "@/app/admin/user-actions"

beforeEach(() => {
    vi.resetAllMocks()
    getUser.mockResolvedValue({ id: "owner", email: "owner@example.com" })
    isOwner.mockReturnValue(true)
    prisma.practiceSubmission.findMany.mockResolvedValue([{ id: "s1" }])
})

describe("getUserSubmissionsForAdmin", () => {
    it("refuses anyone who is not the owner, before touching the database", async () => {
        isOwner.mockReturnValue(false)
        expect(await getUserSubmissionsForAdmin("u1")).toEqual({ ok: false, error: "Unauthorized" })
        expect(prisma.practiceSubmission.findMany).not.toHaveBeenCalled()
    })

    it("refuses a signed-out caller", async () => {
        getUser.mockResolvedValue(null)
        isOwner.mockReturnValue(false)
        expect((await getUserSubmissionsForAdmin("u1")).ok).toBe(false)
        expect(prisma.practiceSubmission.findMany).not.toHaveBeenCalled()
    })

    it("rejects a missing or oversized user id", async () => {
        expect((await getUserSubmissionsForAdmin("")).ok).toBe(false)
        expect((await getUserSubmissionsForAdmin("x".repeat(65))).ok).toBe(false)
        expect((await getUserSubmissionsForAdmin(42 as unknown as string)).ok).toBe(false)
        expect(prisma.practiceSubmission.findMany).not.toHaveBeenCalled()
    })

    it("returns only that user's answers, newest first and capped", async () => {
        const res = await getUserSubmissionsForAdmin("u1")
        expect(res).toEqual({ ok: true, submissions: [{ id: "s1" }] })
        const args = prisma.practiceSubmission.findMany.mock.calls[0][0]
        expect(args.where).toEqual({ userId: "u1" })
        expect(args.orderBy).toEqual({ createdAt: "desc" })
        expect(args.take).toBe(100)
    })
})
