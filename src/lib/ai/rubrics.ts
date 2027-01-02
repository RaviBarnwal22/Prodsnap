/**
 * Per-category grading rubrics.
 *
 * The evaluator used to score every case against the six CIRCLES dimensions,
 * whatever the case actually was. That is wrong for most of the library: an RCA
 * answer that jumps to solutions before diagnosing is a BAD answer, yet a
 * "list_solutions" dimension rewarded exactly that. A guesstimate has no user
 * segmentation to speak of. Behavioural questions have no product at all.
 *
 * So the rubric is chosen by the question's category, and the JSON schema the
 * model must return is generated from that rubric rather than hardcoded.
 *
 * Two invariants hold across every rubric, and both matter:
 *
 *  1. Exactly SIX dimensions. The UI renders whatever keys come back, but the
 *     0-5 scale and the "overall is the average" rule assume a fixed count.
 *  2. The first dimension is always discovery — what the candidate established
 *     before answering, including via the Interviewer Hub. It is the one thing
 *     every PM interview format tests.
 *
 * Every dimension also declares a `competency`. Dimension keys differ per
 * rubric, so without this the skill radar could not compare an RCA attempt with
 * a design attempt. The radar aggregates on competency, not on dimension key.
 *
 * The same six dimensions are the steps of the guided answer form, so each also
 * carries the copy the candidate sees: a label, a one-line hint, a short
 * example, and the fix shown when it is their weakest dimension. This module is
 * pure data and is imported by the answer form as well as the grader, so the
 * form's steps can never drift from what is actually scored. Only the grader
 * reads `guidance`.
 */

/** Stable radar axes. Dimension keys vary by rubric; these do not. */
export const COMPETENCIES = [
    'problem_framing',
    'user_insight',
    'structured_thinking',
    'prioritization',
    'solutioning',
    'measurement',
] as const

export type Competency = typeof COMPETENCIES[number]

/** What the candidate sees for one step of the guided answer. */
export interface StepCopy {
    /** Short step name, used on the answer form and the score card. */
    label: string
    /** One line on what this step should contain. */
    hint: string
    /** A short illustration, shown as the box's placeholder. Starts with "e.g. ". */
    example: string
    /** What to add when this is the weakest dimension ("your biggest gap"). */
    fix: string
}

export interface RubricDimension extends StepCopy {
    /** JSON key the model returns. */
    key: string
    /** What the grader is being asked to judge. */
    guidance: string
    /** Radar axis this dimension rolls up into. */
    competency: Competency
}

export interface Rubric {
    /** Named in the feedback so the candidate learns the right mental model. */
    framework: string
    /** Exactly six. The first is always discovery. */
    dimensions: RubricDimension[]
    /** Starter questions offered in the Interviewer Hub. Each fits MAX_CLARIFYING_QUESTION_CHARS. */
    clarifyingQuestions: string[]
    /** Asked after the answer if the model cannot write a follow-up challenge. */
    fallbackChallenge: string
}

const discovery = (guidance: string, copy: StepCopy): RubricDimension => ({
    key: 'discovery_and_framing',
    guidance,
    competency: 'problem_framing',
    ...copy,
})

