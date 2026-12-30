import { normalizeMethods } from './methodTaxonomy.cjs';
import { questionScore } from './questionScore.js';
import { bundledPaperPath } from './bundledPaperIdentity.js';
import { classificationConfirmed } from './offlineClassification.cjs';
// Teaching-oriented analytics: how often a knowledge point is examined, where it sits in a paper,
// how it trends over years and how it is combined with methods and other knowledge points.
const text = value => String(value ?? "").trim();
const unique = values => [...new Set((Array.isArray(values) ? values : []).map(text).filter(Boolean))];
const nameOrder = (a, b) => a.localeCompare(b, "zh-CN", { numeric: true });
export const percentage = (count, total) => total ? count / total * 100 : 0;

// Sources that are entry channels rather than an actual exam paper.
const entrySources = new Set(["", "手动录入", "照片录入"]);
export const paperKey = q => entrySources.has(text(q.source)) ? "" : bundledPaperPath(text(q.sourcePath)) || text(q.source);
// "20(2)" / "第 20 题" -> 20; numbers outside a normal paper are ignored.
export const questionNumber = q => {
  const match = text(q.number).match(/\d+/);
  const number = match ? Number(match[0]) : 0;
  return number >= 1 && number <= 40 ? number : 0;
};

export const scopes = [
  { value: "all", label: "全部题目" },
  { value: "confirmed", label: "仅分类已确认" },
  { value: "tagged", label: "含待确认分类" },
];
export function sampleQuestions(questions, scope = "confirmed") {
  return questions.filter(q => !q.deleted && (scope === "all" || (unique(q.tags).length && (scope === "tagged" || classificationConfirmed(q)))));
}

// Only explicit method wording in the saved solution is recognized. Never infer a
// method from the question's topic, stem or an unaccepted AI candidate.
const methodPatterns = [
  ["分类讨论", /分类讨论|分情况讨论/], ["数形结合", /数形结合/],
  ["换元法", /换元/], ["配方法", /配方/], ["待定系数法", /待定系数/],
  ["反证法", /反证法/], ["数学归纳法", /数学归纳法/],
  ["构造法", /构造(?:函数|数列|辅助函数)/], ["特殊值法", /特殊值法|特值法/],
  ["排除法", /排除法/], ["枚举法", /枚举|逐一(?:列举|检验)|穷举/],
  ["参数法", /参数法/], ["整体代入法", /整体代入/],
  ["导数法", /求导|求(?:一阶|二阶)导数|利用导数|由导数/],
  ["坐标法", /建立.{0,8}坐标系|建系|坐标法/], ["向量法", /向量法/],
  ["消元法", /消元/], ["因式分解法", /因式分解/],
  ["基本不等式法", /由基本不等式|利用基本不等式|根据基本不等式/],
  ["判别式法", /判别式/], ["韦达定理", /韦达定理|韦达关系/],
  ["正弦定理", /正弦定理/], ["余弦定理", /余弦定理/],
  ["裂项相消法", /裂项/], ["错位相减法", /错位相减/],
  ["累加法", /累加法/], ["累乘法", /累乘法/],
];
export function questionMethods(q, recognize = true) {
  const saved = normalizeMethods(q.methods).methods;
  if (saved.length) return { names: saved, source: "annotated" };
  const solution = text(q.confirmedAnalysis) || text(q.analysis);
  const names = recognize ? methodPatterns.filter(([, pattern]) => solution.split(/[。；;\n]/).some(sentence =>
    !/不(?:能|宜|用|必|适合)|无需|无须|避免|错误|不可/.test(sentence) && pattern.test(sentence)
  )).map(([name]) => name) : [];
  const canonical = normalizeMethods(names).methods;
  return { names: canonical, source: canonical.length ? "recognized" : "missing" };
}

const countMap = () => new Map();
const bump = (map, key, by = 1) => map.set(key, (map.get(key) || 0) + by);
const ranked = map => [...map].sort((a, b) => b[1] - a[1] || nameOrder(String(a[0]), String(b[0])));
const top = (map, limit) => ranked(map).slice(0, limit).map(([name, count]) => ({ name, count }));

