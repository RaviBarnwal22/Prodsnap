import type { Metadata } from "next"
import Link from "next/link"
import { Check, ArrowRight } from "lucide-react"
import { Header } from "@/components/Header"
import { Footer } from "@/components/Footer"
import { PremiumCheckoutButton } from "@/components/PremiumCheckoutButton"
import {
    CASE_COUNT_LABEL, FREE_ATTEMPT_LIMIT, FREE_REVISIONS_PER_CASE, FREE_INTERVIEWER_QUESTIONS_PER_CASE,
    FREE_HINTS_PER_CASE, GUEST_DEMO_DAILY_LIMIT, MENTORSHIP_SERVICES, SUBSCRIPTION_PRICE, formatPriceINR,
} from "@/lib/constants"

// Every price and limit on this page comes from @/lib/constants, the same values
// the order route charges and the answer form enforces, so the page cannot
// promise something checkout or the product disagrees with.

export const dynamic = "force-static"

const PRICE = formatPriceINR(SUBSCRIPTION_PRICE)
const packages = Object.entries(MENTORSHIP_SERVICES).sort(([, a], [, b]) => a.priceINR - b.priceINR)
const lowestMentorship = formatPriceINR(packages[0][1].priceINR)

export const metadata: Metadata = {
    title: `Pricing | Free to Start, ${PRICE} a Month | Prodsnap`,
    description: `Practise PM interview cases free: read every case and get ${FREE_ATTEMPT_LIMIT} answers scored by the AI interviewer. Premium is ${PRICE} a month for unlimited scoring and revisions.`,
    alternates: { canonical: "/pricing" },
    openGraph: {
        url: "https://prodsnap.in/pricing",
        title: `Prodsnap Pricing | Free to Start, ${PRICE} a Month`,
        description: `Every case free to read, ${FREE_ATTEMPT_LIMIT} AI-scored answers free, and unlimited scoring for ${PRICE} a month. 1:1 mentorship from ${lowestMentorship}.`,
        images: ["/og-image.png"],
    },
}

const FREE_FEATURES = [
    `Read all ${CASE_COUNT_LABEL} cases, no account needed`,
    `${FREE_ATTEMPT_LIMIT} answers scored on six dimensions`,
    `Revise each scored case up to ${FREE_REVISIONS_PER_CASE} more times`,
    `${FREE_INTERVIEWER_QUESTIONS_PER_CASE} interviewer questions and ${FREE_HINTS_PER_CASE} hints per case`,
    `${GUEST_DEMO_DAILY_LIMIT} homepage demo tries a day without an account`,
]

const PREMIUM_FEATURES = [
    "Unlimited scored answers, across every track",
    "Unlimited revisions, so every score can climb",
    "Unlimited interviewer questions and hints",
    "The same six-dimension scorecard and model answer",
]

const FAQ = [
    {
        q: "Do I need a card to start?",
        a: `No. Create an account with your email and you get ${FREE_ATTEMPT_LIMIT} scored cases straight away. Every case is free to read, signed in or not.`,
    },
    {
        q: "Does Premium renew automatically?",
        a: `No. One payment of ${PRICE} gives you a month of Premium and nothing is charged after that. If you pay again before it ends, the new month is added after the current one, so you never lose days.`,
    },
    {
        q: `What happens after my ${FREE_ATTEMPT_LIMIT} free cases?`,
        a: `You can still read every case and revise the ones you have already answered, up to ${FREE_REVISIONS_PER_CASE} more times each. Scoring a new case needs Premium.`,
    },
    {
        q: "How is mentorship different?",
        a: "Premium is self-practice with the AI interviewer. Mentorship is time with a practising product manager, for mock interviews, resume reviews and career planning. Every mentorship package includes a month of Premium.",
    },
]