const DESIGN: Rubric = {
    framework: 'CIRCLES',
    dimensions: [
        discovery('A sharp restatement of the goal, the constraints, and the assumptions made before designing, whether established by clarifying questions in the Interviewer Hub or stated in the answer itself.', {
            label: 'Goal & scope',
            hint: 'Restate the problem, name the business goal, and say what you are assuming before you design anything.',
            example: 'e.g. The goal is to grow weekly podcast listening among people who only play music today. I will assume mobile, all markets, and no new content deals.',
            fix: 'Open by stating the business goal, the scope you will cover and the assumptions you are making.',
        }),
        {
            key: 'user_segmentation', guidance: 'Depth of segmentation and a defended choice of which segment to build for.', competency: 'user_insight',
            label: 'Users',
            hint: 'List two or three user segments, pick one to focus on, and say why.',
            example: 'e.g. Music-only listeners, casual podcast samplers and daily podcast fans. I will focus on music-only listeners: the biggest group with the most room to grow.',
            fix: 'Name two or three user segments, choose one to focus on, and explain the choice.',
        },
        {
            key: 'pain_points', guidance: 'Specific, non-obvious user needs and the evidence or reasoning behind them.', competency: 'user_insight',
            label: 'Pain points',
            hint: 'What stops that segment today? Be specific, and say why each problem matters to them.',
            example: 'e.g. They do not know which shows match their taste, and a 60-minute episode feels like a big commitment just to try one.',
            fix: 'List two or three specific problems your chosen users have, with the reason each one matters.',
        },
        {
            key: 'solution_ideation', guidance: 'Creativity, feasibility and range of proposed solutions.', competency: 'solutioning',
            label: 'Solutions',
            hint: 'Propose two or three distinct ideas, each tied to a pain point.',
            example: 'e.g. 1) 60-second previews in the music feed. 2) "If you like this artist" show picks. 3) A short-episode playlist for the commute.',
            fix: 'Propose two or three concrete solutions, each tied to a pain point you named.',
        },
        {
            key: 'prioritization_logic', guidance: 'An explicit basis for choosing between solutions: impact, effort, reach or strategic fit.', competency: 'prioritization',
            label: 'Prioritize',
            hint: 'Pick one solution and show how you chose it: impact, effort, reach or strategic fit.',
            example: 'e.g. Previews win: they reach every music listener, take weeks rather than months to build, and test the habit before we invest more.',
            fix: 'Pick one solution and compare it with the others on impact and effort.',
        },
        {
            key: 'tradeoffs_and_metrics', guidance: 'Risks, second-order effects, counter-metrics and how success would be measured.', competency: 'measurement',
            label: 'Trade-offs & metrics',
            hint: 'What could go wrong, and how would you know it worked? Name a success metric and a guardrail.',
            example: 'e.g. Success: share of music listeners who play a podcast each week. Guardrail: music listening time must not drop.',
            fix: 'Add a success metric, a guardrail metric, and one risk with how you would handle it.',
        },
    ],
    clarifyingQuestions: [
        'What is the main business goal here?',
        'Which users should I focus on?',
        'Any constraints on time, budget or platform?',
    ],
    fallbackChallenge: 'Engineering says your top solution would take six months to build. What would you ship in six weeks instead, and what would you cut?',
}

/**
 * AI product cases are graded on the design rubric's dimensions (plus
 * AI_PRODUCT_ADDENDUM), so only the candidate-facing copy differs: the steps
 * that matter most in an AI case ask about error cost, the human's role and
 * evaluation. Keys and guidance are DESIGN's, so grading is unchanged.
 */
const AI_STEP_COPY: Record<string, StepCopy> = {
    discovery_and_framing: {
        label: 'Goal & scope',
        hint: 'Name the goal, the scope, and how costly a wrong answer from the model would be.',
        example: 'e.g. The goal is to cut support reply time. A wrong answer about refunds costs us money and trust, so accuracy matters more than speed.',
        fix: 'Open with the goal, the scope, and who pays the price when the model is wrong.',
    },
    solution_ideation: {
        label: 'Solutions',
        hint: 'Propose two or three ideas, and be clear what the model does and what a human still does.',
        example: 'e.g. 1) The model drafts replies and agents approve them. 2) It answers simple order-status questions alone. 3) It summarises long tickets for agents.',
        fix: 'Propose two or three solutions and say, for each, what the model does and what the human does.',
    },
    tradeoffs_and_metrics: {
        label: 'Evals, risks & metrics',
        hint: 'How will you measure quality, and what happens when the model is wrong? Name a metric, a guardrail and a fallback.',
        example: 'e.g. Test on 500 labelled tickets before launch, then track how often agents edit drafts. When confidence is low, hand off to a human.',
        fix: 'Say how you would evaluate the model before and after launch, what happens when it is wrong, and which metric shows it is working.',
    },
}

const AI_PRODUCT: Rubric = {
    ...DESIGN,
    dimensions: DESIGN.dimensions.map(d => ({ ...d, ...AI_STEP_COPY[d.key] })),
    clarifyingQuestions: [
        'What is the goal, and who is hurt if the AI is wrong?',
        'Do we have data to test the model on?',
        'Are there limits on cost or response time?',
    ],
    fallbackChallenge: 'In testing, the model is wrong on 8% of requests. Do you still launch? What would you change first?',
}

