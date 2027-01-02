'use server'

import { prisma } from "@/lib/prisma"
import { evaluateAnswer } from "@/lib/ai/engine"
import { revalidatePath } from "next/cache"
import { getUser, isAdmin } from "@/lib/auth"
import { sendContactFormNotification, sendSupportReply, sendAdminManualReply } from "@/lib/email"
import { MAX_ANSWER_CHARS, MAX_MESSAGE_CHARS, MAX_NAME_CHARS, MAX_EMAIL_CHARS, MAX_CLARIFYING_QUESTION_CHARS, MAX_CLARIFYING_HISTORY_TURNS, GUEST_INTERVIEWER_DAILY_LIMIT, GEMINI_MODEL_CHAIN, MAX_QUESTION_TITLE_CHARS, MAX_QUESTION_DESCRIPTION_CHARS, MIN_ANSWER_WORDS, MAX_FOLLOWUP_QUESTION_CHARS, MAX_FOLLOWUP_REPLY_CHARS } from "@/lib/constants"

// Case title/description arrive from the browser in the AI actions below and go
// straight into a billed prompt, so they are coerced and capped first.
function boundCaseText(title: unknown, description?: unknown) {
    return {
        questionTitle: String(title ?? '').slice(0, MAX_QUESTION_TITLE_CHARS),
        questionDescription: String(description ?? '').slice(0, MAX_QUESTION_DESCRIPTION_CHARS),
    }
}
import { incrementCategoryAttempt } from "@/lib/subscription"
import { getCompetencyForKey, COMPETENCIES, COMPETENCY_LABELS, getRubric, isRubricCategory } from "@/lib/ai/rubrics"
import { getClientFingerprint, getGuestDemoUsage, recordGuestDemoUse, GUEST_DEMO_DAILY_LIMIT } from "@/lib/guest-quota"
import { logEvent } from "@/lib/analytics"
import { rateLimit, RATE_LIMIT_MESSAGE } from "@/lib/rate-limit"
import { getSubmissionAllowance } from "@/lib/practice-allowance"
import { countAnswerWords } from "@/lib/practice-answer"
import { generateFollowUpChallenge } from "@/lib/ai/follow-up"

const TOO_SHORT_MESSAGE = `Write at least ${MIN_ANSWER_WORDS} words so there is something to score. A short answer doesn't use up a free case.`

// The follow-up exchange comes back from the browser with the answer, so both
// halves are coerced and capped before they reach the grader's prompt.
function boundFollowUp(followUp: unknown): { question: string; reply: string } | undefined {
    if (!followUp || typeof followUp !== 'object') return undefined
    const f = followUp as { question?: unknown; reply?: unknown }
    const question = String(f.question ?? '').trim().slice(0, MAX_FOLLOWUP_QUESTION_CHARS)
    const reply = String(f.reply ?? '').trim().slice(0, MAX_FOLLOWUP_REPLY_CHARS)
    return question && reply ? { question, reply } : undefined
}

