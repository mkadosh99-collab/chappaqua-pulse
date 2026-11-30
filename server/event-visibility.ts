// Filter saved and future collected town meetings without re-fetching sources.
export function isPublicCommunityEvent(event: { title: string; source: string }) {
  const title = event.title;
  if (/\bBAB\b/i.test(title)) return false;
  const townSource = /new castle|town|recreation/i.test(event.source);
  const municipalBody = /\b(town board|planning board|zoning board|architectural review|board of architectural|conservation board|advisory board)\b/i.test(title);
  const committee = /\bcommittee\b/i.test(title);
  const meeting = /\b(meeting|session|hearing|agenda)\b/i.test(title);
  return !((municipalBody || (townSource && committee)) && (meeting || municipalBody));
}