const METRICS: Rubric = {
    framework: 'Goal → Signals → Metrics (HEART / AARRR where it fits)',
    dimensions: [
        discovery('What was clarified or stated about the product goal and stage before choosing metrics, in the Interviewer Hub or in the answer itself.', {
            label: 'Goal & context',
            hint: 'Clarify what the product is for and what stage it is at before choosing metrics.',
            example: 'e.g. Group ordering is new and exists to win office lunch orders, so for now adoption matters more than revenue.',
            fix: 'Start by stating the product\'s goal and stage, since that decides which metrics matter.',
        }),
        {
            key: 'north_star', guidance: 'A single defended north star that reflects delivered user value, not vanity volume.', competency: 'structured_thinking',
            label: 'North star',
            hint: 'Pick one metric that reflects the value users get, and defend it.',
            example: 'e.g. Group orders completed per week: it only grows when groups actually get fed together.',
            fix: 'Choose one north star metric that reflects real user value, and explain why it beats the alternatives.',
        },
        {
            key: 'input_metrics', guidance: 'The drivers that actually move the north star, and how they decompose.', competency: 'structured_thinking',
            label: 'Drivers',
            hint: 'Break the north star into the three or four inputs that move it.',
            example: 'e.g. Groups created × share of invites accepted × orders per group × share delivered on time.',
            fix: 'Break your north star into the three or four input metrics that drive it.',
        },
        {
            key: 'counter_metrics', guidance: 'Guardrails that would catch the north star being gamed or won at the expense of users.', competency: 'measurement',
            label: 'Guardrails',
            hint: 'Which metrics would catch the north star being gamed, or rising at users\' expense?',
            example: 'e.g. Delivery time and cancellation rate for group orders, so bigger orders do not mean colder food.',
            fix: 'Add one or two guardrail metrics that would catch the north star improving at users\' expense.',
        },
        {
            key: 'segmentation_and_instrumentation', guidance: 'How the metric would be cut (cohort, platform, geography) and practically instrumented.', competency: 'user_insight',
            label: 'Segments & tracking',
            hint: 'How would you slice the metric, and how would you actually track it?',
            example: 'e.g. Split by city, office or home, and new or returning groups. Log an event at each step of the group flow.',
            fix: 'Say how you would segment the metric (cohort, platform, region) and how you would instrument it.',
        },
        {
            key: 'decision_use', guidance: 'What decision each metric would drive, and the threshold that would trigger action.', competency: 'prioritization',
            label: 'Decisions',
            hint: 'What would you do if each metric moved? Give a threshold that triggers action.',
            example: 'e.g. If fewer than 30% of invites are accepted after a month, we redesign the invite flow before spending on promotion.',
            fix: 'For your key metrics, state the threshold that would trigger a decision and what you would do.',
        },
    ],
    clarifyingQuestions: [
        'What is this product or feature trying to achieve?',
        'Is it newly launched or well established?',
        'Who are the main users?',
    ],
    fallbackChallenge: 'Six weeks after launch your north star is up 10%, but retention is flat. What do you conclude, and what do you look at next?',
}

const RCA: Rubric = {
    framework: 'Structured Root Cause Analysis',
    dimensions: [
        discovery('The metric, magnitude, window and scope pinned down before hypothesising, by asking the interviewer or by stating them in the answer. Jumping to causes without this is a serious flaw.', {
            label: 'Clarify the drop',
            hint: 'Pin down the metric, how big the drop is, since when and where, before guessing at causes.',
            example: 'e.g. Daily orders fell 15% week over week, starting Tuesday, on both iOS and Android, in every region.',
            fix: 'Before guessing at causes, pin down exactly which metric dropped, by how much, since when and where.',
        }),
        {
            key: 'metric_decomposition', guidance: 'Breaking the affected metric into its component parts to localise the drop.', competency: 'structured_thinking',
            label: 'Break down the metric',
            hint: 'Split the metric into its parts to see which one moved.',
            example: 'e.g. Orders = visitors × conversion rate × orders per buyer. Visitors are flat; conversion dropped.',
            fix: 'Break the affected metric into its component parts to find the one that actually moved.',
        },
        {
            key: 'internal_vs_external', guidance: 'Systematic separation of internal causes (release, bug, pricing) from external (seasonality, competitor, macro).', competency: 'structured_thinking',
            label: 'Internal vs. external',
            hint: 'Check internal causes (releases, bugs, pricing) separately from external ones (seasonality, competitors, news).',
            example: 'e.g. Internal: Monday\'s app release changed checkout. External: no holiday and no competitor launch that week.',
            fix: 'Separate internal causes (releases, bugs, pricing) from external ones (seasonality, competitors) and check each.',
        },
        {
            key: 'segmentation_isolation', guidance: 'Slicing by platform, geography, cohort and channel to isolate where the change is concentrated.', competency: 'user_insight',
            label: 'Isolate it',
            hint: 'Slice by platform, region, user type and channel to find where the drop is concentrated.',
            example: 'e.g. Almost all of the drop is on Android app version 8.2, in every region.',
            fix: 'Slice the drop by platform, region, cohort and channel to find where it is concentrated.',
        },
        {
            key: 'hypothesis_validation', guidance: 'Named hypotheses with the specific data or test that would confirm or kill each one.', competency: 'measurement',
            label: 'Test hypotheses',
            hint: 'Name your top hypotheses and the data or test that would confirm or rule out each one.',
            example: 'e.g. Hypothesis: the new checkout button fails on some Android phones. Check: error logs and conversion by device model.',
            fix: 'State two or three hypotheses and, for each, the specific data or test that would confirm or rule it out.',
        },
        {
            key: 'remediation', guidance: 'Proportionate next steps and prevention. Only credit solutions AFTER the diagnosis is sound; an answer that leads with fixes has not done RCA.', competency: 'solutioning',
            label: 'Fix & prevent',
            hint: 'Only after the diagnosis: the fix, and how you would stop it happening again.',
            example: 'e.g. Roll back the 8.2 checkout, ship a fix for the button, and add a conversion alert for each app version.',
            fix: 'Once the cause is found, propose a proportionate fix and one way to prevent a repeat.',
        },
    ],
    clarifyingQuestions: [
        'How big is the drop, and since when?',
        'Is it across all platforms and regions?',
        'Were there any releases or changes recently?',
    ],
    fallbackChallenge: 'Your top hypothesis turns out to be wrong: the data shows no change there. Where do you look next, and why?',
}