export async function submitAnswer(
    questionId: string,
    answer: string,
    elapsedTimeSeconds?: number,
    chatContext?: string,
    followUp?: { question?: string; reply?: string }
) {
    const user = await getUser()

    if (!user) {
        return { success: false, error: "Please sign in to submit" }
    }

    // Bound before it reaches the AI engine — prompt size is billed.
    if (typeof answer !== 'string' || answer.length > MAX_ANSWER_CHARS) {
        return { success: false, error: "Answer is too long." }
    }
    if (chatContext && chatContext.length > MAX_ANSWER_CHARS) {
        return { success: false, error: "Conversation context is too long." }
    }
    // Answers this short score 0 or 1 whatever they say. Refusing here, before
    // the quota check, means they never cost an AI call or a free case.
    if (countAnswerWords(answer) < MIN_ANSWER_WORDS) {
        return { success: false, error: TOO_SHORT_MESSAGE, tooShort: true }
    }
    const followUpForGrader = boundFollowUp(followUp)

    const userId = user.id
    console.log(`[submitAnswer] Starting: questionId=${questionId}, userId=${userId}, time=${elapsedTimeSeconds}s`);

    // 1. Fetch Question
    const question = await prisma.practiceQuestion.findUnique({
        where: { id: questionId }
    })

    if (!question) {
        console.error(`[submitAnswer] Question NOT FOUND: ${questionId}`);
        throw new Error("Question not found")
    }
    console.log(`[submitAnswer] Question found: ${question.title}`);

    // 2. Enforce the free-tier allowance BEFORE spending an AI call: a new case
    // uses a free case, a revision of an answered one is free up to a cap. The UI
    // pre-flight in /api/start-attempt is advisory only — this action is directly invokable.
    const allowance = await getSubmissionAllowance(userId, questionId, question.category)
    if (!allowance.allowed) {
        if (allowance.reason === 'quota') {
            // Not derivable from pageviews: the user reached the point of submitting
            // and was stopped by the free limit rather than losing interest.
            await logEvent('paywall_hit', `/practice/${questionId}`, userId, question.category)
        }
        return {
            success: false,
            error: allowance.message,
            limitReached: allowance.reason === 'quota',
            revisionLimitReached: allowance.reason === 'revision_limit',
        }
    }

    // Premium has no attempt quota, so this daily cap is what bounds AI spend there.
    if (!(await rateLimit('ai_answer', userId))) {
        return { success: false, error: RATE_LIMIT_MESSAGE }
    }

    // 3. Call AI Engine
    let aiResponse;
    try {
        console.log(`[submitAnswer] Calling AI Engine...`);
        // Practice cases use Gemini (includes gold standard, ~18s) not Groq (demo only).
        // Category is passed so AI_PRODUCT cases are judged against the AI domain lens.
        // The brief and the author's reference answer are passed so the grader
        // judges against the actual case and OUR key points, rather than the
        // title alone plus an ideal answer it invents fresh on every run.
        aiResponse = await evaluateAnswer(
            question.title,
            answer,
            elapsedTimeSeconds,
            chatContext,
            true,
            'gemini',
            question.category,
            {
                questionDescription: question.description,
                solutionText: question.solutionText || undefined,
                sampleAnswer: question.sampleAnswer || undefined,
                followUp: followUpForGrader,
            }
        )
        console.log(`[submitAnswer] AI Engine success`);
    } catch (error) {
        console.error("[submitAnswer] AI Error", error)
        return { success: false, error: "AI Service Unavailable" }
    }

    // Every provider failed and the engine returned its zero-score placeholder.
    // Saving it would record a fake 0/5 and, for a free user, spend a free case
    // on an answer nobody graded. The answer is still in the form and the draft.
    if (aiResponse.isMock) {
        return {
            success: false,
            error: "Our AI reviewer couldn't score this just now. Your answer is still here, so please try again in a minute.",
            retryable: true,
        }
    }

    // 3. Save Submission
    try {
        console.log(`[submitAnswer] Creating submission in DB...`);
        const submission = await prisma.practiceSubmission.create({
            data: {
                userId,
                questionId,
                answerText: answer,
                // The follow-up rides along with the grade so "View feedback" can show it later.
                aiScore: JSON.stringify(followUpForGrader ? { ...aiResponse, follow_up: followUpForGrader } : aiResponse),
                timeSpent: elapsedTimeSeconds || 0
            }
        })
        console.log(`[submitAnswer] Submission created: ${submission.id}`);

        // Count the free case only once the grade has actually been saved, and
        // only for a first answer: revisions are covered by the allowance.
        if (allowance.consumesAttempt) {
            await incrementCategoryAttempt(question.category)
        }

        // Logged after the grade is saved, so these count completed evaluations
        // rather than attempts that died in the AI call. A revision is logged
        // separately so the funnel's "graded a real case" stays one per case.
        await logEvent(allowance.isRevision ? 'practice_revised' : 'practice_submitted', `/practice/${questionId}`, userId, question.category)

        revalidatePath(`/practice/${questionId}`)
        return {
            success: true,
            submissionId: submission.id,
            aiResponse,
            isRevision: allowance.isRevision,
            revisionsLeft: allowance.revisionsLeft,
        }
    } catch (dbError: unknown) {
        const error = dbError as { code?: string; meta?: { field_name?: string }; message?: string };
        console.error("[submitAnswer] DB ERROR details:", {
            code: error.code,
            meta: error.meta,
            message: error.message,
            userId,
            questionId
        });
        // Specifically check for FK errors to provide better info
        if (error.code === 'P2003') {
            return { success: false, error: `Database constraint error: ${error.meta?.field_name || 'Foreign key violation'}. Please ensure you are logged in correctly.` }
        }
        throw dbError; // Rethrow others as 500
    }
}

/**
 * The interviewer's one follow-up challenge, asked after the candidate answers
 * and before the score. Spends an AI call, so it is held to the same allowance
 * as scoring (otherwise it would be a free AI endpoint for anyone past their
 * limit) and has its own rate limit. The case text comes from the database; the
 * only client input is the answer.
 */
