# How Forma tells whether something fits

Most stores do not say how a piece measures. Forma still answers for it, and always says what the answer rests on.

## What an answer looks like

A size, how likely it fits, and the reason in one sentence. "Likely fits" begins at 60%, "May fit" at 40%, "A long shot" at 20%. Below that Forma says no.

| It rests on | When | `basis` |
|---|---|---|
| Measurements | Enough of this piece was measured, and every part that has to fit | `measured` |
| Some measurements | A part of it was measured, the rest is worked out | `partly_measured` |
| The size chart | The brand's or the store's own chart, of the body or of the garment | `size_chart` |
| The label | Nothing but the size, and what that size means at other brands | `label` |

Only `measured` can become "Strong match". An estimate is written with "about" and "should be", and is drawn with a dashed line.

## The steps

1. **The words** (`src/sizing/words.ts`). The name and the text say how a piece is cut, whether it runs small or large, and how far its fabric stretches.
2. **The garment** (`src/sizing/model.ts`). `expectedFor` gives every measurement of every size with its error and its source. It adds up what is known, the surer the heavier: the piece's own numbers, the brand's charts, other pieces of the brand, and what a label means everywhere. `sizesMade` names the sizes of a brand whose lists name none.
3. **The person** (`src/engine/target.ts`, `room.ts`). What each part should measure comes from the trial ranges, then from the garments someone owns, then from the body with the usual room, then from the size they usually take.
4. **The answer** (`src/engine/judge.ts`). Each part gets the chance that it lies in the range, errors included. A part that nobody knows lowers the answer and does not stop it. One part that has to fit can spoil the whole.

Steps 1 and 2 know nothing about a person. Step 2 is the same for everyone and is kept in memory.

A collar counts only where the piece was measured. Shops take the neck opening between other points than the trial ranges do, and do not say so.

## The charts

`src/sizing/charts/*.json` has 714 charts of 104 brands. Each says where and when it was read, in which unit, and whether it is about a body or a garment. `charts.schema.ts` refuses a chart with unbelievable numbers or sizes out of order.

**A chart is only here when the store let it be read.** A refusal counts for the whole brand, its sister sites and its other countries included. Ralph Lauren, J.Crew, Adidas, Columbia, Marmot, Wrangler, Louis Vuitton, Dior, Stone Island, Theory, PAIGE, Rhone and New Balance are among those without one for that reason. Their pieces are judged by a store's chart, or by the label.

Never type in a number from memory, a photo, a review or a forum.

## Building it again

```
npx tsx scripts/check-sizing.mts
npx tsx scripts/build-sizing.mts <samples> <shelf> --check
npx tsx scripts/check-fit-shelf.mts <shelf>
```

- The first checks the charts. The second writes `charts.generated.ts` and `model.generated.ts`, in half a minute. Without samples it only renews the charts. The third counts what an invented person would be told about every piece of the stores' lists.
- `samples` are 2,984 measured pieces of 473 brands, and `shelf` is a copy of the stores' lists. Both are too large for this repository and hold the stores' own texts, so they stay on the owner's computer, in `%LOCALAPPDATA%\forma-tools\sizing-data`.
- Never edit a generated file.

## How good it is

Each brand was left out once and guessed from the others. 69% of the guesses were nearer than the error they stated, and two thirds is what that error promises. From the label alone, the chest of a tee is off by about 3.9 cm, a shirt by 4.6, knitwear by 5.9, a jacket by 6.1, and a waistband by 2 to 2.6.

So the label is enough to rule sizes out and to say which one to try first. It is not enough to promise a fit, and the app does not.

On 2026-12-17, 20,363 of 20,394 pieces got an answer. Before, it was 14,366. The other 31 have no size, or one that says nothing about a grown person's body, such as `TIR`, `IV`, `O/S` or `Boys L`. For those Forma claims nothing.

A second comparison asks which size Forma picks and which one the brand's own size chart names for the same chest or waist. Over 5,802 pieces with such a chart and an invented person of medium build, 73% were the same size and nearly all the others the one beside it. For a small and a large build the same size came out for 68% and 65%. Being one size apart is not always a mistake: many of those pieces have a garment chart that shows them cut slim or wide. This says that the answers are consistent, not that the clothes fit.

**How much room brands give.** 211 measured pieces have a brand that also says which body each size is for, so the room is the width less half the chest. Half of the brands give 3.5 to 7 cm in a shirt, 2 to 4 in a polo, 0.5 to 2.5 in a tee, 6 to 11 in a jacket and 4.5 to 10.5 in a knit. The ranges in `room.ts` begin there and end where other brands' regular cuts end, so the size a brand cuts for someone is not called too tight. Most of these pieces are Sunspel's, so each brand counts once.

**Two sizes that fit equally well** are both named, the trimmer first. A letter that is cut for a chest two sizes off is not offered as one of them.

**Keep the model and the ranges together.** `room.ts` says how much room clothes should have, and the model says how large they are. Where the two disagree, every piece leans to another size, and no single answer looks wrong. `sizes-in-the-wild.test.ts` holds them against each other for eleven kinds of piece.

## Kinds that are not like the others

- **Coats and blazers.** A coat is long on purpose, so its length is not judged, and it goes over more layers. A blazer is cut closer than outerwear. Someone's own jackets say nothing about their coats, or the other way round.
- **Waists with a cord or elastic** give way, so their range is wide, whether the label has letters or numbers.
- **Numbers on the label** mean inches, European, French or Japanese sizes, or a collar. `model.labels.ts` decides from the whole run of sizes, and a run in a scale that nobody named gets a larger error.

## Known gaps

- A shirt with short sleeves that its name does not mention is taken for a long-sleeved one.
- Chrome Hearts, VETEMENTS, Balenciaga and Simone Rocha publish no numbers that could be used, and Rick Owens only a conversion of sizes.
- The room that clothes have where no chart gives it is assumed. Those lines say so in `room.ts` and `model.assumed.ts`.
