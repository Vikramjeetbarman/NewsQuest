import { XMLParser } from 'fast-xml-parser';
import { config } from '../config.js';
import { classifySection } from '../nlp/analyze.js';
import { cleanTitle, contentTokens, decodeEntities, detectLang, normKey, stripHtml } from '../nlp/text.js';
import { HttpError, hash } from '../util.js';
import { FEEDS, isAllowedHost } from './feeds.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 NewsQuest/1.0';
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', trimValues: true });

export const feedState = new Map(
  FEEDS.map(({ gnewsQuery: _g, fallbackQuery: _q, fallbackLimit: _l, langFilter: _f, ...f }) => [
    f.id,
    { ...f, status: 'pending', message: 'Not fetched yet', items: 0, lastAttempt: null, lastOk: null, ms: null, etag: null, lastModified: null },
  ]),
);

const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const txt = (v) => {
  if (v == null) return '';
  if (Array.isArray(v)) return txt(v[0]);
  if (typeof v === 'object') return String(v['#text'] ?? v['@_href'] ?? '');
  return String(v);
};

const httpUrl = (u) => {
  const s = decodeEntities(String(u || '')).trim();
  return /^https?:\/\/[^\s"<>]+$/i.test(s) ? s : null;
};

const ID_QUERY_PARAMS = new Set(['prid', 'id', 'aid', 'artid', 'article_id', 'storyid', 'newsid', 'modid', 'regid', 'lang']);

export function normLink(link) {
  try {
    const u = new URL(link);
    const kept = [];
    for (const [k, v] of u.searchParams.entries()) {
      const kl = k.toLowerCase();
      if (ID_QUERY_PARAMS.has(kl) && v) kept.push(`${kl}=${v}`);
    }
    kept.sort();
    const base = `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`;
    return kept.length ? `${base}?${kept.join('&')}` : base;
  } catch {
    return link;
  }
}

function looksBlocked(body) {
  return /zscaler|access denied|has been blocked|web filter|forbidden|policy violation|captcha/i.test(body.slice(0, 5000));
}

function describeError(err) {
  const code = String(err?.cause?.code || err?.code || '');
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return ['error', 'Timed out waiting for the feed'];
  if (/ECONNRESET|ECONNREFUSED|UND_ERR_SOCKET/.test(code)) return ['blocked', 'Connection reset - likely blocked by a network proxy or firewall'];
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_TLS/.test(code)) return ['blocked', 'TLS certificate rejected (corporate TLS inspection?)'];
  if (/ENOTFOUND|EAI_AGAIN/.test(code)) return ['offline', 'DNS lookup failed - are you online?'];
  return ['error', String(err?.message || err).slice(0, 200)];
}

