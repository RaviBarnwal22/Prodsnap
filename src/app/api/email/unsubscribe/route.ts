import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { verifyUnsubscribeToken } from "@/lib/email-unsubscribe"

export const dynamic = "force-dynamic"

// POST only. Two callers:
//  - Gmail/Yahoo one-click unsubscribe (RFC 8058): POSTs the List-Unsubscribe
//    URL with body "List-Unsubscribe=One-Click"; expects a plain 2xx.
//  - The button on /unsubscribe, which sends source=page and is redirected back.
// There is deliberately no GET: mail scanners prefetch links, and a GET that
// unsubscribed would opt people out without them ever clicking.
// Authorization is the HMAC in the link, scoped to exactly one user id.
export async function POST(request: Request) {
    const url = new URL(request.url)
    let u: FormDataEntryValue | string | null = url.searchParams.get("u")
    let t: FormDataEntryValue | string | null = url.searchParams.get("t")
    let fromPage = false

    const contentType = request.headers.get("content-type") || ""
    if (contentType.includes("form")) {
        const form = await request.formData().catch(() => null)
        if (form) {
            u = u ?? form.get("u")
            t = t ?? form.get("t")
            fromPage = form.get("source") === "page"
        }
    }

    if (!verifyUnsubscribeToken(u, t)) {
        return fromPage
            ? NextResponse.redirect(new URL("/unsubscribe?error=1", url), 303)
            : new Response("Invalid unsubscribe link", { status: 400 })
    }

    // updateMany: no error if the account has since been deleted.
    await prisma.user.updateMany({ where: { id: u }, data: { emailOptOut: true } })

    return fromPage
        ? NextResponse.redirect(new URL("/unsubscribe?done=1", url), 303)
        : new Response("Unsubscribed", { status: 200 })
}
