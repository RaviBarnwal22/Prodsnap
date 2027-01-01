import { prisma } from "@/lib/prisma"
import { canAttemptCategory } from "@/lib/subscription"
import { FREE_ATTEMPT_LIMIT, FREE_REVISIONS_PER_CASE } from "@/lib/constants"

// Whether the signed-in user may get an answer to this case scored right now.
//
// Every case is free to read. What is metered is AI scoring:
//   - a free user's FIRST answer on a case uses one of FREE_ATTEMPT_LIMIT free cases;
//   - resubmitting a case they have already answered is free, up to
//     FREE_REVISIONS_PER_CASE times per case, even after the free cases run out;
//   - subscribers are unlimited (the ai_answer rate limit still applies).
//
// Server-only and unguarded: callers resolve the user with getUser() and pass
// that id. canAttemptCategory resolves the same request-cached user itself.
// Used by submitAnswer, getFollowUpChallenge and /api/start-attempt, so the
// rule lives in one place.

export type SubmissionAllowance =
    | {
          allowed: true
          /** The user has answered this case before. */
          isRevision: boolean
          /** This submission uses one of the free cases. */
          consumesAttempt: boolean
          isPremium: boolean
          /** Free revisions left on this case after this submission; null means unlimited. */
          revisionsLeft: number | null
      }
    | { allowed: false; reason: "quota" | "revision_limit"; message: string }

export async function getSubmissionAllowance(userId: string, questionId: string, category: string): Promise<SubmissionAllowance> {
    const [quota, priorAnswers] = await Promise.all([
        canAttemptCategory(category),
        prisma.practiceSubmission.count({ where: { userId, questionId } }),
    ])

    if (quota.isPremium) {
        return { allowed: true, isRevision: priorAnswers > 0, consumesAttempt: false, isPremium: true, revisionsLeft: null }
    }

    if (priorAnswers === 0) {
        if (!quota.canAttempt) {
            return {
                allowed: false,
                reason: "quota",
                message: `You've used your ${FREE_ATTEMPT_LIMIT} free cases. Upgrade to Premium to get more cases scored, or revise one you've already answered.`,
            }
        }
        return { allowed: true, isRevision: false, consumesAttempt: true, isPremium: false, revisionsLeft: FREE_REVISIONS_PER_CASE }
    }

    const revisionsUsed = priorAnswers - 1
    if (revisionsUsed >= FREE_REVISIONS_PER_CASE) {
        return {
            allowed: false,
            reason: "revision_limit",
            message: `You've used your ${FREE_REVISIONS_PER_CASE} free revisions on this case. Try another case, or go Premium for unlimited revisions.`,
        }
    }
    return { allowed: true, isRevision: true, consumesAttempt: false, isPremium: false, revisionsLeft: FREE_REVISIONS_PER_CASE - revisionsUsed - 1 }
}

/**
 * Free revisions still available on a case the user has answered `priorAnswers`
 * times (for a case not yet answered: the number they will get). Null when unlimited.
 */
export function freeRevisionsLeft(priorAnswers: number, isPremium: boolean): number | null {
    if (isPremium) return null
    if (priorAnswers <= 0) return FREE_REVISIONS_PER_CASE
    return Math.max(0, FREE_REVISIONS_PER_CASE + 1 - priorAnswers)
}
