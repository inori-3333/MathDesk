import Search from './search.cjs';

// Derive display metadata without renaming files or changing question associations.
export function sourcePresentation(source, metadata = {}) {
  const originalName = source.name || '';
  const years = [...new Set((originalName.match(/(?:19|20)\d{2}/g) || []))];
  const folderYears = [...new Set(((source.folder || '').match(/(?:19|20)\d{2}/g) || []))];
  const inferredYear = years.length === 1 ? years[0] : !years.length && folderYears.length === 1 ? folderYears[0] : '';
  const region = originalName.match(/北京(?:市)?(东城|西城|朝阳|海淀|丰台|石景山|门头沟|房山|通州|顺义|昌平|大兴|怀柔|平谷|密云|延庆)(?:区)?/);
  const format = (source.path.match(/\.(pdf|docx?)$/i)?.[1] || '').toUpperCase();
  const name = metadata.name ?? originalName;
  const displayName = metadata.name ?? (name.replace(/^\d+[_、.\s-]+(?=(?:19|20)\d{2})/, '').replace(/\.(pdf|docx?)$/i, '').trim());
  return { ...source, ...metadata, originalName, displayName: displayName || name,
    year: metadata.year ?? source.year ?? inferredYear, region: metadata.region ?? source.region ?? region?.[1] ?? '',
    exam: metadata.exam ?? source.exam ?? originalName.match(/一模|二模|三模|期中|期末|月考|开学|高考/)?.[0] ?? '', format };
}

function sourceSearchRecord(source) {
  const progressLabels = { pending: ['未核验', '含未核验'], issue: ['存疑', '含存疑'], error: ['有错误', '含错误'], passed: ['已通过'] };
  return {
    title: source.displayName, source: source.originalName, note: source.folder,
    year: source.year, region: source.region, exam: source.exam,
    tags: [source.format, ...Object.entries(progressLabels).flatMap(([status, labels]) => source.progress?.[status] > 0 ? labels : []),
      ...(!source.year ? ['未标注年份'] : []), ...(!source.region ? ['未标注区县'] : [])].filter(Boolean),
  };
}

// The same AND/label/year/pinyin rules as the question bank, using document metadata.
export function sourceMatcher(query, sources) {
  const matches = Search.questionMatcher(query, sources.map(sourceSearchRecord));
  return source => matches(sourceSearchRecord(source));
}

export function matchesSource(source, { query = '', year = '', region = '', format = '', progress = '' }) {
  const matches = (value, filter) => !filter || (filter === '__unset__' ? !value : value === filter);
  const p = source.progress;
  return sourceMatcher(query, [source])(source) &&
    matches(source.year, year) && matches(source.region, region) && (!format || source.format === format) &&
    (!progress || (progress === 'empty' && !p.total) || (progress === 'entered' && p.total > 0) ||
      (progress === 'pending' && p.pending > 0) || (progress === 'issue' && p.issue > 0) || (progress === 'error' && p.error > 0));
}
