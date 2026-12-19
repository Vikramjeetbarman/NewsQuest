export const SECTIONS = {
  national: { label: 'National', blurb: 'Polity, governance & the states' },
  world: { label: 'World', blurb: 'Diplomacy & international affairs' },
  business: { label: 'Business', blurb: 'Economy, markets & policy' },
  scitech: { label: 'Science & Tech', blurb: 'Space, research & technology' },
  environment: { label: 'Environment', blurb: 'Climate, wildlife & ecology' },
  health: { label: 'Health', blurb: 'Public health & medicine' },
  sports: { label: 'Sports', blurb: 'Cricket, Olympics & beyond' },
  education: { label: 'Education', blurb: 'Exams, campuses & policy' },
  opinion: { label: 'Opinion', blurb: 'Editorials & analysis' },
  entertainment: { label: 'Culture', blurb: 'Cinema, music & the arts' },
};

export const SOURCES = {
  pib: { name: 'Press Information Bureau', short: 'PIB', home: 'https://pib.gov.in', credit: 'Press Information Bureau (PIB), Government of India' },
  toi: { name: 'The Times of India', short: 'TOI', home: 'https://timesofindia.indiatimes.com', credit: 'The Times of India' },
  hindu: { name: 'The Hindu', short: 'TH', home: 'https://www.thehindu.com', credit: 'The Hindu' },
};

export const FEEDS = [
  { id: 'pib-releases', source: 'pib', section: 'auto', url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3' },
  {
    id: 'pib-en',
    source: 'pib',
    section: 'auto',
    url: 'https://news.google.com/rss/search?q=site:pib.gov.in+-site:static.pib.gov.in+when:2d&hl=en-IN&gl=IN&ceid=IN:en',
    gnewsQuery: 'site:pib.gov.in -site:static.pib.gov.in when:2d',
    fallbackLimit: 20,
    langFilter: 'en',
  },
  {
    id: 'toi-top',
    source: 'toi',
    section: 'auto',
    url: 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms',
    fallbackQuery: 'site:timesofindia.indiatimes.com when:1d',
    fallbackLimit: 30,
    langFilter: 'en',
  },
  { id: 'hindu-national', source: 'hindu', section: 'auto', url: 'https://www.thehindu.com/news/national/feeder/default.rss' },
];

export const ALLOWED_HOSTS = [
  'pib.gov.in',
  'timesofindia.indiatimes.com',
  'indiatimes.com',
  'thehindu.com',
  'thgim.com',
];

export function isAllowedHost(hostname) {
  const h = String(hostname).toLowerCase();
  return ALLOWED_HOSTS.some((d) => h === d || h.endsWith(`.${d}`));
}