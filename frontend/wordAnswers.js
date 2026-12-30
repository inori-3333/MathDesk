import { paperNumber } from './paperAnswers';
import { wordScoredHeading, hasWordScoreLabel, wordAnswerSection } from './wordHeadings';

// A long solution can extend beyond the adjacent segment sent to the model.
// Carry explicit major-question headings through the whole Word document.
// Only constrain a segment wholly owned by one uniquely headed answer.
export function wordAnswerContext(document, page) {
  if (!['doc', 'docx'].includes(document?.format)) return null;
  const known = new Set(), counts = new Map(), segments = [];
  let inAnswers = false, current = null;
  for (const part of document.pages) {
    const opening = inAnswers ? current : null, headings = [];
    let boundary = false;
    for (const raw of part.text.split('\n')) {
      const line = raw.normalize('NFKC').trim();
      if (wordAnswerSection(line)) {
        inAnswers = true; current = null; boundary = true; continue;
      }
      const explicit = wordScoredHeading(line);
      if (!inAnswers) { if (explicit) known.add(String(Number(explicit))); continue; }
      const standalone = line.match(/^\((\d+)\)$/)?.[1];
      const labelled = line.match(/^(?:\((\d+)\)|(\d+)\s*[.、]?)\s*【答案】/)?.slice(1).find(Boolean);
      const number = explicit || labelled || standalone && known.has(String(Number(standalone))) && standalone;
      if (number) {
        current = String(Number(number)); headings.push(current);
        counts.set(current, (counts.get(current) || 0) + 1);
      } else if (standalone || hasWordScoreLabel(line)) {
        // Ambiguous numbered lines may begin a different question or a step.
        // Drop ownership rather than assigning subsequent content by guess.
        current = null; boundary = true;
      }
    }
    segments.push({ opening, headings, boundary });
  }
  const target = segments[page - 1];
  if (!target) return null;
  const scoped = [...new Set([target.opening, ...target.headings].filter(Boolean))];
  return { openingNumber: target.opening, headings: target.headings,
    allowedNumbers: target.opening && !target.boundary && scoped.every(n => counts.get(n) === 1) ? scoped : null,
    onlyNumber: target.opening && !target.boundary && !target.headings.length && counts.get(target.opening) === 1 ? target.opening : null,
    headingLocations: segments.flatMap((s, i) => s.headings.map(number => ({ number, segment: i + 1 }))) };
}

// A standalone option after a Roman subpart, immediately followed by the next
// scored question, is an explicit short answer. It is not an unfinished proof
// step. Only use evidence inside the answer section, with unique major numbers.
export function wordShortAnswers(document) {
  if (!['doc', 'docx'].includes(document?.format)) return [];
  const lines = document.pages.flatMap((p, i) => p.text.split('\n').map(text => ({ text: text.trim(), page: i + 1 })))
    .filter(l => l.text && !/^\[(?:矢量图|Word公式)|^以下图号/.test(l.text));
  const heading = wordScoredHeading;
  let inAnswers = false, number;
  const counts = new Map(), candidates = [];
  for (let i = 0; i < lines.length; i++) {
    const { text, page } = lines[i];
    if (wordAnswerSection(text)) { inAnswers = true; number = undefined; continue; }
    if (!inAnswers) continue;
    const nextNumber = heading(text);
    if (nextNumber) { number = String(Number(nextNumber)); counts.set(number, (counts.get(number) || 0) + 1); continue; }
    const m = text.match(/^[（(]\s*([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩIVX]+)\s*[)）]\s*([①-⑳A-D](?:\s*[、，,]\s*[①-⑳A-D])*)\s*[.。]?$/);
    if (!number || !m || !lines[i + 1] || !heading(lines[i + 1].text) || heading(lines[i + 1].text) === number) continue;
    candidates.push({ number, page, part: m[1], answer: m[2], source: text });
  }
  return candidates.filter(c => counts.get(c.number) === 1);
}

export function preserveWordShortAnswers(value, document, page) {
  const facts = wordShortAnswers(document).filter(f => f.page === page);
  if (!facts.length) return value;
  const answers = value.answers.map(a => ({ ...a }));
  let warning = value.warning;
  const comparable = text => text.normalize('NFKC').replace(/[\s$（）().、，,:：]/g, '');
  for (const fact of facts) {
    const matches = answers.filter(a => paperNumber(a.number) === fact.number);
    if (matches.length !== 1) continue;
    const answer = matches[0], label = `（${fact.part}）${fact.answer}`;
    if (!comparable(answer.answer).includes(comparable(label))) answer.answer += (answer.answer.trim() ? '；' : '') + label;
    // Remove only the disproved claim that this particular standalone answer
    // is unfinished. Preserve every unrelated original-text / OCR warning.
    const clearDisprovedClaim = text => text.split(/(?<=[；;。])/u).filter(clause => {
      const plain = comparable(clause);
      return !(plain.includes(comparable(fact.part)) && plain.includes(comparable(fact.answer)) &&
        /仅出现|仅给出|仅见|只有/.test(clause) && /后续|未完|不完整|含义|归属|无具体内容/.test(clause));
    }).join('');
    answer.uncertainty = clearDisprovedClaim(answer.uncertainty);
    // The page summary can repeat the same claim even after the answer row is
    // repaired. Restrict summary cleanup to clauses naming this question.
    warning = warning.split(/(?<=[；;。])/u).map(clause =>
      new RegExp(`第\\s*${fact.number}\\s*题`).test(clause) ? clearDisprovedClaim(clause) : clause
    ).join('');
  }
  return { ...value, answers, warning };
}
