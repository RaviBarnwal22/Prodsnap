import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

const { prisma, sendEmail } = vi.hoisted(() => ({
    prisma: {
        user: { findMany: vi.fn(), updateMany: vi.fn() },
        emailLog: { findMany: vi.fn() },
        practiceQuestion: { findMany: vi.fn(), findUnique: vi.fn() },
        dailyPuzzle: { findFirst: vi.fn() },
        blogPost: { findFirst: vi.fn() },
    },
    sendEmail: vi.fn(),
}))
vi.mock("@/lib/prisma", () => ({ prisma }))
vi.mock("@/lib/email", async () => {
    const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
    return { sendEmail, esc, publicUrl: (p = "") => `https://prodsnap.in${p}` }
})

import { unsubscribeToken, verifyUnsubscribeToken } from "@/lib/email-unsubscribe"
import { sendWeeklyDigest, renderDigestHtml, buildDigestContent, digestCaseOrder } from "@/lib/weekly-digest"
import { POST as unsubscribePOST } from "@/app/api/email/unsubscribe/route"
import { GET as cronGET } from "@/app/api/cron/weekly-digest/route"

const SECRET = "test-unsubscribe-secret-0123456789"

beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers({ toFake: ["setTimeout"] })
    process.env.UNSUBSCRIBE_SECRET = SECRET
    delete process.env.CRON_SECRET
    prisma.practiceQuestion.findMany.mockResolvedValue([
        { id: "q1", category: "AI_PRODUCT", difficulty: "Easy" },
    ])
    prisma.practiceQuestion.findUnique.mockResolvedValue(
        { id: "q1", title: "Design a <script> app", category: "AI_PRODUCT", description: "A case." })
    prisma.dailyPuzzle.findFirst.mockResolvedValue({ question: "Which metric?" })
    prisma.blogPost.findFirst.mockResolvedValue(null)
    prisma.emailLog.findMany.mockResolvedValue([])
    sendEmail.mockResolvedValue({ success: true })
})
afterEach(() => vi.useRealTimers())

// Runs the digest while auto-advancing the pacing timers.
async function runDigest() {
    const p = sendWeeklyDigest()
    await vi.runAllTimersAsync()
    return p
}

