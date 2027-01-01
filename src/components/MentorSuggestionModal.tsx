'use client'

import { useState } from 'react'
import { X, Calendar } from 'lucide-react'
import { useRouter } from 'next/navigation'

interface MentorSuggestionModalProps {
    isOpen: boolean
    onClose: () => void
    completedSessions: number
}

// Shown after a scored answer once the user has practised 5+ cases. Every
// way out snoozes it, so it never comes back on the very next answer:
//   Skip for now (also the X and the backdrop)  -> 1 day
//   Remind me in a week / Book a session         -> 7 days
const SNOOZE_KEY = 'mentorPromptSnoozedUntil'
const DAY = 24 * 60 * 60 * 1000

export function mentorPromptSnoozed(): boolean {
    try {
        return Number(localStorage.getItem(SNOOZE_KEY) || 0) > Date.now()
    } catch {
        return false
    }
}

function snooze(ms: number) {
    try {
        localStorage.setItem(SNOOZE_KEY, String(Date.now() + ms))
    } catch { /* storage blocked: it may show again, nothing breaks */ }
}

export function MentorSuggestionModal({ isOpen, onClose, completedSessions }: MentorSuggestionModalProps) {
    const router = useRouter()
    const [isClosing, setIsClosing] = useState(false)

    if (!isOpen) return null

    const close = (ms: number) => {
        snooze(ms)
        setIsClosing(true)
        setTimeout(() => {
            onClose()
            setIsClosing(false)
        }, 150)
    }

    const handleBook = () => {
        close(7 * DAY)
        router.push('/mentorship')
    }

    return (
        <div
            className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 transition-opacity duration-150 ${isClosing ? 'opacity-0' : 'opacity-100'}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="mentor-prompt-title"
        >
            <div className="absolute inset-0 bg-black/40" onClick={() => close(DAY)} />

            <div className="relative w-full max-w-sm bg-white dark:bg-gray-900 rounded-2xl shadow-xl border border-gray-100 dark:border-gray-800 p-5">
                <button
                    onClick={() => close(DAY)}
                    aria-label="Skip for now"
                    className="absolute top-3 right-3 p-1.5 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                    <X size={16} className="text-gray-400" />
                </button>

                <div className="flex items-start gap-3 pr-6">
                    <div className="w-9 h-9 rounded-xl bg-violet-100 dark:bg-violet-900/30 flex items-center justify-center shrink-0">
                        <Calendar size={18} className="text-violet-600 dark:text-violet-400" />
                    </div>
                    <div>
                        <h2 id="mentor-prompt-title" className="font-bold text-gray-900 dark:text-white leading-snug">
                            {completedSessions} answers in. Nice work!
                        </h2>
                        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">
                            A 1:1 mock interview with a practising PM shows you what the AI score can&apos;t.
                        </p>
                    </div>
                </div>

                <button
                    onClick={handleBook}
                    className="mt-4 w-full bg-violet-600 hover:bg-violet-700 text-white py-2.5 rounded-xl font-bold text-sm transition-colors"
                >
                    Book a session
                </button>
                <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                        onClick={() => close(DAY)}
                        className="py-2 rounded-xl text-sm font-semibold text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                    >
                        Skip for now
                    </button>
                    <button
                        onClick={() => close(7 * DAY)}
                        className="py-2 rounded-xl text-sm font-semibold text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                    >
                        Remind me in a week
                    </button>
                </div>
            </div>
        </div>
    )
}
