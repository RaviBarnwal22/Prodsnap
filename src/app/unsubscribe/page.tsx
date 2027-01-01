import type { Metadata } from "next"
import Link from "next/link"
import { Header } from "@/components/Header"
import { Footer } from "@/components/Footer"
import { verifyUnsubscribeToken } from "@/lib/email-unsubscribe"

export const dynamic = "force-dynamic"

// Transactional page reached from an email link: never indexed, not in the sitemap.
export const metadata: Metadata = {
    title: "Unsubscribe | Prodsnap",
    description: "Stop receiving the Prodsnap weekly email.",
    alternates: { canonical: "/unsubscribe" },
    robots: { index: false, follow: false },
}

// Opening this page changes nothing. Unsubscribing takes the button press,
// because mail scanners open links on their own (see the POST route).
export default async function UnsubscribePage({
    searchParams,
}: {
    searchParams: Promise<{ u?: string; t?: string; done?: string; error?: string }>
}) {
    const { u, t, done, error } = await searchParams
    const valid = verifyUnsubscribeToken(u, t)

    let heading: string
    let body: React.ReactNode

    if (done) {
        heading = "We'll miss you"
        body = (
            <>
                <p>You&apos;ve been unsubscribed from the Prodsnap weekly email.</p>
                <p className="mt-4">Thank you for being part of Prodsnap. Every case you practise is a step closer to the PM role you&apos;re working towards, and we&apos;re rooting for you. Whenever you want your weekly dose of product thinking back, we&apos;ll be right here.</p>
                <Link href="/practice" className="inline-block mt-8 bg-violet-600 text-white font-bold px-8 py-4 rounded-2xl hover:bg-violet-700 transition">
                    Keep practising
                </Link>
            </>
        )
    } else if (error || !valid) {
        heading = "This link doesn't work"
        body = <p>The unsubscribe link is incomplete or has expired. Use the link in your most recent Prodsnap email, or <Link href="/contact" className="text-violet-600 font-bold hover:underline">contact us</Link> and we&apos;ll remove you.</p>
    } else {
        heading = "Leaving so soon?"
        body = (
            <>
                <p>We&apos;d be sad to see you go. If you unsubscribe, you&apos;ll stop getting the weekly case, puzzle and article we put together for you.</p>
                <form method="post" action="/api/email/unsubscribe" className="mt-8">
                    <input type="hidden" name="u" value={u} />
                    <input type="hidden" name="t" value={t} />
                    <input type="hidden" name="source" value="page" />
                    <button type="submit" className="bg-violet-600 text-white font-bold px-8 py-4 rounded-2xl hover:bg-violet-700 transition">
                        Unsubscribe
                    </button>
                </form>
            </>
        )
    }

    return (
        <div className="min-h-screen flex flex-col bg-gray-50 dark:bg-gray-950">
            <Header />
            <main className="flex-grow flex items-center justify-center px-4 py-24">
                <div className="max-w-lg w-full bg-white dark:bg-gray-900 rounded-3xl border border-gray-100 dark:border-gray-800 shadow-xl p-10 text-center">
                    <h1 className="text-3xl font-black mb-4">{heading}</h1>
                    <div className="text-gray-600 dark:text-gray-400 leading-relaxed">{body}</div>
                </div>
            </main>
            <Footer />
        </div>
    )
}
