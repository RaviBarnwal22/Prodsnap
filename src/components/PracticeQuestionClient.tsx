'use client'

import { useState, useEffect } from 'react'
import { AnswerForm } from './AnswerForm'
import { createClient } from '@/lib/supabase/client'
import { Loader2, Sparkles, CheckCircle2, Clock, ChevronRight } from 'lucide-react'
import { PremiumUpgradeModal } from './PremiumUpgradeModal'
import { FREE_ATTEMPT_LIMIT } from '@/lib/constants'
import { scoreLabel } from '@/lib/practice-answer'
import type { AIEvaluationResponse } from '@/lib/ai/engine'
import { useAuth } from './AuthContext'

interface PracticeQuestionClientProps {
    questionId: string
    questionTitle: string
    category: string
    description: string
    userId?: string
    isPremium?: boolean
    /** Next case in this category, or null when this is the last one. */
    nextCase?: { id: string; title: string } | null
    userEmail?: string
    userName?: string
    previousSubmission?: {
        answerText: string
        aiScore?: string
        createdAt: string
    }
    /** Overall scores of this user's earlier answers to this case, oldest first. */
    scoreHistory?: number[]
    /** Free revisions left on this case; null when unlimited. */
    revisionsLeft?: number | null
}

export function PracticeQuestionClient({
    questionId,
    questionTitle,
    category,
    description,
    userId: initialUserId,
    isPremium: initialIsPremium = false,
    nextCase,
    userEmail,
    userName,
    previousSubmission: initialPreviousSubmission,
    scoreHistory = [],
    revisionsLeft = null,
}: PracticeQuestionClientProps) {
    const { openAuthModal } = useAuth()
    const [userId, setUserId] = useState<string | null>(initialUserId || null)
    const [isLoading, setIsLoading] = useState(true)
    const [hasStartedAttempt, setHasStartedAttempt] = useState(!!initialPreviousSubmission?.aiScore)
    const [elapsedTime, setElapsedTime] = useState(0)
    const [isFinished, setIsFinished] = useState(!!initialPreviousSubmission?.aiScore)
    const [isStarting, setIsStarting] = useState(false)
    const [startError, setStartError] = useState('')
    const [limitHit, setLimitHit] = useState(false)
    const [showUpgradeModal, setShowUpgradeModal] = useState(false)
    const previousSubmission = initialPreviousSubmission || null

    useEffect(() => {
        const checkAuth = async () => {
            const supabase = createClient()
            const { data: { session } } = await supabase.auth.getSession()
            setUserId(session?.user?.id || null)

            // Restore an unfinished answer (including its timer).
            if (typeof window !== 'undefined') {
                const draft = localStorage.getItem(`draft_${questionId}`) || localStorage.getItem('pending_answer')
                if (draft) {
                    try {
                        const parsed = JSON.parse(draft)
                        if (parsed.qId === questionId || parsed.questionId === questionId) {
                            if (parsed.elapsedTime) setElapsedTime(parsed.elapsedTime)
                            setHasStartedAttempt(true)
                        }
                    } catch (e) { console.error("Error restoring draft", e) }
                }
            }
            setIsLoading(false)
        }

        checkAuth()

        // Listen for auth state changes (crucial for modal login)
        const supabase = createClient()
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            setUserId(session?.user?.id || null)
        })

        return () => {
            subscription.unsubscribe()
        }
    }, [questionId])

    useEffect(() => {
        let interval: NodeJS.Timeout
        if (hasStartedAttempt && !isFinished) {
            interval = setInterval(() => {
                setElapsedTime((prev) => {
                    const nextTime = prev + 1
                    // Persist timer periodically
                    if (nextTime % 5 === 0) {
                        const draftKey = `draft_${questionId}`
                        const existing = localStorage.getItem(draftKey)
                        if (existing) {
                            try {
                                const parsed = JSON.parse(existing)
                                parsed.elapsedTime = nextTime
                                localStorage.setItem(draftKey, JSON.stringify(parsed))
                            } catch { /* ignore */ }
                        }
                    }
                    return nextTime
                })
            }, 1000)
        }
        return () => {
            if (interval) clearInterval(interval)
        }
    }, [hasStartedAttempt, isFinished, questionId])

    // 'cases' when the free cases are used up, so the prompt can say so; other
    // upgrade buttons (unlimited revisions or interviewer questions) pass nothing.
    const openUpgrade = (reason?: 'cases') => {
        setLimitHit(reason === 'cases')
        setShowUpgradeModal(true)
    }

    const handleStartAttempt = async () => {
        if (!userId) {
            // Guests can read the case, talk to the interviewer and write an
            // answer; scoring it needs an account.
            setHasStartedAttempt(true)
            return
        }

        setIsStarting(true)
        setStartError('')
        try {
            const res = await fetch('/api/start-attempt', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ questionId, category })
            })

            if (res.ok) {
                setHasStartedAttempt(true)
            } else {
                const data = await res.json().catch(() => ({}))
                if (data.error === 'Attempt limit reached') openUpgrade('cases')
                else setStartError(data.message || 'Could not start this case. Please refresh and try again.')
            }
        } catch (err) {
            console.error("Error starting attempt:", err)
            setStartError('Could not start this case. Please check your connection and try again.')
        } finally {
            setIsStarting(false)
        }
    }

    const handleRetry = () => {
        setElapsedTime(0)
        setIsFinished(false)
        setHasStartedAttempt(true) // Immediately start on retry
    }

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60)
        const secs = seconds % 60
        return `${mins}:${secs.toString().padStart(2, '0')}`
    }

    // Parsed once, defensively: a corrupt stored grade must not crash the page.
    let previousResult: AIEvaluationResponse | undefined
    try {
        previousResult = previousSubmission?.aiScore ? JSON.parse(previousSubmission.aiScore) : undefined
    } catch { previousResult = undefined }
    const previousOverallRaw = Number(previousResult?.scores?.overall)
    const previousOverall = Number.isFinite(previousOverallRaw) ? previousOverallRaw : null

    if (isLoading) {
        return (
            <div className="bg-white dark:bg-gray-900 p-8 rounded-2xl border shadow-sm flex items-center justify-center min-h-[400px]">
                <div className="flex flex-col items-center gap-4">
                    <Loader2 size={40} className="animate-spin text-blue-600" />
                    <span className="text-gray-500 font-medium">Preparing Case Simulation...</span>
                </div>
            </div>
        )
    }

    return (
        <div className="space-y-6">
            {/* Guest Banner */}
            {!userId && !hasStartedAttempt && (
                <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 p-6 rounded-[2rem] flex items-center justify-between gap-4 shadow-sm">
                    <div className="flex items-center gap-4">
                        <div className="bg-blue-600 text-white p-2 rounded-xl">
                            <Sparkles size={18} />
                        </div>
                        <p className="text-blue-800 dark:text-blue-200 text-sm font-medium">
                            Every case is free to read and practise. <strong>Sign in to get your answer scored.</strong>
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => openAuthModal()}
                        className="text-xs font-black uppercase tracking-widest text-blue-600 hover:underline shrink-0"
                    >
                        Sign In
                    </button>
                </div>
            )}

            {/* Previously Solved Banner */}
            {previousSubmission && !hasStartedAttempt && (
                <div className="p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl flex items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-center gap-3">
                        <CheckCircle2 size={20} className="text-green-600 dark:text-green-400" />
                        <span className="text-sm font-medium text-green-800 dark:text-green-200">
                            You&apos;ve answered this case{previousOverall !== null ? `. Last score: ${previousOverall}/5, ${scoreLabel(previousOverall)}.` : '.'}
                        </span>
                    </div>
                    {previousSubmission.aiScore && (
                        <button
                            onClick={() => {
                                setHasStartedAttempt(true);
                                setIsFinished(true);
                            }}
                            className="text-xs font-bold text-green-600 hover:text-green-700 bg-white px-3 py-1.5 rounded-lg border border-green-200 shadow-sm transition-all shrink-0"
                        >
                            View feedback &amp; revise
                        </button>
                    )}
                </div>
            )}

            {/* Start card, for a case not yet answered */}
            {!hasStartedAttempt && !previousSubmission && (
                <div className="bg-white dark:bg-gray-900 p-12 rounded-[2.5rem] border border-gray-100 dark:border-gray-800 shadow-2xl text-center relative overflow-hidden group">
                    <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-blue-600 to-indigo-600"></div>
                    <div className="absolute -right-20 -bottom-20 w-64 h-64 bg-blue-500/5 rounded-full blur-3xl group-hover:bg-blue-500/10 transition-colors"></div>

                    <div className="relative z-10">
                        <div className="w-20 h-20 bg-blue-50 dark:bg-blue-900/30 rounded-3xl flex items-center justify-center mb-8 mx-auto text-blue-600 dark:text-blue-400 transform group-hover:scale-110 transition-transform">
                            <Sparkles size={32} />
                        </div>
                        <h2 className="text-3xl font-black mb-4 tracking-tight">Ready to Solve?</h2>
                        <p className="text-gray-500 dark:text-gray-400 text-lg mb-10 leading-relaxed font-medium max-w-md mx-auto">
                            Like a real interview: ask your interviewer clarifying questions, answer in six guided steps, handle one follow-up question, then see your score on each step.
                        </p>

                        <div className="flex flex-col items-center gap-4">
                            <button
                                type="button"
                                onClick={handleStartAttempt}
                                disabled={isStarting}
                                className="w-full max-w-xs bg-blue-600 text-white py-4 rounded-2xl font-black text-lg hover:scale-[1.02] transition-all shadow-xl shadow-blue-500/20 flex items-center justify-center gap-2 cursor-pointer relative z-20"
                            >
                                {isStarting ? (
                                    <>
                                        <Loader2 size={20} className="animate-spin" />
                                        Preparing...
                                    </>
                                ) : (
                                    <>
                                        Start Simulation
                                        <ChevronRight size={20} />
                                    </>
                                )}
                            </button>
                            {startError && (
                                <p role="alert" className="text-sm text-red-600 dark:text-red-400 font-medium max-w-sm">{startError}</p>
                            )}
                            <div className="flex flex-wrap justify-center items-center gap-4 text-[10px] font-black uppercase tracking-widest text-gray-400">
                                <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-green-500" /> Guided steps</span>
                                <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-green-500" /> Follow-up question</span>
                                <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-green-500" /> Score per step</span>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Active Simulation */}
            {hasStartedAttempt && (
                <div className="space-y-6">
                    {/* Timer - only show when not finished */}
                    {!isFinished && (
                        <div className="p-4 bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800 rounded-2xl flex items-center justify-center gap-3">
                            <Clock size={20} className="text-gray-400" />
                            <span className="text-lg font-mono font-bold text-gray-600 dark:text-gray-300">
                                Time Elapsed: {formatTime(elapsedTime)}
                            </span>
                        </div>
                    )}

                    <AnswerForm
                        questionId={questionId}
                        questionTitle={questionTitle}
                        userId={userId || undefined}
                        category={category}
                        description={description}
                        elapsedTime={elapsedTime}
                        onSubmitted={() => setIsFinished(true)}
                        onRetry={handleRetry}
                        onUpgrade={openUpgrade}
                        previousSubmission={previousSubmission || undefined}
                        isPremium={initialIsPremium}
                        nextCase={nextCase}
                        scoreHistory={scoreHistory}
                        revisionsLeft={revisionsLeft}
                        initialResult={previousResult}
                    />
                </div>
            )}

            <PremiumUpgradeModal
                isOpen={showUpgradeModal}
                onClose={() => setShowUpgradeModal(false)}
                category={category}
                attemptsUsed={limitHit ? FREE_ATTEMPT_LIMIT : 0}
                userEmail={userEmail}
                userName={userName}
            />
        </div>
    )
}
