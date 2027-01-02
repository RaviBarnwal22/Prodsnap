import { prisma } from "@/lib/prisma"
import { sendEmail, esc, publicUrl } from "@/lib/email"
import { unsubscribeToken } from "@/lib/email-unsubscribe"
import { MENTORSHIP_SERVICES, formatPriceINR } from "@/lib/constants"
import { recentUpdates, type DigestUpdate } from "@/lib/digest-updates"

// The weekly digest: what's new on the site (last seven days), one featured case,
// today's puzzle, the latest article and a mentorship card, sent to every user
// who has not opted out.
//
// Sent through Gmail SMTP as info.prodsnap@gmail.com (see CLAUDE.md > Email).
// A normal Gmail account allows roughly 500 recipients a day, shared with the
// transactional mail, so a run is capped well below that and paced.
// Unguarded: callers (the cron route, the owner's test action) authorize.

const WEEK = 7 * 86_400_000
export const DIGEST_TYPE = "weekly_digest"
const MAX_PER_RUN = 300
const PAUSE_MS = 500
// Vercel stops the function at maxDuration (300 s); stop sending before then.
// Anyone not reached is picked up by a re-run, since sent recipients are skipped.
const TIME_BUDGET_MS = 240_000
const STOP_AFTER_CONSECUTIVE_FAILURES = 3

type DigestContent = {
    weekLabel: string
    featuredCase: { id: string; title: string; category: string; teaser: string } | null
    puzzle: { question: string } | null
    article: { slug: string; title: string; excerpt: string } | null
    /** Optional so a content object without it (older callers, tests) still renders. */
    updates?: DigestUpdate[]
}

const teaser = (text: string, max = 260) => {
    const clean = text.replace(/\s+/g, " ").trim()
    return clean.length > max ? `${clean.slice(0, max).replace(/\s+\S*$/, "")}…` : clean
}

const DIFFICULTY_ORDER: Record<string, number> = { easy: 1, Easy: 1, medium: 2, Medium: 2, hard: 3, Hard: 3 }

type CaseRef = { id: string; category: string; difficulty: string }

/**
 * The order the digest features cases in, one per week: categories take turns,
 * and within each the easiest case comes first (difficulty, then id, the same
 * sort as the practice pages). Every case is open to read, so any of them can
 * be featured; this just keeps consecutive weeks varied and starts gently.
 */
export function digestCaseOrder(cases: CaseRef[]): string[] {
    const byCategory = new Map<string, CaseRef[]>()
    for (const c of cases) byCategory.set(c.category, [...(byCategory.get(c.category) ?? []), c])
    const queues = [...byCategory.keys()].sort().map((k) =>
        byCategory.get(k)!.sort((a, b) =>
            (DIFFICULTY_ORDER[a.difficulty] || 999) - (DIFFICULTY_ORDER[b.difficulty] || 999) || a.id.localeCompare(b.id)))
    const order: string[] = []
    for (let round = 0; order.length < cases.length; round++) {
        for (const q of queues) if (q[round]) order.push(q[round].id)
    }
    return order
}

export async function buildDigestContent(now = new Date()): Promise<DigestContent> {
    const allCases = await prisma.practiceQuestion.findMany({
        select: { id: true, category: true, difficulty: true },
        take: 2_000,
    })
    const order = digestCaseOrder(allCases)
    const weekIndex = Math.floor(now.getTime() / WEEK)
    const picked = order.length
        ? await prisma.practiceQuestion.findUnique({
              where: { id: order[weekIndex % order.length] },
              select: { id: true, title: true, category: true, description: true },
          })
        : null

    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    // Question only: the answer and explanation never leave the server before an attempt.
    const puzzle = await prisma.dailyPuzzle.findFirst({
        where: { publishDate: { gte: dayStart, lt: new Date(dayStart.getTime() + 86_400_000) } },
        select: { question: true },
    })

    const article = await prisma.blogPost.findFirst({
        where: { status: "PUBLISHED", publishedAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
        orderBy: { publishedAt: "desc" },
        select: { slug: true, title: true, excerpt: true },
    })

    return {
        weekLabel: now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }),
        featuredCase: picked
            ? { id: picked.id, title: picked.title, category: picked.category.replaceAll("_", " "), teaser: teaser(picked.description) }
            : null,
        puzzle,
        article: article ? { ...article, excerpt: teaser(article.excerpt, 200) } : null,
        updates: recentUpdates(now),
    }
}

export function digestSubject(c: DigestContent): string {
    if (c.updates?.length) return "What's new on Prodsnap, and this week's PM case"
    return c.featuredCase ? `This week's PM case: ${c.featuredCase.title}`.slice(0, 150) : "Your weekly PM practice from Prodsnap"
}