const GUESSTIMATE: Rubric = {
    framework: 'Top-down Estimation',
    dimensions: [
        discovery('Scope clarified before calculating: geography, timeframe, unit and what exactly is being counted.', {
            label: 'Scope',
            hint: 'Confirm what exactly you are counting, where, and over what period.',
            example: 'e.g. Cups of coffee sold by cafés (not made at home) per day, in a city of 5 million people.',
            fix: 'Start by confirming exactly what you are estimating: the unit, the place and the time period.',
        }),
        {
            key: 'structure', guidance: 'A clean, MECE breakdown into a calculable tree.', competency: 'structured_thinking',
            label: 'Structure',
            hint: 'Lay out a breakdown you can calculate, with no overlaps or gaps.',
            example: 'e.g. Adults × share who buy café coffee on a given day × cups per buyer.',
            fix: 'Lay out a clear breakdown of the number into parts you can estimate, with no overlaps.',
        },
        {
            key: 'assumptions', guidance: 'Assumptions stated explicitly with a defensible basis, not pulled from nowhere.', competency: 'structured_thinking',
            label: 'Assumptions',
            hint: 'State each assumption and why it is reasonable.',
            example: 'e.g. 70% of people are adults. About 1 in 4 adults buys café coffee on a given day, since many commute past cafés.',
            fix: 'State each assumption explicitly, with a short reason it is reasonable.',
        },
        {
            key: 'arithmetic', guidance: 'Correct, traceable arithmetic with sensible rounding.', competency: 'measurement',
            label: 'Calculation',
            hint: 'Do the maths step by step, rounding sensibly.',
            example: 'e.g. 5M × 0.7 = 3.5M adults. × 0.25 = about 875K buyers. × 1.2 cups = about 1.05M cups a day.',
            fix: 'Show the calculation step by step so every number can be traced.',
        },
        {
            key: 'sanity_check', guidance: 'A reality check of the final number against a known reference point.', competency: 'measurement',
            label: 'Sanity check',
            hint: 'Compare your answer with something you know.',
            example: 'e.g. About 1M cups across roughly 2,000 cafés is 500 cups per café per day: busy, but plausible.',
            fix: 'Check your final number against a reference point you know, and say whether it holds up.',
        },
        {
            key: 'sensitivity', guidance: 'Which assumption the answer is most sensitive to, and how the number moves if it is wrong.', competency: 'prioritization',
            label: 'Sensitivity',
            hint: 'Which assumption matters most, and how far does the answer move if it is wrong?',
            example: 'e.g. The daily buyer share drives everything: at 15% instead of 25%, the answer falls to about 630K.',
            fix: 'Name the assumption your answer is most sensitive to, and show how the number changes if it is off.',
        },
    ],
    clarifyingQuestions: [
        'What exactly are we counting?',
        'Which place and time period?',
        'Are there edge cases I should leave out?',
    ],
    fallbackChallenge: 'Your biggest assumption turns out to be off by half. How does your final number change, and how would you check that assumption in real life?',
}

