import { NextRequest, NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canAttemptCategory } from '@/lib/subscription'
import { getSubmissionAllowance } from '@/lib/practice-allowance'
import { logEvent } from '@/lib/analytics'

// Advisory pre-flight for "Start Simulation": it lets the page show the upgrade
// prompt BEFORE someone writes an answer it would refuse to score. It is not the
// gate. submitAnswer checks the same allowance itself before spending anything.
export async function POST(request: NextRequest) {
    try {
        const user = await getUser()

        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const body = await request.json().catch(() => null)
        const questionId = typeof body?.questionId === 'string' ? body.questionId.slice(0, 100) : ''

        if (!questionId) {
            // A page loaded before questionId was sent only knows the category:
            // answer the old question (is there a free case left?) for it.
            const category = typeof body?.category === 'string' ? body.category.slice(0, 50) : ''
            if (!category) {
                return NextResponse.json({ error: 'questionId is required' }, { status: 400 })
            }
            const quota = await canAttemptCategory(category)
            if (!quota.canAttempt) {
                return NextResponse.json({ error: 'Attempt limit reached' }, { status: 403 })
            }
            await logEvent('practice_started', '/practice', user.id, category)
            return NextResponse.json({ success: true, isPremium: quota.isPremium })
        }

        const question = await prisma.practiceQuestion.findUnique({
            where: { id: questionId },
            select: { id: true, category: true },
        })
        if (!question) {
            return NextResponse.json({ error: 'Case not found' }, { status: 404 })
        }

        const allowance = await getSubmissionAllowance(user.id, question.id, question.category)
        if (!allowance.allowed) {
            return NextResponse.json({
                error: allowance.reason === 'quota' ? 'Attempt limit reached' : 'Revision limit reached',
                message: allowance.message,
            }, { status: 403 })
        }

        await logEvent('practice_started', '/practice', user.id, question.category)

        return NextResponse.json({
            success: true,
            isPremium: allowance.isPremium,
            isRevision: allowance.isRevision,
            revisionsLeft: allowance.revisionsLeft,
        })
    } catch (error) {
        console.error('Error in start-attempt:', error)
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
}
