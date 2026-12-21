import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { FrontPage } from '../components/FrontPage';
import { useLive } from '../contexts/LiveContext';
import { api } from '../lib/api';
import type { ArticleCard as Card } from '../lib/types';

export function HomePage() {
  const { newsVersion } = useLive();
  const [latest, setLatest] = useState<Card[] | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    api
      .news({ limit: 24 }, { signal: ac.signal })
      .then((r) => setLatest(r.items))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLatest([]);
      });
    return () => ac.abort();
  }, [newsVersion]);

  return (
    <div className="space-y-6">
      <div className="mx-auto w-full max-w-[580px] pr-2 pt-2 sm:pt-4">
        <FrontPage stories={latest} />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link to="/news" className="btn-ghost !py-2 text-xs">
          Browse all sections <ArrowRight className="h-3.5 w-3.5" />
        </Link>
        <Link to="/arena?mode=daily" className="btn-primary !py-2 text-xs">
          Daily Challenge <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