export default function PricingPage() {
    return (
        <div className="min-h-screen flex flex-col bg-white dark:bg-gray-950">
            <Header />

            <main className="flex-grow">
                <section className="px-4 pt-16 pb-10 md:pt-24 text-center bg-gradient-to-b from-violet-50 to-white dark:from-gray-900 dark:to-gray-950">
                    <h1 className="text-4xl md:text-6xl font-black tracking-tight text-gray-900 dark:text-white mb-4">
                        Pricing for PM interview practice
                    </h1>
                    <p className="text-lg text-gray-600 dark:text-gray-300 max-w-2xl mx-auto leading-relaxed">
                        Start free, with no card. Pay {PRICE} for a month when you want unlimited scoring, or book a session with a practising PM.
                    </p>
                </section>

                <section className="px-4 pb-20" aria-label="Plans">
                    <div className="grid gap-6 md:grid-cols-3 max-w-6xl mx-auto items-stretch">
                        {/* Free */}
                        <div className="rounded-3xl border border-gray-200 dark:border-gray-800 p-8 flex flex-col">
                            <h2 className="text-xl font-black text-gray-900 dark:text-white">Free</h2>
                            <p className="mt-4 flex items-baseline gap-1">
                                <span className="text-5xl font-black text-gray-900 dark:text-white">₹0</span>
                            </p>
                            <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 mb-6">To see whether the feedback helps you.</p>
                            <ul className="space-y-3 mb-8 flex-grow">
                                {FREE_FEATURES.map(f => (
                                    <li key={f} className="flex gap-3 text-sm text-gray-700 dark:text-gray-300">
                                        <Check size={18} className="text-emerald-500 shrink-0 mt-0.5" aria-hidden="true" />
                                        <span>{f}</span>
                                    </li>
                                ))}
                            </ul>
                            <Link href="/practice" className="block text-center py-3.5 rounded-xl border-2 border-gray-200 dark:border-gray-700 font-bold text-gray-900 dark:text-white hover:border-violet-400 transition">
                                Browse the cases
                            </Link>
                        </div>

                        {/* Premium */}
                        <div className="rounded-3xl border-2 border-violet-500 p-8 flex flex-col relative shadow-xl shadow-violet-500/10">
                            <span className="absolute -top-3 left-8 px-3 py-1 rounded-full bg-violet-600 text-white text-xs font-black uppercase tracking-wider">Most practice</span>
                            <h2 className="text-xl font-black text-gray-900 dark:text-white">Premium</h2>
                            <p className="mt-4 flex items-baseline gap-1">
                                <span className="text-5xl font-black text-gray-900 dark:text-white">{PRICE}</span>
                                <span className="text-gray-500 font-medium">/ month</span>
                            </p>
                            <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 mb-6">One payment for a month. Does not renew automatically.</p>
                            <ul className="space-y-3 mb-8 flex-grow">
                                {PREMIUM_FEATURES.map(f => (
                                    <li key={f} className="flex gap-3 text-sm text-gray-700 dark:text-gray-300">
                                        <Check size={18} className="text-violet-600 shrink-0 mt-0.5" aria-hidden="true" />
                                        <span>{f}</span>
                                    </li>
                                ))}
                            </ul>
                            <PremiumCheckoutButton className="w-full py-3.5 rounded-xl bg-violet-600 text-white font-bold hover:bg-violet-700 transition disabled:opacity-70">
                                Go Premium for {PRICE}
                            </PremiumCheckoutButton>
                        </div>

                        {/* Mentorship */}
                        <div className="rounded-3xl border border-gray-200 dark:border-gray-800 p-8 flex flex-col">
                            <h2 className="text-xl font-black text-gray-900 dark:text-white">1:1 Mentorship</h2>
                            <p className="mt-4 flex items-baseline gap-1">
                                <span className="text-sm text-gray-500 font-medium">from</span>
                                <span className="text-5xl font-black text-gray-900 dark:text-white">{lowestMentorship}</span>
                            </p>
                            <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 mb-6">Sessions with a practising PM. Each includes a month of Premium.</p>
                            <ul className="space-y-3 mb-8 flex-grow">
                                {packages.map(([name, p]) => (
                                    <li key={name} className="flex justify-between gap-3 text-sm text-gray-700 dark:text-gray-300">
                                        <span>
                                            <span className="font-bold text-gray-900 dark:text-white">{name}</span>
                                            <span className="block text-xs text-gray-500 dark:text-gray-400">{p.duration}</span>
                                        </span>
                                        <span className="font-bold whitespace-nowrap">{formatPriceINR(p.priceINR)}</span>
                                    </li>
                                ))}
                            </ul>
                            <Link href="/mentorship" className="flex items-center justify-center gap-2 py-3.5 rounded-xl border-2 border-gray-200 dark:border-gray-700 font-bold text-gray-900 dark:text-white hover:border-violet-400 transition">
                                See mentorship packages <ArrowRight size={16} aria-hidden="true" />
                            </Link>
                        </div>
                    </div>
                    <p className="text-center text-sm text-gray-500 dark:text-gray-400 mt-8">
                        Not sure the scoring is worth it? <Link href="/how-it-works" className="font-bold text-violet-600 hover:underline">See how every answer is scored</Link>, or try the <Link href="/#playground" className="font-bold text-violet-600 hover:underline">live demo</Link> first.
                    </p>
                </section>

                <section className="px-4 pb-24 max-w-3xl mx-auto" aria-labelledby="pricing-faq">
                    <h2 id="pricing-faq" className="text-2xl md:text-3xl font-black text-gray-900 dark:text-white mb-6 text-center">Pricing questions</h2>
                    <div className="space-y-3">
                        {FAQ.map(item => (
                            <details key={item.q} className="group rounded-2xl border border-gray-200 dark:border-gray-800 p-5">
                                <summary className="font-bold text-gray-900 dark:text-white cursor-pointer list-none flex justify-between gap-4">
                                    {item.q}
                                    <span className="text-violet-600 group-open:rotate-45 transition-transform" aria-hidden="true">+</span>
                                </summary>
                                <p className="mt-3 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">{item.a}</p>
                            </details>
                        ))}
                    </div>
                </section>
            </main>

            <Footer />
        </div>
    )
}
