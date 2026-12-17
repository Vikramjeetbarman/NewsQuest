import { motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpenCheck,
  BrainCircuit,
  CalendarClock,
  Coins,
  Flame,
  Rss,
  ScrollText,
  Sparkles,
  Swords,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArticleCardSkeleton } from '../components/ArticleCard';
import { FrontPage } from '../components/FrontPage';
import { SwipeStoryDeck } from '../components/SwipeStoryDeck';
import { NON_GOV_DISCLAIMER, Typewriter, XPBar } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useLive } from '../contexts/LiveContext';
import { api } from '../lib/api';
import { greeting, timeAgo } from '../lib/format';
import type { ArticleCard as Card, DailyStatus, Trending } from '../lib/types';

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.08, duration: 0.6, ease: [0.16, 1, 0.3, 1] } }),
};

function ExtraSeal({ className }: { className: string }) {
  const id = `seal-${useId().replace(/:/g, '')}`;
  return (
    <motion.div
      initial={{ scale: 0, rotate: -90 }}
      animate={{ scale: 1, rotate: 0 }}
      transition={{ delay: 1.1, type: 'spring', stiffness: 220, damping: 12 }}
      className={`absolute grid h-28 w-28 place-items-center rounded-full border-2 border-mauve bg-mauve text-peach shadow-hollow sm:h-32 sm:w-32 ${className}`}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full animate-spin-slow" aria-hidden>
        <defs>
          <path id={id} d="M50,50 m-38,0 a38,38 0 1,1 76,0 a38,38 0 1,1 -76,0" />
        </defs>
        <text className="fill-peach font-condensed text-[10px] font-semibold uppercase">
          <textPath href={`#${id}`} textLength="236" lengthAdjust="spacing">
            Extra ★ Extra ★ Read all about it ★
          </textPath>
        </text>
      </svg>
      <span className="absolute inset-[22%] rounded-full border border-peach/50" />
      <span className="font-masthead text-4xl font-bold leading-none">N</span>
    </motion.div>
  );
}