// Inline styles and a table shell only: email clients strip <style> blocks and
// most layout CSS. Every dynamic value goes through esc().
export function renderDigestHtml(c: DigestContent, firstName: string | null, unsubscribeUrl: string): string {
    const button = (href: string, label: string, bg = "#7c3aed") =>
        `<a href="${esc(href)}" style="display:inline-block;background:${bg};color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:10px;">${esc(label)}</a>`
    const section = (inner: string, accent = "#7c3aed") =>
        `<div style="background:#ffffff;border:1px solid #ede9fe;border-top:4px solid ${accent};border-radius:14px;padding:22px;margin:0 0 18px 0;">${inner}</div>`
    const label = (text: string, color = "#7c3aed") =>
        `<p style="margin:0 0 10px 0;font-size:11px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:${color};">${esc(text)}</p>`

    const parts: string[] = []

    if (c.updates?.length) {
        const items = c.updates.map((u) => `
            <tr>
                <td style="vertical-align:top;padding:0 12px 14px 0;width:22px;">
                    <div style="width:22px;height:22px;border-radius:11px;background:#ede9fe;color:#7c3aed;font-weight:800;font-size:13px;line-height:22px;text-align:center;">&#10003;</div>
                </td>
                <td style="vertical-align:top;padding:0 0 14px 0;">
                    <a href="${esc(publicUrl(u.href))}" style="color:#111827;font-weight:700;font-size:15px;text-decoration:none;">${esc(u.title)}</a>
                    <p style="margin:4px 0 0 0;color:#4b5563;font-size:14px;line-height:1.55;">${esc(u.body)}</p>
                </td>
            </tr>`).join("")
        parts.push(section(`
            ${label("What's new on Prodsnap")}
            <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;">${items}</table>
            ${button(publicUrl("/practice"), "Try the new case experience")}`))
    }

    if (c.featuredCase) {
        parts.push(section(`
            ${label(`Case of the week · ${c.featuredCase.category}`)}
            <h2 style="margin:0 0 10px 0;font-size:20px;line-height:1.35;color:#111827;">${esc(c.featuredCase.title)}</h2>
            <p style="margin:0 0 18px 0;color:#4b5563;line-height:1.6;">${esc(c.featuredCase.teaser)}</p>
            ${button(publicUrl(`/practice/${encodeURIComponent(c.featuredCase.id)}`), "Answer it and get your AI score")}`))
    }

    if (c.puzzle) {
        parts.push(section(`
            ${label("Today's 60-second puzzle", "#0891b2")}
            <p style="margin:0 0 18px 0;color:#111827;font-size:16px;line-height:1.5;font-weight:600;">${esc(c.puzzle.question)}</p>
            ${button(publicUrl("/prodsense"), "Make your call", "#0891b2")}`, "#0891b2"))
    }

    if (c.article) {
        parts.push(section(`
            ${label("New on the blog", "#059669")}
            <h3 style="margin:0 0 8px 0;font-size:17px;"><a href="${esc(publicUrl(`/blog/${encodeURIComponent(c.article.slug)}`))}" style="color:#111827;text-decoration:none;">${esc(c.article.title)}</a></h3>
            ${c.article.excerpt ? `<p style="margin:0;color:#4b5563;line-height:1.6;">${esc(c.article.excerpt)}</p>` : ""}`, "#059669"))
    }

    // Prices come from the same constants checkout charges.
    const packages = Object.entries(MENTORSHIP_SERVICES).sort(([, x], [, y]) => x.priceINR - y.priceINR)
    const packageRows = packages.map(([name, p]) => `
        <tr>
            <td style="padding:8px 0;border-bottom:1px solid #312e81;color:#e0e7ff;font-size:14px;">${esc(name)}<br><span style="color:#a5b4fc;font-size:12px;">${esc(p.duration)}</span></td>
            <td style="padding:8px 0;border-bottom:1px solid #312e81;color:#ffffff;font-size:15px;font-weight:800;text-align:right;white-space:nowrap;">${esc(formatPriceINR(p.priceINR))}</td>
        </tr>`).join("")
    parts.push(`
        <div style="background:#1e1b4b;border-radius:14px;padding:24px;margin:0 0 18px 0;">
            ${label("1:1 mentorship", "#c4b5fd")}
            <h2 style="margin:0 0 8px 0;font-size:20px;line-height:1.35;color:#ffffff;">Interview coming up? Practise it with a PM.</h2>
            <p style="margin:0 0 14px 0;color:#c7d2fe;line-height:1.6;font-size:14px;">Mock interviews, resume reviews and career plans with a practising product manager who has guided 100+ PM candidates. Every package includes a month of Prodsnap Premium.</p>
            <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:0 0 18px 0;">${packageRows}</table>
            ${button(publicUrl("/mentorship"), "Book a session", "#8b5cf6")}
        </div>`)

    const intro = c.updates?.length
        ? "A lot changed on Prodsnap this week. Here is what's new, plus one case, one quick puzzle and a way to get an expert's eyes on your prep."
        : "Here is one case, one quick puzzle and a way to get an expert's eyes on your prep this week."

    return `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f5f3ff;font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif;">
<div style="max-width:600px;margin:0 auto;padding:24px 16px;">
    <div style="background:#7c3aed;border-radius:14px;padding:22px 24px;margin:0 0 18px 0;">
        <p style="margin:0;font-size:24px;font-weight:800;color:#ffffff;">Prod<span style="color:#ddd6fe;">snap</span> weekly</p>
        <p style="margin:4px 0 0 0;color:#ede9fe;font-size:13px;">${esc(c.weekLabel)} · PM interview practice with an AI interviewer</p>
    </div>
    <p style="margin:0 0 6px 0;color:#111827;font-size:17px;font-weight:700;">Hi ${esc(firstName || "there")},</p>
    <p style="margin:0 0 20px 0;color:#374151;line-height:1.6;">${esc(intro)}</p>
    ${parts.join("\n")}
    <p style="margin:24px 0 0 0;color:#9ca3af;font-size:12px;line-height:1.6;text-align:center;">
        You are receiving this because you have a Prodsnap account.
        <a href="${esc(unsubscribeUrl)}" style="color:#6b7280;">Unsubscribe from the weekly email</a>.
        Account emails such as payment receipts are not affected.
    </p>
</div>
</body></html>`
}