describe("unsubscribe token", () => {
    it("verifies only for the user it was issued to", () => {
        const t = unsubscribeToken("user-a")!
        expect(verifyUnsubscribeToken("user-a", t)).toBe(true)
        expect(verifyUnsubscribeToken("user-b", t)).toBe(false)
        expect(verifyUnsubscribeToken("user-a", t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"))).toBe(false)
    })

    it("fails closed without a secret", () => {
        delete process.env.UNSUBSCRIBE_SECRET
        expect(unsubscribeToken("user-a")).toBeNull()
        expect(verifyUnsubscribeToken("user-a", "anything")).toBe(false)
    })

    it("rejects non-string and oversized input", () => {
        expect(verifyUnsubscribeToken(undefined, undefined)).toBe(false)
        expect(verifyUnsubscribeToken("x".repeat(101), "t")).toBe(false)
    })
})

describe("POST /api/email/unsubscribe", () => {
    const post = (qs: string, body?: string) =>
        unsubscribePOST(new Request(`https://prodsnap.in/api/email/unsubscribe?${qs}`, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: body ?? "List-Unsubscribe=One-Click",
        }))

    it("opts out exactly the signed user on one-click", async () => {
        const res = await post(`u=user-a&t=${unsubscribeToken("user-a")}`)
        expect(res.status).toBe(200)
        expect(prisma.user.updateMany).toHaveBeenCalledWith({ where: { id: "user-a" }, data: { emailOptOut: true } })
    })

    it("refuses a token signed for someone else", async () => {
        const res = await post(`u=user-b&t=${unsubscribeToken("user-a")}`)
        expect(res.status).toBe(400)
        expect(prisma.user.updateMany).not.toHaveBeenCalled()
    })

    it("redirects the confirmation page back with done=1", async () => {
        const t = unsubscribeToken("user-a")!
        const res = await post("", `u=user-a&t=${encodeURIComponent(t)}&source=page`)
        expect(res.status).toBe(303)
        expect(res.headers.get("location")).toContain("/unsubscribe?done=1")
    })
})

describe("weekly digest cron", () => {
    it("rejects every call when CRON_SECRET is unset", async () => {
        const res = await cronGET(new Request("https://prodsnap.in/api/cron/weekly-digest", { headers: { authorization: "Bearer undefined" } }))
        expect(res.status).toBe(401)
        expect(prisma.user.findMany).not.toHaveBeenCalled()
    })

    it("rejects a wrong bearer token", async () => {
        process.env.CRON_SECRET = "right"
        const res = await cronGET(new Request("https://prodsnap.in/api/cron/weekly-digest", { headers: { authorization: "Bearer wrong" } }))
        expect(res.status).toBe(401)
    })
})

describe("featured case", () => {
    const cases = [
        { id: "b-hard", category: "RCA", difficulty: "Hard" },
        { id: "z-easy", category: "RCA", difficulty: "Easy" },
        { id: "a-easy", category: "RCA", difficulty: "Easy" },
        { id: "m-medium", category: "GTM", difficulty: "Medium" },
        { id: "k-odd", category: "GTM", difficulty: "Unrated" },
    ]

    it("alternates categories week to week, easiest case of each first", () => {
        expect(digestCaseOrder(cases)).toEqual(["m-medium", "a-easy", "k-odd", "z-easy", "b-hard"])
    })

    it("features a different case each week until it has shown every one", async () => {
        prisma.practiceQuestion.findMany.mockResolvedValue(cases)
        for (let week = 0; week < cases.length; week++) {
            await buildDigestContent(new Date(Date.UTC(2027, 0, 4 + week * 7)))
        }
        const featured = prisma.practiceQuestion.findUnique.mock.calls.map((c) => c[0].where.id)
        expect(new Set(featured)).toEqual(new Set(cases.map((c) => c.id)))
    })

    it("does not rely on the isFree flag", async () => {
        await buildDigestContent()
        expect(JSON.stringify(prisma.practiceQuestion.findMany.mock.calls[0][0])).not.toContain("isFree")
    })
})

describe("sendWeeklyDigest", () => {
    it("asks only for users who have not opted out", async () => {
        prisma.user.findMany.mockResolvedValue([])
        await runDigest()
        expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({ emailOptOut: false })
    })

    it("skips anyone already sent this week and de-duplicates addresses", async () => {
        prisma.emailLog.findMany.mockResolvedValue([{ recipient: "Sent@x.com" }])
        prisma.user.findMany.mockResolvedValue([
            { id: "1", email: "sent@x.com", firstName: null },
            { id: "2", email: "new@x.com", firstName: "Ana" },
            { id: "3", email: "NEW@x.com", firstName: null },
        ])
        const res = await runDigest()
        expect(sendEmail).toHaveBeenCalledTimes(1)
        expect(sendEmail.mock.calls[0][0].to).toBe("new@x.com")
        expect(res).toMatchObject({ ok: true, sent: 1 })
    })

    it("attaches a one-click List-Unsubscribe header signed for the recipient", async () => {
        prisma.user.findMany.mockResolvedValue([{ id: "2", email: "new@x.com", firstName: null }])
        await runDigest()
        const { headers } = sendEmail.mock.calls[0][0]
        expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click")
        expect(headers["List-Unsubscribe"]).toContain(`u=2&t=${encodeURIComponent(unsubscribeToken("2")!)}`)
    })

    it("sends nothing without an unsubscribe secret", async () => {
        delete process.env.UNSUBSCRIBE_SECRET
        const res = await runDigest()
        expect(res.ok).toBe(false)
        expect(sendEmail).not.toHaveBeenCalled()
    })

    it("stops after repeated failures instead of hammering Gmail", async () => {
        sendEmail.mockResolvedValue({ success: false, error: "blocked" })
        prisma.user.findMany.mockResolvedValue(
            Array.from({ length: 10 }, (_, i) => ({ id: String(i), email: `u${i}@x.com`, firstName: null })))
        const res = await runDigest()
        expect(sendEmail).toHaveBeenCalledTimes(3)
        expect(res).toMatchObject({ ok: true, failed: 3 })
    })

    it("escapes case text in the email body", () => {
        const html = renderDigestHtml(
            { weekLabel: "1 Jan", featuredCase: { id: "q1", title: "<img src=x>", category: "AI", teaser: "t" }, puzzle: null, article: null },
            "<b>", "https://prodsnap.in/unsubscribe")
        expect(html).not.toContain("<img src=x>")
        expect(html).not.toContain("Hi <b>")
    })
})

describe("digest: what's new and mentorship", () => {
    const base = { weekLabel: "4 Jan", featuredCase: null, puzzle: null, article: null }

    it("shows only updates from the last seven days, newest first, so each goes out once", async () => {
        const { recentUpdates } = await import("@/lib/digest-updates")
        const list = [
            { date: "2027-01-01", title: "old-ish", body: "b", href: "/" },
            { date: "2026-12-01", title: "too old", body: "b", href: "/" },
            { date: "2027-01-03", title: "newest", body: "b", href: "/" },
            { date: "2027-02-01", title: "future", body: "b", href: "/" },
        ]
        const got = recentUpdates(new Date("2027-01-04T03:30:00Z"), list).map((u) => u.title)
        expect(got).toEqual(["newest", "old-ish"])
    })

    it("lists every mentorship package at the price checkout charges", async () => {
        const { MENTORSHIP_SERVICES, formatPriceINR } = await import("@/lib/constants")
        const html = renderDigestHtml(base, "A", "https://prodsnap.in/unsubscribe")
        for (const [name, p] of Object.entries(MENTORSHIP_SERVICES)) {
            expect(html).toContain((await import("@/lib/email")).esc(name))
            expect(html).toContain(formatPriceINR(p.priceINR))
        }
        expect(html).toContain("https://prodsnap.in/mentorship")
    })

    it("renders and escapes the updates section only when there are updates", () => {
        expect(renderDigestHtml(base, "A", "u")).not.toContain("What&#39;s new on Prodsnap")
        const html = renderDigestHtml({ ...base, updates: [{ date: "2027-01-02", title: "<script>x</script>", body: "b", href: "/practice" }] }, "A", "u")
        expect(html).not.toContain("<script>x</script>")
        expect(html).toContain("https://prodsnap.in/practice")
    })
})