export async function getFollowUpChallenge(questionId: string, answer: string) {
    const user = await getUser()
    if (!user) return { success: false, error: "Please sign in to continue." }

    if (typeof answer !== 'string' || answer.length > MAX_ANSWER_CHARS) {
        return { success: false, error: "Answer is too long." }
    }
    if (countAnswerWords(answer) < MIN_ANSWER_WORDS) {
        return { success: false, error: TOO_SHORT_MESSAGE, tooShort: true }
    }

    const question = await prisma.practiceQuestion.findUnique({
        where: { id: String(questionId ?? '').slice(0, 100) },
        select: { id: true, title: true, description: true, category: true },
    })
    if (!question) return { success: false, error: "Case not found." }

    const allowance = await getSubmissionAllowance(user.id, question.id, question.category)
    if (!allowance.allowed) {
        return {
            success: false,
            error: allowance.message,
            limitReached: allowance.reason === 'quota',
            revisionLimitReached: allowance.reason === 'revision_limit',
        }
    }

    if (!(await rateLimit('ai_followup', user.id))) {
        return { success: false, error: RATE_LIMIT_MESSAGE }
    }

    const challenge = await generateFollowUpChallenge({
        title: question.title,
        description: question.description,
        category: question.category,
        answer,
    })
    // The interview still gets its follow-up when every model is down.
    return { success: true, challenge: challenge ?? getRubric(question.category).fallbackChallenge }
}

export async function submitContactForm(data: { name: string, email: string, message: string }) {
    // Public endpoint: bound every field before it reaches the DB or an email body.
    const name = String(data?.name ?? '').trim().slice(0, MAX_NAME_CHARS)
    const email = String(data?.email ?? '').trim().slice(0, MAX_EMAIL_CHARS)
    const message = String(data?.message ?? '').trim().slice(0, MAX_MESSAGE_CHARS)

    if (!name || !message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { success: false, error: "Please provide a valid name, email and message." }
    }

    // Public endpoint that emails the owner (Brevo is capped at 300/day).
    if (!(await rateLimit('contact'))) {
        return { success: false, error: RATE_LIMIT_MESSAGE }
    }

    console.log(`[submitContactForm] Received submission from: <redacted>`);

    try {
        // Save to database
        await prisma.contactSubmission.create({
            data: { name, email, message }
        })
        console.log(`[submitContactForm] Saved to database`)

        // Send email notification to admin
        try {
            await sendContactFormNotification({ name, email, message })
            console.log(`[submitContactForm] Email notification sent to admin`)
        } catch (emailError) {
            console.error("[submitContactForm] Email send error:", emailError);
            // Don't fail the whole operation if email fails
        }

        return { success: true }
    } catch (error) {
        console.error("[submitContactForm] Error:", error);
        return { success: false, error: "Failed to process your request." }
    }
}

// Track user activity (server action).
// This is deliberately callable without a session, since most of what is worth
// measuring happens before anyone signs up. That makes it a public write, so
// every field is bounded before it reaches Prisma: the columns are Postgres
// `text` with no ceiling, and the caller is the browser.
export async function trackActivity(page: string, action: string, metadata?: string) {
    const user = await getUser()
    const { headers } = await import('next/headers')
    const headerLists = await headers()

    const ip = headerLists.get('x-forwarded-for') || 'unknown'
    const ua = headerLists.get('user-agent') || 'unknown'

    try {
        await prisma.userActivity.create({
            data: {
                userId: user?.id || null,
                page: String(page || '').slice(0, 200),
                action: String(action || 'view').slice(0, 60),
                metadata: metadata ? String(metadata).slice(0, 500) : null,
                ipAddress: ip.slice(0, 100),
                userAgent: ua.slice(0, 300)
            }
        })
    } catch (error) {
        console.error("[trackActivity] Error:", error);
    }
}