export function HomePage() {
  const { user } = useAuth();
  const { meta, newsVersion } = useLive();
  const [latest, setLatest] = useState<Card[] | null>(null);
  const [trending, setTrending] = useState<Trending | null>(null);
  const [daily, setDaily] = useState<DailyStatus | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    api
      .news({ limit: 12 }, { signal: ac.signal })
      .then((r) => setLatest(r.items))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLatest([]);
      });
    api
      .trending({ signal: ac.signal })
      .then(setTrending)
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      });
    return () => ac.abort();
  }, [newsVersion]);

  useEffect(() => {
    const ac = new AbortController();
    api
      .daily({ signal: ac.signal })
      .then(setDaily)
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      });
    return () => ac.abort();
  }, [user?.id]);

  const typeCount = meta ? Object.keys(meta.questionTypes).length : 14;

  return (
    <div className="space-y-12 sm:space-y-16">
      {/* 1. Latest editions section first */}
      <div className="relative mx-auto w-full max-w-[540px] pr-3 pt-4 sm:pt-6">
        <FrontPage stories={latest} />
        <div className="hidden sm:block">
          <ExtraSeal className="-right-5 -top-8 z-20" />
        </div>
      </div>

      {/* 2. Hot storylines directly after Latest editions */}
      {trending && trending.stories.length > 0 && (
        <section>
          <div className="card p-5 sm:p-6">
            <div className="mb-3 flex items-center gap-2">
              <Flame className="h-5 w-5 text-orange-300" />
              <h2 className="font-display text-xl font-bold text-white">Hot storylines</h2>
            </div>
            <ol className="grid gap-2 md:grid-cols-2">
              {trending.stories.slice(0, 6).map((s, i) => (
                <motion.li
                  key={s.id}
                  initial={{ opacity: 0, x: 16 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.05 }}
                >
                  <Link
                    to={`/article/${s.id}`}
                    className="group flex items-start gap-3 rounded-xl border-2 border-transparent p-3 transition hover:border-mauve hover:bg-ink-900"
                  >
                    <span className="font-display text-2xl font-black text-slate-600 transition group-hover:text-mauve">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-100 group-hover:text-white">{s.title}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {meta?.sections.find((x) => x.key === s.section)?.label} · {timeAgo(s.publishedAt)} · {s.questionCount} questions
                      </div>
                    </div>
                  </Link>
                </motion.li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {/* 3. Read today hero + CTAs */}
      <section className="relative">
        <motion.div initial="hidden" animate="show" className="relative z-10">
          <motion.div variants={fadeUp} custom={0} className="chip mb-5 !bg-mauve !text-peach">
            <Sparkles className="h-3.5 w-3.5" />
            <Typewriter text={user ? `${greeting()}, ${user.displayName.split(' ')[0]}` : 'Current affairs, gamified'} delay={500} />
          </motion.div>
          <h1 className="font-display text-[2.5rem] font-black leading-[0.98] text-white sm:text-7xl">
            {['Read today.', 'Master tomorrow.'].map((line, i) => (
              <motion.span
                initial={{ y: '110%' }}
                animate={{ y: 0 }}
                transition={{ delay: 0.15 + i * 0.15, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                className={i ? 'text-accent inline-block' : 'inline-block'}
                key={line}
              >
                {line}
              </motion.span>
            ))}
          </h1>
          <motion.p variants={fadeUp} custom={2} className="mt-5 max-w-2xl text-lg leading-relaxed text-slate-400 sm:text-xl">
            NewsQuest pulls fresh releases from the <b>Press Information Bureau</b> (
            <a href="https://pib.gov.in" target="_blank" rel="noopener noreferrer" className="underline hover:text-white">
              pib.gov.in
            </a>
            ), <b className="font-display font-bold italic text-slate-200">The Times of India</b>, and{' '}
            <b className="font-display font-bold italic text-slate-200">The Hindu</b>, condenses them into section-wise digests and turns every story
            into practice MCQs — statement analysis, match-the-following, spot the error and more.
          </motion.p>
          <p className="mt-2 max-w-2xl text-xs text-slate-500">
            {NON_GOV_DISCLAIMER}{' '}
            <Link to="/sources" className="font-semibold underline hover:text-white">
              View official sources
            </Link>
          </p>
          <motion.div variants={fadeUp} custom={3} className="mt-6 flex flex-wrap gap-3">
            <Link to="/arena?mode=daily" className="btn-cta">
              <Swords className="h-5 w-5" /> {daily?.done ? 'Enter the Arena' : 'Play Daily Challenge'}
              <ArrowRight className="h-5 w-5" />
            </Link>
            <Link to="/news" className="btn-ghost min-h-[3.25rem] px-6 text-base">
              <ScrollText className="h-5 w-5" /> Today&apos;s digest
            </Link>
          </motion.div>
        </motion.div>
      </section>

      {/* 4. Aspirant journey + Daily Challenge */}
      <section className="grid gap-5 lg:grid-cols-3">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="card relative overflow-hidden p-6 lg:col-span-2"
        >
          {user ? (
            <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center">
              <div className="grid h-20 w-20 shrink-0 place-items-center rounded-3xl border-2 border-mauve bg-bronze text-5xl shadow-hard">
                {user.avatar}
              </div>
              <div className="flex-1">
                <div className="label">Level {user.level.level}</div>
                <div className="font-display text-3xl font-black text-white">{user.level.title}</div>
                <XPBar progress={user.level.progress} className="mt-3" />
                <div className="mt-1.5 text-xs text-slate-500">
                  {user.level.xpIntoLevel} / {user.level.xpForNext} XP to level {user.level.level + 1}
                </div>
              </div>
              <div className="flex gap-3 sm:flex-col">
                <span className="chip !text-orange-300"><Flame className="h-3.5 w-3.5" /> {user.streak}-day streak</span>
                <span className="chip !text-amber-300"><Coins className="h-3.5 w-3.5" /> {user.coins} coins</span>
              </div>
            </div>
          ) : (
            <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex-1">
                <h2 className="font-display text-2xl font-bold text-white">Start your aspirant journey</h2>
                <p className="mt-1 text-slate-400">
                  Play news quizzes right away, or create a local profile on your phone to save solved questions, XP, streaks, achievements, and your Vault.
                </p>
              </div>
              <Link to="/login?mode=register" className="btn-primary">
                Create free account <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          )}
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.1 }}>
          <Link
            to="/arena?mode=daily"
            className="group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border-2 border-mauve bg-mauve p-6 shadow-hard-bronze transition duration-150 hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
          >
            <motion.div
              className="absolute -right-6 -top-6 text-bronze/25"
              animate={{ rotate: 360 }}
              transition={{ duration: 40, repeat: Infinity, ease: 'linear' }}
            >
              <CalendarClock className="h-36 w-36" />
            </motion.div>
            <div className="relative">
              <div className="label !text-bronze">Daily Challenge · {daily?.day ?? 'today'}</div>
              <div className="mt-1 font-display text-3xl font-black text-peach">
                {daily?.done ? 'Done! ' + daily.result?.correct + '/' + daily.result?.total : daily?.inProgress ? 'Resume your run' : '10 questions · 1.5x XP'}
              </div>
              <p className="mt-1 text-sm text-sage">Same set for everyone today. Climb from easy to expert.</p>
            </div>
            <div className="btn-cta-invert mt-6 w-fit min-h-0 px-5 py-2.5 !text-sm">
              {daily?.done ? 'See the arena' : 'Play now'} <ArrowRight className="cta-arrow h-4 w-4" />
            </div>
          </Link>
        </motion.div>
      </section>

      {/* 5. Latest stories swipe deck */}
      <section>
        <div className="mb-5 flex items-end justify-between">
          <div>
            <div className="label mb-1">Fresh off the wire</div>
            <h2 className="section-title">Latest stories</h2>
          </div>
          <Link to="/news" className="btn-subtle">View all <ArrowRight className="h-4 w-4" /></Link>
        </div>
        {latest === null ? (
          <div className="mx-auto max-w-2xl">
            <ArticleCardSkeleton />
          </div>
        ) : (
          <SwipeStoryDeck items={latest} />
        )}
      </section>

      {/* 6. The pipeline last */}
      <section>
        <div className="mb-8 text-center">
          <div className="label mb-1">The pipeline</div>
          <h2 className="section-title">From headline to high score</h2>
        </div>
        <div className="relative grid gap-5 md:grid-cols-3">
          <div className="absolute left-[16%] right-[16%] top-10 hidden border-t-[3px] border-dashed border-mauve md:block" />
          {[
            { icon: Rss, title: 'Fetch', text: 'RSS feeds from PIB, The Times of India and The Hindu are polled on a schedule, de-duplicated and pushed live to your screen.', color: 'bg-bronze text-mauve' },
            { icon: BookOpenCheck, title: 'Summarise', text: 'Each story is condensed into a TL;DR and key points; sections get topic-wise digests with an exam lens of people, places, schemes and numbers.', color: 'bg-mauve text-peach' },
            { icon: BrainCircuit, title: 'Quiz', text: `${typeCount} question formats at four difficulty levels - play solo modes, earn XP and badges, and save tricky ones to your Vault for revision.`, color: 'bg-peach text-mauve' },
          ].map((s, i) => (
            <motion.div
              key={s.title}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.15, duration: 0.6 }}
              className="card relative p-6 text-center"
            >
              <motion.div
                whileInView={{ rotate: [0, -10, 10, 0] }}
                viewport={{ once: true }}
                transition={{ delay: 0.4 + i * 0.15, duration: 0.8 }}
                className={`mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl border-2 border-mauve shadow-hard-sm ${s.color}`}
              >
                <s.icon className="h-6 w-6" />
              </motion.div>
              <h3 className="font-display text-lg font-bold text-white">
                {i + 1}. {s.title}
              </h3>
              <p className="mt-2 text-sm text-slate-400">{s.text}</p>
            </motion.div>
          ))}
        </div>
      </section>
    </div>
  );
}
