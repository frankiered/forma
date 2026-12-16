# Cross-store matching

Pure functions. `Listing` is a `ParsedProduct` with an `id`, so `{ ...parsed, id }` works. Its measurements may also carry `origin`, `sourceUrl` and `store` from an earlier copy. Pass them when you have them, so the first source is kept and a number from a chat is never shared.

```ts
// same.ts
sameProduct(a: Listing, b: Listing):
  { verdict: 'same' | 'alternative' | 'different', proof: 'barcode' | 'style' | null, colours: string[], supports: boolean, reasons: string[] }

// share.ts
shareMeasurements(from: Listing, to: Listing):
  { copied: SharedMeasurement[], supporting: SharedMeasurement[], conflicts: MeasurementConflict[], reasons: string[] }

// offers.ts
groupOffers(listings: OfferListing[]): OfferGroup[]             // by seller, currency, condition and stock

// terms.ts
searchTermsFor(product: { brand, styleCode?, title, variants }): { text: string, exact: boolean }
```

## What counts as proof

| Evidence | Result |
|---|---|
| The same valid barcode (GTIN) | proof |
| The same brand, manufacturer style code, and color code | proof |
| The same brand, style code, and one clear color name ("Navy", not "Blue" or "Multi") | proof |
| A store's own stock number, or a similar title | never proof |

Proof becomes `same` only when the garment type, fabric, hem, cut, season, length option and size system do not contradict each other. A fact that only one page states is mentioned, not held against the match. `alternative` means related but not proven, with the reason. Barcodes that a shop prints for itself (GS1 prefixes 020 to 029, 040 to 049, 200 to 299) are ignored.

Sizes are compared with their length option: `M Short`, `M` and `M Regular` are three different sizes.

Used, washed, altered and custom pieces are single items. They are never `same`. When the style is proven, `supports` is true and the numbers come back under `supporting`: show them, do not score them.

## Measurements

`copied` holds only numbers for the finished garment from a shop's own product page, only for a size the other listing sells, with the original `sourceUrl` and `store`. A number that was itself copied keeps its first source. There is no price or stock in the result. When both listings have a number and they differ, both are in `conflicts`, and nothing is averaged or copied.

## Search terms

`exact` is true when the text has a style code. Without one the text is brand, name and color, good for finding candidates only.