// Submit practice feedback (NPS style)
export async function submitPracticeFeedback(data: {
    experience: string
    comments: string
    npsScore: number
    submissionId?: string
}) {
    const user = await getUser()

    if (!user) {
        return { success: false, error: "Please sign in to submit feedback" }
    }

    const experience = String(data?.experience ?? '').slice(0, 60)
    const comments = String(data?.comments ?? '').slice(0, MAX_MESSAGE_CHARS)
    const npsScore = Number(data?.npsScore)
    if (!Number.isInteger(npsScore) || npsScore < 0 || npsScore > 10) {
        return { success: false, error: "Please choose a score from 0 to 10" }
    }

    try {
        // Only attach feedback to the caller's own submission.
        let submissionId: string | undefined
        if (data?.submissionId) {
            const own = await prisma.practiceSubmission.findFirst({
                where: { id: String(data.submissionId).slice(0, 100), userId: user.id },
                select: { id: true }
            })
            submissionId = own?.id
        }

        await prisma.practiceFeedback.create({
            data: {
                userId: user.id,
                submissionId,
                experience,
                comments,
                npsScore
            }
        })

        console.log(`[submitPracticeFeedback] Feedback saved for user: ${user.id}`)
        return { success: true }
    } catch (error) {
        console.error("[submitPracticeFeedback] Error:", error);
        return { success: false, error: "Failed to save feedback" }
    }
}
// Submit expert review (Admin only)
export async function submitExpertReview(data: {
    submissionId: string,
    score: number,
    content: string,
    aiAccuracy: number,
    isGoldStandard: boolean
}) {
    const user = await getUser()

    if (!isAdmin(user)) {
        return { success: false, error: "Only admins can submit expert reviews" }
    }

    try {
        // 1. Create the expert review
        await prisma.review.create({
            data: {
                submissionId: data.submissionId,
                reviewerId: user.id,
                type: "EXPERT",
                score: data.score,
                content: data.content,
                aiAccuracy: data.aiAccuracy
            }
        })

        // 2. Update the submission's gold standard status
        await prisma.practiceSubmission.update({
            where: { id: data.submissionId },
            data: { isGoldStandard: data.isGoldStandard }
        })

        revalidatePath('/admin')
        return { success: true }
    } catch (error) {
        console.error("[submitExpertReview] Error:", error);
        return { success: false, error: "Failed to save expert review" }
    }
}

// Reply to support inquiry (Admin only)
export async function replyToSupport(data: {
    submissionId: string,
    replyMessage: string
}) {
    const user = await getUser()

    if (!isAdmin(user)) {
        return { success: false, error: "Only admins can reply to support inquiries" }
    }

    try {
        // 1. Fetch the original submission
        const submission = await prisma.contactSubmission.findUnique({
            where: { id: data.submissionId }
        })

        if (!submission) {
            return { success: false, error: "Submission not found" }
        }

        // 2. Send the email
        await sendSupportReply({
            name: submission.name,
            email: submission.email,
            originalMessage: submission.message,
            replyMessage: data.replyMessage
        })

        // 3. Update the database
        await prisma.contactSubmission.update({
            where: { id: data.submissionId },
            data: {
                reply: data.replyMessage,
                repliedAt: new Date()
            }
        })

        revalidatePath('/admin')
        return { success: true }
    } catch (error) {
        console.error("[replyToSupport] Error:", error);
        return { success: false, error: "Failed to send reply" }
    }
}
// Send manual email reply to any user
export async function sendManualUserReply(data: {
    email: string
    name: string
    subject: string
    message: string
    originalFeedback?: string
}) {
    const user = await getUser()

    if (!isAdmin(user)) {
        return { success: false, error: "Only admins can send manual replies" }
    }

    try {
        await sendAdminManualReply({
            name: data.name,
            email: data.email,
            subject: data.subject,
            replyMessage: data.message,
            originalMessage: data.originalFeedback
        })

        return { success: true }
    } catch (error) {
        console.error("[sendManualUserReply] Error:", error);
        return { success: false, error: "Failed to send email" }
    }
}

export async function getUserSkillScores() {
    const user = await getUser()
    if (!user) return { success: false, error: "Not logged in" }

    try {
        const submissions = await prisma.practiceSubmission.findMany({
            where: { userId: user.id },
            orderBy: { createdAt: 'desc' },
            take: 10,
            select: { aiScore: true }
        })

        if (submissions.length === 0) return { success: true, scores: null }

        // Dimension keys differ per rubric now (an RCA attempt and a design
        // attempt share no key names), so the radar aggregates on COMPETENCY.
        // Each dimension declares which axis it rolls up into; unknown keys are
        // skipped rather than silently averaged in as zero.
        const totals: Record<string, number> = {}
        const counts: Record<string, number> = {}

        submissions.forEach(sub => {
            try {
                const results = JSON.parse(sub.aiScore || '{}')
                if (!results.scores) return

                Object.entries(results.scores).forEach(([key, value]) => {
                    if (key === 'overall') return
                    const competency = getCompetencyForKey(key)
                    if (!competency) return
                    const score = Number(value)
                    if (!Number.isFinite(score)) return
                    totals[competency] = (totals[competency] || 0) + score
                    counts[competency] = (counts[competency] || 0) + 1
                })
            } catch (e) {
                console.error("Parse error in skill scores", e)
            }
        })

        // Every axis is returned even when untouched, so the radar keeps its
        // shape instead of collapsing as the user tries different case types.
        const averages = COMPETENCIES.map(competency => ({
            subject: COMPETENCY_LABELS[competency],
            A: counts[competency] ? Number((totals[competency] / counts[competency]).toFixed(1)) : 0,
            fullMark: 5
        }))

        if (!Object.keys(counts).length) return { success: true, scores: null }

        return { success: true, scores: averages }

    } catch (error) {
        console.error("Error fetching skill scores", error)
        return { success: false, error: "Failed to fetch scores" }
    }
}

