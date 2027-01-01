'use server'

import { getUser, isOwner } from "@/lib/auth"
import { sendDigestTest } from "@/lib/weekly-digest"
import { rateLimit } from "@/lib/rate-limit"

// Public endpoint like every 'use server' export: authorizes itself. Sends one
// copy of this week's digest to the owner's own address, never to anyone else.
export async function sendWeeklyDigestTest(): Promise<{ success: boolean; message: string }> {
    const user = await getUser()
    if (!isOwner(user)) return { success: false, message: "Unauthorized" }
    if (!(await rateLimit("digest_test", user.id))) {
        return { success: false, message: "Too many test sends. Try again later." }
    }

    const res = await sendDigestTest({ id: user.id, email: user.email, firstName: user.firstName ?? null })
    return res.success
        ? { success: true, message: `Test sent to ${user.email}` }
        : { success: false, message: typeof res.error === "string" ? res.error : "Send failed. Check the SMTP settings." }
}