const STRATEGY: Rubric = {
    framework: 'Market → Moat → Options',
    dimensions: [
        discovery('What was established about company goals, constraints and time horizon before recommending.', {
            label: 'Goals & constraints',
            hint: 'Establish what the company wants, its constraints and the time horizon before recommending.',
            example: 'e.g. The aim is new revenue beyond subscriptions within three years, without hurting the core music product.',
            fix: 'Open by stating the company\'s goal, its constraints and the time horizon you are planning for.',
        }),
        {
            key: 'market_analysis', guidance: 'Market size, growth, structure and where value accrues.', competency: 'structured_thinking',
            label: 'Market',
            hint: 'Size the market, how fast it is growing, and where the money is made.',
            example: 'e.g. Audiobooks are a large market growing around 20% a year; publishers and the leading store keep most of the margin.',
            fix: 'Size the market, its growth and where the value goes, even roughly.',
        },
        {
            key: 'competitive_position', guidance: 'Honest read of competitors and of this company\'s real, durable advantage.', competency: 'user_insight',
            label: 'Competition & advantage',
            hint: 'Be honest about the competitors, and about this company\'s real advantage.',
            example: 'e.g. The leader owns the catalogue and loyal buyers. Our edge is hundreds of millions of listeners who open our app every day.',
            fix: 'Name the main competitors and the company\'s genuine, lasting advantage over them.',
        },
        {
            key: 'strategic_options', guidance: 'Genuine alternatives considered, typically build, buy or partner.', competency: 'solutioning',
            label: 'Options',
            hint: 'Lay out real alternatives, typically build, buy or partner.',
            example: 'e.g. Build our own store, buy an audiobook company, or partner with publishers on a subscription bundle.',
            fix: 'Lay out two or three genuine options, such as build, buy or partner.',
        },
        {
            key: 'recommendation_and_rationale', guidance: 'A clear pick with the reasoning that eliminated the others. Fence-sitting scores low.', competency: 'prioritization',
            label: 'Recommendation',
            hint: 'Pick one and explain why it beats the others. Do not sit on the fence.',
            example: 'e.g. Partner first: it is the fastest and cheapest way to test demand, and we can still buy later if it works.',
            fix: 'Make a clear recommendation and explain why it beats each alternative.',
        },
        {
            key: 'risks_and_sequencing', guidance: 'What could go wrong, what is sequenced first, and what would prove the bet is working.', competency: 'measurement',
            label: 'Risks & next steps',
            hint: 'What could go wrong, what comes first, and what would prove it is working?',
            example: 'e.g. Risk: publishers demand high royalties. First step: a six-month pilot in two markets. Success: 5% of subscribers listen monthly.',
            fix: 'Name the biggest risk, the first step you would take, and the signal that would prove the bet is working.',
        },
    ],
    clarifyingQuestions: [
        'What is the company\'s main goal here?',
        'What time horizon are we planning for?',
        'Are there budget or partnership constraints?',
    ],
    fallbackChallenge: 'The CEO likes your recommendation but can fund only half of it this year. What do you do first, and what do you drop?',
}

