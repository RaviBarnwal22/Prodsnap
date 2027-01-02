'use client'

import { useState, useRef, useEffect, type RefObject } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { submitAnswer, submitPracticeFeedback, getFollowUpChallenge, askClarifyingQuestion, getInterviewerHint } from '@/app/actions'
import { Mic, MicOff, CheckCircle2, Info, Sparkles, BarChart3, MessageSquare, ArrowRight, ArrowLeft, Loader2, Clock, Lock, Target, RotateCcw, AlertTriangle, TrendingUp, Crown, ChevronDown } from 'lucide-react'
import type { AIEvaluationResponse } from '@/lib/ai/engine'
import { getRubric } from '@/lib/ai/rubrics'
import { countAnswerWords, joinSteps, splitSteps, scoreLabel, biggestGap, formFromText } from '@/lib/practice-answer'
import { MIN_ANSWER_WORDS, SHORT_ANSWER_WORDS, MAX_ANSWER_CHARS, MAX_FOLLOWUP_REPLY_CHARS, FREE_REVISIONS_PER_CASE, MAX_CLARIFYING_QUESTION_CHARS, GUEST_INTERVIEWER_DAILY_LIMIT, FREE_INTERVIEWER_QUESTIONS_PER_CASE, FREE_HINTS_PER_CASE } from '@/lib/constants'
import { PracticeFeedbackModal } from './PracticeFeedbackModal'
import { MentorSuggestionModal, mentorPromptSnoozed } from './MentorSuggestionModal'
import { ErrorModal } from './ErrorModal'
import { useAuth } from './AuthContext'

// The practice case as an interview: the interviewer invites clarifying
// questions, the candidate answers in the six steps the case is scored on, the
// interviewer asks one follow-up challenge, and only then comes the score,
// framed around the biggest gap and a revision.

type Graded = AIEvaluationResponse & { follow_up?: { question: string; reply: string } }
type FollowUpState =
    | { status: 'loading' }
    | { status: 'ready'; question: string }
    | { status: 'error'; message: string }

interface AnswerFormProps {
    questionId: string
    questionTitle: string
    userId?: string
    category: string
    description: string
    elapsedTime?: number
    onSubmitted?: () => void
    onRetry?: () => void
    /** Opens the upgrade prompt; 'cases' when the free cases are used up. */
    onUpgrade?: (reason?: 'cases') => void
    previousSubmission?: {
        answerText: string
        aiScore?: string
        createdAt: string
    }
    isPremium?: boolean
    initialResult?: Graded
    /** Next case in this category, or null when this is the last one. */
    nextCase?: { id: string; title: string } | null
    /** Overall scores of earlier answers to this case, oldest first. */
    scoreHistory?: number[]
    /** Free revisions left on this case; null when unlimited. */
    revisionsLeft?: number | null
}

const INTERVIEW_STAGES = ['Clarify', 'Answer', 'Follow-up', 'Score'] as const
const TARGET_COPY = 'Answers that score well here are usually 300–500 words and take 20–30 minutes.'
const OPENER = "Hi, I'll be your interviewer for this case. Before you answer, ask me anything you'd want to clarify in a real interview. Strong candidates usually ask two or three questions first."

const humanize = (key: string) => key.replaceAll('_', ' ').replace(/^\w/, c => c.toUpperCase())

type SavedAnswer = { answer: string; mode?: 'guided' | 'free' }

/** The saved draft for this case, else an answer typed before signing in, else ''. */
function readSavedAnswer(questionId: string): SavedAnswer {
    if (typeof window === 'undefined') return { answer: '' }
    try {
        for (const key of [`draft_${questionId}`, 'pending_answer']) {
            const raw = localStorage.getItem(key)
            if (!raw) continue
            const parsed = JSON.parse(raw)
            if ((parsed.qId === questionId || parsed.questionId === questionId) && typeof parsed.answer === 'string' && parsed.answer.trim()) {
                return { answer: parsed.answer, mode: parsed.mode === 'free' || parsed.mode === 'guided' ? parsed.mode : undefined }
            }
        }
    } catch (e) { console.error("Error restoring answer", e) }
    return { answer: '' }
}


const scoreTone = (s: number) => s >= 4 ? 'text-green-600 dark:text-green-400' : s >= 3 ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400'
const barTone = (s: number) => s >= 4 ? 'bg-green-500' : s >= 3 ? 'bg-amber-500' : s >= 2 ? 'bg-orange-500' : 'bg-red-500'

function InterviewStages({ current }: { current: number }) {
    return (
        <ol className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase tracking-widest" aria-label="Interview progress">
            {INTERVIEW_STAGES.map((stage, i) => (
                <li key={stage} className="flex items-center gap-1.5" aria-current={i === current ? 'step' : undefined}>
                    <span className={`px-2.5 py-1 rounded-full border ${i === current
                        ? 'bg-violet-600 border-violet-600 text-white'
                        : i < current
                            ? 'bg-violet-50 dark:bg-violet-900/20 border-violet-200 dark:border-violet-800 text-violet-600 dark:text-violet-300'
                            : 'border-gray-200 dark:border-gray-700 text-gray-400'}`}>
                        {i + 1}. {stage}
                    </span>
                    {i < INTERVIEW_STAGES.length - 1 && <span className="text-gray-300 dark:text-gray-600" aria-hidden="true">→</span>}
                </li>
            ))}
        </ol>
    )
}