function extractImage(item, rawDesc) {
  const cands = [
    ...asArray(item['media:content']).map((m) => m?.['@_url']),
    ...asArray(item['media:thumbnail']).map((m) => m?.['@_url']),
    ...asArray(item.enclosure)
      .filter((e) => !e?.['@_type'] || /^image\//.test(e['@_type']))
      .map((e) => e?.['@_url']),
    /img[^>]+src=["']([^"']+)["']/i.exec(rawDesc)?.[1],
  ];
  for (const c of cands) {
    const u = httpUrl(c);
    if (u) return u;
  }
  return null;
}

function normalizeItem(item, feed, now) {
  const rawTitle = txt(item.title);
  const link = httpUrl(txt(item.link) || txt(item.guid));
  const title = cleanTitle(stripHtml(rawTitle));
  if (!title || !link) return null;
  const rawDesc = txt(item.description) || txt(item.summary);
  const description = stripHtml(rawDesc).slice(0, 2500);
  const encoded = stripHtml(txt(item['content:encoded']) || txt(item.content));
  const content = encoded.length > description.length + 40 ? encoded.slice(0, 20000) : '';
  let published = Date.parse(txt(item.pubDate) || txt(item.published) || txt(item.updated) || txt(item['dc:date']));
  if (!Number.isFinite(published) || published > now + 5 * 60_000) published = now;
  if (now - published > config.maxArticleAgeDays * 86_400_000) return null;
  return {
    id: hash(normLink(link)),
    source: feed.source,
    section: feed.section === 'auto' ? classifySection(title, description) : feed.section,
    feedId: feed.id,
    title,
    titleKey: normKey(title).slice(0, 120),
    link,
    description,
    content,
    image: extractImage(item, rawDesc),
    author: stripHtml(txt(item['dc:creator'])) || txt(item.author).slice(0, 120) || null,
    lang: detectLang(`${title} ${description}`),
    publishedAt: published,
  };
}

async function fetchFallbackFeed(feed, query = feed.fallbackQuery) {
  const items = await fetchGoogleNewsSearch(query);
  const now = Date.now();
  const limit = feed.fallbackLimit || 30;
  const byKey = new Map();
  for (const item of items) {
    if (mapHistoricalSource(item?.source?.['@_url'] || '') !== feed.source) continue;
    const title = cleanTitle(stripPublisherSuffix(stripHtml(txt(item.title))));
    const link = httpUrl(txt(item.link) || txt(item.guid));
    if (!title || !link || isNoisyHistoricalTitle(title) || FLUFF_RE.test(title)) continue;
    const titleKey = normKey(title).slice(0, 120);
    if (!titleKey || byKey.has(titleKey)) continue;
    let published = Date.parse(txt(item.pubDate) || txt(item.published));
    if (!Number.isFinite(published) || published > now + 5 * 60_000) published = now;
    if (now - published > config.maxArticleAgeDays * 86_400_000) continue;
    const rawDesc = txt(item.description).replace(/<font[^>]*>[\s\S]*?<\/font>/gi, ' ');
    const cleanedDesc = stripHtml(rawDesc).trim();
    const description =
      cleanedDesc.length > title.length + 25 && !cleanedDesc.toLowerCase().startsWith(title.toLowerCase())
        ? cleanedDesc.slice(0, 2500)
        : title;
    const lang = detectLang(`${title} ${description}`);
    if (feed.langFilter && lang !== feed.langFilter) continue;
    const section = feed.section === 'auto' ? classifySection(title, description) : feed.section;
    const score = examRelevanceScore(title, section, false);
    byKey.set(titleKey, {
      score,
      article: {
        id: hash(normLink(link)),
        source: feed.source,
        section,
        feedId: feed.id,
        title,
        titleKey,
        link,
        description,
        content: '',
        image: extractImage(item, rawDesc),
        author: null,
        lang,
        publishedAt: published,
      },
    });
  }
  return [...byKey.values()]
    .sort((a, b) => b.score - a.score || b.article.publishedAt - a.article.publishedAt)
    .slice(0, limit)
    .map((e) => e.article);
}

async function fetchFeed(feed) {
  const st = feedState.get(feed.id);
  const t0 = Date.now();
  st.lastAttempt = t0;
  if (feed.gnewsQuery) {
    try {
      const items = await fetchFallbackFeed(feed, feed.gnewsQuery);
      Object.assign(st, {
        status: items.length > 0 ? 'ok' : 'error',
        message: items.length > 0 ? `${items.length} English stories (Google News RSS)` : 'No matching stories returned',
        items: items.length,
        lastOk: items.length > 0 ? Date.now() : st.lastOk,
        ms: Date.now() - t0,
        etag: null,
        lastModified: null,
      });
      return items;
    } catch (err) {
      const [status, message] = describeError(err);
      Object.assign(st, { status, message, items: 0, ms: Date.now() - t0, etag: null, lastModified: null });
      return [];
    }
  }
  const headers = { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5' };
  if (st.etag) headers['If-None-Match'] = st.etag;
  if (st.lastModified) headers['If-Modified-Since'] = st.lastModified;
  try {
    const res = await fetch(feed.url, { headers, signal: AbortSignal.timeout(20_000) });
    st.ms = Date.now() - t0;
    if (res.status === 304) {
      Object.assign(st, { status: 'ok', message: 'Not modified since last fetch', lastOk: Date.now() });
      return [];
    }
    const body = (await res.text()).slice(0, 6_000_000);
    if (!res.ok) {
      const blocked = res.status === 403 || res.status === 451 || looksBlocked(body);
      if (blocked && feed.fallbackQuery) {
        const fbItems = await fetchFallbackFeed(feed);
        if (fbItems.length > 0) {
          Object.assign(st, {
            status: 'ok',
            message: `${fbItems.length} via Google News RSS (direct HTTP ${res.status})`,
            items: fbItems.length,
            lastOk: Date.now(),
            ms: Date.now() - t0,
            etag: null,
            lastModified: null,
          });
          return fbItems;
        }
      }
      Object.assign(st, { status: blocked ? 'blocked' : 'error', message: `HTTP ${res.status}${blocked ? ' - access blocked' : ''}`, items: 0, etag: null, lastModified: null });
      return [];
    }
    if (!/^\s*(<\?xml|<rss|<feed|<rdf)/i.test(body)) {
      const blocked = looksBlocked(body);
      if (blocked && feed.fallbackQuery) {
        const fbItems = await fetchFallbackFeed(feed);
        if (fbItems.length > 0) {
          Object.assign(st, {
            status: 'ok',
            message: `${fbItems.length} via Google News RSS (direct blocked)`,
            items: fbItems.length,
            lastOk: Date.now(),
            ms: Date.now() - t0,
            etag: null,
            lastModified: null,
          });
          return fbItems;
        }
      }
      Object.assign(st, {
        status: blocked ? 'blocked' : 'error',
        message: blocked ? 'Blocked by a network filter (received an HTML block page)' : 'Response was not an RSS feed',
        items: 0,
        etag: null,
        lastModified: null,
      });
      return [];
    }
    const doc = parser.parse(body);
    const items = asArray(doc?.rss?.channel?.item ?? doc?.feed?.entry ?? doc?.['rdf:RDF']?.item);
    const now = Date.now();
    const out = items.map((it) => normalizeItem(it, feed, now)).filter(Boolean);
    Object.assign(st, {
      status: 'ok',
      message: `${out.length} recent stories`,
      items: out.length,
      lastOk: now,
      etag: res.headers.get('etag'),
      lastModified: res.headers.get('last-modified'),
    });
    return out;
  } catch (err) {
    const [status, message] = describeError(err);
    Object.assign(st, { status, message, ms: Date.now() - t0 });
    return [];
  }
}

export async function fetchAllFeeds() {
  const queue = [...FEEDS];
  const results = [];
  const worker = async () => {
    while (queue.length) results.push(...(await fetchFeed(queue.shift())));
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  const byId = new Map();
  const titles = new Set();
  for (const it of results.sort((a, b) => b.publishedAt - a.publishedAt)) {
    if (byId.has(it.id) || titles.has(it.titleKey)) continue;
    byId.set(it.id, it);
    titles.add(it.titleKey);
  }
  return [...byId.values()];
}

function findArticleBody(node, depth = 0) {
  if (!node || depth > 8) return '';
  if (Array.isArray(node)) return node.map((n) => findArticleBody(n, depth + 1)).sort((a, b) => b.length - a.length)[0] || '';
  if (typeof node === 'object') {
    if (typeof node.articleBody === 'string') return node.articleBody;
    return Object.values(node).map((n) => findArticleBody(n, depth + 1)).sort((a, b) => b.length - a.length)[0] || '';
  }
  return '';
}

export function extractArticleText(html) {
  let best = '';
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const body = findArticleBody(JSON.parse(m[1].trim()));
      if (body.length > best.length) best = body;
    } catch {}
  }
  if (best.length < 400) {
    const paras = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((m) => stripHtml(m[1]))
      .filter((p) => p.length > 60 && !/subscribe|sign in|©|copyright|download the app|follow us/i.test(p));
    const joined = paras.join('\n\n');
    if (joined.length > best.length) best = joined;
  }
  return stripHtml(best).slice(0, 20000);
}

export async function fetchFullText(link) {
  let url = new URL(link);
  for (let hop = 0; hop < 4; hop++) {
    if (!/^https?:$/.test(url.protocol) || url.port || url.username || !isAllowedHost(url.hostname))
      throw new HttpError(400, 'This source is not allowed for deep reads');
    let res;
    try {
      res = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(15_000) });
    } catch (err) {
      throw new HttpError(502, describeError(err)[1]);
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) break;
      url = new URL(loc, url);
      continue;
    }
    const html = (await res.text()).slice(0, 4_000_000);
    if (!res.ok || looksBlocked(html)) throw new HttpError(502, res.ok ? 'The page was blocked by a network filter' : `Source responded with HTTP ${res.status}`);
    const text = extractArticleText(html);
    if (text.length < 200) throw new HttpError(502, 'Could not extract the article text');
    return text;
  }
  throw new HttpError(502, 'Too many redirects');
}

