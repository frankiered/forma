import { describe, expect, it } from 'vitest';
import type { CategoryId } from '@/domain/categories';
import { fitSigns } from './words';

// Every name and sentence here is invented. The real ones are in the shelf, where the rules were measured.
const read = (category: CategoryId, title: string, text = '', composition?: string) => fitSigns({ category, title, text, composition });
const fit = (category: CategoryId, title: string, text = '') => read(category, title, text).fit;
const level = (category: CategoryId, title: string, text = '', composition?: string) => {
  const { stretch } = read(category, title, text, composition);
  return stretch && `${stretch.level}${stretch.sure ? ' sure' : ''}`;
};

describe('fit', () => {
  it.each<[CategoryId, string, string, string | null]>([
    ['tshirt', 'Harbor Tee', 'Cut in a slim fit from soft cotton.', 'slim'],
    ['tshirt', 'Harbor Tee', 'Cut in a regular fit with short sleeves.', 'regular'],
    ['shirt', 'Standard-Fit Harbor Shirt', '', 'regular'],
    ['shirt', 'Relaxed Harbor Shirt', '', 'relaxed'],
    ['knitwear', 'Harbor Hoodie', 'A boxy fit that sits at the hip.', 'relaxed'],
    ['knitwear', 'Harbor Hoodie', 'This oversized hoodie is all you need.', 'oversized'],
    ['jeans', 'Skinny Harbor Jean', '', 'skinny'],
    ['jeans', 'Harbor Jean', 'An extra slim fit.', 'skinny'],
    ['trousers', 'Harbor Trouser', 'The fit is relaxed and a little loose.', 'relaxed'],
    ['trousers', 'Harbor Trouser', 'Relaxed in fit, sharp in line.', 'relaxed'],
  ])('%s, %s, %s is %s', (category, title, text, is) => expect(fit(category, title, text)).toBe(is));

  it('rounds half a step to the ordinary side', () => {
    expect(fit('trousers', 'Harbor Trouser', 'High-rise with a semi-slim fit.')).toBe('regular');
    expect(fit('tshirt', 'Harbor Tee', 'A slightly oversized fit.')).toBe('relaxed');
  });

  it('reads the same word by garment', () => {
    expect(fit('shirt', 'Harbor Shirt', 'An athletic fit.')).toBe('slim');
    expect(fit('jeans', 'Harbor Jean', 'An athletic fit.')).toBe('relaxed');
    expect(fit('tshirt', 'Harbor Tee', 'A baggy fit.')).toBe('oversized');
    expect(fit('jeans', 'Harbor Jean', 'A baggy fit.')).toBe('relaxed');
    expect(fit('shirt', 'Harbor Shirt', 'A tailored fit.')).toBe('slim');
    expect(fit('trousers', 'Tailored Harbor Trousers')).toBeNull();
  });

  it('leaves the shape of the leg out of it and lets it be heard', () => {
    const wide = read('trousers', 'Wide-Leg Harbor Trouser', 'A wide leg and a high waist.');
    expect(wide.fit).toBeNull();
    expect(wide.heard.join(' ').toLowerCase()).toContain('wide');
    expect(fit('jeans', 'Harbor Jean', 'A straight leg and a mid rise.')).toBeNull();
    expect(fit('jeans', 'Harbor Jean', 'A tapered leg.')).toBeNull();
    expect(fit('jeans', 'Harbor Jean', 'A slim straight leg.')).toBe('slim');
  });

  it.each<[CategoryId, string]>([
    ['shirt', 'Pairs well with slim jeans.'],
    ['shirt', 'Wear it with a relaxed fit trouser.'],
    ['jacket', 'Layer it over a fitted tee.'],
    ['tshirt', 'Regular price 40, now 30.'],
    ['shirt', 'Classic Collar, Button Closure.'],
    ['tshirt', 'Less boxy fit than our heavy tee.'],
    ['tshirt', 'It is not an oversized fit.'],
    ['knitwear', 'For relaxed weekends by the sea.'],
    ['jeans', 'Washed for a relaxed, lived-in look.'],
    ['tshirt', 'Choose between a slim fit and a relaxed fit.'],
    ['trousers', 'An elastic waistband for a snug fit.'],
    ['jacket', 'A fitted hood and cuffs.'],
  ])('%s: "%s" says nothing about the fit', (category, text) => expect(fit(category, 'Harbor Piece', text)).toBeNull());

  it('does not take the name of a piece for a denial', () => {
    expect(fit('polo', 'The No-Iron Polo', 'The No-Iron Polo features a regular fit.')).toBe('regular');
  });

  it('believes the name before the text, and neither of two texts that disagree', () => {
    expect(fit('jeans', 'Slim-Fit Harbor Jean', 'Classic fit')).toBe('slim');
    expect(fit('polo', 'Harbor Polo', 'Slim fit polo. Relaxed fit.')).toBeNull();
  });

  it('does not read a brand as a cut', () => {
    expect(fitSigns({ category: 'tshirt', title: 'Slim Harbor Co Logo Tee', brand: 'Slim Harbor Co' }).fit).toBeNull();
  });
});