const GTM: Rubric = {
    framework: 'Segment → Position → Channel → Measure',
    dimensions: [
        discovery('Launch goal, constraints and definition of success clarified up front.', {
            label: 'Launch goal',
            hint: 'Clarify what the launch must achieve, the constraints, and how success is defined.',
            example: 'e.g. The goal is 50K active students in the first term, with a $100K budget.',
            fix: 'Start with the launch goal, the constraints, and how you will define success.',
        }),
        {
            key: 'target_segment', guidance: 'A specific beachhead segment and why it is the right wedge.', competency: 'user_insight',
            label: 'First segment',
            hint: 'Pick one specific first segment and explain why it is the right place to start.',
            example: 'e.g. University students at exam time: the need is urgent, campuses are easy to reach, and students share tools with classmates.',
            fix: 'Pick one specific first segment and explain why it is the right place to start.',
        },
        {
            key: 'positioning', guidance: 'Differentiated value proposition and message for that segment.', competency: 'structured_thinking',
            label: 'Positioning',
            hint: 'What is the value for that segment, and how is it different from the alternatives?',
            example: 'e.g. "Turn lecture recordings into revision notes in minutes", against note apps that only store what you type.',
            fix: 'Write a clear value proposition for your segment and say how it differs from the alternatives.',
        },
        {
            key: 'channel_strategy', guidance: 'Channels matched to where the segment actually is, with acquisition economics considered.', competency: 'solutioning',
            label: 'Channels',
            hint: 'Which channels reach that segment, and what will each new user cost?',
            example: 'e.g. Campus ambassadors and student communities first; paid social only once we know the cost per active user.',
            fix: 'Choose channels that match where your segment actually is, and consider what each user costs to win.',
        },
        {
            key: 'pricing_and_packaging', guidance: 'Pricing tied to value delivered and willingness to pay.', competency: 'prioritization',
            label: 'Pricing',
            hint: 'How will you price and package it, tied to value and what users will pay?',
            example: 'e.g. Free for 10 notes a month; $4 a month for unlimited, with a student discount.',
            fix: 'Propose pricing and packaging tied to the value delivered and what users will pay.',
        },
        {
            key: 'launch_metrics', guidance: 'Launch sequencing plus the metrics and thresholds that define success or a rollback.', competency: 'measurement',
            label: 'Launch plan & metrics',
            hint: 'Sequence the launch and name the metrics that decide success or a change of course.',
            example: 'e.g. Pilot at three universities, then expand. Success: 30% of sign-ups still active in week four.',
            fix: 'Sequence the launch and set the metrics and thresholds that define success.',
        },
    ],
    clarifyingQuestions: [
        'What does success look like for this launch?',
        'What budget and timeline do we have?',
        'Which markets are in scope?',
    ],
    fallbackChallenge: 'Your launch budget has just been cut in half. Which channel do you keep, and what result after 30 days would make you change course?',
}

const GROWTH: Rubric = {
    framework: 'Growth Loop / Funnel',
    dimensions: [
        discovery('Current funnel, retention baseline and business goal established before proposing levers.', {
            label: 'Baseline & goal',
            hint: 'Establish the current funnel or retention numbers, and the business goal, first.',
            example: 'e.g. 40% of new users are gone by day seven. The goal is to double 30-day retention this year.',
            fix: 'Start by establishing the current funnel or retention baseline and the growth goal.',
        }),
        {
            key: 'funnel_or_loop', guidance: 'A concrete model of how growth compounds, or where the funnel leaks.', competency: 'structured_thinking',
            label: 'Growth model',
            hint: 'Show how growth compounds, or where the funnel leaks.',
            example: 'e.g. Sign-up → first workout → third workout in week one → weekly habit. The biggest leak is before the third workout.',
            fix: 'Map the funnel or growth loop and point to where it leaks most.',
        },
        {
            key: 'lever_identification', guidance: 'The specific lever chosen and why it has the most headroom.', competency: 'prioritization',
            label: 'Lever',
            hint: 'Pick the one lever with the most room to improve, and explain why.',
            example: 'e.g. Getting users to a third workout in week one, because those who do are three times as likely to stay.',
            fix: 'Pick the single lever with the most room to improve, and justify it with the funnel.',
        },
        {
            key: 'retention_insight', guidance: 'Understanding of the retention curve, activation moment and habit loop.', competency: 'user_insight',
            label: 'Retention & habit',
            hint: 'What is the moment users get value, and what brings them back?',
            example: 'e.g. Users get value once they finish a first plan week; a morning reminder and a visible streak bring them back.',
            fix: 'Identify the moment users first get value and the habit loop that brings them back.',
        },
        {
            key: 'experiment_design', guidance: 'A testable hypothesis with a success metric, guardrail and rough sizing.', competency: 'measurement',
            label: 'Experiment',
            hint: 'A testable hypothesis, a success metric, a guardrail and a rough size of the win.',
            example: 'e.g. A three-workout starter plan lifts week-one completion by 10%. Metric: day-30 retention. Guardrail: unsubscribe rate.',
            fix: 'Design an experiment with a hypothesis, a success metric, a guardrail and a rough size of the win.',
        },
        {
            key: 'scaling_plan', guidance: 'What happens after the win, and the second-order effects of scaling it.', competency: 'solutioning',
            label: 'Scale it',
            hint: 'If it wins, how do you roll it out, and what side effects could appear?',
            example: 'e.g. Roll out to all new users, then adapt it for lapsed users. Watch for reminder fatigue.',
            fix: 'Say what you would do after the experiment wins, and the side effects of scaling it.',
        },
    ],
    clarifyingQuestions: [
        'What are the current retention numbers?',
        'Which growth goal matters most right now?',
        'Where do users drop off most?',
    ],
    fallbackChallenge: 'Your experiment wins on the main metric, but a guardrail gets worse. Do you ship it, and how do you make that call?',
}

