// Keep the existing layout budget without cutting a visible character in half.
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function takeWholeCharacters(text, limit) {
  if (text.length <= limit) return text;
  return text.slice(0, graphemes.segment(text).containing(limit).index);
}
