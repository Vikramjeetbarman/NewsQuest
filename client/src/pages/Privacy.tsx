import { ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CONTACT_EMAIL, NON_GOV_DISCLAIMER, PageHeader } from '../components/ui';

export function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader eyebrow="Legal & Compliance" title={<>Privacy <span className="text-accent">Policy</span></>}>
        Effective Date: December 17, 2026
      </PageHeader>

      <div className="card space-y-5 p-6 text-sm leading-relaxed text-slate-300">
        <div className="flex items-start gap-3 rounded-xl border-2 border-mauve bg-peach p-4 text-mauve">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="space-y-1.5">
            <div>
              <b>Independent Educational App (Disclaimer):</b> {NON_GOV_DISCLAIMER}
            </div>
            <div className="text-xs">
              <b>Official Public Sources Referenced:</b>{' '}
              <a href="https://pib.gov.in" target="_blank" rel="noopener noreferrer" className="underline">
                https://pib.gov.in
              </a>{' '}
              (Press Information Bureau),{' '}
              <a href="https://www.thehindu.com" target="_blank" rel="noopener noreferrer" className="underline">
                https://www.thehindu.com
              </a>{' '}
              (The Hindu), and{' '}
              <a href="https://timesofindia.indiatimes.com" target="_blank" rel="noopener noreferrer" className="underline">
                https://timesofindia.indiatimes.com
              </a>{' '}
              (The Times of India).
            </div>
          </div>
        </div>

        <section className="space-y-1.5">
          <h2 className="font-display text-lg font-bold text-white">1. Data Stored on Your Phone</h2>
          <p>
            All personal data—including local user profiles, solved question history, Vault starred questions, revision notes, study reminder preferences, XP, streaks, coins, and achievements—is stored strictly inside your device’s local storage (SQLite on Android, IndexedDB on web). NewsQuest does not upload your personal quiz progress or profiles to any cloud database. Exporting PDFs or study notes creates files locally on your device only when you tap Download or Share.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-display text-lg font-bold text-white">2. Backups & Account Deletion</h2>
          <p>
            You can export your local account data to a JSON backup file or permanently delete any local account at any time from your{' '}
            <Link to="/profile" className="font-semibold text-mauve underline">
              Profile
            </Link>{' '}
            page.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-display text-lg font-bold text-white">3. News Sync & External Links</h2>
          <p>
            When online, the app fetches public news summaries and generated practice questions from the NewsQuest server. Clicking an original news link opens the publisher’s webpage in your device’s default web browser, subject to that publisher’s privacy policy.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-display text-lg font-bold text-white">4. Screen Protection &amp; No Ad Trackers</h2>
          <p>
            To protect exam practice content and user privacy, the Android app blocks screenshots, screen recording, and screen sharing at the system window level. NewsQuest does not sell user data or embed third-party ad tracking SDKs.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-display text-lg font-bold text-white">5. Contact</h2>
          <p>
            Questions or privacy requests: <span className="font-mono text-white">{CONTACT_EMAIL}</span>
          </p>
        </section>
      </div>
    </div>
  );
}
