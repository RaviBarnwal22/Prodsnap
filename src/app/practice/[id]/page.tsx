import { prisma } from "@/lib/prisma"
import { Metadata } from 'next'

// Hosts submitAnswer, which calls Gemini. Evaluations take ~18s on average, so
// the default Vercel function limit killed them before the model replied. See
// the note in src/app/page.tsx.
export const maxDuration = 60

const teaser = (text: string, max: number) => {
    const clean = text.replace(/\s+/g, ' ').trim()
    return clean.length > max ? `${clean.slice(0, max).replace(/\s+\S*$/, '')}…` : clean
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const { id } = await params
    const question = await prisma.practiceQuestion.findUnique({
        where: { id },
        select: { title: true, category: true, description: true }
    })

    if (!question) return { title: "Question Not Found | Prodsnap", robots: { index: false } }

    const title = `${question.title} | PM Interview Practice`
    // Built from the case itself, so each of the ~230 case pages has its own.
    const description = `${teaser(question.description, 110)} Practise this ${question.category.replace(/_/g, ' ').toLowerCase()} case free, with AI feedback.`
    return {
        title,
        description,
        keywords: [question.title, "PM Interview Question", "Product Management Case", question.category],
        // Without its own canonical a case page inherits the root layout's "/",
        // which tells search engines it is a duplicate of the homepage.
        alternates: { canonical: `/practice/${id}` },
        openGraph: { title, description, url: `/practice/${id}`, type: 'article' },
    }
}
import { Header } from "@/components/Header"
import { PracticeQuestionClient } from "@/components/PracticeQuestionClient"
import { getUser, isAdmin as isAdminUser } from "@/lib/auth"
import { PracticeHistory } from "@/components/PracticeHistory"
import { hasActiveSubscription } from "@/lib/subscription"
import { freeRevisionsLeft } from "@/lib/practice-allowance"
import { getRubric } from "@/lib/ai/rubrics"
import Link from "next/link"
import { ChevronLeft } from "lucide-react"

const overallOf = (aiScore: string | null) => {
    try {
        const overall = Number(JSON.parse(aiScore || '{}')?.scores?.overall)
        return Number.isFinite(overall) ? overall : null
    } catch {
        return null
    }
}