const TECH: Rubric = {
    framework: 'System Reasoning for PMs',
    dimensions: [
        discovery('Requirements, scale and constraints clarified before designing.', {
            label: 'Requirements',
            hint: 'Clarify the requirements, the scale and the constraints before designing.',
            example: 'e.g. Show the driver\'s position to the rider, updated every few seconds, for a million trips at once.',
            fix: 'Start by clarifying the requirements, the scale and the constraints.',
        }),
        {
            key: 'system_understanding', guidance: 'Correct grasp of the components involved and how they interact.', competency: 'structured_thinking',
            label: 'How it works',
            hint: 'Name the main components and how they talk to each other.',
            example: 'e.g. The driver app sends GPS every four seconds to a location service, which pushes it to the rider app over a live connection.',
            fix: 'Describe the main components involved and how they interact.',
        },
        {
            key: 'user_impact', guidance: 'Translation of technical choices into consequences a user would feel.', competency: 'user_insight',
            label: 'User impact',
            hint: 'Translate the technical choices into what the user would notice.',
            example: 'e.g. Updates every four seconds keep the car moving smoothly on the map; a 30-second lag makes riders think the driver is lost.',
            fix: 'Explain how each technical choice shows up in what users experience.',
        },
        {
            key: 'technical_tradeoffs', guidance: 'Cost, latency, complexity and reliability weighed against each other.', competency: 'prioritization',
            label: 'Trade-offs',
            hint: 'Weigh cost, speed, complexity and reliability against each other.',
            example: 'e.g. More frequent updates look smoother but drain the driver\'s battery and raise server costs.',
            fix: 'Weigh at least two options against each other on cost, speed, complexity or reliability.',
        },
        {
            key: 'feasibility', guidance: 'Realistic, buildable proposals and awareness of what is hard.', competency: 'solutioning',
            label: 'Feasibility',
            hint: 'Keep it buildable, and call out what is genuinely hard.',
            example: 'e.g. Start on the existing messaging service. The hard part is poor GPS in tunnels and dense city centres.',
            fix: 'Keep the proposal realistic and call out the parts that are genuinely hard to build.',
        },
        {
            key: 'risk_and_monitoring', guidance: 'Failure modes, degradation paths and what would be monitored.', competency: 'measurement',
            label: 'Risks & monitoring',
            hint: 'What fails, how does the product degrade, and what would you monitor?',
            example: 'e.g. If updates stop, show the last known position with a "reconnecting" note. Alert when the lag passes ten seconds.',
            fix: 'Name the main ways it can fail, how the product degrades, and what you would monitor.',
        },
    ],
    clarifyingQuestions: [
        'What scale should this support?',
        'What matters most: speed, cost or reliability?',
        'Are there existing systems I should build on?',
    ],
    fallbackChallenge: 'Your design works in testing, but latency doubles at peak traffic. What do you trade off to fix it, and what would users notice?',
}

const BEHAVIORAL: Rubric = {
    framework: 'STAR with Reflection',
    dimensions: [
        discovery('Context and stakes set clearly enough for the listener to judge the difficulty.', {
            label: 'Context & stakes',
            hint: 'Set the scene: where you were, and why this mattered.',
            example: 'e.g. I was the PM for checkout at a travel site, two weeks before our biggest sale of the year.',
            fix: 'Set the context and stakes, so the listener can judge how hard the situation was.',
        }),
        {
            key: 'situation_and_task', guidance: 'A specific, real situation with the candidate\'s actual remit made clear.', competency: 'structured_thinking',
            label: 'Situation & your role',
            hint: 'Describe one specific situation, and what you personally were responsible for.',
            example: 'e.g. Engineering wanted to delay a payment change. I owned the launch date and the conversion target.',
            fix: 'Describe one specific, real situation and make your own responsibility clear.',
        },
        {
            key: 'actions_taken', guidance: 'What the candidate personally did, in first person. "We" throughout is a weakness.', competency: 'solutioning',
            label: 'What you did',
            hint: 'Walk through your own actions, in the first person. Say "I", not "we".',
            example: 'e.g. I met the tech lead, split the change into two releases, and moved the risky part to after the sale.',
            fix: 'Describe the actions you personally took, step by step, saying "I" rather than "we".',
        },
        {
            key: 'stakeholder_handling', guidance: 'Influence without authority, conflict handling and communication.', competency: 'user_insight',
            label: 'Working with people',
            hint: 'How did you handle disagreement, win people over, and keep them informed?',
            example: 'e.g. I showed the data on abandoned checkouts and agreed rollback criteria with the tech lead before launch.',
            fix: 'Show how you won people over, handled disagreement and kept everyone informed.',
        },
        {
            key: 'result', guidance: 'Concrete outcome, quantified where possible.', competency: 'measurement',
            label: 'Result',
            hint: 'What happened? Put a number on it if you can.',
            example: 'e.g. We shipped on time. Conversion rose 4% during the sale, with no payment incidents.',
            fix: 'State the concrete outcome, with a number if you can.',
        },
        {
            key: 'reflection', guidance: 'Honest lesson learned and what they would do differently. Self-awareness, not self-promotion.', competency: 'prioritization',
            label: 'Reflection',
            hint: 'What did you learn, and what would you do differently?',
            example: 'e.g. I would bring engineering into the plan earlier, so the risk would have surfaced weeks sooner.',
            fix: 'Finish with an honest lesson and what you would do differently next time.',
        },
    ],
    clarifyingQuestions: [
        'Should I focus on one situation in depth?',
        'Is a story from outside work okay?',
        'How recent should the example be?',
    ],
    fallbackChallenge: 'Looking back, what is one decision in that story you would make differently today, and why?',
}