export async function askClarifyingQuestion(data: {
    questionTitle: string,
    questionDescription: string,
    userMessage: string,
    history: { role: 'user' | 'model', parts: { text: string }[] }[]
}) {
    // Open to signed-out visitors by design — the hub is part of the demo. It is
    // still a directly invokable endpoint backed by paid AI keys, so the limits
    // below are enforced here and not trusted from the UI.
    const user = await getUser();

    const userMessage = String(data?.userMessage ?? '').trim().slice(0, MAX_CLARIFYING_QUESTION_CHARS)
    if (!userMessage) return { success: false, error: "Please enter a question." }
    if (String(data?.userMessage ?? '').trim().length > MAX_CLARIFYING_QUESTION_CHARS) {
        return { success: false, error: `Keep your question under ${MAX_CLARIFYING_QUESTION_CHARS} characters.` }
    }

    // The history is client-supplied too, and it is the larger cost vector: a
    // capped question with an uncapped transcript is still an unbounded prompt.
    const history = (Array.isArray(data?.history) ? data.history : [])
        .slice(-MAX_CLARIFYING_HISTORY_TURNS)
        .map(h => ({
            role: h?.role === 'model' ? 'model' as const : 'user' as const,
            parts: [{ text: String(h?.parts?.[0]?.text ?? '').slice(0, MAX_CLARIFYING_QUESTION_CHARS * 10) }]
        }))
    // Gemini rejects a chat history that opens with a model turn, which is what
    // a hint asked before any question produces; every Gemini call then failed
    // over to Groq. The hint adds nothing the model needs to answer.
    while (history.length && history[0].role === 'model') history.shift()

    // Signed-out visitors get a per-network daily budget. The UI caps guests at 5
    // questions, but that check lives in the browser and can simply be skipped.
    // Guests are bounded by the daily quota below; signed-in users by this.
    if (user && !(await rateLimit('ai_chat', user.id))) {
        return { success: false, error: RATE_LIMIT_MESSAGE }
    }

    let guestFingerprint: string | null = null
    if (!user) {
        const { getClientFingerprint, getGuestDemoUsage, INTERVIEWER_ACTION } = await import("@/lib/guest-quota")
        guestFingerprint = await getClientFingerprint()
        const used = await getGuestDemoUsage(guestFingerprint, INTERVIEWER_ACTION)
        if (used >= GUEST_INTERVIEWER_DAILY_LIMIT) {
            return { success: false, error: "You've used your free questions for today. Sign in to keep going." }
        }
    }

    data = { ...data, ...boundCaseText(data?.questionTitle, data?.questionDescription), userMessage, history }

    // Counted only once the AI has actually answered, so a failure or an
    // unconfigured key never burns a visitor's free questions.
    const recordGuestUse = async () => {
        if (!guestFingerprint) return
        const { recordGuestDemoUse, INTERVIEWER_ACTION } = await import("@/lib/guest-quota")
        await recordGuestDemoUse(guestFingerprint, INTERVIEWER_ACTION, '/practice')
    }

    const { getApiKeys } = await import("@/lib/ai/engine");
    const { gemini: geminiKeys, groq: groqKeys } = getApiKeys();

    if (geminiKeys.length === 0 && groqKeys.length === 0) return { success: false, error: "AI Service unconfigured" }

    const { INTERVIEWER_CHAT_PROMPT } = await import("@/lib/ai/prompts");
    const systemPrompt = INTERVIEWER_CHAT_PROMPT(data.questionTitle, data.questionDescription);

    // Try Gemini First
    for (const key of geminiKeys) {
        const modelsToTry = GEMINI_MODEL_CHAIN;
        for (const modelId of modelsToTry) {
            try {
                const { GoogleGenerativeAI } = await import("@google/generative-ai");
                const genAI = new GoogleGenerativeAI(key);
                const model = genAI.getGenerativeModel({ 
                    model: modelId,
                    systemInstruction: systemPrompt
                });
                const chat = model.startChat({
                    history: data.history.map(h => ({ role: h.role, parts: h.parts })),
                });
                const result = await chat.sendMessage(data.userMessage);
                await recordGuestUse();
                return { success: true, text: result.response.text() };
            } catch (e: any) {
                console.warn(`[askClarifyingQuestion] ${modelId} failed: ${e?.message}`);
                continue;
            }
        }
    }

    // Try Groq backup
    for (const key of groqKeys) {
        try {
            const messages = [
                { role: "system", content: systemPrompt },
                ...data.history.map(h => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.parts[0].text })),
                { role: "user", content: data.userMessage }
            ];
            const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
                body: JSON.stringify({
                    model: "llama-3.3-70b-versatile",
                    messages,
                    temperature: 0.2
                })
            });
            if (res.ok) {
                const result = await res.json();
                await recordGuestUse();
                return { success: true, text: result.choices[0].message.content };
            }
        } catch (e) { }
    }

    return { success: false, error: "AI providers failed. Please try again." };
}

