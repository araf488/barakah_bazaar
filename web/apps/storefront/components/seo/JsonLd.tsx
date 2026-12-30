import type { JsonLdNode } from '../../lib/seo/jsonLd';

const TAG_OPENER = /</g;
const ESCAPED_TAG_OPENER = '\\u003c';

/**
 * Facts for search engines, invisible to readers. It is data, not a script, so the page's policy
 * lets it through without a nonce. Product names and descriptions are typed by staff: every `<`
 * is escaped, or one holding `</script>` would end the block and start markup of its own.
 */
export function JsonLd({ data }: { data: JsonLdNode }) {
  const json = JSON.stringify(data).replace(TAG_OPENER, ESCAPED_TAG_OPENER);
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
