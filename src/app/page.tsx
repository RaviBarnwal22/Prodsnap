// The homepage hosts the live demo's server action, which calls Gemini.
// Measured evaluation latency is 12.6s minimum and ~18s median, so on Vercel's
// default function limit (10s on Hobby, 15s on Pro) the function was being
// killed before the model replied — which is what pushed evaluations into the
// mock fallback and showed fabricated feedback. Server Actions inherit the
// hosting segment's maxDuration.
export const maxDuration = 60

import Link from "next/link"
import Image from "next/image"
import { Header } from "@/components/Header"
import { Footer } from "@/components/Footer"
import { ArrowRight, Sparkles, MessageSquare, BookOpen, Zap } from "lucide-react"
import { InteractiveMicroCase } from "@/components/InteractiveMicroCase"
import { HomeFAQ } from "@/components/HomeFAQ"
import { CASE_COUNT_LABEL } from "@/lib/constants"

export default function Home() {
  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-gray-950">
      <Header />

      <main className="flex-grow">
        {/* Hero Section */}
        <section className="bg-gradient-to-b from-violet-50 via-blue-50 to-white dark:from-gray-900 dark:via-gray-900 dark:to-gray-950 py-16 md:py-24 px-4 relative overflow-hidden">
          {/* Static gradient orbs — no animate-pulse on first paint (deferred via CSS animation-delay) */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
            <div className="absolute -top-40 -left-40 w-96 h-96 bg-purple-300/30 dark:bg-purple-900/20 rounded-full blur-3xl" style={{ animation: 'pulse 4s ease-in-out 1s infinite' }}></div>
            <div className="absolute -top-20 -right-40 w-80 h-80 bg-blue-300/30 dark:bg-blue-900/20 rounded-full blur-3xl" style={{ animation: 'pulse 4s ease-in-out 2s infinite' }}></div>
          </div>

          <div className="container mx-auto max-w-7xl relative z-10">
            <div className="grid lg:grid-cols-2 gap-12 items-center">
              {/* Left Side - Text Content */}
              <div className="text-center lg:text-left">
                <h1 className="text-4xl md:text-6xl lg:text-7xl font-black tracking-tight mb-8 text-gray-900 dark:text-white leading-[1.1]">
                  Practice PM cases with an <br className="hidden md:block" />
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-violet-600 via-blue-600 to-cyan-500">AI interviewer that scores you</span>
                </h1>
                <p className="text-lg md:text-xl text-gray-600 dark:text-gray-300 max-w-xl mb-10 leading-relaxed font-medium lg:mx-0 mx-auto">
                  Pick a case, answer it, and get a six-dimension scorecard with a model answer in seconds. {CASE_COUNT_LABEL} cases across 10 PM skills, including product management for AI.
                </p>
                <div className="flex flex-col sm:flex-row justify-center lg:justify-start gap-4">
                  <a href="#playground" className="bg-gradient-to-r from-violet-600 to-blue-600 text-white px-8 py-4 rounded-full font-black text-lg hover:shadow-xl hover:shadow-violet-500/30 transition-all flex items-center justify-center gap-2 group cursor-pointer">
                    <Zap size={20} className="fill-white" />
                    Try Live Case Demo (Instant)
                  </a>
                  <Link href="/practice" className="bg-white dark:bg-gray-900 text-gray-900 dark:text-white border-2 border-gray-200 dark:border-gray-800 px-8 py-4 rounded-full font-bold text-lg hover:border-violet-400 dark:hover:border-violet-600 transition-all flex items-center justify-center gap-2">
                    Browse {CASE_COUNT_LABEL} Cases <ArrowRight size={20} />
                  </Link>
                </div>
                <Link href="/how-it-works" className="inline-flex items-center gap-1.5 mt-6 text-sm font-bold text-violet-700 dark:text-violet-300 hover:underline">
                  See the six dimensions every answer is scored on <ArrowRight size={14} />
                </Link>
              </div>

              {/* Right Side - Hero Image */}
              <div className="relative hidden lg:block">
                <div className="relative">
                  <div className="absolute inset-0 bg-gradient-to-r from-violet-500 to-blue-500 rounded-3xl blur-2xl opacity-20 scale-105" aria-hidden="true"></div>
                  <div className="relative w-full max-w-md mx-auto aspect-[4/5] overflow-hidden rounded-3xl shadow-2xl border-4 border-white">
                    {/* LCP image — priority:true, fetchpriority high, explicit dimensions for zero CLS */}
                    <Image
                      src="https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=600&h=750&fit=crop"
                      alt="Product Manager practicing with Prodsnap"
                      fill
                      className="object-cover"
                      priority
                      sizes="(max-width: 1024px) 0px, 448px"
                    />
                  </div>

                  {/* Stats card */}
                  {/* Describes the product, not an outcome. The previous "95% Success
                      Rate" had no data behind it and could not be substantiated. */}
                  <div className="absolute -left-4 bottom-8 bg-gradient-to-r from-violet-600 to-blue-600 text-white p-4 rounded-2xl shadow-xl animate-float" style={{ animationDelay: '2s' }}>
                    <p className="text-3xl font-black">6</p>
                    <p className="text-sm opacity-80">Scored Dimensions</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Micro-Case Playground (Instant 0-Click Evaluation) */}
        <InteractiveMicroCase />

        {/* Features Marquee Strip */}
        <section className="py-3 md:py-6 bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 overflow-hidden" aria-label="Platform features">
          <div className="flex animate-marquee whitespace-nowrap" aria-hidden="true">
            {[
              { icon: "🎯", text: "Scored on Six Dimensions" },
              { icon: "🤖", text: "AI-Powered Real-Time Feedback" },
              { icon: "📝", text: `${CASE_COUNT_LABEL} Real PM Cases` },
              { icon: "🎤", text: "Type or Dictate Your Answer" },
              { icon: "📊", text: "Detailed Scoring & Analysis" },
              { icon: "💡", text: "A Model Answer Written for Yours" },
              { icon: "🚀", text: "Every Case Free to Read" },
              { icon: "📱", text: "Mobile-Friendly Interface" },
            ].concat([
              { icon: "🎯", text: "Scored on Six Dimensions" },
              { icon: "🤖", text: "AI-Powered Real-Time Feedback" },
              { icon: "📝", text: `${CASE_COUNT_LABEL} Real PM Cases` },
              { icon: "🎤", text: "Type or Dictate Your Answer" },
              { icon: "📊", text: "Detailed Scoring & Analysis" },
              { icon: "💡", text: "A Model Answer Written for Yours" },
              { icon: "🚀", text: "Every Case Free to Read" },
              { icon: "📱", text: "Mobile-Friendly Interface" },
            ]).map((feature, i) => (
              <div key={i} className="flex items-center gap-2 md:gap-3 mx-4 md:mx-8 text-white">
                <span className="text-xl md:text-2xl">{feature.icon}</span>
                <p className="text-[10px] md:text-sm font-semibold tracking-wide uppercase">{feature.text}</p>
                <span className="mx-2 md:mx-4 text-white/30">•</span>
              </div>
            ))}
          </div>
        </section>

        {/* Core Pillars */}
        <section className="py-24 px-4 container mx-auto border-b border-gray-100 dark:border-gray-800">
          <div className="text-center mb-16">
            <h2 className="text-xs uppercase tracking-[0.3em] font-black text-violet-600 mb-4">The Platform</h2>
            <h3 className="text-4xl font-black tracking-tight">The AI interviewer for the next generation of PMs, <span className="italic text-transparent bg-clip-text bg-gradient-to-r from-violet-600 to-blue-600">including the ones building AI</span>.</h3>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-6xl mx-auto">
            <div className="group bg-gradient-to-br from-violet-50 to-white dark:from-gray-900 dark:to-gray-900 p-8 rounded-3xl border border-violet-100 dark:border-gray-800 hover:shadow-xl hover:shadow-violet-500/10 transition-all">
              <div className="bg-gradient-to-br from-violet-500 to-purple-600 text-white w-16 h-16 flex items-center justify-center rounded-2xl mb-6 group-hover:scale-110 transition-transform shadow-lg">
                <Sparkles size={32} />
              </div>
              <h3 className="text-2xl font-bold mb-4">AI Evaluation</h3>
              <p className="text-gray-500 dark:text-gray-400 leading-relaxed font-medium mb-4">Every answer is scored on six dimensions, from goal comprehension to trade-off reasoning, with concrete gaps and a model answer.</p>
              <Link href="/how-it-works" className="inline-flex items-center gap-2 text-violet-600 font-bold hover:underline group-hover:gap-3 transition-all">See how scoring works <ArrowRight size={16} /></Link>
            </div>

            <div className="group bg-gradient-to-br from-blue-50 to-white dark:from-gray-900 dark:to-gray-900 p-8 rounded-3xl border border-blue-100 dark:border-gray-800 hover:shadow-xl hover:shadow-blue-500/10 transition-all">
              <div className="bg-gradient-to-br from-blue-500 to-cyan-600 text-white w-16 h-16 flex items-center justify-center rounded-2xl mb-6 group-hover:scale-110 transition-transform shadow-lg">
                <MessageSquare size={32} />
              </div>
              <h3 className="text-2xl font-bold mb-4">AI Interviewer</h3>
              <p className="text-gray-500 dark:text-gray-400 leading-relaxed font-medium mb-4">Ask clarifying questions mid-case and get answers in character, the way a real interviewer would push back. Then sit the timed qualification test.</p>
              <Link href="/exam" className="inline-flex items-center gap-2 text-blue-600 font-bold hover:underline group-hover:gap-3 transition-all">Take the test <ArrowRight size={16} /></Link>
            </div>

            <div className="group bg-gradient-to-br from-emerald-50 to-white dark:from-gray-900 dark:to-gray-900 p-8 rounded-3xl border border-emerald-100 dark:border-gray-800 hover:shadow-xl hover:shadow-emerald-500/10 transition-all">
              <div className="bg-gradient-to-br from-emerald-500 to-green-600 text-white w-16 h-16 flex items-center justify-center rounded-2xl mb-6 group-hover:scale-110 transition-transform shadow-lg">
                <BookOpen size={32} />
              </div>
              <h3 className="text-2xl font-bold mb-4">The Case Library</h3>
              <p className="text-gray-500 dark:text-gray-400 leading-relaxed font-medium mb-4">{CASE_COUNT_LABEL} cases across ten tracks, from product design and root cause analysis to a full track on building AI products.</p>
              <Link href="/practice" className="inline-flex items-center gap-2 text-emerald-600 font-bold hover:underline group-hover:gap-3 transition-all">Browse the library <ArrowRight size={16} /></Link>
            </div>
          </div>
        </section>

        <HomeFAQ />
      </main>

      <Footer />
    </div>
  )
}