type Recipient = { id: string; email: string; firstName: string | null }

async function sendOne(c: DigestContent, r: Recipient, subject: string) {
    const token = unsubscribeToken(r.id)
    if (!token) return { success: false as const, error: "UNSUBSCRIBE_SECRET is not set" }
    const query = `u=${encodeURIComponent(r.id)}&t=${encodeURIComponent(token)}`
    const pageUrl = publicUrl(`/unsubscribe?${query}`)
    const oneClickUrl = publicUrl(`/api/email/unsubscribe?${query}`)
    return sendEmail({
        to: r.email,
        subject,
        html: renderDigestHtml(c, r.firstName, pageUrl),
        type: DIGEST_TYPE,
        // RFC 8058 one-click unsubscribe: Gmail shows an "Unsubscribe" button
        // next to the sender and POSTs to this URL.
        headers: {
            "List-Unsubscribe": `<${oneClickUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
    })
}

// One address only: the owner's "send me a test" in admin.
export async function sendDigestTest(user: Recipient) {
    const c = await buildDigestContent()
    return sendOne(c, user, `[Test] ${digestSubject(c)}`)
}

export async function sendWeeklyDigest(now = new Date()) {
    if (!unsubscribeToken("probe")) {
        return { ok: false as const, error: "UNSUBSCRIBE_SECRET is not set; refusing to send mail without a working unsubscribe link" }
    }
    const c = await buildDigestContent(now)
    if (!c.featuredCase && !c.puzzle && !c.article) {
        return { ok: false as const, error: "Nothing to send this week" }
    }

    // Skip anyone already sent a digest in the last 6 days, so a retried or
    // duplicated cron run never mails the same person twice in a week.
    const recent = await prisma.emailLog.findMany({
        where: { type: DIGEST_TYPE, status: "success", createdAt: { gte: new Date(now.getTime() - 6 * 86_400_000) } },
        select: { recipient: true },
        take: 5_000,
    })
    const alreadySent = new Set(recent.map((r) => r.recipient.toLowerCase()))

    const users = await prisma.user.findMany({
        where: { emailOptOut: false },
        select: { id: true, email: true, firstName: true },
        orderBy: { createdAt: "asc" },
        take: 5_000,
    })
    const seen = new Set<string>()
    const recipients = users.filter((u) => {
        const key = u.email.toLowerCase()
        if (alreadySent.has(key) || seen.has(key) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email)) return false
        seen.add(key)
        return true
    })

    const subject = digestSubject(c)
    const startedAt = Date.now()
    let sent = 0, failed = 0, consecutiveFailures = 0
    for (const r of recipients.slice(0, MAX_PER_RUN)) {
        if (Date.now() - startedAt > TIME_BUDGET_MS) break
        const res = await sendOne(c, r, subject)
        if (res.success) { sent++; consecutiveFailures = 0 }
        else {
            failed++
            // Repeated failures usually mean Gmail has paused the account's
            // sending; hammering it makes that worse.
            if (++consecutiveFailures >= STOP_AFTER_CONSECUTIVE_FAILURES) break
        }
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
    }

    return {
        ok: true as const,
        sent,
        failed,
        skippedAlreadySent: alreadySent.size,
        remaining: Math.max(0, recipients.length - sent - failed),
    }
}