function mapHistoricalSource(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (host === 'static.pib.gov.in') return null;
    if (host === 'pib.gov.in' || host.endsWith('.pib.gov.in')) return 'pib';
    if (host === 'thehindu.com' || host.endsWith('.thehindu.com')) return 'hindu';
    if (host === 'timesofindia.indiatimes.com' || host.endsWith('.timesofindia.indiatimes.com')) return 'toi';
  } catch {}
  return null;
}

function addDaysUtc(day, delta) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

const istDayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const EXAM_RE =
  /\b(india|parliament|lok sabha|rajya sabha|supreme court|high court|cabinet|ministry|minister|prime minister|president|rbi|repo|inflation|cpi|wpi|gdp|budget|tax|gst|defence|isro|summit|bilateral|treaty|trade|amendment|bill|scheme|yojana|report|index|award|sanction|ceasefire|climate|wildlife|conservation|vaccine|education|election|census|delimitation|missile|railways?|highway|solar|nuclear|semiconductor)\b/i;
const FLUFF_RE =
  /\b(kills? wife|landlord|divorced|matrimonial|horoscope|bigg boss|box office|trailer|girlfriend|boyfriend|viral video|rashifal|astrology|panchang)\b/i;
const PIB_NOISE_RE = /^(sub-?total|grand total|media invitations?|corrigendum)\b/i;

