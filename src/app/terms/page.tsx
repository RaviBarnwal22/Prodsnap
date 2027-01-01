import type { Metadata } from "next"

export const metadata: Metadata = {
    title: "Terms of Service | Prodsnap",
    description: "The terms governing your use of Prodsnap, including accounts, subscriptions, mentorship bookings and payments.",
    alternates: { canonical: "/terms" },
    openGraph: {
        url: "https://prodsnap.in/terms",
        title: "Terms of Service | Prodsnap",
        description: "The terms governing your use of Prodsnap, including accounts, subscriptions, mentorship bookings and payments.",
    },
}

export default function TermsOfService() {
    return (
        <main className="flex-grow pt-20 pb-16 px-4">
            <div className="container mx-auto max-w-4xl">
                <h1 className="text-4xl font-black mb-8">Terms of Service</h1>
                <p className="text-gray-600 dark:text-gray-400 mb-8">
                    Last updated: January 25, 2026
                </p>

                <div className="prose prose-lg dark:prose-invert max-w-none space-y-8">
                    <section>
                        <h2 className="text-2xl font-bold mb-4">1. Acceptance of Terms</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                            By accessing and using Prodsnap ("the Service"), you accept and agree to be bound by the terms
                            and provisions of this agreement. If you do not agree to these terms, please do not use the Service.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">2. Description of Service</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                            Prodsnap is an AI-powered platform designed to help aspiring Product Managers practice case studies
                            and receive instant feedback. The Service includes:
                        </p>
                        <ul className="list-disc pl-6 space-y-2 text-gray-700 dark:text-gray-300 mt-4">
                            <li>Access to product management case studies across various categories</li>
                            <li>AI-generated feedback on your responses</li>
                            <li>Practice history and progress tracking</li>
                            <li>Premium features including unlimited practice and expert solutions</li>
                            <li>Mentorship booking services (separate terms may apply)</li>
                        </ul>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">3. User Accounts</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed mb-4">
                            To use certain features of the Service, you must create an account. You agree to:
                        </p>
                        <ul className="list-disc pl-6 space-y-2 text-gray-700 dark:text-gray-300">
                            <li>Provide accurate and complete information during registration</li>
                            <li>Maintain the security of your account credentials</li>
                            <li>Notify us immediately of any unauthorized use of your account</li>
                            <li>Be responsible for all activities that occur under your account</li>
                            <li>Not share your account with others</li>
                        </ul>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">4. Subscription and Payment</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed mb-4">
                            <strong>Free Tier:</strong> Limited access to practice cases with basic features.
                        </p>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed mb-4">
                            <strong>Premium Subscription:</strong>
                        </p>
                        <ul className="list-disc pl-6 space-y-2 text-gray-700 dark:text-gray-300">
                            <li>Monthly subscription fee: ₹199/month</li>
                            <li>Payment must be made via UPI to the provided payment details</li>
                            <li>Payment screenshot must be submitted for verification</li>
                            <li>Access is granted upon admin approval (typically within 24 hours)</li>
                            <li>Subscriptions are non-refundable once activated</li>
                            <li>You may cancel your subscription at any time; access continues until the end of the billing period</li>
                        </ul>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">5. Mentorship Services</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed mb-4">
                            Mentorship sessions are offered as separate paid services:
                        </p>
                        <ul className="list-disc pl-6 space-y-2 text-gray-700 dark:text-gray-300">
                            <li>Sessions must be booked and paid for in advance</li>
                            <li>Payment verification is required before session scheduling</li>
                            <li>Rescheduling must be requested at least 24 hours in advance</li>
                            <li>No-shows without prior notice are non-refundable</li>
                            <li>Session recordings may be provided at the mentor's discretion</li>
                        </ul>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">6. Acceptable Use</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed mb-4">
                            You agree not to:
                        </p>
                        <ul className="list-disc pl-6 space-y-2 text-gray-700 dark:text-gray-300">
                            <li>Use the Service for any illegal or unauthorized purpose</li>
                            <li>Copy, distribute, or share case studies or content without permission</li>
                            <li>Attempt to reverse engineer or extract AI models or algorithms</li>
                            <li>Submit false or fraudulent payment information</li>
                            <li>Harass, abuse, or harm other users or our staff</li>
                            <li>Use automated tools to scrape or extract data from the Service</li>
                            <li>Interfere with or disrupt the Service or servers</li>
                        </ul>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">7. Intellectual Property</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                            All content on Prodsnap, including case studies, feedback templates, design, and code, is owned by
                            Prodsnap or its licensors and is protected by copyright and intellectual property laws. You may not
                            reproduce, distribute, or create derivative works without our express written permission.
                        </p>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed mt-4">
                            Your practice responses and submissions remain your property, but you grant us a license to use them
                            to provide the Service and improve our AI models.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">8. AI-Generated Content</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                            Feedback provided by our AI is generated automatically and should be used as guidance only. While we
                            strive for accuracy, AI-generated content may contain errors or inaccuracies. We do not guarantee the
                            correctness or completeness of AI feedback. Use your judgment and seek additional resources when needed.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">9. Refund Policy</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed mb-4">
                            <strong>Subscriptions:</strong> Payments are non-refundable once your premium access has been activated.
                            If your payment is rejected during verification, you may request a refund.
                        </p>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                            <strong>Mentorship:</strong> Refunds may be issued if a session is cancelled by the mentor or if there
                            are technical issues preventing the session from taking place.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">10. Disclaimer of Warranties</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                            THE SERVICE IS PROVIDED "AS IS" WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS OR IMPLIED. WE DO NOT
                            GUARANTEE THAT THE SERVICE WILL BE UNINTERRUPTED, SECURE, OR ERROR-FREE. WE DO NOT WARRANT THAT THE
                            RESULTS OBTAINED FROM USING THE SERVICE WILL BE ACCURATE OR RELIABLE.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">11. Limitation of Liability</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                            TO THE MAXIMUM EXTENT PERMITTED BY LAW, PRODSNAP SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL,
                            SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR ANY LOSS OF PROFITS OR REVENUES, WHETHER INCURRED
                            DIRECTLY OR INDIRECTLY, OR ANY LOSS OF DATA, USE, GOODWILL, OR OTHER INTANGIBLE LOSSES.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">12. Termination</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                            We reserve the right to suspend or terminate your account at any time for violation of these terms,
                            fraudulent activity, or any other reason at our sole discretion. Upon termination, your right to use
                            the Service will immediately cease.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">13. Changes to Terms</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                            We may modify these terms at any time. We will notify users of significant changes via email or through
                            the Service. Your continued use of the Service after changes constitutes acceptance of the modified terms.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">14. Governing Law</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                            These terms shall be governed by and construed in accordance with the laws of India. Any disputes
                            arising from these terms or the Service shall be subject to the exclusive jurisdiction of the courts
                            in India.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-2xl font-bold mb-4">15. Contact Information</h2>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                            If you have any questions about these Terms of Service, please contact us:
                        </p>
                        <p className="text-gray-700 dark:text-gray-300 leading-relaxed mt-4">
                            <strong>Email:</strong> <a href="mailto:info.prodsnap@gmail.com" className="text-violet-600 hover:text-violet-700">info.prodsnap@gmail.com</a><br />
                            <strong>Website:</strong> <a href="https://prodsnap.in" className="text-violet-600 hover:text-violet-700">prodsnap.in</a>
                        </p>
                    </section>

                    <section className="bg-violet-50 dark:bg-violet-900/20 p-6 rounded-xl border border-violet-200 dark:border-violet-800">
                        <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                            <strong>By using Prodsnap, you acknowledge that you have read, understood, and agree to be bound by these Terms of Service.</strong>
                        </p>
                    </section>
                </div>
            </div>
        </main>
    )
}