export function AnswerForm({
    questionId,
    questionTitle,
    userId,
    category,
    description,
    elapsedTime = 0,
    onSubmitted,
    onRetry,
    onUpgrade,
    previousSubmission,
    isPremium = false,
    initialResult,
    nextCase,
    scoreHistory = [],
    revisionsLeft = null,
}: AnswerFormProps) {
    const { openAuthModal } = useAuth()
    const rubric = getRubric(category)
    const steps = rubric.dimensions
    const labels = steps.map(s => s.label)

    const [result, setResult] = useState<Graded | null>(initialResult || null)
    // Each screen (answer, follow-up, score) puts this ref on its outer element,
    // so moving between them scrolls to the form itself: on mobile the case text
    // sits above it, and scrolling to the top of the page showed that instead.
    const rootRef = useRef<HTMLDivElement>(null)
    const scrollToForm = () => setTimeout(() => rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    const feedbackTimerRef = useRef<NodeJS.Timeout | null>(null)
    const scrollHandlerRef = useRef<(() => void) | null>(null)

    // The answer: six guided boxes by default, or one box for those who prefer it.
    // Starts from an unfinished draft, or an answer typed before signing in. Read
    // during the first render rather than in an effect: this form only mounts in
    // the browser (PracticeQuestionClient shows a loader until after mount).
    const [initialForm] = useState(() => {
        const saved = readSavedAnswer(questionId)
        return formFromText(saved.answer, steps.length, saved.mode)
    })
    const [mode, setMode] = useState<'guided' | 'free'>(initialForm.mode)
    const [stepValues, setStepValues] = useState<string[]>(initialForm.stepValues)
    const [freeText, setFreeText] = useState(initialForm.freeText)
    // An earlier answer in the old single-box format, shown beside the six steps.
    const [referenceAnswer, setReferenceAnswer] = useState(initialForm.reference)
    const [activeStep, setActiveStep] = useState(0)
    const [focusStep, setFocusStep] = useState<number | null>(null)
    const [showShortWarning, setShowShortWarning] = useState(false)
    const modeRef = useRef(mode)
    const activeStepRef = useRef(activeStep)
    useEffect(() => { modeRef.current = mode }, [mode])
    useEffect(() => { activeStepRef.current = activeStep }, [activeStep])

    const answerText = mode === 'guided' ? joinSteps(labels, stepValues) : freeText
    const wordCount = countAnswerWords(answerText)
    const tooLong = answerText.length > MAX_ANSWER_CHARS

    // The interview around it.
    const [phase, setPhase] = useState<'answer' | 'followup'>('answer')
    const [followUp, setFollowUp] = useState<FollowUpState | null>(null)
    const [followUpReply, setFollowUpReply] = useState('')
    const [submittedAnswer, setSubmittedAnswer] = useState(previousSubmission?.answerText || '')
    const [scores, setScores] = useState<number[]>(scoreHistory)
    const [revisionsLeftNow, setRevisionsLeftNow] = useState<number | null>(revisionsLeft)
    const hasAnswered = scores.length > 0 || !!previousSubmission
    const revisionsUsedUp = hasAnswered && revisionsLeftNow === 0
    // The model answer waits behind a button until the candidate has revised
    // once, so the easy way to raise a score is not to paste it back in. It
    // opens by itself once they have two scores on this case or no revisions
    // left. A nudge, not a secret: the text is already in the response.
    const [showModelAnswer, setShowModelAnswer] = useState(false)
    const modelAnswerVisible = showModelAnswer || scores.length >= 2 || revisionsLeftNow === 0

    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [isRecording, setIsRecording] = useState(false)
    const [showFeedbackModal, setShowFeedbackModal] = useState(false)
    const [showMentorSuggestion, setShowMentorSuggestion] = useState(false)
    const [submissionCount, setSubmissionCount] = useState(0)
    const [submissionId, setSubmissionId] = useState<string | null>(null)
    const [showErrorModal, setShowErrorModal] = useState(false)
    const [loadingMessageIndex, setLoadingMessageIndex] = useState(0)
    const [npsScore, setNpsScore] = useState<number | null>(null)
    const [additionalFeedback, setAdditionalFeedback] = useState('')
    const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false)
    const [feedbackSubmitted, setFeedbackSubmitted] = useState(false)

    // Clarification Chat State
    const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'model', text: string }[]>([])
    const [chatInput, setChatInput] = useState('')
    const [isAsking, setIsAsking] = useState(false)
    const [chatOpen, setChatOpen] = useState(true)
    const [chatError, setChatError] = useState('')
    const [hintCount, setHintCount] = useState(0)
    const chatMessagesRef = useRef<HTMLDivElement>(null)

    // Once the inline interviewer scrolls out of view (the candidate is down in
    // step 4 or 5), a floating button opens the same conversation in a small
    // panel, so they can re-read an answer or ask again without scrolling up.
    const hubRef = useRef<HTMLDivElement>(null)
    const floatingMessagesRef = useRef<HTMLDivElement>(null)
    const [hubInView, setHubInView] = useState(true)
    const [floatingChatOpen, setFloatingChatOpen] = useState(false)

    const questionsAsked = chatMessages.filter(m => m.role === 'user').length
    const chatLimit = !userId ? GUEST_INTERVIEWER_DAILY_LIMIT : isPremium ? Infinity : FREE_INTERVIEWER_QUESTIONS_PER_CASE
    const chatAtLimit = questionsAsked >= chatLimit
    const hintLimit = isPremium ? Infinity : FREE_HINTS_PER_CASE
    const starterQuestions = rubric.clarifyingQuestions.filter(q => !chatMessages.some(m => m.role === 'user' && m.text === q))

    // Auto-scroll chat messages to bottom
    useEffect(() => {
        for (const el of [chatMessagesRef.current, floatingMessagesRef.current]) {
            if (el) el.scrollTop = el.scrollHeight
        }
    }, [chatMessages, isAsking, floatingChatOpen])

    // Track whether the inline interviewer is on screen. Re-attached whenever
    // the answer form is shown again (after a result, or leaving the follow-up).
    useEffect(() => {
        const el = hubRef.current
        if (!el || typeof IntersectionObserver === 'undefined') return
        const observer = new IntersectionObserver(([entry]) => {
            setHubInView(entry.isIntersecting)
            // Scrolled back up to the real thing: no need for the copy.
            if (entry.isIntersecting) setFloatingChatOpen(false)
        }, { rootMargin: '-80px 0px 0px 0px' })
        observer.observe(el)
        return () => observer.disconnect()
    }, [result, phase])

    useEffect(() => {
        if (!floatingChatOpen) return
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFloatingChatOpen(false) }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [floatingChatOpen])

    const loadingMessages = [
        "Reading your answer and the follow-up...",
        "Scoring each of the six steps...",
        "Finding your biggest gap...",
        "Writing specific feedback...",
        "Drafting a model answer...",
        "Almost ready with your score..."
    ]

    // Cycle through loading messages
    useEffect(() => {
        let interval: NodeJS.Timeout
        if (isSubmitting) {
            interval = setInterval(() => {
                setLoadingMessageIndex((prev) => (prev + 1) % loadingMessages.length)
            }, 3000)
        }
        return () => clearInterval(interval)
    }, [isSubmitting, loadingMessages.length])

    // Puts a previous answer back into the form (used when revising).
    const loadIntoForm = (text: string) => {
        const form = formFromText(text, steps.length)
        setMode(form.mode)
        setStepValues(form.stepValues)
        setFreeText(form.freeText)
        setReferenceAnswer(form.reference)
    }

    // An answer typed before signing in has been taken into the form (and the
    // draft) by now, so the hand-off copy can go.
    useEffect(() => {
        try {
            const pending = localStorage.getItem('pending_answer')
            if (pending && JSON.parse(pending).qId === questionId) localStorage.removeItem('pending_answer')
        } catch { /* storage blocked or corrupt: nothing to clean up */ }
    }, [questionId])

    // Keep the draft saved while writing (not while the score is showing, or a
    // scored answer would come back as a draft).
    useEffect(() => {
        if (typeof window === 'undefined' || result || !answerText.trim()) return
        localStorage.setItem(`draft_${questionId}`, JSON.stringify({
            qId: questionId,
            answer: answerText,
            mode,
            elapsedTime,
            updatedAt: new Date().toISOString()
        }))
    }, [answerText, mode, elapsedTime, questionId, result])

    // Dictation adds to whichever box was last focused.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognitionRef = useRef<any>(null)
    useEffect(() => {
        if (typeof window === 'undefined') return
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        if (SpeechRecognition) {
            const recognition = new SpeechRecognition()
            recognition.continuous = true
            recognition.interimResults = true

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            recognition.onresult = (event: any) => {
                let finalTranscript = ""
                for (let i = event.resultIndex; i < event.results.length; ++i) {
                    if (event.results[i].isFinal) {
                        finalTranscript += event.results[i][0].transcript
                    }
                }
                const chunk = finalTranscript.trim()
                if (!chunk) return
                const join = (prev: string) => prev + (prev && !/\s$/.test(prev) ? ' ' : '') + chunk
                if (modeRef.current === 'free') setFreeText(join)
                else setStepValues(prev => prev.map((v, i) => i === activeStepRef.current ? join(v) : v))
            }

            recognition.onend = () => setIsRecording(false)
            recognition.onerror = () => setIsRecording(false)
            recognitionRef.current = recognition
        }
        return () => recognitionRef.current?.stop()
    }, [])

    // Cleanup timers and listeners on unmount
    useEffect(() => {
        return () => {
            if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current)
            if (scrollHandlerRef.current) window.removeEventListener('scroll', scrollHandlerRef.current)
        }
    }, [])

    const handleGetHint = async () => {
        if (hintCount >= hintLimit || isAsking) return
        setIsAsking(true)
        setChatError('')
        try {
            const resp = await getInterviewerHint({
                questionTitle,
                questionDescription: description,
                history: chatMessages
            })

            if (resp.success && resp.text) {
                const cleanText = resp.text.replace(/^(\s*💡?\s*HINT\s*:?\s*)+/i, '').trim();
                setChatMessages([...chatMessages, { role: 'model', text: `💡 HINT: ${cleanText}` }])
                setHintCount(prev => prev + 1)
                setChatOpen(true)
            } else {
                setChatError(resp.error || "Failed to get hint")
            }
        } catch {
            setChatError("Something went wrong.")
        } finally {
            setIsAsking(false)
        }
    }

    const handleAskClarification = async (e?: React.FormEvent, customMsg?: string) => {
        if (e) e.preventDefault()
        const userMsg = customMsg || chatInput.trim()
        if (!userMsg || isAsking || chatAtLimit) return

        setChatInput('')
        setIsAsking(true)
        setChatError('')
        const newMessages = [...chatMessages, { role: 'user' as const, text: userMsg }]
        setChatMessages(newMessages)

        try {
            const history = newMessages.slice(0, -1).map(m => ({
                role: m.role,
                parts: [{ text: m.text }]
            }))

            const resp = await askClarifyingQuestion({
                questionTitle,
                questionDescription: description,
                userMessage: userMsg,
                history
            })

            if (resp.success && resp.text) {
                setChatMessages([...newMessages, { role: 'model', text: resp.text }])
            } else {
                setChatError(resp.error || "Failed to get response")
            }
        } catch {
            setChatError("Something went wrong. Please try again.")
        } finally {
            setIsAsking(false)
        }
    }

    const killFeedbackTriggers = () => {
        if (feedbackTimerRef.current) {
            clearTimeout(feedbackTimerRef.current)
            feedbackTimerRef.current = null
        }
        if (scrollHandlerRef.current) {
            window.removeEventListener('scroll', scrollHandlerRef.current)
            scrollHandlerRef.current = null
        }
        setShowFeedbackModal(false)
    }

    const toggleRecording = () => {
        if (isRecording) {
            recognitionRef.current?.stop()
            setIsRecording(false)
        } else {
            if (!recognitionRef.current) {
                alert("Speech recognition is not supported in this browser.")
                return
            }
            try {
                recognitionRef.current.start()
                setIsRecording(true)
            } catch (err) {
                console.error("Failed to start recognition", err)
            }
        }
    }

    const switchMode = () => {
        if (mode === 'guided') {
            const typed = joinSteps(labels, stepValues)
            // Nothing typed in the steps yet and an old answer on the side: the
            // single box picks up where that answer left off.
            if (!typed.trim() && referenceAnswer) {
                setFreeText(referenceAnswer)
                setReferenceAnswer('')
            } else {
                setFreeText(typed)
            }
            setMode('free')
        } else {
            const split = splitSteps(freeText, steps.length)
            setStepValues(split ?? steps.map((_, i) => (i === 0 ? freeText.trim() : '')))
            setMode('guided')
        }
    }

    const updateStep = (index: number, value: string) => {
        setStepValues(prev => prev.map((v, i) => (i === index ? value : v)))
        if (showShortWarning) setShowShortWarning(false)
    }

    const showError = (message: string) => {
        setError(message)
        setShowErrorModal(true)
    }

    // Step 3 of the interview: ask the server for one follow-up challenge.
    const requestFollowUp = async (confirmedShort = false) => {
        setError(null)
        if (!userId) {
            openAuthModal()
            return
        }
        if (wordCount < MIN_ANSWER_WORDS || tooLong || revisionsUsedUp) return
        if (wordCount < SHORT_ANSWER_WORDS && !confirmedShort) {
            setShowShortWarning(true)
            return
        }
        setShowShortWarning(false)
        setPhase('followup')
        setFollowUp({ status: 'loading' })
        setFollowUpReply('')
        scrollToForm()
        try {
            const res = await getFollowUpChallenge(questionId, answerText)
            if (res.success && res.challenge) {
                setFollowUp({ status: 'ready', question: res.challenge })
                return
            }
            if (res.limitReached) {
                setPhase('answer')
                setFollowUp(null)
                onUpgrade?.('cases')
                return
            }
            if (res.revisionLimitReached) setRevisionsLeftNow(0)
            if (res.tooShort || res.revisionLimitReached) {
                setPhase('answer')
                setFollowUp(null)
                setError(res.error || null)
                return
            }
            setFollowUp({ status: 'error', message: res.error || "The interviewer couldn't come up with a follow-up." })
        } catch {
            setFollowUp({ status: 'error', message: "Couldn't reach the interviewer." })
        }
    }

    // Step 4: score the answer, with the follow-up exchange if there was one.
    const submitForScoring = async (includeFollowUp: boolean) => {
        if (!userId) {
            openAuthModal()
            return
        }
        setIsSubmitting(true)
        setError(null)
        try {
            const chatContext = chatMessages.map(m => `${m.role.toUpperCase()}: ${m.text}`).join('\n')
            const exchange = includeFollowUp && followUp?.status === 'ready' && followUpReply.trim()
                ? { question: followUp.question, reply: followUpReply.trim() }
                : undefined
            const response = await submitAnswer(questionId, answerText, elapsedTime, chatContext, exchange)
            if (response.success && response.aiResponse) {
                if (typeof window !== 'undefined') {
                    localStorage.removeItem(`draft_${questionId}`)
                    localStorage.removeItem('pending_answer')
                }

                setSubmittedAnswer(answerText)
                setReferenceAnswer('')
                setResult(exchange ? { ...response.aiResponse, follow_up: exchange } : response.aiResponse)
                setScores(prev => [...prev, response.aiResponse.scores.overall])
                setRevisionsLeftNow(response.revisionsLeft ?? null)
                setSubmissionId(response.submissionId || null)
                setPhase('answer')
                setFollowUp(null)
                setFollowUpReply('')
                setFocusStep(null)
                if (onSubmitted) onSubmitted()

                scrollToForm()

                // Feedback Modal Logic: 30s delay + Scroll to bottom
                if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current)
                if (scrollHandlerRef.current) window.removeEventListener('scroll', scrollHandlerRef.current)

                feedbackTimerRef.current = setTimeout(() => {
                    const handleScrollCheck = () => {
                        // Check if user is near the bottom of the page (within 300px)
                        const isAtBottom = (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 300)

                        if (isAtBottom) {
                            setShowFeedbackModal(true)
                            if (scrollHandlerRef.current) {
                                window.removeEventListener('scroll', scrollHandlerRef.current)
                                scrollHandlerRef.current = null
                            }
                        }
                    }
                    scrollHandlerRef.current = handleScrollCheck
                    window.addEventListener('scroll', handleScrollCheck)
                    handleScrollCheck()

                    // Safety Fallback: If they stay on page for another 30s (total 60s), just show it
                    setTimeout(() => {
                        if (scrollHandlerRef.current) {
                            setShowFeedbackModal(true)
                            window.removeEventListener('scroll', scrollHandlerRef.current)
                            scrollHandlerRef.current = null
                        }
                    }, 30000)
                }, 30000)

                // Submission count for mentor suggestion
                try {
                    const countResponse = await fetch('/api/submission-count')
                    if (countResponse.ok) {
                        const countData = await countResponse.json()
                        setSubmissionCount(countData.count)
                        if (countData.shouldShowMentorSuggestion) {
                            if (!mentorPromptSnoozed()) {
                                setTimeout(() => setShowMentorSuggestion(true), 5000)
                            }
                        }
                    }
                } catch (err) { console.error(err) }
            } else if (response.limitReached) {
                setPhase('answer')
                onUpgrade?.('cases')
            } else if (response.revisionLimitReached || response.tooShort) {
                if (response.revisionLimitReached) setRevisionsLeftNow(0)
                setPhase('answer')
                setError(response.error || null)
            } else {
                // Includes a failed evaluation: nothing was saved or counted, and
                // the answer and follow-up reply are still on screen to resend.
                showError(response.error || "Submission failed")
            }
        } catch {
            showError("An unexpected error occurred.")
        } finally {
            setIsSubmitting(false)
        }
    }

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60)
        const secs = seconds % 60
        return `${mins}:${secs.toString().padStart(2, '0')}`
    }

    const modals = (
        <>
            <PracticeFeedbackModal
                isOpen={showFeedbackModal}
                onClose={() => setShowFeedbackModal(false)}
                onSubmit={async (data) => {
                    await submitPracticeFeedback({ ...data, submissionId: submissionId || undefined })
                }}
            />
            <MentorSuggestionModal
                isOpen={showMentorSuggestion}
                onClose={() => setShowMentorSuggestion(false)}
                completedSessions={submissionCount}
            />
            <ErrorModal
                isOpen={showErrorModal}
                onClose={() => setShowErrorModal(false)}
                errorMessage={error || undefined}
            />
        </>
    )

    const revisionNote = revisionsLeftNow === null
        ? 'Revise as many times as you like.'
        : revisionsLeftNow > 0
            ? `Revising is free: ${revisionsLeftNow} of ${FREE_REVISIONS_PER_CASE} revisions left on this case.`
            : `You've used your ${FREE_REVISIONS_PER_CASE} free revisions on this case.`

    // ---------------------------------------------------------------- results
    if (result) {
        const rubricKeys = steps.map(s => s.key)
        // Grades from before per-category rubrics carry other keys; show those as they are.
        const keys = rubricKeys.every(k => k in result.scores)
            ? rubricKeys
            : Object.keys(result.scores).filter(k => k !== 'overall')
        const stepFor = (key: string) => steps.find(s => s.key === key)
        const overall = Number(result.scores.overall) || 0
        const gap = biggestGap(result.scores, keys)
        const gapStep = gap ? stepFor(gap.key) : undefined
        const allStrong = !!gap && gap.score >= 4
        const gapAnalysis = gap ? result.detailed_analysis?.[gap.key] : undefined
        const answerSections = splitSteps(submittedAnswer, steps.length)

        const handleRevise = () => {
            killFeedbackTriggers()
            // Start from what is already in the form (the answer just scored, or a
            // revision in progress); otherwise from the last scored answer.
            if (!answerText.trim()) loadIntoForm(submittedAnswer)
            const index = gap ? rubricKeys.indexOf(gap.key) : -1
            setFocusStep(index >= 0 && !allStrong ? index : null)
            if (index >= 0) setActiveStep(index)
            setResult(null)
            setPhase('answer')
            setError(null)
            setShowShortWarning(false)
            if (onRetry) onRetry()
            if (index >= 0 && !allStrong) {
                setTimeout(() => document.getElementById(`step-${index}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80)
            }
        }

        return (
            <div ref={rootRef} className="space-y-6 scroll-mt-24">
                <div className="bg-white dark:bg-gray-900 border rounded-2xl p-6 md:p-8 space-y-8 shadow-sm">
                    <InterviewStages current={3} />

                    {/* Score, in words as well as a number, and progress on this case */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-gray-100 dark:border-gray-800 pb-6">
                        <div className="flex items-center gap-5">
                            <div className={`text-5xl font-black tracking-tight ${scoreTone(overall)}`}>
                                {overall}<span className="text-2xl text-gray-300 dark:text-gray-600">/5</span>
                            </div>
                            <div>
                                <p className="text-xs font-black uppercase tracking-widest text-gray-400">Your score</p>
                                <p className={`text-xl font-black ${scoreTone(overall)}`}>{scoreLabel(overall)}</p>
                            </div>
                        </div>
                        <div className="flex flex-col items-start md:items-end gap-2">
                            {scores.length >= 2 && (
                                <div className="flex items-center gap-2 flex-wrap" aria-label="Your scores on this case, oldest first">
                                    <TrendingUp size={16} className="text-violet-500" />
                                    <span className="text-xs font-bold text-gray-500">Your progress:</span>
                                    {scores.map((s, i) => (
                                        <span key={i} className="flex items-center gap-2">
                                            <span className={`text-sm font-black ${i === scores.length - 1 ? scoreTone(s) : 'text-gray-400'}`}>{s}</span>
                                            {i < scores.length - 1 && <span className="text-gray-300" aria-hidden="true">→</span>}
                                        </span>
                                    ))}
                                </div>
                            )}
                            {elapsedTime > 0 && (
                                <div className="bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-800 px-3 py-1.5 rounded-xl flex items-center gap-2">
                                    <Clock size={14} className="text-violet-600 dark:text-violet-400" />
                                    <span className="text-xs font-bold text-violet-800 dark:text-violet-200">Time: {formatTime(elapsedTime)}</span>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* The one thing to fix next */}
                    {gap && (
                        <div className="rounded-2xl border-2 border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-900/10 p-6 space-y-4">
                            {allStrong ? (
                                <div className="flex items-start gap-3">
                                    <CheckCircle2 size={22} className="text-green-600 shrink-0 mt-0.5" />
                                    <p className="text-gray-800 dark:text-gray-200 font-medium leading-relaxed">
                                        Interview-ready on every step. Try the next case, or revise to push for a 5.
                                    </p>
                                </div>
                            ) : (
                                <>
                                    <div className="flex items-start gap-3">
                                        <Target size={22} className="text-amber-600 shrink-0 mt-0.5" />
                                        <div className="space-y-2">
                                            <p className="text-gray-900 dark:text-white font-black leading-snug">
                                                You scored {overall}/5. Your biggest gap: {gapStep?.label ?? humanize(gap.key)} ({gap.score}/5, {scoreLabel(gap.score).toLowerCase()}).
                                            </p>
                                            {gapAnalysis && (
                                                <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">{gapAnalysis}</p>
                                            )}
                                            {gapStep && (
                                                <p className="text-sm font-bold text-amber-800 dark:text-amber-300">
                                                    Next: {gapStep.fix} Then resubmit.
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </>
                            )}

                            <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between pt-1">
                                <p className="text-xs font-bold text-gray-500 dark:text-gray-400">{revisionNote}</p>
                                {revisionsLeftNow === 0 ? (
                                    <button
                                        type="button"
                                        onClick={() => onUpgrade?.()}
                                        className="bg-gradient-to-r from-amber-500 to-orange-500 text-white px-5 py-3 rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20"
                                    >
                                        <Crown size={16} />
                                        Go Premium for unlimited revisions
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={handleRevise}
                                        className="bg-violet-600 hover:bg-violet-700 text-white px-5 py-3 rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-violet-600/20 transition-all"
                                    >
                                        <RotateCcw size={16} />
                                        Revise your answer
                                    </button>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Score per step */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {keys.map((key) => {
                            const score = Number(result.scores[key]) || 0
                            const analysis = result.detailed_analysis?.[key]
                            return (
                                <div key={key} className={`p-5 rounded-2xl border ${gap && key === gap.key && !allStrong ? 'border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-900/10' : 'border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50'}`}>
                                    <div className="flex justify-between items-baseline gap-3 mb-2">
                                        <span className="text-sm font-black text-gray-900 dark:text-white">{stepFor(key)?.label ?? humanize(key)}</span>
                                        <span className={`text-sm font-black whitespace-nowrap ${scoreTone(score)}`}>{score}/5 · {scoreLabel(score)}</span>
                                    </div>
                                    <div className="h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 mb-3" aria-hidden="true">
                                        <div className={`h-1.5 rounded-full ${barTone(score)}`} style={{ width: `${(score / 5) * 100}%` }} />
                                    </div>
                                    {analysis && (
                                        <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">{analysis}</p>
                                    )}
                                </div>
                            )
                        })}
                    </div>

                    {/* Summary */}
                    <div className="bg-gradient-to-r from-violet-600 to-indigo-700 p-6 rounded-2xl text-white shadow-lg">
                        <h4 className="font-black text-sm uppercase tracking-wider mb-3">Interviewer&apos;s summary</h4>
                        <p className="text-violet-50 leading-relaxed font-medium">{result.feedback}</p>
                    </div>

                    {/* The follow-up, as it happened */}
                    {result.follow_up && (
                        <div className="bg-gray-50 dark:bg-gray-800/50 p-6 rounded-2xl border border-gray-100 dark:border-gray-800 space-y-3">
                            <h4 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                <MessageSquare size={18} className="text-violet-500" />
                                The follow-up
                            </h4>
                            <p className="text-sm text-gray-700 dark:text-gray-300"><span className="font-bold">Interviewer:</span> {result.follow_up.question}</p>
                            <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap"><span className="font-bold">You:</span> {result.follow_up.reply}</p>
                        </div>
                    )}

                    {/* User's Answer */}
                    <div className="bg-gray-50 dark:bg-gray-800/50 p-6 rounded-2xl border border-gray-100 dark:border-gray-800">
                        <h4 className="font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                            <Info size={18} className="text-gray-400" />
                            Your answer
                        </h4>
                        {answerSections ? (
                            <div className="space-y-3">
                                {answerSections.map((text, i) => text && (
                                    <div key={i}>
                                        <p className="text-xs font-black uppercase tracking-widest text-gray-400 mb-1">{i + 1}. {labels[i]}</p>
                                        <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-wrap">{text}</p>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-wrap">{submittedAnswer}</p>
                        )}
                    </div>

                    {/* Gold Standard Solution */}
                    {result.improved_example && (
                        <div className="border-2 border-amber-100 dark:border-amber-900/30 rounded-[2rem] overflow-hidden">
                            <div className="bg-amber-50 dark:bg-amber-900/20 px-8 py-6 border-b border-amber-100 dark:border-amber-900/30 flex items-center gap-3">
                                <div className="bg-amber-500 text-white p-2 rounded-xl">
                                    <Sparkles size={20} />
                                </div>
                                <div>
                                    <h4 className="font-black text-lg text-amber-900 dark:text-amber-100">Model answer</h4>
                                    <p className="text-xs text-amber-700 dark:text-amber-400 font-bold uppercase tracking-widest">What a strong answer looks like</p>
                                </div>
                            </div>
                            {modelAnswerVisible ? (
                                <div className="p-8 bg-white dark:bg-gray-900">
                                    <p className="text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-wrap font-medium">
                                        {result.improved_example}
                                    </p>
                                </div>
                            ) : (
                                <div className="p-8 bg-white dark:bg-gray-900 text-center">
                                    <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed max-w-md mx-auto mb-5">
                                        Try one revision first. Closing the gap yourself is what sticks in a real interview. The model answer opens automatically after you resubmit.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => setShowModelAnswer(true)}
                                        className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100 rounded-2xl px-5 py-3 font-bold text-sm hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-all"
                                    >
                                        Show model answer
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {/* What to do next. Above the survey on purpose, so finishing a
                        case is never a dead end. */}
                    <div className="bg-gradient-to-br from-violet-50 to-blue-50 dark:from-violet-900/20 dark:to-blue-900/20 border border-violet-100 dark:border-violet-900/40 rounded-3xl p-6 md:p-7">
                        <p className="text-xs font-black uppercase tracking-widest text-violet-600 dark:text-violet-400 mb-4">
                            What next?
                        </p>

                        <div className="grid sm:grid-cols-2 gap-3">
                            {nextCase ? (
                                <Link
                                    href={`/practice/${nextCase.id}`}
                                    className="sm:col-span-2 group bg-gradient-to-r from-violet-600 to-blue-600 text-white rounded-2xl px-5 py-4 font-bold flex items-center justify-between gap-3 hover:shadow-lg hover:shadow-violet-500/25 transition-all"
                                >
                                    <span className="min-w-0">
                                        <span className="block text-[11px] uppercase tracking-widest opacity-80 font-black">
                                            Next case
                                        </span>
                                        <span className="block truncate">{nextCase.title}</span>
                                    </span>
                                    <ArrowRight size={20} className="shrink-0 group-hover:translate-x-0.5 transition-transform" />
                                </Link>
                            ) : (
                                <Link
                                    href="/practice"
                                    className="sm:col-span-2 group bg-gradient-to-r from-violet-600 to-blue-600 text-white rounded-2xl px-5 py-4 font-bold flex items-center justify-between gap-3 hover:shadow-lg hover:shadow-violet-500/25 transition-all"
                                >
                                    <span>
                                        <span className="block text-[11px] uppercase tracking-widest opacity-80 font-black">
                                            Category complete
                                        </span>
                                        <span className="block">Pick your next case</span>
                                    </span>
                                    <ArrowRight size={20} className="shrink-0 group-hover:translate-x-0.5 transition-transform" />
                                </Link>
                            )}

                            {revisionsLeftNow !== 0 && (
                                <button
                                    type="button"
                                    onClick={handleRevise}
                                    className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-2xl px-5 py-3.5 font-bold text-sm hover:border-violet-300 dark:hover:border-violet-700 transition-all flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <RotateCcw size={16} />
                                    Revise this answer
                                </button>
                            )}

                            <Link
                                href="/practice"
                                className={`${revisionsLeftNow === 0 ? 'sm:col-span-2 ' : ''}bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-2xl px-5 py-3.5 font-bold text-sm hover:border-violet-300 dark:hover:border-violet-700 transition-all flex items-center justify-center gap-2`}
                            >
                                <BarChart3 size={16} />
                                All cases
                            </Link>
                        </div>
                    </div>

                    {/* Detailed Experience Feedback */}
                    <div className="bg-white dark:bg-gray-800 border-2 border-dashed border-gray-100 dark:border-gray-700 rounded-3xl p-8 space-y-8">
                        {feedbackSubmitted ? (
                            <div className="text-center py-4 space-y-2">
                                <div className="bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4">
                                    <CheckCircle2 size={24} />
                                </div>
                                <h4 className="text-lg font-black text-gray-900 dark:text-white">Feedback Received!</h4>
                                <p className="text-sm text-gray-500 font-medium">Thank you for helping us improve our AI evaluations.</p>
                            </div>
                        ) : (
                            <>
                                <div className="space-y-6">
                                    <div className="text-center md:text-left">
                                        <h4 className="text-lg font-black text-gray-900 dark:text-white">Rate your experience</h4>
                                        <p className="text-sm text-gray-500 font-medium mt-1">How likely is it that you would recommend Prodsnap to a friend?</p>
                                    </div>

                                    {/* NPS Score Buttons 0-10 */}
                                    <div className="flex flex-wrap justify-center md:justify-start gap-2">
                                        {[...Array(11)].map((_, i) => (
                                            <button
                                                key={i}
                                                type="button"
                                                onClick={() => setNpsScore(i)}
                                                className={`w-10 h-10 rounded-xl text-sm font-black transition-all flex items-center justify-center border-2 ${npsScore === i
                                                    ? 'bg-violet-600 border-violet-600 text-white shadow-lg shadow-violet-600/20 scale-110'
                                                    : 'bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800 text-gray-400 hover:border-violet-200 hover:text-violet-600'
                                                    }`}
                                            >
                                                {i}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="flex justify-between text-[10px] font-black uppercase tracking-widest text-gray-400 px-1">
                                        <span>Not Likely</span>
                                        <span>Extremely Likely</span>
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    <label htmlFor="practice-feedback" className="text-sm font-black text-gray-700 dark:text-gray-300 flex items-center gap-2">
                                        <MessageSquare size={16} className="text-violet-600" />
                                        Any additional feedback for the AI or the platform?
                                    </label>
                                    <textarea
                                        id="practice-feedback"
                                        value={additionalFeedback}
                                        onChange={(e) => setAdditionalFeedback(e.target.value)}
                                        placeholder="What did the AI get right? What could be improved?"
                                        className="w-full bg-gray-50 dark:bg-gray-900/50 border-2 border-gray-100 dark:border-gray-800 rounded-2xl p-4 text-sm font-medium focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 transition-all outline-none min-h-[100px]"
                                    />
                                </div>

                                <button
                                    type="button"
                                    disabled={npsScore === null || isSubmittingFeedback}
                                    onClick={async () => {
                                        if (npsScore === null) return
                                        setIsSubmittingFeedback(true)
                                        const res = await submitPracticeFeedback({
                                            npsScore,
                                            comments: additionalFeedback,
                                            experience: npsScore >= 8 ? 'Good' : npsScore >= 5 ? 'Average' : 'Poor',
                                            submissionId: submissionId || undefined
                                        })
                                        setIsSubmittingFeedback(false)
                                        if (res.success) {
                                            setFeedbackSubmitted(true)
                                        }
                                    }}
                                    className="w-full bg-violet-600 hover:bg-violet-700 disabled:bg-gray-200 dark:disabled:bg-gray-800 text-white py-4 rounded-xl font-black transition-all shadow-lg shadow-violet-600/20 flex items-center justify-center gap-2"
                                >
                                    {isSubmittingFeedback ? (
                                        <Loader2 className="animate-spin" size={18} />
                                    ) : (
                                        'Submit Feedback'
                                    )}
                                </button>
                            </>
                        )}
                    </div>
                </div>
                {modals}
            </div>
        )
    }

    const evaluatingOverlay = (
        <AnimatePresence>
            {isSubmitting && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 z-50 rounded-2xl bg-white/80 dark:bg-gray-900/80 backdrop-blur-md flex flex-col items-center justify-center p-8 text-center"
                >
                    <Loader2 className="animate-spin text-violet-600 mb-4" size={48} />
                    <h3 className="text-xl font-black text-gray-900 dark:text-white">Scoring your answer</h3>
                    <p className="text-violet-600 font-bold mt-2">{loadingMessages[loadingMessageIndex]}</p>
                </motion.div>
            )}
        </AnimatePresence>
    )

    // --------------------------------------------------------------- follow-up
    if (phase === 'followup') {
        const replyWords = countAnswerWords(followUpReply)
        return (
            <div ref={rootRef} className="relative scroll-mt-24">
                {evaluatingOverlay}
                <div className="bg-white dark:bg-gray-900 border rounded-2xl p-6 md:p-8 space-y-6 shadow-sm">
                    <InterviewStages current={2} />

                    <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-violet-600 text-white flex items-center justify-center shrink-0">
                            <MessageSquare size={18} />
                        </div>
                        <div className="bg-gray-100 dark:bg-gray-800 rounded-2xl rounded-tl-sm p-4 text-gray-800 dark:text-gray-200 font-medium leading-relaxed max-w-[90%]" aria-live="polite">
                            {followUp?.status === 'loading' && (
                                <span className="flex items-center gap-2 text-gray-500">
                                    <Loader2 size={16} className="animate-spin" />
                                    Your interviewer is reading your answer...
                                </span>
                            )}
                            {followUp?.status === 'ready' && (
                                <>
                                    <span className="block text-[10px] font-black uppercase tracking-widest text-violet-600 mb-1">One follow-up before your score</span>
                                    {followUp.question}
                                </>
                            )}
                            {followUp?.status === 'error' && (
                                <span className="text-gray-600 dark:text-gray-400">{followUp.message} You can still get your score.</span>
                            )}
                        </div>
                    </div>

                    {followUp?.status === 'ready' && (
                        <div className="space-y-2">
                            <label htmlFor="followup-reply" className="text-sm font-black text-gray-700 dark:text-gray-300">Your reply</label>
                            <textarea
                                id="followup-reply"
                                value={followUpReply}
                                onChange={(e) => setFollowUpReply(e.target.value)}
                                maxLength={MAX_FOLLOWUP_REPLY_CHARS}
                                placeholder="Answer as you would out loud: what changes in your plan, and what do you give up?"
                                className="w-full min-h-[140px] p-4 border rounded-2xl focus:ring-4 focus:ring-violet-500/10 focus:border-violet-600 outline-none dark:bg-gray-800 dark:border-gray-700 font-medium leading-relaxed resize-y"
                            />
                            <p className="text-xs text-gray-400">A few sentences is enough. Your reply counts towards your score.</p>
                        </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <button
                            type="button"
                            onClick={() => { setPhase('answer'); setFollowUp(null) }}
                            className="text-sm font-bold text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 flex items-center gap-1.5"
                        >
                            <ArrowLeft size={16} />
                            Back to my answer
                        </button>
                        <div className="flex flex-col sm:flex-row gap-3">
                            {followUp?.status !== 'loading' && (
                                <button
                                    type="button"
                                    onClick={() => submitForScoring(false)}
                                    disabled={isSubmitting}
                                    className="px-5 py-3 rounded-xl font-bold text-sm text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:border-violet-300 transition-all"
                                >
                                    {followUp?.status === 'error' ? 'Get my score' : 'Skip and get my score'}
                                </button>
                            )}
                            {followUp?.status === 'ready' && (
                                <button
                                    type="button"
                                    onClick={() => submitForScoring(true)}
                                    disabled={isSubmitting || replyWords < 3}
                                    className="bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white px-6 py-3 rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-blue-500/20 transition-all"
                                >
                                    Submit for scoring
                                    <ArrowRight size={16} />
                                </button>
                            )}
                        </div>
                    </div>
                </div>
                {modals}
            </div>
        )
    }

    // ------------------------------------------------------------------ answer
    const stage = wordCount > 0 ? 1 : 0
    const countTone = wordCount < MIN_ANSWER_WORDS ? 'text-red-500' : wordCount < SHORT_ANSWER_WORDS ? 'text-amber-600' : wordCount < 300 ? 'text-blue-600' : 'text-green-600'
    const countBar = wordCount < MIN_ANSWER_WORDS ? 'bg-red-400' : wordCount < SHORT_ANSWER_WORDS ? 'bg-amber-400' : wordCount < 300 ? 'bg-blue-500' : 'bg-green-500'
    const canSubmit = wordCount >= MIN_ANSWER_WORDS && !tooLong && !revisionsUsedUp

    // Shared by the inline interviewer and the floating panel. Plain render
    // helpers rather than components, so the input keeps focus across renders.
    const hintButton = () => (
        <button
            type="button"
            onClick={(e) => { e.stopPropagation(); if (userId) handleGetHint(); else openAuthModal(); }}
            disabled={userId ? (hintCount >= hintLimit || isAsking) : false}
            className="bg-violet-600 text-white px-3 py-1 rounded-lg text-[10px] font-black disabled:opacity-30 flex items-center gap-1"
        >
            {!userId && <Lock size={10} />}
            {isPremium ? "Get Hint" : (hintCount === 0 ? "Get Hint" : `${Math.max(0, FREE_HINTS_PER_CASE - hintCount)} Hints Left`)}
        </button>
    )

    const chatBody = (listRef: RefObject<HTMLDivElement | null>, listHeight: string, live: boolean) => (
        <div className="p-4 space-y-4 relative">
            <div ref={listRef} className={`${listHeight} overflow-y-auto space-y-3 scroll-smooth`} aria-live={live ? 'polite' : undefined}>
                <div className="flex justify-start">
                    <div className="p-3 rounded-2xl text-xs font-medium max-w-[85%] bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                        {OPENER}
                    </div>
                </div>
                {chatMessages.map((msg, i) => (
                    <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`p-3 rounded-2xl text-xs font-medium max-w-[85%] ${msg.role === 'user' ? 'bg-violet-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'}`}>
                            {msg.text}
                        </div>
                    </div>
                ))}
                {isAsking && (
                    <div className="flex justify-start">
                        <div className="p-3 rounded-2xl text-xs bg-gray-100 dark:bg-gray-800 text-gray-400 flex items-center gap-2">
                            <Loader2 size={12} className="animate-spin" /> Thinking...
                        </div>
                    </div>
                )}
            </div>

            {/* Starter questions, so the first one is one tap away */}
            {!chatAtLimit && questionsAsked < 3 && starterQuestions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {starterQuestions.map(q => (
                        <button
                            key={q}
                            type="button"
                            onClick={() => handleAskClarification(undefined, q)}
                            disabled={isAsking}
                            className="text-[11px] font-bold px-3 py-1.5 rounded-full border border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300 bg-white dark:bg-gray-900 hover:bg-violet-50 dark:hover:bg-violet-900/30 disabled:opacity-50 transition-all"
                        >
                            {q}
                        </button>
                    ))}
                </div>
            )}

            {chatError && <p role="alert" className="text-[11px] text-red-500 font-medium">{chatError}</p>}

            {chatAtLimit && (
                <div className="bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-800 p-3 rounded-xl text-center">
                    <p className="text-xs font-bold text-violet-700 dark:text-violet-300 mb-2">
                        {!userId ? "You've used all 5 guest questions." : "You've used all 10 questions for this case."}
                    </p>
                    <button
                        type="button"
                        onClick={() => { if (!userId) openAuthModal(); else onUpgrade?.() }}
                        className="text-[10px] font-black uppercase bg-violet-600 text-white px-4 py-1.5 rounded-lg hover:shadow-lg transition-all"
                    >
                        {!userId ? "Sign In for 10 More" : "Upgrade for Unlimited"}
                    </button>
                </div>
            )}
            {!isPremium && questionsAsked > 0 && !chatAtLimit && (
                <p className="text-[10px] text-gray-400 text-center">
                    {chatLimit - questionsAsked} questions remaining
                </p>
            )}
            <div className="flex gap-2">
                <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && chatInput.trim()) {
                            e.preventDefault()
                            handleAskClarification()
                        }
                    }}
                    maxLength={MAX_CLARIFYING_QUESTION_CHARS}
                    disabled={chatAtLimit}
                    aria-label="Ask the interviewer a clarifying question"
                    placeholder={chatAtLimit ? "Limit reached..." : "Ask a clarifying question..."}
                    className="flex-1 px-4 py-2 bg-gray-50 dark:bg-gray-800 border-2 border-gray-100 dark:border-gray-700 rounded-xl text-xs outline-none disabled:opacity-50"
                />
                <button type="button" aria-label="Send question" onClick={() => handleAskClarification()} disabled={!chatInput.trim() || isAsking || chatAtLimit} className="p-2 bg-violet-600 text-white rounded-xl disabled:opacity-50"><ArrowRight size={18} /></button>
            </div>
        </div>
    )

    return (
        <div ref={rootRef} className="relative scroll-mt-24">
            {evaluatingOverlay}

            {/* Floating interviewer: appears once the inline one is off screen */}
            {!hubInView && !floatingChatOpen && (
                <button
                    type="button"
                    onClick={() => setFloatingChatOpen(true)}
                    className="fixed bottom-4 right-4 z-40 flex items-center gap-2 bg-violet-600 hover:bg-violet-700 text-white pl-3 pr-4 py-2.5 rounded-full shadow-lg shadow-violet-500/30 text-sm font-bold transition-colors"
                >
                    <MessageSquare size={16} />
                    Interviewer
                    {questionsAsked > 0 && (
                        <span className="text-violet-200 font-semibold">· {questionsAsked} {questionsAsked === 1 ? 'question' : 'questions'}</span>
                    )}
                </button>
            )}
            {!hubInView && floatingChatOpen && (
                <div
                    role="dialog"
                    aria-label="Your interviewer"
                    className="fixed z-40 inset-x-3 bottom-3 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[380px] max-h-[75vh] flex flex-col bg-white dark:bg-gray-900 border border-violet-100 dark:border-violet-900/40 rounded-2xl shadow-2xl overflow-hidden"
                >
                    <div className="p-3 pl-4 bg-violet-50/70 dark:bg-violet-950/30 flex items-center justify-between gap-2 border-b border-violet-100 dark:border-violet-900/30">
                        <div className="flex items-center gap-2">
                            <MessageSquare className="text-violet-600" size={16} />
                            <h4 className="text-xs font-black uppercase text-violet-900 dark:text-violet-100">Your interviewer</h4>
                        </div>
                        <div className="flex items-center gap-1">
                            {hintButton()}
                            <button
                                type="button"
                                onClick={() => setFloatingChatOpen(false)}
                                aria-label="Close the interviewer"
                                className="p-1.5 rounded-full hover:bg-violet-100 dark:hover:bg-violet-900/40 text-gray-500"
                            >
                                <ChevronDown size={18} />
                            </button>
                        </div>
                    </div>
                    <div className="overflow-y-auto">
                        {chatBody(floatingMessagesRef, "max-h-[40vh]", true)}
                    </div>
                </div>
            )}

            <div className="space-y-6">
                <InterviewStages current={stage} />

                {/* Interviewer Hub: open by default, and the interviewer speaks first */}
                <div ref={hubRef} className="bg-white dark:bg-gray-900 border rounded-2xl overflow-hidden shadow-sm border-violet-100 dark:border-violet-900/30">
                    <div
                        onClick={() => setChatOpen(!chatOpen)}
                        className="p-4 bg-violet-50/50 dark:bg-violet-950/10 flex items-center justify-between cursor-pointer border-b border-violet-100 dark:border-violet-900/30"
                    >
                        <div className="flex items-center gap-3">
                            <MessageSquare className="text-violet-600" size={18} />
                            <h4 className="text-xs font-black uppercase text-violet-900 dark:text-violet-100">Your interviewer</h4>
                        </div>
                        {hintButton()}
                    </div>
                    {chatOpen && chatBody(chatMessagesRef, "max-h-[260px]", !floatingChatOpen)}
                </div>

                {/* The answer, in the six steps it is scored on */}
                <div className="bg-white dark:bg-gray-900 border rounded-2xl p-5 md:p-6 space-y-5 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div>
                            <h3 className="text-lg font-black text-gray-900 dark:text-white">Your answer</h3>
                            <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">{TARGET_COPY}</p>
                        </div>
                        <button
                            type="button"
                            onClick={switchMode}
                            className="text-xs font-bold text-violet-600 dark:text-violet-400 hover:underline whitespace-nowrap self-start"
                        >
                            {mode === 'guided' ? 'Write in one box instead' : 'Use the six guided steps'}
                        </button>
                    </div>

                    {focusStep !== null && mode === 'free' && steps[focusStep] && (
                        <p className="text-sm font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-3">
                            Your biggest gap last time was {steps[focusStep].label}. {steps[focusStep].fix}
                        </p>
                    )}

                    {mode === 'guided' && referenceAnswer && (
                        <details open className="rounded-2xl border border-violet-200 dark:border-violet-800 bg-violet-50/60 dark:bg-violet-900/10 p-4 group">
                            <summary className="cursor-pointer list-none flex items-start justify-between gap-3">
                                <span>
                                    <span className="block text-sm font-black text-violet-900 dark:text-violet-100">Your earlier answer, for reference</span>
                                    <span className="block text-xs text-violet-700 dark:text-violet-300 mt-0.5">
                                        You wrote this before answers were split into six steps. Move the best parts into the steps below, then build on them.
                                    </span>
                                </span>
                                <span className="text-xs font-bold text-violet-600 dark:text-violet-400 whitespace-nowrap group-open:hidden">Show</span>
                                <span className="text-xs font-bold text-violet-600 dark:text-violet-400 whitespace-nowrap hidden group-open:inline">Hide</span>
                            </summary>
                            <p className="mt-3 max-h-64 overflow-y-auto text-sm text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-wrap bg-white dark:bg-gray-900 rounded-xl border border-violet-100 dark:border-violet-900/40 p-3 select-text">
                                {referenceAnswer}
                            </p>
                        </details>
                    )}

                    {mode === 'guided' ? (
                        <div className="space-y-4">
                            {steps.map((step, i) => (
                                <div
                                    key={step.key}
                                    id={`step-${i}`}
                                    className={`rounded-2xl border p-4 transition-colors ${focusStep === i
                                        ? 'border-amber-400 ring-2 ring-amber-200 dark:ring-amber-900/50 bg-amber-50/40 dark:bg-amber-900/10'
                                        : 'border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30'}`}
                                >
                                    <div className="flex items-baseline justify-between gap-3 mb-1">
                                        <label htmlFor={`step-input-${i}`} className="text-sm font-black text-gray-900 dark:text-white flex items-center gap-2">
                                            <span className="w-6 h-6 rounded-full bg-violet-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">{i + 1}</span>
                                            {step.label}
                                        </label>
                                        <span className="text-[11px] font-bold text-gray-400 whitespace-nowrap">{countAnswerWords(stepValues[i] ?? '')} words</span>
                                    </div>
                                    <p id={`step-hint-${i}`} className="text-xs text-gray-500 dark:text-gray-400 mb-2 ml-8">{step.hint}</p>
                                    {focusStep === i && (
                                        <p className="text-xs font-bold text-amber-700 dark:text-amber-300 mb-2 ml-8">Your biggest gap last time. {step.fix}</p>
                                    )}
                                    <textarea
                                        id={`step-input-${i}`}
                                        aria-describedby={`step-hint-${i}`}
                                        value={stepValues[i] ?? ''}
                                        onChange={(e) => updateStep(i, e.target.value)}
                                        onFocus={() => setActiveStep(i)}
                                        placeholder={step.example}
                                        rows={3}
                                        className="w-full min-h-[92px] p-3 border rounded-xl focus:ring-4 focus:ring-violet-500/10 focus:border-violet-600 outline-none bg-white dark:bg-gray-800 dark:border-gray-700 text-sm font-medium leading-relaxed resize-y placeholder:text-gray-400/80"
                                    />
                                </div>
                            ))}
                        </div>
                    ) : (
                        <textarea
                            value={freeText}
                            onChange={(e) => { setFreeText(e.target.value); if (showShortWarning) setShowShortWarning(false) }}
                            aria-label="Your answer"
                            className="w-full h-80 p-6 border rounded-[1.5rem] focus:ring-4 focus:ring-violet-500/10 focus:border-violet-600 outline-none dark:bg-gray-800 dark:border-gray-700 transition-all font-medium leading-relaxed"
                            placeholder={`Cover the six steps: ${labels.join(', ')}.`}
                        />
                    )}

                    {/* Live word count against the target */}
                    <div className="flex items-center gap-4">
                        <div className="flex-1 space-y-1.5">
                            <div className="flex items-center justify-between text-xs font-bold">
                                <span className={countTone} aria-live="polite">{wordCount} words</span>
                                <span className="text-gray-400">Aim for 300–500</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-gray-100 dark:bg-gray-800" aria-hidden="true">
                                <div className={`h-1.5 rounded-full transition-all ${countBar}`} style={{ width: `${Math.min(100, (wordCount / 500) * 100)}%` }} />
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={toggleRecording}
                            aria-label={isRecording ? 'Stop dictation' : 'Dictate into the selected box'}
                            className={`p-3 rounded-full transition-all shrink-0 ${isRecording ? 'bg-red-500 text-white animate-pulse' : 'bg-gray-100 dark:bg-gray-700 text-gray-500 hover:bg-gray-200'}`}
                        >
                            {isRecording ? <Mic size={20} /> : <MicOff size={20} />}
                        </button>
                    </div>
                </div>

                {/* Submit */}
                <div className="p-6 bg-blue-50/50 dark:bg-blue-900/10 rounded-[2rem] border border-blue-100 dark:border-blue-900/30 space-y-4">
                    {showShortWarning && (
                        <div role="alert" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-2xl p-4">
                            <p className="text-sm font-bold text-amber-800 dark:text-amber-200 flex items-center gap-2">
                                <AlertTriangle size={18} className="shrink-0" />
                                Short answers usually score 0–1. Keep going?
                            </p>
                            <div className="flex gap-2 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setShowShortWarning(false)}
                                    className="bg-amber-600 text-white px-4 py-2 rounded-xl text-xs font-black"
                                >
                                    Keep writing
                                </button>
                                <button
                                    type="button"
                                    onClick={() => requestFollowUp(true)}
                                    className="px-4 py-2 rounded-xl text-xs font-bold text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700"
                                >
                                    Submit anyway
                                </button>
                            </div>
                        </div>
                    )}
                    {error && !showErrorModal && (
                        <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>
                    )}

                    <div className="flex flex-col md:flex-row items-center justify-between gap-6">
                        <div className="flex items-center gap-4">
                            <div className="w-12 h-12 bg-white dark:bg-gray-800 rounded-2xl flex items-center justify-center shadow-sm text-blue-600 shrink-0">
                                <Sparkles size={24} />
                            </div>
                            <div>
                                <p className="text-sm font-black text-gray-900 dark:text-white mb-0.5">
                                    {!userId ? "Sign in to get scored" : hasAnswered ? "Ready to resubmit?" : "Ready for your score?"}
                                </p>
                                <p className="text-xs text-gray-500 dark:text-gray-400 font-medium leading-relaxed max-w-sm">
                                    {!userId
                                        ? "Your answer is saved on this device. Sign in and the interviewer will ask one follow-up, then score each step."
                                        : tooLong
                                            ? `Your answer is over the ${MAX_ANSWER_CHARS.toLocaleString()}-character limit. Please trim it.`
                                            : wordCount < MIN_ANSWER_WORDS
                                                ? `Write at least ${MIN_ANSWER_WORDS} words to get scored (you have ${wordCount}). A short answer doesn't use up a free case.`
                                                : revisionsUsedUp
                                                    ? revisionNote
                                                    : `Your interviewer will ask one follow-up question, then score each step.${hasAnswered ? ` ${revisionNote}` : ''}`}
                                </p>
                            </div>
                        </div>
                        {!userId ? (
                            <button
                                type="button"
                                onClick={() => openAuthModal()}
                                className="w-full md:w-auto bg-blue-600 hover:bg-blue-700 text-white px-10 py-5 rounded-2xl font-black text-lg transition-all shadow-xl shadow-blue-500/20 whitespace-nowrap active:scale-95 flex items-center justify-center gap-2"
                            >
                                Sign In to Submit
                                <ArrowRight size={20} />
                            </button>
                        ) : revisionsUsedUp ? (
                            <button
                                type="button"
                                onClick={() => onUpgrade?.()}
                                className="w-full md:w-auto bg-gradient-to-r from-amber-500 to-orange-500 text-white px-8 py-5 rounded-2xl font-black text-base transition-all shadow-xl shadow-amber-500/20 whitespace-nowrap flex items-center justify-center gap-2"
                            >
                                <Crown size={18} />
                                Go Premium
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={() => requestFollowUp()}
                                disabled={!canSubmit}
                                className="w-full md:w-auto bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white px-10 py-5 rounded-2xl font-black text-lg transition-all shadow-xl shadow-blue-500/20 whitespace-nowrap active:scale-95 flex items-center justify-center gap-2"
                            >
                                {hasAnswered ? 'Resubmit answer' : 'Submit answer'}
                                <ArrowRight size={20} />
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {modals}
        </div>
    )
}
