import { prisma } from '@/lib/prisma'
import { getClientFingerprint } from '@/lib/guest-quota'

/**
 * Sliding-window rate limits, counted in the existing `UserActivity` table
 * (the same store as the guest demo quota), so this needs no schema change
 * against the production database. Rows use the action `rl:<name>` and are
 * ignored by analytics, which only read specific actions such as `view`.
 *
 * Keyed by user id when the caller is signed in, otherwise by a salted hash of
 * the client IP (see guest-quota). This is abuse and cost control, not an
 * exact counter: two simultaneous requests can both pass at the boundary.
 */
export const RATE_LIMITS = {
    // AI endpoints: each call spends Gemini/Groq credit.
    ai_answer: { limit: 40, windowMs: 24 * 60 * 60 * 1000 },
    ai_microcase: { limit: 20, windowMs: 24 * 60 * 60 * 1000 },
    ai_chat: { limit: 60, windowMs: 60 * 60 * 1000 },
    ai_hint: { limit: 30, windowMs: 60 * 60 * 1000 },
    // One follow-up challenge per scored answer, so it matches ai_answer.
    ai_followup: { limit: 40, windowMs: 24 * 60 * 60 * 1000 },
    // Public writes and enumeration surfaces.
    contact: { limit: 5, windowMs: 60 * 60 * 1000 },
    newsletter: { limit: 5, windowMs: 60 * 60 * 1000 },
    // Owner-only "send me a test" of the weekly digest.
    digest_test: { limit: 10, windowMs: 60 * 60 * 1000 },
    user_lookup: { limit: 30, windowMs: 60 * 60 * 1000 },
    login: { limit: 20, windowMs: 15 * 60 * 1000 },
    // Each order creates a booking row and a Cashfree order.
    order: { limit: 10, windowMs: 60 * 60 * 1000 },
} as const

export type RateLimitName = keyof typeof RATE_LIMITS

export const RATE_LIMIT_MESSAGE = "You're doing that too often. Please wait a while and try again."

/**
 * Records one use of `name` and returns false if the caller is already over
 * the limit (in which case nothing is recorded). Pass the signed-in user's id
 * when there is one; otherwise the client network is used.
 */
export async function rateLimit(name: RateLimitName, userId?: string | null): Promise<boolean> {
    const { limit, windowMs } = RATE_LIMITS[name]
    const action = `rl:${name}`
    const key = userId ? { userId } : { userId: null, ipAddress: await getClientFingerprint() }

    try {
        const used = await prisma.userActivity.count({
            where: { action, ...key, createdAt: { gte: new Date(Date.now() - windowMs) } },
        })
        if (used >= limit) return false

        await prisma.userActivity.create({
            data: { action, page: `rate-limit/${name}`, ...key },
        })
        return true
    } catch (e) {
        // Fail open: a counter hiccup must not take the feature down. The
        // per-feature input bounds and quotas still apply.
        console.error(`[rateLimit] ${name} check failed:`, e)
        return true
    }
}