export const levels = [
  { key: "core", label: "必考", min: 80 },
  { key: "frequent", label: "常考", min: 50 },
  { key: "occasional", label: "偶考", min: 0 },
];
const levelOf = rate => levels.find(level => rate >= level.min).key;
export const levelLabel = key => levels.find(level => level.key === key)?.label || "未考";

// Compare with all earlier eligible papers, weighted by their sample sizes.
export function scoreChange(series) {
  if (series.length < 2 || series.some(point => !point.scoredPapers)) return null;
  const latest = series.at(-1), earlier = series.slice(0, -1);
  const before = earlier.reduce((sum, point) => sum + point.score, 0) / earlier.reduce((sum, point) => sum + point.scoredPapers, 0);
  return latest.averageScore - before;
}
export function trendOf(series) {
  const change = scoreChange(series);
  if (change === null) return "";
  return change >= 0.05 ? "up" : change <= -0.05 ? "down" : "flat";
}
export const trendLabels = { up: "增加", down: "减少", flat: "持平" };

export function analyze(questions, taxonomy = [], scope = "confirmed", recognizeMethods = true) {
  const sample = sampleQuestions(questions, scope);
  const active = questions.filter(q => !q.deleted);
  const coverage = { available: active.length,
    confirmed: active.filter(q => unique(q.tags).length && classificationConfirmed(q)).length,
    pending: active.filter(q => unique(q.tags).length && !classificationConfirmed(q)).length,
    untagged: active.filter(q => !unique(q.tags).length).length,
    single: 0, multiple: 0, noTags: 0,
    annotated: 0, recognized: 0, missing: 0 };
  const papers = new Map();
  const tags = new Map();
  const methods = countMap();
  const positions = new Map();
  const pairs = countMap();
  const selected = new Set(sample);
  const incompletePositions = new Set(active.filter(q => !selected.has(q) || !unique(q.tags).length)
    .map(q => JSON.stringify([paperKey(q), questionNumber(q)])));
  const classifiedPapers = new Set();
  for (const q of sample) {
    const paper = paperKey(q), year = text(q.year), number = questionNumber(q);
    const qTags = unique(q.tags), method = questionMethods(q, recognizeMethods), qMethods = method.names;
    if (paper && !papers.has(paper)) papers.set(paper, { key: paper, name: text(q.source), year, score: 0, missing: 0, unclassified: 0, outsideScope: 0, questions: 0 });
    if (paper) {
      const entry = papers.get(paper), score = questionScore(q);
      entry.questions++;
      if (!qTags.length) entry.unclassified++;
      else classifiedPapers.add(paper);
      if (score === null) entry.missing++;
      else entry.score += score;
    }
    coverage[qTags.length > 1 ? "multiple" : qTags.length ? "single" : "noTags"]++;
    coverage[method.source]++;
    qMethods.forEach(name => bump(methods, name));
    qTags.forEach((a, i) => qTags.slice(i + 1).forEach(b => bump(pairs, [a, b].sort(nameOrder).join("\u0000"))));
    if (paper && number && !incompletePositions.has(JSON.stringify([paper, number]))) {
      if (!positions.has(number)) positions.set(number, { number, papers: new Set(), tags: countMap(), types: countMap() });
      const position = positions.get(number);
      position.papers.add(paper);
      qTags.forEach(name => position.tags.set(name, (position.tags.get(name) || new Set()).add(paper)));
      if (text(q.type)) bump(position.types, text(q.type));
    }
    for (const name of qTags) {
      if (!tags.has(name)) tags.set(name, { name, count: 0, papers: new Set(), years: countMap(), types: countMap(), numbers: countMap(), methods: countMap(), partners: countMap(), questions: [] });
      const tag = tags.get(name);
      tag.count++;
      tag.questions.push(q);
      if (paper) { tag.papers.add(paper); if (year) tag.years.set(year, (tag.years.get(year) || new Set()).add(paper)); }
      if (text(q.type)) bump(tag.types, text(q.type));
      if (paper && number) bump(tag.numbers, number);
      qMethods.forEach(method => bump(tag.methods, method));
      qTags.forEach(other => other !== name && bump(tag.partners, other));
    }
  }

  // A scope switch must not turn a partially classified paper into a complete
  // score sample by hiding its unclassified or unconfirmed questions.
  for (const q of active) {
    if (!selected.has(q) && papers.has(paperKey(q))) papers.get(paperKey(q)).outsideScope++;
  }

  const paperYears = countMap();
  for (const paper of papers.values()) if (paper.year) bump(paperYears, paper.year);
  const years = [...paperYears.keys()].sort(nameOrder);
  const paperTotal = papers.size;
  // Unknown classification is not evidence that a knowledge point scored zero.
  // Only papers with complete classification AND scoring enter score averages.
  const scoredPapers = [...papers.values()].filter(paper => !paper.missing && !paper.unclassified && !paper.outsideScope);
  const eligible = new Set(scoredPapers.map(paper => paper.key));
  const scoredPaperTotal = scoredPapers.length;
  const totalScore = scoredPapers.reduce((sum, paper) => sum + paper.score, 0);
  const scoredPaperYears = countMap();
  for (const paper of scoredPapers) if (paper.year) bump(scoredPaperYears, paper.year);
  const excludedPaperTotal = paperTotal - scoredPaperTotal;
  const incompleteClassificationPaperTotal = [...papers.values()].filter(paper => paper.unclassified || paper.outsideScope).length;
  const incompleteScorePaperTotal = [...papers.values()].filter(paper => paper.missing).length;
  const missingScoreTotal = [...papers.values()].reduce((sum, paper) => sum + paper.missing, 0);
  const topics = [...tags.values()].map(tag => {
    const rate = percentage(tag.papers.size, classifiedPapers.size);
    const scoredQuestions = tag.questions.filter(q => eligible.has(paperKey(q)));
    const score = scoredQuestions.reduce((sum, q) => sum + questionScore(q), 0);
    const averageScore = scoredPaperTotal ? score / scoredPaperTotal : null;
    const series = years.map(year => {
      const score = scoredQuestions.filter(q => papers.get(paperKey(q)).year === year).reduce((sum, q) => sum + questionScore(q), 0);
      const scoredPapers = scoredPaperYears.get(year) || 0;
      return { year, count: tag.years.get(year)?.size || 0, papers: paperYears.get(year), score, scoredPapers, averageScore: scoredPapers ? score / scoredPapers : null };
    });
    return {
      score, averageScore, scoreShare: percentage(score, totalScore), scoreChange: scoreChange(series),
      name: tag.name, count: tag.count, papers: tag.papers.size, rate,
      level: paperTotal ? levelOf(rate) : "", series, trend: trendOf(series),
      types: top(tag.types, 3), numbers: top(tag.numbers, 3),
      methods: top(tag.methods, Infinity), partners: top(tag.partners, 6),
      questions: tag.questions,
    };
  }).sort((a, b) => (b.averageScore ?? -1) - (a.averageScore ?? -1) || b.papers - a.papers || b.count - a.count || nameOrder(a.name, b.name));

  const standard = unique(taxonomy);
  return {
    total: sample.length, classifiedTotal: sample.length - coverage.noTags, coverage,
    paperTotal, scoredPaperTotal, excludedPaperTotal, incompleteClassificationPaperTotal, incompleteScorePaperTotal,
    missingScoreTotal, totalScore, scoredPaperYears: Object.fromEntries(scoredPaperYears), years, paperYears: Object.fromEntries(paperYears),
    topics,
    missing: standard.filter(name => !tags.has(name)),
    methods: top(methods, Infinity),
    positions: [...positions.values()].sort((a, b) => a.number - b.number).map(position => ({
      number: position.number, papers: position.papers.size,
      tags: top(new Map([...position.tags].map(([name, papers]) => [name, papers.size])), Infinity), types: top(position.types, 1),
    })),
    pairs: ranked(pairs)
      .map(([key, count]) => ({ names: key.split("\u0000"), count })),
  };
}
