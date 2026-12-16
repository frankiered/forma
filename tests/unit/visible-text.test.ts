import * as cheerio from 'cheerio';
import { expect, test } from 'vitest';
import { visibleText } from '@/retailers/shared';

test('words come in reading order, one piece per line, without what a person cannot see', () => {
  const $ = cheerio.load('<html><head><title>No</title></head><body><p>Made of <b>cotton</b> in Italy</p><script>var a = "no"</script><style>.no{}</style><noscript>no</noscript><template>no</template><svg><text>no</text></svg><!-- no --><ul><li> Crew neck </li><li></li></ul></body></html>');
  expect(visibleText($)).toBe('Made of\ncotton\nin Italy\nCrew neck');
});
test('the page itself is left as it was', () => {
  const $ = cheerio.load('<body><script>1</script><p>a</p></body>');
  visibleText($);
  expect($('script')).toHaveLength(1);
});
test('a page of several megabytes or thousands of levels takes well under a second', () => {
  const wide = cheerio.load(`<body>${'<div><span>word</span> more</div>'.repeat(60_000)}</body>`);
  const started = performance.now();
  expect(visibleText(wide).split('\n')).toHaveLength(120_000);
  expect(performance.now() - started).toBeLessThan(700);
  const deep = cheerio.load('<body></body>');
  let at = deep('body');
  for (let i = 0; i < 20_000; i++) { at.append('<i></i>'); at = at.children().last(); }
  at.text('end');
  expect(visibleText(deep)).toBe('end');
});
