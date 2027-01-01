import { NextResponse } from "next/server"
import { sendWeeklyDigest } from "@/lib/weekly-digest"

export const dynamic = "force-dynamic"
// Sending is paced for Gmail; give the run the full allowance.
export const maxDuration = 300

// Scheduled in vercel.json (Mondays 03:30 UTC = 09:00 IST). Vercel Cron sends
// "Authorization: Bearer <CRON_SECRET>" itself once CRON_SECRET is set in the
// project. Without it this fails closed, like /api/cron/viral-post.
export async function GET(request: Request) {
    const cronSecret = process.env.CRON_SECRET
    const isAuthorized = !!cronSecret && request.headers.get("authorization") === `Bearer ${cronSecret}`
    if (!isAuthorized) {
        return new Response("Unauthorized", { status: 401 })
    }

    try {
        const result = await sendWeeklyDigest()
        console.log("[Cron] Weekly digest:", result)
        return NextResponse.json(result, { status: result.ok ? 200 : 500 })
    } catch (error) {
        console.error("[Cron] Weekly digest failed:", error)
        return NextResponse.json({ ok: false, error: "Digest run failed" }, { status: 500 })
    }
}
