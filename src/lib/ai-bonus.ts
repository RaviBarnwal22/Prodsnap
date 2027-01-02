import { prisma } from "@/lib/prisma"
import { getMentorshipAiBonusMonths } from "@/lib/constants"

// Bundled perk: every paid mentorship package includes Prodsnap AI access.
// The number of months comes from the server-side catalog, never the client.
export async function grantAiAccessBonus(userId: string | null, email: string, serviceType: string) {
    const months = getMentorshipAiBonusMonths(serviceType)
    if (months <= 0) return

    // Prefer the account that made the booking: the contact email on the form is
    // editable, so it may not be the address the user signed in with.
    const user = userId
        ? await prisma.user.findUnique({ where: { id: userId } })
        : await prisma.user.findUnique({ where: { email } })

    if (!user) {
        console.warn(`[AI Bonus] No Prodsnap account for booking (${email}); ${months} month(s) not granted`)
        return
    }

    const existing = await prisma.subscription.findUnique({ where: { userId: user.id } })
    const now = new Date()
    // Extend from whichever is later, so an already-active plan is never shortened
    const base = existing?.endDate && existing.endDate > now ? existing.endDate : now
    const endDate = new Date(base)
    endDate.setMonth(endDate.getMonth() + months)

    await prisma.subscription.upsert({
        where: { userId: user.id },
        update: { status: 'active', endDate },
        create: {
            userId: user.id,
            status: 'active',
            planType: 'mentorship_bonus',
            priceINR: 0,
            startDate: now,
            endDate
        }
    })
}

/**
 * Applies a paid ₹199 month to the buyer's account.
 * - The account is the one that paid (the order row's user id). The contact
 *   email on the payment form is editable, so it is used only for old rows
 *   saved with a `guest_` placeholder id.
 * - The month is added after an active plan's end date, so paying early never
 *   shortens what the user already has. It used to reset the end date to one
 *   month from the payment, silently eating the days left.
 * Returns the account and new end date, or null when no account matches.
 */
export async function activatePaidSubscription(userId: string | null, email: string, amountINR: number) {
    const byId = userId && !userId.startsWith('guest_')
    const user = byId
        ? await prisma.user.findUnique({ where: { id: userId } })
        : await prisma.user.findUnique({ where: { email } })
    if (!user) {
        console.warn(`[Subscription] No Prodsnap account for paid order (${email}); month not granted`)
        return null
    }

    const existing = await prisma.subscription.findUnique({ where: { userId: user.id } })
    const now = new Date()
    const stillActive = !!existing?.endDate && existing.endDate > now
    const base = stillActive ? existing!.endDate! : now
    const endDate = new Date(base)
    endDate.setMonth(endDate.getMonth() + 1)

    await prisma.subscription.upsert({
        where: { userId: user.id },
        update: {
            status: 'active',
            endDate,
            priceINR: amountINR,
            // A lapsed plan starts again today; an active one keeps its start.
            ...(stillActive ? {} : { startDate: now }),
        },
        create: {
            userId: user.id,
            status: 'active',
            planType: 'monthly',
            priceINR: amountINR,
            startDate: now,
            endDate,
        },
    })
    return { user, endDate }
}