export default async function QuestionPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const user = await getUser()
    // Every case is open to read. solutionText and sampleAnswer are the author's
    // reference answers for the grader and must never reach the browser, so they
    // are not selected here.
    const question = await prisma.practiceQuestion.findUnique({
        where: { id },
        select: { id: true, title: true, description: true, category: true },
    })

    if (!question) {
        return <div>Question not found</div>
    }

    // This user's own answers to this case, newest first.
    const submissionHistory = user
        ? await prisma.practiceSubmission.findMany({
              where: { userId: user.id, questionId: id },
              select: { id: true, answerText: true, aiScore: true, createdAt: true },
              orderBy: { createdAt: 'desc' },
              take: 20,
          })
        : []

    const latestSubmission = submissionHistory[0] || null
    const history = submissionHistory.map(s => ({
        id: s.id,
        answerText: s.answerText,
        aiScore: s.aiScore || undefined,
        createdAt: s.createdAt.toISOString()
    }))
    // Oldest first, for the "1 → 2 → 3" progress line.
    const scoreHistory = submissionHistory
        .map(s => overallOf(s.aiScore))
        .filter((s): s is number => s !== null)
        .reverse()

    const isPremium = await hasActiveSubscription()
    const isAdmin = isAdminUser(user)
    const hasFullAccess = isPremium || isAdmin
    // From the real subscription, not the admin flag: it must match what
    // submitAnswer will allow.
    const revisionsLeft = freeRevisionsLeft(submissionHistory.length, isPremium)

    const categoryQuestions = await prisma.practiceQuestion.findMany({
        where: { category: question.category },
        // title is needed so the results screen can name the next case.
        select: { id: true, difficulty: true, title: true }
    })

    const difficultyOrder: Record<string, number> = { 'easy': 1, 'Easy': 1, 'medium': 2, 'Medium': 2, 'hard': 3, 'Hard': 3 }
    categoryQuestions.sort((a, b) => {
        const orderA = difficultyOrder[a.difficulty] || 999
        const orderB = difficultyOrder[b.difficulty] || 999
        if (orderA !== orderB) return orderA - orderB
        return a.id.localeCompare(b.id) // Matches page.tsx sort
    })

    // The case that follows this one in the same category, so the results screen
    // can offer a real next step instead of leaving the user to navigate back.
    // Null on the last case of a category rather than wrapping around, which
    // would silently send someone back to a case they have already done.
    const currentIndex = categoryQuestions.findIndex(q => q.id === question.id)
    const next = currentIndex >= 0 ? categoryQuestions[currentIndex + 1] : undefined
    const nextCase = next ? { id: next.id, title: next.title } : null

    const steps = getRubric(question.category).dimensions

    return (
        <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
            <Header />
            <main className="container mx-auto px-4 py-16 max-w-7xl">
                <Link
                    href={`/practice?category=${question.category}`}
                    className="inline-flex items-center gap-2 text-sm font-bold text-gray-500 hover:text-blue-600 transition-colors mb-8 group"
                >
                    <ChevronLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
                    Back to Challenges
                </Link>
                <div className="grid md:grid-cols-3 gap-8">
                    {/* Left Column: Question Details */}
                    {/* The whole column is pinned, not just the problem card. Pinning only
                        the card let the attempts panel below it scroll up underneath the
                        card and vanish. A column taller than the screen scrolls on its own. */}
                    <div className="md:col-span-1">
                      <div className="space-y-6 md:sticky md:top-24 md:max-h-[calc(100vh-7rem)] md:overflow-y-auto md:overscroll-contain custom-scrollbar md:pr-1 md:pb-2">
                        <div className="bg-white dark:bg-gray-900 p-8 rounded-[2rem] border shadow-sm relative overflow-hidden">
                            <div className="mb-4">
                                <span className="text-[10px] font-black uppercase tracking-widest bg-gray-100 dark:bg-gray-800 px-3 py-1 rounded-full text-gray-500 border border-gray-200 dark:border-gray-700">
                                    {question.category.replace(/_/g, ' ')}
                                </span>
                            </div>
                            <h1 className="text-3xl font-black mb-6 leading-tight">{question.title}</h1>

                            <p className="text-gray-600 dark:text-gray-400 whitespace-pre-wrap leading-relaxed">
                                {question.description}
                            </p>

                            {/* The same six steps the answer is scored on. */}
                            <div className="mt-8 pt-6 border-t border-gray-100 dark:border-gray-800">
                                <h2 className="font-black text-sm uppercase tracking-widest text-gray-400 mb-4">How your answer is scored</h2>
                                <ol className="text-sm text-gray-600 dark:text-gray-400 space-y-2.5">
                                    {steps.map((step, i) => (
                                        <li key={step.key} className="flex items-start gap-2.5">
                                            <span className="w-5 h-5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-[10px] font-black flex items-center justify-center shrink-0 mt-px">
                                                {i + 1}
                                            </span>
                                            {step.label}
                                        </li>
                                    ))}
                                </ol>
                            </div>
                        </div>

                        <PracticeHistory history={history} />
                      </div>
                    </div>

                    {/* Right Column: Interaction Hub */}
                    <div className="md:col-span-2">
                        <PracticeQuestionClient
                            questionId={question.id}
                            questionTitle={question.title}
                            description={question.description}
                            userId={user?.id}
                            userEmail={user?.email}
                            userName={user?.firstName || user?.name || ''}
                            category={question.category}
                            isPremium={hasFullAccess}
                            nextCase={nextCase}
                            scoreHistory={scoreHistory}
                            revisionsLeft={revisionsLeft}
                            previousSubmission={latestSubmission ? {
                                answerText: latestSubmission.answerText,
                                aiScore: latestSubmission.aiScore || undefined,
                                createdAt: latestSubmission.createdAt.toISOString()
                            } : undefined}
                        />
                    </div>
                </div>
            </main>
        </div>
    )
}
