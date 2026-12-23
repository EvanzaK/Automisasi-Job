import type { ProfileDTO } from './types';

/**
 * Pure-JS PDF 1.4 generator producing clean, selectable, ATS-friendly binary PDFs
 * using built-in PDF Helvetica / Helvetica-Bold fonts (zero native deps, works on Cloudflare Workers & Node 18).
 */

function toAsciiPdfSafe(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[•·]/g, '-')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function escapePdfString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapLines(text: string, maxChars: number): string[] {
  const out: string[] = [];
  for (const rawLine of toAsciiPdfSafe(text).split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let line = '';
    for (const word of words) {
      if (!line) {
        line = word;
      } else if (line.length + 1 + word.length <= maxChars) {
        line += ' ' + word;
      } else {
        out.push(line);
        line = word;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

interface PdfLine {
  text: string;
  font: 'F1' | 'F2';
  size: number;
  gapAfter: number;
}

export function generateAtsCvPdfBytes(input: {
  profile: ProfileDTO;
  jobTitle?: string;
  company?: string;
  cvDraftText?: string;
}): Uint8Array {
  const { profile, jobTitle, company } = input;
  const bodyText = input.cvDraftText?.trim() || profile.cvSummary;

  const lines: PdfLine[] = [];

  // Header
  lines.push({ text: toAsciiPdfSafe(profile.displayName), font: 'F2', size: 18, gapAfter: 6 });

  const contactParts = [
    profile.location,
    profile.email,
    profile.phone,
    profile.linkedinUrl,
    profile.githubUrl,
    profile.portfolioUrl,
  ].filter(Boolean);

  if (contactParts.length > 0) {
    for (const cLine of wrapLines(contactParts.join(' | '), 88)) {
      lines.push({ text: cLine, font: 'F1', size: 9.5, gapAfter: 3 });
    }
  }

  lines.push({ text: '', font: 'F1', size: 8, gapAfter: 8 });

  // Summary section
  const heading = jobTitle
    ? `RINGKASAN PROFIL - ${jobTitle.toUpperCase()}${company ? ` (${company.toUpperCase()})` : ''}`
    : 'RINGKASAN PROFIL';
  lines.push({ text: toAsciiPdfSafe(heading), font: 'F2', size: 11, gapAfter: 5 });

  for (const l of wrapLines(bodyText, 86)) {
    lines.push({ text: l, font: 'F1', size: 10.5, gapAfter: l === '' ? 5 : 4 });
  }

  // Verified facts
  const verifiedFacts = profile.facts.filter((f) => f.verified);
  if (verifiedFacts.length > 0) {
    lines.push({ text: '', font: 'F1', size: 8, gapAfter: 8 });
    lines.push({
      text: 'PENGALAMAN, PROYEK & PENDIDIKAN TERVERIFIKASI',
      font: 'F2',
      size: 11,
      gapAfter: 6,
    });

    for (const fact of verifiedFacts) {
      const titleText = `${fact.title}${fact.organization ? ` - ${fact.organization}` : ''}`;
      for (const l of wrapLines(titleText, 82)) {
        lines.push({ text: l, font: 'F2', size: 10.5, gapAfter: 3 });
      }
      for (const l of wrapLines(fact.summary, 86)) {
        lines.push({ text: l, font: 'F1', size: 10, gapAfter: 3 });
      }
      if (fact.skills.length > 0) {
        for (const l of wrapLines(`Skill: ${fact.skills.join(', ')}`, 88)) {
          lines.push({ text: l, font: 'F1', size: 9.5, gapAfter: 3 });
        }
      }
      lines.push({ text: '', font: 'F1', size: 6, gapAfter: 5 });
    }
  }

  // Paginate across A4 pages (595 x 842 pt)
  const pageWidth = 595;
  const pageHeight = 842;
  const marginX = 50;
  const topY = 786;
  const bottomY = 56;

  const pages: string[][] = [[]];
  let currentY = topY;

  for (const line of lines) {
    const lineHeight = line.size + line.gapAfter;
    if (currentY - lineHeight < bottomY) {
      pages.push([]);
      currentY = topY;
    }
    if (line.text) {
      pages[pages.length - 1].push(
        `BT /${line.font} ${line.size} Tf ${marginX} ${currentY.toFixed(1)} Td (${escapePdfString(
          line.text
        )}) Tj ET`
      );
    }
    currentY -= lineHeight;
  }

  // Assemble PDF objects:
  // 1: Catalog, 2: Pages, 3: Font Helvetica, 4: Font Helvetica-Bold, 5..N: Page + Content pairs
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  // Placeholder slots 1..4
  objects.push('');
  objects.push('');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  for (const pageCommands of pages) {
    const contentStream = pageCommands.join('\n');
    const contentBytesLen = new TextEncoder().encode(contentStream).length;
    const contentObjNum = objects.length + 1;
    objects.push(`<< /Length ${contentBytesLen} >>\nstream\n${contentStream}\nendstream`);

    const pageObjNum = objects.length + 1;
    pageObjNums.push(pageObjNum);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>`
    );
  }

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${
    pageObjNums.length
  } >>`;

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let bytePos = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    bytePos += b.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  for (let i = 0; i < objects.length; i++) {
    offsets.push(bytePos);
    pushStr(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`);
  }

  const xrefStart = bytePos;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  const total = new Uint8Array(bytePos);
  let cursor = 0;
  for (const c of chunks) {
    total.set(c, cursor);
    cursor += c.length;
  }
  return total;
}
