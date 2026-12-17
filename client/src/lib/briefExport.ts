import { jsPDF } from 'jspdf';
import { LETTERS } from './format';
import { sectionLabel } from '../components/ui';
import type { ArticleCard, ArticleFull, Digest, StarredNewsItem, VaultItem } from './types';

// Standard PDF Helvetica supports WinAnsiEncoding; replace common symbols cleanly to avoid garbled glyphs
function pdfSafe(raw: string): string {
  return String(raw || '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/•|·/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function createWriter(title: string, subtitle: string) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const maxWidth = pageWidth - margin * 2;
  let y = 46;

  // Masthead banner
  doc.setFillColor(42, 39, 36);
  doc.rect(0, 0, pageWidth, 68, 'F');
  doc.setTextColor(250, 240, 226);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(pdfSafe(title), margin, 32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(214, 198, 174);
  doc.text(pdfSafe(subtitle), margin, 50);
  y = 92;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 44) {
      doc.addPage();
      y = 48;
    }
  };

  const heading = (text: string) => {
    ensureSpace(32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(42, 39, 36);
    doc.text(pdfSafe(text), margin, y);
    y += 5;
    doc.setDrawColor(180, 150, 110);
    doc.setLineWidth(1);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  const paragraph = (text: string, opts: { bold?: boolean; size?: number; indent?: number; gap?: number; color?: [number, number, number] } = {}) => {
    const size = opts.size ?? 10;
    const indent = opts.indent ?? 0;
    doc.setFont('helvetica', opts.bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    const [r, g, b] = opts.color ?? [35, 35, 35];
    doc.setTextColor(r, g, b);
    const lines = doc.splitTextToSize(pdfSafe(text), maxWidth - indent) as string[];
    const lineH = size * 1.38;
    for (const line of lines) {
      ensureSpace(lineH + 4);
      doc.text(line, margin + indent, y);
      y += lineH;
    }
    y += opts.gap ?? 6;
  };

  const finalize = (): string => {
    const total = doc.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(120, 120, 120);
      doc.text('NewsQuest (Independent App) | Sources: https://pib.gov.in, thehindu.com, timesofindia.indiatimes.com', margin, pageHeight - 22);
      doc.text(`Page ${i} of ${total}`, pageWidth - margin - 52, pageHeight - 22);
    }
    return doc.output('datauristring');
  };

  return { heading, paragraph, ensureSpace, finalize, addGap: (n = 8) => { y += n; } };
}

export function buildDigestPdfBase64(digest: Digest, articles: ArticleCard[], sectionLabelText: string, day: string | null): string {
  const dateLabel = day || new Date().toISOString().slice(0, 10);
  const w = createWriter(
    `NewsQuest Study Brief - ${sectionLabelText}`,
    `Date: ${dateLabel}   |   ${digest.articleCount} stories analysed   |   PIB, The Hindu & TOI`,
  );

  if (digest.brief.length) {
    w.heading('1. 60-Second Exam Brief');
    digest.brief.forEach((b, i) => w.paragraph(`${i + 1}. ${b.text}`, { size: 10.5, gap: 6 }));
    w.addGap(4);
  }

  if (digest.lens.numbers.length) {
    w.heading('2. Key Figures & Numbers');
    digest.lens.numbers.slice(0, 8).forEach((n) => w.paragraph(`- ${n.value}: ${n.context}`, { size: 9.8, indent: 4, gap: 5 }));
    w.addGap(4);
  }

  if (digest.storylines.length) {
    w.heading('3. Topic-Wise Storylines');
    digest.storylines.slice(0, 8).forEach((s) => {
      w.paragraph(`${s.label}${s.size > 1 ? ` (${s.size} stories)` : ''}`, { bold: true, size: 10.5, gap: 2 });
      w.paragraph(s.summary, { size: 9.5, indent: 8, gap: 6, color: [65, 65, 65] });
    });
    w.addGap(4);
  }

  if (articles.length) {
    w.heading('4. Headlines & TL;DR Summary');
    articles.slice(0, 24).forEach((a, i) => {
      w.paragraph(`${i + 1}. [${sectionLabel(a.section)}] ${a.title}`, { bold: true, size: 10, gap: 2 });
      const body = a.tldr && a.tldr !== a.title ? a.tldr : a.description;
      if (body && body !== a.title) {
        w.paragraph(body, { size: 9.2, indent: 10, gap: 6, color: [75, 75, 75] });
      }
    });
  }

  return w.finalize();
}

export function buildArticlePdfBase64(article: ArticleFull, questionsCount: number): string {
  const dateStr = new Date(article.publishedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const w = createWriter(
    'NewsQuest Article Capsule',
    `${sectionLabel(article.section)}   |   ${article.source.toUpperCase()}   |   ${dateStr}   |   ${questionsCount} Practice MCQs`,
  );

  w.paragraph(article.title, { bold: true, size: 13.5, gap: 8 });
  if (article.summary?.tldr) {
    w.heading('TL;DR');
    w.paragraph(article.summary.tldr, { size: 10.5, gap: 8 });
  }
  if (article.summary?.points?.length) {
    w.heading('Key Study Points & Insights');
    article.summary.points.forEach((p, i) => w.paragraph(`${i + 1}. ${p}`, { size: 10, gap: 5 }));
  }
  const body = article.content || article.description;
  if (body) {
    w.heading('Full Report Summary');
    body.split(/\n+/).forEach((para) => {
      if (para.trim()) w.paragraph(para.trim(), { size: 9.8, gap: 5 });
    });
  }
  const ents = (article.entities || []).filter((e) => e.type !== 'MISC').slice(0, 12);
  if (ents.length) {
    w.heading('Exam Entities & Terms');
    w.paragraph(ents.map((e) => `${e.text} (${e.type})`).join('  |  '), { size: 9.5, color: [70, 70, 70] });
  }
  return w.finalize();
}

export function buildVaultPdfBase64(items: VaultItem[], questionTypes: Record<string, string>): string {
  const w = createWriter(
    'NewsQuest Vault Revision Sheet',
    `${items.length} starred MCQs with explanations & personal notes`,
  );

  w.heading('Practice Questions');
  items.forEach((it, idx) => {
    const q = it.question;
    if (!q) return;
    w.paragraph(`Q${idx + 1}. [${sectionLabel(it.section)} · ${it.difficulty.toUpperCase()} · ${questionTypes[q.type] || q.type}]`, { bold: true, size: 9.5, gap: 2 });
    w.paragraph(q.prompt, { bold: true, size: 10.2, gap: 3 });
    if (q.statements?.length) {
      q.statements.forEach((s, si) => w.paragraph(`  ${si + 1}. ${s}`, { size: 9.5, indent: 8, gap: 2 }));
    }
    if (q.pairs) {
      q.pairs.left.forEach((l, li) => w.paragraph(`  ${LETTERS[li]}. ${l}  <->  ${li + 1}. ${q.pairs?.right[li] ?? ''}`, { size: 9.5, indent: 8, gap: 2 }));
    }
    q.options.forEach((opt, oi) => w.paragraph(`(${LETTERS[oi]}) ${opt}`, { size: 9.5, indent: 10, gap: 2 }));
    if (it.note) w.paragraph(`Note: ${it.note}`, { size: 9, indent: 10, gap: 4, color: [90, 70, 40] });
    w.addGap(4);
  });

  w.heading('Answer Key & Explanations');
  items.forEach((it, idx) => {
    const q = it.question;
    if (!q) return;
    w.paragraph(`Q${idx + 1}: (${LETTERS[q.answer] ?? 'A'}) ${q.options[q.answer] ?? ''} - ${q.explanation}`, { size: 9.3, gap: 5 });
  });

  return w.finalize();
}

export function buildStarredNewsPdfBase64(items: StarredNewsItem[]): string {
  const w = createWriter(
    'NewsQuest Starred News Archive',
    `${items.length} starred stories with briefs, key points & personal notes`,
  );

  items.forEach((it, idx) => {
    const dateStr = new Date(it.publishedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    w.heading(`${idx + 1}. ${it.title}`);
    w.paragraph(`${sectionLabel(it.section)} | ${it.source.toUpperCase()} | ${dateStr}`, { size: 8.8, gap: 4, color: [110, 100, 90] });
    if (it.tldr) {
      w.paragraph(`TL;DR: ${it.tldr}`, { bold: true, size: 9.8, gap: 4 });
    }
    it.bullets.slice(0, 6).forEach((b) => {
      w.paragraph(`- ${b}`, { size: 9.5, indent: 8, gap: 3 });
    });
    if (it.note) {
      w.paragraph(`Note: ${it.note}`, { size: 9.2, indent: 8, gap: 4, color: [90, 70, 40] });
    }
    w.addGap(6);
  });

  return w.finalize();
}

export function formatDigestShareText(digest: Digest, articles: ArticleCard[], sectionLabelText: string, day: string | null): string {
  const dateLabel = day || new Date().toISOString().slice(0, 10);
  const lines: string[] = [
    `*NewsQuest · ${sectionLabelText} (${dateLabel})*`,
    `${digest.articleCount} stories analysed · Current Affairs Brief`,
    '',
    '*60-Second Brief:*',
    ...digest.brief.map((b, i) => `${i + 1}. ${b.text}`),
  ];
  if (digest.lens.numbers.length) {
    lines.push('', '*Key Numbers:*');
    digest.lens.numbers.slice(0, 5).forEach((n) => lines.push(`• ${n.value} — ${n.context}`));
  }
  if (articles.length) {
    lines.push('', '*Top Stories:*');
    articles.slice(0, 5).forEach((a) => lines.push(`• ${a.title}`));
  }
  lines.push('', 'Shared from NewsQuest');
  return lines.join('\n');
}
