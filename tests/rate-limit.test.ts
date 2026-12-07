import { describe, it, expect, vi, beforeEach } from "vitest"

const { prisma, getClientFingerprint } = vi.hoisted(() => ({
    prisma: { userActivity: { count: vi.fn(), create: vi.fn() } },
    getClientFingerprint: vi.fn(),
}))
vi.mock("@/lib/prisma", () => ({ prisma }))
vi.mock("@/lib/guest-quota", () => ({ getClientFingerprint }))

const { rateLimit, RATE_LIMITS } = await import("@/lib/rate-limit")

beforeEach(() => {
    vi.resetAllMocks()
    getClientFingerprint.mockResolvedValue("fp-hash")
    prisma.userActivity.create.mockResolvedValue({})
})

describe("rateLimit", () => {
    it("allows and records a use while under the limit", async () => {
        prisma.userActivity.count.mockResolvedValue(RATE_LIMITS.order.limit - 1)
        expect(await rateLimit("order", "u1")).toBe(true)
        expect(prisma.userActivity.create).toHaveBeenCalledWith({
            data: { action: "rl:order", page: "rate-limit/order", userId: "u1" },
        })
    })

    it("refuses at the limit and records nothing", async () => {
        prisma.userActivity.count.mockResolvedValue(RATE_LIMITS.order.limit)
        expect(await rateLimit("order", "u1")).toBe(false)
        expect(prisma.userActivity.create).not.toHaveBeenCalled()
    })

    it("keys signed-in callers by user id, counting only this action inside the window", async () => {
        prisma.userActivity.count.mockResolvedValue(0)
        const before = Date.now()
        await rateLimit("ai_hint", "u1")
        const where = prisma.userActivity.count.mock.calls[0][0].where
        expect(where.action).toBe("rl:ai_hint")
        expect(where.userId).toBe("u1")
        expect(where.ipAddress).toBeUndefined()
        expect(before - where.createdAt.gte.getTime()).toBeGreaterThanOrEqual(RATE_LIMITS.ai_hint.windowMs - 1000)
        expect(getClientFingerprint).not.toHaveBeenCalled()
    })

    it("keys anonymous callers by hashed network, never mixing with user rows", async () => {
        prisma.userActivity.count.mockResolvedValue(0)
        await rateLimit("contact")
        const where = prisma.userActivity.count.mock.calls[0][0].where
        expect(where).toMatchObject({ action: "rl:contact", userId: null, ipAddress: "fp-hash" })
    })

    it("fails open when the counter cannot be read", async () => {
        prisma.userActivity.count.mockRejectedValue(new Error("db down"))
        vi.spyOn(console, "error").mockImplementation(() => {})
        expect(await rateLimit("login")).toBe(true)
    })
})