function isNoisyHistoricalTitle(title) {
  if (title.length < 18 || PIB_NOISE_RE.test(title)) return true;
  const compact = title.replace(/\s+/g, '');
  const digits = (compact.match(/\d/g) || []).length;
  if (compact.length > 0 && digits / compact.length > 0.35) return true;
  if (/\bnews$/i.test(title) && title.split(/\s+/).length <= 4) return true;
  return false;
}

const PUBLISHER_SUFFIX_RE =
  /\s+-\s+(Press Information Bureau|(?:www\.)?pib\.gov\.in|The Hindu|Frontline Magazine|BusinessLine|Sportstar|The Times of India|Times of India|PIB)\s*$/i;
const stripPublisherSuffix = (title) => title.replace(PUBLISHER_SUFFIX_RE, '');

function examRelevanceScore(title, section, isExamQuery) {
  let score = isExamQuery ? 2 : 0;
  if (EXAM_RE.test(title)) score += 3;
  if (['national', 'world', 'business', 'scitech', 'environment', 'health', 'education'].includes(section)) score += 2;
  if (FLUFF_RE.test(title)) score -= 4;
  return score;
}

async function fetchGoogleNewsSearch(query) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': UA,
          Accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5',
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (res.status === 429 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 1100));
        continue;
      }
      if (!res.ok) return [];
      const body = (await res.text()).slice(0, 6_000_000);
      if (!/^\s*(<\?xml|<rss|<feed)/i.test(body)) return [];
      const doc = parser.parse(body);
      return asArray(doc?.rss?.channel?.item ?? doc?.feed?.entry);
    } catch {
      return [];
    }
  }
  return [];
}