describe('cropped', () => {
  it('reads a short body and a short leg', () => {
    expect(read('jacket', 'Cropped Harbor Jacket').cropped).toBe(true);
    expect(read('tshirt', 'Harbor Tee', 'A boxy, cropped fit.').cropped).toBe(true);
    expect(read('trousers', 'Cropped Harbor Trouser').cropped).toBe(true);
    expect(read('trousers', 'Harbor Trouser', 'A straight leg with a cropped length.').cropped).toBe(true);
  });
  it('leaves other things that are cropped alone', () => {
    expect(read('tshirt', 'Harbor Tee', 'Wear it with cropped trousers.').cropped).toBe(false);
    expect(read('tshirt', 'Harbor Tee', 'Never cropped, always long.').cropped).toBe(false);
    expect(read('trousers', 'Harbor Trouser', 'A long leg.').cropped).toBe(false);
  });
});

describe('advice', () => {
  it.each<[string, -1 | 0 | 1 | null]>([
    ['Runs large.', -1],
    ['This shirt fits small, so take care.', 1],
    ['For true fit, size down 1 size.', -1],
    ['Please size up 1 size for regular fit.', 1],
    ['We advise you to order one size smaller than your usual size.', -1],
    ['Fits true to size.', 0],
    ['Take your usual size.', 0],
    // These speak to some people, or to people who want another fit than this one.
    ['Between sizes? Size down.', null],
    ['If you are between sizes, size up.', null],
    ['Size up for a looser fit.', null],
    ['Some may need to size down.', null],
    ['Women may need to size down for traditional fit.', null],
    ['Extra length without sizing up.', null],
    ['Model wears a size M.', null],
  ])('"%s" is %s', (text, is) => expect(read('shirt', 'Harbor Shirt', text).advice).toBe(is));

  it('keeps the fit that the advice leads to apart from the fit of the piece', () => {
    expect(read('jeans', 'Harbor Jean', 'Fits slim. Please size up 1 size for regular fit.')).toMatchObject({ fit: 'slim', advice: 1 });
  });
});

describe('stretch', () => {
  it('is sure where the store says it', () => {
    expect(level('jeans', 'Harbor Jean', 'Rigid selvedge denim.')).toBe('none sure');
    expect(level('shirt', 'Harbor Shirt', 'Made from a non-stretch denim.')).toBe('none sure');
    expect(level('trousers', 'Harbor Chino', 'With a touch of stretch.')).toBe('low sure');
    expect(level('trousers', 'Stretch-Cotton Harbor Chino')).toBe('medium sure');
    expect(level('shorts', 'Harbor Short', 'Four-way stretch.')).toBe('medium sure');
    expect(level('tshirt', 'Compression Tee')).toBe('high sure');
  });

  it('works it out from the fibers and the kind of cloth, and is not sure of that', () => {
    expect(level('shirt', 'Harbor Shirt', '', '100% cotton')).toBe('none');
    expect(level('tshirt', 'Harbor Tee', '', '100% cotton')).toBe('low');
    expect(level('knitwear', 'Harbor Sweater', '', '100% wool')).toBe('medium');
    expect(level('knitwear', 'Harbor Sweatshirt', '', '100% cotton')).toBe('low');
    expect(level('tshirt', 'Harbor Tee', '', '94% cotton, 6% elastane')).toBe('medium');
    expect(level('jeans', 'Harbor Jean', '', '99% cotton, 1% elastane')).toBe('low');
    expect(level('shorts', 'Harbor Tights', '', '75% nylon, 25% elastane')).toBe('high');
    expect(level('trousers', 'Harbor Sweat Pants', '', '90% cotton, 10% polyester')).toBe('low');
  });

  it('believes the share over "a hint", and does not stay sure', () => {
    expect(level('trousers', 'Harbor Chino', 'A hint of stretch.', '92% cotton, 8% elastane')).toBe('medium');
  });

  it('does not take the stretch of a part, a lining or a figure of speech for that of the cloth', () => {
    expect(level('shorts', 'Harbor Short', 'A stretch waistband.', '100% cotton')).toBe('none');
    expect(level('shirt', 'Harbor Overshirt', 'Fleece-lined.', '100% cotton')).toBe('none');
    expect(level('shirt', 'Harbor Shirt', 'For the next stretch of road.', '100% linen')).toBe('none');
  });

  it('says nothing where nothing is said', () => {
    expect(level('trousers', 'Harbor Pant')).toBeNull();
    expect(level('tshirt', 'Harbor Tee')).toBeNull();
  });
});

describe('heard', () => {
  it('shows the words of the store as it wrote them, each once', () => {
    const { heard } = read('shirt', 'Relaxed Fit Harbor Shirt', 'A Relaxed Fit shirt. Runs large.', '97% cotton, 3% elastane');
    expect(heard).toContain('Relaxed Fit');
    expect(heard).toContain('Runs large');
    expect(heard).toContain('3% elastane');
    expect(heard.filter((h) => h.toLowerCase() === 'relaxed fit')).toHaveLength(1);
  });
  it('is empty when nothing was found', () => {
    expect(read('tshirt', 'Harbor Tee')).toEqual({ fit: null, cropped: false, advice: null, stretch: null, heard: [] });
  });
});

describe('long text', () => {
  // A page can send anything. The limit is far above what it takes, so that a busy machine does not fail the test.
  it.each(['slightly relaxed, ', 'this slim boxy easy long new ', '1% a b c d ', 'wear over the ', 'rigid a b c ', '99 ', '—'])('does not run away on "%s" over and over', (unit) => {
    const from = performance.now();
    read('trousers', unit.repeat(5000), unit.repeat(20000), unit.repeat(5000));
    expect(performance.now() - from).toBeLessThan(2000);
  });
});
