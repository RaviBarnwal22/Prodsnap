import { describe, it, expect, vi, beforeEach } from "vitest"

const { prisma } = vi.hoisted(() => ({
    prisma: {
        user: { findUnique: vi.fn() },
        subscription: { findUnique: vi.fn(), upsert: vi.fn() },
    },
}))
vi.mock("@/lib/prisma", () => ({ prisma }))

import { activatePaidSubscription } from "@/lib/ai-bonus"

const DAY = 86_400_000
const upsertArg = () => prisma.subscription.upsert.mock.calls[0][0]

beforeEach(() => {
    vi.resetAllMocks()
    prisma.user.findUnique.mockResolvedValue({ id: "u1", email: "u1@x.com", name: "U" })
    prisma.subscription.findUnique.mockResolvedValue(null)
})

describe("activatePaidSubscription (₹199 monthly)", () => {
    it("starts one month for a user with no plan", async () => {
        const r = await activatePaidSubscription("u1", "u1@x.com", 199)
        const days = (upsertArg().create.endDate.getTime() - Date.now()) / DAY
        expect(days).toBeGreaterThan(27)
        expect(days).toBeLessThan(32)
        expect(upsertArg().create).toMatchObject({ status: "active", planType: "monthly", priceINR: 199 })
        expect(r?.user.id).toBe("u1")
    })

    it("adds the month after an active plan's end, so paying early loses no days", async () => {
        const existingEnd = new Date(Date.now() + 10 * DAY)
        prisma.subscription.findUnique.mockResolvedValue({ status: "active", endDate: existingEnd, startDate: new Date(Date.now() - 20 * DAY) })
        await activatePaidSubscription("u1", "u1@x.com", 199)
        expect(upsertArg().update.endDate.getTime()).toBeGreaterThan(existingEnd.getTime() + 27 * DAY)
    })

    it("restarts from today when the old plan has expired", async () => {
        prisma.subscription.findUnique.mockResolvedValue({ status: "inactive", endDate: new Date(Date.now() - 40 * DAY) })
        await activatePaidSubscription("u1", "u1@x.com", 199)
        const days = (upsertArg().update.endDate.getTime() - Date.now()) / DAY
        expect(days).toBeGreaterThan(27)
        expect(days).toBeLessThan(32)
    })

    it("resolves the account by the paying user's id, not the editable contact email", async () => {
        await activatePaidSubscription("u1", "someone-else@x.com", 199)
        expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: "u1" } })
        expect(prisma.user.findUnique).not.toHaveBeenCalledWith({ where: { email: "someone-else@x.com" } })
    })

    it("falls back to the email only for old rows saved with a guest placeholder id", async () => {
        await activatePaidSubscription("guest_1700000000000", "u1@x.com", 199)
        expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: "u1@x.com" } })
    })

    it("grants nothing when no account matches", async () => {
        prisma.user.findUnique.mockResolvedValue(null)
        const r = await activatePaidSubscription("u404", "nobody@x.com", 199)
        expect(r).toBeNull()
        expect(prisma.subscription.upsert).not.toHaveBeenCalled()
    })
})