export async function fetchStoriesForDate(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
  const prevDay = addDaysUtc(day, -1);
  const nextDay = addDaysUtc(day, 1);

  // Fetch 3 staggered batches covering both UTC/IST boundary windows and exam sections without 429 bursts
  const [pibPrev, hinduDay] = await Promise.all([
    fetchGoogleNewsSearch(`site:pib.gov.in -site:static.pib.gov.in after:${prevDay} before:${nextDay}`),
    fetchGoogleNewsSearch(`site:thehindu.com after:${day} before:${nextDay}`),
  ]);
  await new Promise((r) => setTimeout(r, 450));
  const [toiDay, hinduSec] = await Promise.all([
    fetchGoogleNewsSearch(`site:timesofindia.indiatimes.com after:${day} before:${nextDay}`),
    fetchGoogleNewsSearch(
      `(site:thehindu.com/news/national OR site:thehindu.com/news/international OR site:thehindu.com/business OR site:thehindu.com/sci-tech OR site:thehindu.com/sport) after:${prevDay} before:${nextDay}`,
    ),
  ]);
  await new Promise((r) => setTimeout(r, 450));
  const [toiSec, pibDay] = await Promise.all([
    fetchGoogleNewsSearch(
      `site:timesofindia.indiatimes.com (India OR Parliament OR RBI OR Modi OR government OR GDP OR Supreme OR summit OR defence OR ISRO OR budget) after:${prevDay} before:${nextDay}`,
    ),
    fetchGoogleNewsSearch(`site:pib.gov.in -site:static.pib.gov.in after:${day} before:${nextDay}`),
  ]);

  const batches = [
    { items: hinduSec, isExamQuery: true },
    { items: toiSec, isExamQuery: true },
    { items: pibPrev, isExamQuery: false },
    { items: pibDay, isExamQuery: false },
    { items: hinduDay, isExamQuery: false },
    { items: toiDay, isExamQuery: false },
  ];

  const byKey = new Map();
  for (const { items, isExamQuery } of batches) {
    for (const item of items) {
      const source = mapHistoricalSource(item?.source?.['@_url'] || '');
      if (!source) continue;

      const rawTitle = stripPublisherSuffix(stripHtml(txt(item.title)));
      const title = cleanTitle(rawTitle);
      const link = httpUrl(txt(item.link) || txt(item.guid));
      if (!title || !link || isNoisyHistoricalTitle(title)) continue;

      const published = Date.parse(txt(item.pubDate) || txt(item.published));
      if (!Number.isFinite(published) || istDayFmt.format(published) !== day) continue;

      const titleKey = normKey(title).slice(0, 120);
      if (!titleKey) continue;

      const rawDesc = txt(item.description).replace(/<font[^>]*>[\s\S]*?<\/font>/gi, ' ');
      const cleanedDesc = stripHtml(rawDesc).trim();
      const extraUseful =
        cleanedDesc.length > title.length + 25 && !cleanedDesc.toLowerCase().startsWith(title.toLowerCase())
          ? cleanedDesc.slice(0, 2500)
          : title;

      const section = classifySection(title, extraUseful);
      const tokens = new Set(contentTokens(title));
      let score = examRelevanceScore(title, section, isExamQuery);
      const prev = byKey.get(titleKey);
      if (prev) {
        if (score > prev.score) prev.score = score;
        continue;
      }

      // Semantic cosine deduplication within the same source & cross-source importance boost
      let mergedDuplicate = false;
      if (tokens.size >= 4) {
        for (const existing of byKey.values()) {
          if (!existing.tokens.size) continue;
          let inter = 0;
          for (const t of tokens) if (existing.tokens.has(t)) inter++;
          const sim = inter / Math.sqrt(tokens.size * existing.tokens.size);
          if (existing.article.source === source && sim >= 0.78) {
            if (score > existing.score) existing.score = score;
            mergedDuplicate = true;
            break;
          }
          if (existing.article.source !== source && sim >= 0.5) {
            existing.score += 2;
            score += 2;
          }
        }
      }
      if (mergedDuplicate) continue;

      byKey.set(titleKey, {
        score,
        tokens,
        article: {
          id: hash(`hist:${day}:${normLink(link)}:${titleKey}`),
          source,
          section,
          feedId: `hist-${source}`,
          title,
          titleKey,
          link,
          description: extraUseful,
          content: '',
          image: extractImage(item, rawDesc),
          author: null,
          lang: detectLang(`${title} ${extraUseful}`),
          publishedAt: published,
        },
      });
    }
  }

  const buckets = { hindu: [], pib: [], toi: [] };
  for (const entry of byKey.values()) {
    buckets[entry.article.source]?.push(entry);
  }
  for (const arr of Object.values(buckets)) {
    arr.sort((a, b) => b.score - a.score || b.article.publishedAt - a.article.publishedAt);
  }

  // Round-robin interleave sources so PIB, The Hindu, and TOI all appear prominently without cutting off valid stories
  const MAX_HISTORICAL = 240;
  const out = [];
  const cursors = { hindu: 0, pib: 0, toi: 0 };
  const order = ['hindu', 'pib', 'toi'];
  while (out.length < MAX_HISTORICAL) {
    let progressed = false;
    for (const s of order) {
      if (out.length >= MAX_HISTORICAL) break;
      const item = buckets[s][cursors[s]];
      if (item) {
        out.push(item.article);
        cursors[s]++;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  return out;
}