export async function getInterviewerHint(data: {
    questionTitle: string,
    questionDescription: string,
    history: { role: 'user' | 'model', text: string }[]
}) {
    const user = await getUser()
    if (!user) return { success: false, error: "Please sign in to ask questions" }
    if (!(await rateLimit('ai_hint', user.id))) return { success: false, error: RATE_LIMIT_MESSAGE }

    const { getApiKeys } = await import("@/lib/ai/engine");
    const { gemini: geminiKeys, groq: groqKeys } = getApiKeys();
    if (geminiKeys.length === 0 && groqKeys.length === 0) return { success: false, error: "AI Service unconfigured" }

    const { HINT_PROMPT } = await import("@/lib/ai/prompts");
    const { questionTitle, questionDescription } = boundCaseText(data?.questionTitle, data?.questionDescription)
    // Same transcript bounds as askClarifyingQuestion: the history drives prompt cost.
    const currentChat = (Array.isArray(data?.history) ? data.history : [])
        .slice(-MAX_CLARIFYING_HISTORY_TURNS)
        .map(m => `${m?.role === 'model' ? 'MODEL' : 'USER'}: ${String(m?.text ?? '').slice(0, MAX_CLARIFYING_QUESTION_CHARS * 10)}`)
        .join('\n');
    const systemPrompt = HINT_PROMPT(questionTitle, questionDescription, currentChat);

    for (const key of geminiKeys) {
        try {
            const { GoogleGenerativeAI } = await import("@google/generative-ai");
            const genAI = new GoogleGenerativeAI(key);
            const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
            const result = await model.generateContent(systemPrompt);
            return { success: true, text: result.response.text() };
        } catch (e) { }
    }

    for (const key of groqKeys) {
        try {
            const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
                body: JSON.stringify({
                    model: "llama-3.3-70b-versatile",
                    messages: [{ role: "user", content: systemPrompt }]
                })
            });
            if (res.ok) {
                const result = await res.json();
                return { success: true, text: result.choices[0].message.content };
            }
        } catch (e) { }
    }

    return { success: false, error: "Interviewer is currently busy." };
}

export async function generateNewsletterDraft(prompt: string) {
    const adminUser = await getUser()
    if (!isAdmin(adminUser)) {
        return { success: false, error: "Unauthorized" }
    }

    const { getApiKeys } = await import("@/lib/ai/engine");
    const { gemini: geminiKeys, groq: groqKeys } = getApiKeys();

    const cleanText = (text: string) => {
        return text.replace(/^Subject: /i, '').replace(/\n{3,}/g, '\n\n').trim();
    };

    const finalPrompt = `You are an expert PM newsletter writer. Write a sharp, bulleted newsletter draft about: "${prompt}".
STRICT RULES:
1. Start with "Subject: [Title]" on the first line.
2. Use CONCISE bullet points only.
3. Include relevant insights for PMs.`;

    for (const key of geminiKeys) {
        try {
            const { GoogleGenerativeAI } = await import("@google/generative-ai");
            const genAI = new GoogleGenerativeAI(key);
            const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
            const result = await model.generateContent(finalPrompt);
            const text = result.response.text();

            const subjectMatch = text.match(/Subject: (.*)/);
            const subject = cleanText(subjectMatch ? subjectMatch[1] : "Prodsnap Daily Digest");
            const content = cleanText(text.replace(/Subject: .*/, ''));
            return { success: true, subject, content };
        } catch (e) { }
    }

    for (const key of groqKeys) {
        try {
            const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
                body: JSON.stringify({
                    model: "llama-3.3-70b-versatile",
                    messages: [{ role: "user", content: finalPrompt }]
                })
            });
            if (res.ok) {
                const data = await res.json();
                const text = data.choices[0].message.content;
                const subjectMatch = text.match(/Subject: (.*)/);
                const subject = cleanText(subjectMatch ? subjectMatch[1] : "Prodsnap Daily Digest");
                const content = cleanText(text.replace(/Subject: .*/, ''));
                return { success: true, subject, content };
            }
        } catch (e) { }
    }

    return { success: false, error: "No AI keys configured or service failed" };
}

