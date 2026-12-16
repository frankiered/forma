/** What a chat should send back: one sound claim, one from a forum and one that cannot be true. */
export const GOOD_ANSWER = `Here is what I found.\n\n\`\`\`json\n${JSON.stringify({
  format: 'forma-research', version: 1, summary: 'Two of the three claims come from the shop itself.',
  claims: [
    { productUrl: 'https://bottega-prova.example/heavy-jersey-tee', field: 'stretch', value: 'low', sourceUrl: 'https://bottega-prova.example/heavy-jersey-tee', quote: 'A dense jersey with very little give.' },
    { productUrl: 'https://bottega-prova.example/heavy-jersey-tee', field: 'waist', size: 'M', value: 46, unit: 'cm', sourceUrl: 'https://a-forum.example/thread/12', quote: 'Mine measures 46 at the waist.' },
    { productUrl: 'https://bottega-prova.example/heavy-jersey-tee', field: 'chest', size: 'M', value: 510, unit: 'cm', sourceUrl: 'https://bottega-prova.example/heavy-jersey-tee', quote: 'Chest 510' },
  ],
  suggestions: [{ url: 'https://bottega-prova.example/pima-tee', title: 'Washed pima tee', why: 'Same block, a lighter cloth.' }],
}, null, 1)}\n\`\`\``;
