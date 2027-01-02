'use server'

import { prisma } from "@/lib/prisma"
import { getUser, isOwner } from "@/lib/auth"

// The admin user list used to load every answer by every user on each page
// load (hundreds of KB, growing with usage). It now loads one user's answers
// when that user is opened. Public endpoint like every 'use server' export:
// authorizes itself, owner only, the same gate as the admin page.
const MAX_SUBMISSIONS = 100

export type AdminUserSubmission = {
    id: string
    createdAt: Date
    answerText: string
    aiScore: string | null
    timeSpent: number | null
    isGoldStandard: boolean
    question: { title: string }
    reviews: Array<{ score: number; aiAccuracy: number | null; content: string }>
}

export async function getUserSubmissionsForAdmin(
    userId: string
): Promise<{ ok: true; submissions: AdminUserSubmission[] } | { ok: false; error: string }> {
    const user = await getUser()
    if (!isOwner(user)) return { ok: false, error: "Unauthorized" }
    if (typeof userId !== "string" || !userId || userId.length > 64) return { ok: false, error: "Bad request" }

    const submissions = await prisma.practiceSubmission.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: MAX_SUBMISSIONS,
        select: {
            id: true,
            createdAt: true,
            answerText: true,
            aiScore: true,
            timeSpent: true,
            isGoldStandard: true,
            question: { select: { title: true } },
            reviews: {
                where: { type: "EXPERT" },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { score: true, aiAccuracy: true, content: true },
            },
        },
    })
    return { ok: true, submissions }
}
