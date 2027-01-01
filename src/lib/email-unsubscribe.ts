import { createHmac, timingSafeEqual } from "node:crypto"

// Unsubscribe links carry the user id and an HMAC of it. Without the signature
// anyone holding a user id (ids leak through emailed links) could opt that
// person out. Links never expire: an unsubscribe link in an old email must
// keep working. Rotating UNSUBSCRIBE_SECRET invalidates every link already sent.

function secret(): string | null {
    const s = process.env.UNSUBSCRIBE_SECRET?.trim()
    return s && s.length >= 16 ? s : null
}

export function unsubscribeToken(userId: string): string | null {
    const s = secret()
    if (!s) return null
    return createHmac("sha256", s).update(`unsubscribe:${userId}`).digest("base64url")
}

export function verifyUnsubscribeToken(userId: unknown, token: unknown): userId is string {
    if (typeof userId !== "string" || typeof token !== "string") return false
    if (!userId || userId.length > 100 || token.length > 100) return false
    const expected = unsubscribeToken(userId)
    if (!expected) return false
    const a = Buffer.from(expected)
    const b = Buffer.from(token)
    return a.length === b.length && timingSafeEqual(a, b)
}