// Called from the login page before the visitor is signed in, so it cannot
// require auth. It is a public endpoint, so everything is bounded server-side:
// only the two auth email types are accepted, the subject comes from the type
// rather than the caller, and a repeat for the same address within ten minutes
// is ignored, so the log cannot be flooded with junk rows.
const LOGGABLE_AUTH_EMAILS: Record<string, string> = {
    auth_verification: 'Verification Email',
    auth_reset_password: 'Password Reset Email',
}

export async function logEmailEvent(recipient: string, type: string, _subject?: string) {
    const email = String(recipient ?? '').trim().toLowerCase()
    const kind = String(type ?? '').toLowerCase()
    const subject = LOGGABLE_AUTH_EMAILS[kind]
    if (!subject || email.length > MAX_EMAIL_CHARS || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { success: false }
    }
    try {
        const recent = await prisma.emailLog.findFirst({
            where: { recipient: email, type: kind, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
            select: { id: true },
        })
        if (recent) return { success: true }
        await prisma.emailLog.create({
            data: { recipient: email, type: kind, subject, status: 'success' }
        });
        return { success: true };
    } catch (error) {
        console.error('[logEmailEvent] Failed:', error);
        return { success: false };
    }
}

export async function checkUserExists(email: string) {
    if (typeof email !== 'string' || !email || email.length > MAX_EMAIL_CHARS) {
        return { exists: false }
    }
    // Account-existence lookup: bounded per network so it can't be used to
    // sweep a list of addresses.
    if (!(await rateLimit('user_lookup'))) {
        return { exists: false, error: RATE_LIMIT_MESSAGE }
    }
    try {
        const user = await prisma.user.findUnique({
            where: { email }
        })
        return { exists: !!user }
    } catch (error) {
        console.error("[checkUserExists] Error:", error)
        return { exists: false, error: "Database error" }
    }
}

export async function subscribeToNewsletter(email: string) {
    // Public endpoint: type-check and bound before the value reaches Prisma.
    email = typeof email === 'string' ? email.trim() : ''
    if (!email || email.length > MAX_EMAIL_CHARS || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { success: false, error: "Invalid email" }
    }
    if (!(await rateLimit('newsletter'))) {
        return { success: false, error: RATE_LIMIT_MESSAGE }
    }

    try {
        await (prisma as any).newsletterSubscriber.upsert({
            where: { email: email.toLowerCase() },
            update: { isActive: true },
            create: { email: email.toLowerCase() }
        })
        return { success: true }
    } catch (error) {
        console.error("[subscribeToNewsletter] Error:", error)
        return { success: false, error: "Failed to subscribe" }
    }
}

export async function getNewsletterEmails() {
    const adminUser = await getUser()
    if (!isAdmin(adminUser)) {
        return { success: false, error: "Unauthorized" }
    }

    try {
        const [users, subscribers] = await Promise.all([
            prisma.user.findMany({ select: { email: true } }),
            (prisma as any).newsletterSubscriber.findMany({
                where: { isActive: true },
                select: { email: true }
            })
        ])

        const allEmails = new Set([
            ...users.map((u: any) => u.email.toLowerCase()),
            ...subscribers.map((s: any) => s.email.toLowerCase())
        ])

        return { success: true, emails: Array.from(allEmails) }
    } catch (error) {
        console.error("[getNewsletterEmails] Error:", error)
        return { success: false, error: "Failed to fetch emails" }
    }
}

export async function broadcastNewsletter(data: { subject: string, content: string }) {
    const adminUser = await getUser()
    if (!isAdmin(adminUser)) {
        return { success: false, error: "Unauthorized" }
    }

    try {
        const emailRes = await getNewsletterEmails();
        if (!emailRes.success || !emailRes.emails) {
            return { success: false, error: "Could not fetch mailing list" };
        }

        const { sendBulkEmail } = await import("@/lib/email");
        const { marked } = await import('marked');

        // Convert markdown to HTML for email
        const htmlBody = `
            <div style="font-family: sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
                ${await marked.parse(data.content)}
                <hr style="border: 0; border-top: 1px solid #eee; margin: 30px 0;">
                <p style="font-size: 12px; color: #999; text-align: center;">
                    You are receiving this because you subscribed to Prodsnap or registered on our platform.
                </p>
            </div>
        `;

        const results = await sendBulkEmail({
            recipients: emailRes.emails,
            subject: data.subject,
            html: htmlBody,
            type: 'newsletter'
        });

        return { success: true, sentCount: results.success, failedCount: results.failed, errors: results.errors };
    } catch (error) {
        console.error("[broadcastNewsletter] Error:", error);
        return { success: false, error: "Failed to broadcast newsletter" };
    }
}

export async function getLatestViralPost() {
    try {
        const post = await prisma.viralPost.findFirst({
            orderBy: { targetDate: 'desc' }
        });
        return { success: true, post };
    } catch (error) {
        console.error("[getLatestViralPost] Error:", error);
        return { success: false, error: "Failed to fetch post" };
    }
}

export async function generateViralLinkedInPostManual() {
    const user = await getUser();
    if (!isAdmin(user)) {
        return { success: false, error: "Unauthorized" };
    }
    const { generateViralLinkedInPost } = await import("@/lib/viral-post");
    return await generateViralLinkedInPost();
}

export async function evaluateMicroCase(questionTitle: string, answerText: string, category?: string) {
    // The homepage demo is a shop window: a signed-out visitor gets a few real
    // evaluations per day so they can judge the product before being asked for
    // anything. This used to return a bare "Unauthorized", which showed a raw
    // error to someone who had just written out a full case answer.
    const user = await getUser();

    // Validate before spending anything, signed in or not.
    questionTitle = boundCaseText(questionTitle).questionTitle
    if (typeof answerText !== 'string' || answerText.trim().length < 10) {
        return { success: false, error: "Please provide an answer with at least 10 characters." };
    }
    if (answerText.length > MAX_ANSWER_CHARS) {
        return { success: false, error: "Answer is too long." };
    }
    // The demo's step boxes follow a rubric, so the answer is graded on that
    // rubric. The category goes into the prompt: anything but a known rubric
    // name is dropped, which grades on the default design rubric.
    const rubricCategory = isRubricCategory(category) ? category : undefined;

    // Guests have the per-network demo quota below; signed-in users this cap.
    if (user && !(await rateLimit('ai_microcase', user.id))) {
        return { success: false, error: RATE_LIMIT_MESSAGE };
    }

    let fingerprint: string | null = null;

    if (!user) {
        fingerprint = await getClientFingerprint();
        const used = await getGuestDemoUsage(fingerprint);

        if (used >= GUEST_DEMO_DAILY_LIMIT) {
            // A signal the UI turns into a sign-up prompt, never an error message.
            return {
                success: false,
                limitReached: true,
                isGuest: true,
                remaining: 0,
                error: "Free demo limit reached.",
            };
        }
    }

    try {
        // The demo does not render improved_example, and generating that 400-500
        // word model answer is most of the response time. Skipping it here keeps
        // the "instant" demo closer to instant. Use Groq first (1-3s) with Gemini
        // fallback for speed on the homepage.
        const aiResponse = await evaluateAnswer(questionTitle, answerText, 30, undefined, false, 'groq', rubricCategory);

        // A mock result means no provider answered. Surfacing it would show
        // fabricated feedback as if it were real, so treat it as a failure —
        // and do not spend one of the visitor's free tries on it.
        if (aiResponse.isMock) {
            return { success: false, error: "The AI evaluator is busy right now. Please try again in a moment." };
        }

        // Logged for signed-in visitors too, not just guests. The guest quota
        // row is a separate concern and counts only anonymous usage.
        await logEvent('demo_submitted', '/', user?.id ?? null);

        // Charged only on a real answer, so a failure never costs a free try.
        if (fingerprint) {
            await recordGuestDemoUse(fingerprint);
            const used = await getGuestDemoUsage(fingerprint);
            return {
                success: true,
                aiResponse,
                isGuest: true,
                remaining: Math.max(0, GUEST_DEMO_DAILY_LIMIT - used),
            };
        }

        return { success: true, aiResponse, isGuest: false };
    } catch (e: unknown) {
        console.error("[evaluateMicroCase] Error:", e);
        return { success: false, error: "Evaluation failed. Please try again." };
    }
}
