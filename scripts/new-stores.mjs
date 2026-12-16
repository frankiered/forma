// Writes the starting record for each store that has none. Never overwrites one.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
const S = `W01 massimodutti|Massimo Dutti|core|massimodutti.com;zara|Zara|core|zara.com;cos|COS|core|cos.com;mango|Mango Man|core|mango.com;uniqlo|Uniqlo|everyday|uniqlo.com
W02 reiss|Reiss|core|reiss.com;suitsupply|Suitsupply|core|suitsupply.com;boggi|Boggi Milano|core|boggi.com;lucafaloni|Luca Faloni|core|lucafaloni.com;clubmonaco|Club Monaco|core|clubmonaco.com;piniparma|Pini Parma|premium|piniparma.com
W03 apc|A.P.C.|core|apc-us.com,apcstore.com;ragandbone|rag & bone|core|rag-bone.com;buckmason|Buck Mason|core|buckmason.com;toddsnyder|Todd Snyder|premium|toddsnyder.com;theory|Theory|premium|theory.com;vince|Vince|premium|vince.com
W04 ralphlauren|Ralph Lauren|premium|ralphlauren.com;sunspel|Sunspel|premium|sunspel.com;orlebarbrown|Orlebar Brown|premium|orlebarbrown.com;nn07|NN.07|premium|nn07.com;jamesperse|James Perse|premium|jamesperse.com;johnsmedley|John Smedley|premium|johnsmedley.com
W05 loropiana|Loro Piana|premium|loropiana.com;brunellocucinelli|Brunello Cucinelli|premium|brunellocucinelli.com;zegna|Zegna|premium|zegna.com;tomford|Tom Ford|premium|tomfordfashion.com;mytheresa|Mytheresa|multibrand|mytheresa.com
W06 mrporter|MR PORTER|multibrand|mrporter.com;ssense|SSENSE|multibrand|ssense.com;endclothing|END. Clothing|multibrand|endclothing.com;farfetch|Farfetch|multibrand|farfetch.com;fwrd|FWRD|multibrand|fwrd.com
W07 nordstrom|Nordstrom|multibrand|nordstrom.com;saks|Saks Fifth Avenue|multibrand|saksfifthavenue.com;neimanmarcus|Neiman Marcus|multibrand|neimanmarcus.com;bloomingdales|Bloomingdale’s|multibrand|bloomingdales.com;shopbop|Shopbop|multibrand|shopbop.com;propercloth|Proper Cloth|multibrand|propercloth.com
W08 abercrombie|Abercrombie & Fitch|everyday|abercrombie.com;jcrew|J.Crew|everyday|jcrew.com;bananarepublic|Banana Republic|everyday|bananarepublic.gap.com;everlane|Everlane|everyday|everlane.com;cuts|Cuts|everyday|cutsclothing.com;trueclassic|True Classic|everyday|trueclassictees.com
W09 lululemon|lululemon|everyday|lululemon.com;vuori|Vuori|everyday|vuoriclothing.com;alo|Alo|everyday|aloyoga.com;yoox|YOOX|resale|yoox.com;theoutnet|THE OUTNET|resale|theoutnet.com
W10 grailed|Grailed|resale|grailed.com;ebay|eBay|resale|ebay.com;therealreal|The RealReal|resale|therealreal.com;vestiaire|Vestiaire Collective|resale|vestiairecollective.com;poshmark|Poshmark|resale|poshmark.com`;
const used = new Set(['grailed', 'therealreal', 'vestiaire']);
const mixed = new Set(['ebay', 'poshmark']);
for (const line of S.split('\n')) {
  const worker = line.slice(0, 3);
  for (const entry of line.slice(4).split(';')) {
    const [id, name, group, hosts] = entry.split('|');
    const dir = `src/retailers/stores/${id}`;
    if (existsSync(`${dir}/manifest.json`)) continue;
    mkdirSync(dir, { recursive: true });
    const blank = { status: 'untested', note: '', checkedAt: null };
    writeFileSync(`${dir}/manifest.json`, `${JSON.stringify({
      id, name, group, worker, hosts: hosts.split(','), home: `https://www.${hosts.split(',')[0].replace(/^bananarepublic/, 'bananarepublic')}`.replace('www.bananarepublic', 'bananarepublic'), country: 'US', currency: 'USD',
      condition: used.has(id) ? 'used' : mixed.has(id) ? 'mixed' : 'new', retrieval: ['page'], searchUrl: null,
      capabilities: { discovery: blank, import: blank, sizes: blank, availability: blank, measurements: blank }, notes: [],
    }, null, 2)}\n`);
  }
}
