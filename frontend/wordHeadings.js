// Explicit scored headings are reliable even when Word mixes parenthesised
// numbers, numbered lists, and "本题满分" within the same answer section.
export function wordScoredHeading(text) {
  const match = text.normalize('NFKC').trim().match(/^(?:\((\d+)\)|(\d+)\s*[.、])\s*\(?(?:本(?:小)?题(?:\s*满分)?|共)\s*\d+\s*分(?:\)|(?=\s|$))/);
  return match ? String(Number(match[1] || match[2])) : null;
}
export const hasWordScoreLabel = text => /(?:本(?:小)?题(?:\s*满分)?|共)\s*\d+\s*分/.test(text.normalize('NFKC'));
export const wordAnswerSection = text => /^(?:.*数学\s*)?(?:参考答案|参考解答|答案与解析|答案解析|答案及评分参考|答案及评分标准)(?:及评分标准)?(?:\s*20\d{2}(?:[./年-]\d{1,2})?(?:[./月-]\d{1,2}日?)?)?\s*$/.test(text.normalize('NFKC').trim());
