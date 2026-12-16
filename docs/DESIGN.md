# Design

A private menswear lookbook. The feeling is a printed Italian catalog that happens to know your wardrobe: paper, ink, one photograph at a time, and a sentence of advice you would accept from a good tailor. It is never a dashboard.

## Color

| Name | Value | Use |
|---|---|---|
| Paper | `#F7F2E8` | Every background |
| Card paper | `#EFE7D8` | Photo mats, quiet fills, input backgrounds |
| Ink | `#1B2438` | Text, primary buttons |
| Soft ink | `#565C6C` | Secondary text. Never smaller than 13 px |
| Rule | `#D8CDB9` | Dividers, 1 px |
| Oxblood | `#6E1F2B` | Saved, and only saved. Not for links, errors or buttons |
| Olive | `#47562F` | Words that say a size works |
| Ochre | `#7D5210` | Words that ask for care |

Color never carries meaning alone: the words always say it. Text contrast is at least 4.5 to 1. No gradients, no shadows except under a sheet that covers the page, no rounded tiles. Corners are square, or 2 px on inputs and buttons.

## Type

- **Headlines:** Bodoni Moda (SIL Open Font License), weight 400 to 500, large, tight leading (1.02 to 1.1), set left. Giambattista Bodoni worked in Parma, and this is that letter. iPhone: the built-in `Bodoni 72`, with a serif fallback.
- **Everything else:** Instrument Sans on the web, the system font on iPhone. Prices and controls always use the sans, with tabular figures.
- Web scale in px: 13, 15, 17, 21, 28, 40, 60. iPhone uses text styles so Dynamic Type works up to the largest accessibility size.
- Sentence case everywhere. No all-caps labels, no small labels above headings, no italic single words, no decorative numbering, no arrows on links.

## Layout

- Generous margins: 20 px on phones, 6 to 8 percent of the width on desktops. Text lines under 68 characters.
- Photographs are 4:5, filling their frame on a Card paper mat. Tapping opens the whole picture, uncropped.
- Two-column catalog on phones, three or four on desktops, with uneven rhythm on desktop: one large picture beside two smaller ones.
- Dividers are single hairlines between sections. Nothing is boxed.
- Navigation has four words: Search, Saved, Wardrobe, Profile. Bottom bar on phones, one quiet line at the top on desktops.
- One thing is memorable: the **verdict line**. On a product, a large photograph sits beside one Bodoni sentence such as "Take the medium. The chest is yours; the length runs two centimeters long." Scores are small text further down, never a big number.

## Screens

1. **Search** (home): one field, "Paste a link, or say what you want", then the saved rail as large pictures. Filters stay folded until used. Results stream in. Three groups with plain names: matches every filter, might match, links nobody could check.
2. **Product:** picture, verdict line, the compromise, closest owned tee, size buttons, color, price with the time it was read, Save, "Open at Zara". Then folded: sizes side by side, measurement table, how it moves, where each fact came from, other offers, correct the numbers, ask the shop.
3. **Saved:** lookbook rail, freshness label, compare two.
4. **Compare:** full screen, two pictures, the rows that differ first.
5. **Wardrobe:** owned pieces as pictures, then measurements, wear and wash history, photos.
6. **Profile:** body snapshots, preferences, trial ranges, log of outcomes, stores, AI connections, export, delete, sign out.
7. **Sign in:** name, one line, email, then six digits.

## Words

Plain and specific, second person, no exclamation marks. Say what happened and what to do next. "Zara only opens for real browsers. Open the page in Safari and share it to Forma." Unknown is said, never hidden: "Midsection width is not published." American spelling on screen (color, center, catalog). Code may say `colour`, as the contract does.

## Motion and access

One movement: the saved mark draws itself in when you save. Sheets slide, and everything respects reduced motion. Focus is a 2 px ink outline with 2 px of space. Touch targets are at least 44 px. Every picture has a description, every field a label, and every state (loading, empty, refused, offline, retry, stale) has its own words.