/**
 * Applied on top of the chosen rubric when the case is an AI product case, so
 * AI-specific judgement is graded without losing the rubric that fits the
 * question type. Kept additive for exactly that reason.
 */
export const AI_PRODUCT_ADDENDUM = `
**AI Product Lens (apply to every dimension above)**: This is an AI product case. Also weigh whether the candidate reasoned about model choice and cost, evaluation and quality measurement, failure modes and hallucination, the human-in-the-loop design, data and feedback loops, and latency as a UX constraint. An answer that treats AI as magic, with no evaluation strategy and no failure handling, cannot score above 3 on any dimension however polished the prose.
`

const RUBRICS: Record<string, Rubric> = {
    CONSUMER_PRODUCT_DESIGN: DESIGN,
    'Product Sense': DESIGN,
    PRODUCT_DESIGN: DESIGN,
    AI_PRODUCT: AI_PRODUCT,
    METRICS: METRICS,
    RCA: RCA,
    'Root Cause Analysis': RCA,
    GUESTIMATES: GUESSTIMATE,
    GUESSTIMATES: GUESSTIMATE,
    STRATEGY: STRATEGY,
    GTM: GTM,
    GROWTH_RETENTION: GROWTH,
    TECH_ACUMEN: TECH,
    BEHAVIORAL: BEHAVIORAL,
}

/** Falls back to the design rubric, which is the closest thing to a general PM rubric. */
export function getRubric(category?: string): Rubric {
    if (!category) return DESIGN
    return RUBRICS[category] || RUBRICS[category.toUpperCase()] || DESIGN
}

/**
 * True only for a category that names a rubric. The category is written into
 * the grading prompt, so a value from the client must pass this first.
 */
export function isRubricCategory(category: unknown): category is string {
    return typeof category === 'string' && Object.prototype.hasOwnProperty.call(RUBRICS, category)
}

/** Dimension keys for a category, in order. Used to validate and clamp scores. */
export function getRubricKeys(category?: string): string[] {
    return getRubric(category).dimensions.map(d => d.key)
}

/**
 * Maps a returned dimension key to its radar axis. Accepts keys from any
 * rubric, plus the six legacy CIRCLES keys so submissions graded before this
 * existed still aggregate instead of silently scoring zero.
 */
const LEGACY_KEY_COMPETENCY: Record<string, Competency> = {
    comprehend_goal: 'problem_framing',
    identify_users: 'user_insight',
    report_needs: 'user_insight',
    cut_prioritization: 'prioritization',
    list_solutions: 'solutioning',
    evaluate_tradeoffs: 'measurement',
}

let competencyIndex: Record<string, Competency> | null = null

export function getCompetencyForKey(key: string): Competency | null {
    if (!competencyIndex) {
        competencyIndex = { ...LEGACY_KEY_COMPETENCY }
        for (const rubric of Object.values(RUBRICS)) {
            for (const dim of rubric.dimensions) {
                competencyIndex[dim.key] = dim.competency
            }
        }
    }
    return competencyIndex[key] || null
}

export const COMPETENCY_LABELS: Record<Competency, string> = {
    problem_framing: 'Problem Framing',
    user_insight: 'User Insight',
    structured_thinking: 'Structured Thinking',
    prioritization: 'Prioritization',
    solutioning: 'Solutioning',
    measurement: 'Measurement',
}
