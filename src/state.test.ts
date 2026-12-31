import { describe, expect, it } from 'vitest';
import {
  defaultState,
  embedState,
  isDebug,
  readState,
  stateToSearch,
  switchGarment,
  withBody,
  withGarment,
  type AppState,
  type StateOptions,
} from './state';
import type { GarmentId } from './garments/garments';

/** A second kind of garment for these tests: only on the form, in cotton or modal, plain or striped. */
import { DEFAULT_WIND, WIND_LIMITS } from './scene/breeze';
const TOP = 'top' as GarmentId;
/** A third, sized by the waist and the hips and shown on the legs form. */
const BOTTOM = 'bottom' as GarmentId;

const OPTIONS: StateOptions = {
  engines: ['veil', 'nedo', 'jolt'],
  garments: [
    {
      id: 'nightgown',
      displays: ['hanger', 'form'],
      fabrics: ['satin', 'modal', 'cotton', 'lace'],
      prints: ['none', 'dots', 'stripes', 'gingham', 'floral', 'leopard'],
      styleKey: 'style',
      walks: true,
    },
    {
      id: TOP,
      displays: ['form'],
      fabrics: ['cotton', 'modal'],
      prints: ['none', 'stripes'],
      styleKey: 'teeStyle',
    },
    {
      id: BOTTOM,
      displays: ['legs'],
      fabrics: ['cotton'],
      prints: ['none'],
      sizing: 'bottom',
      walks: true,
      colors: ['midnight', 'ivory'],
    },
  ],
  styles: ['slip', 'long-v', 'babydoll'],
  teeStyles: ['oversized', 'fitted'],
  sizes: ['s', 'xs', 'm', 'l', 'xl'],
  colors: ['ivory', 'blush', 'midnight'],
};

describe('readState', () => {
  it('uses the defaults for an empty query', () => {
    expect(readState('', OPTIONS)).toEqual({
      engine: null,
      garment: 'nightgown',
      display: 'hanger',
      style: 'slip',
      teeStyle: 'oversized',
      size: 's',
      fabric: 'satin',
      robe: null,
      print: 'none',
      color: 'ivory',
      compare: null,
      versus: null,
      versusFabric: null,
      breeze: false,
      wind: DEFAULT_WIND,
      fit: false,
      motion: null,
      body: null,
    });
  });

  it('reads every field', () => {
    const state = readState(
      '?engine=jolt&display=form&style=long-v&size=xl&fabric=lace&print=floral&color=blush&compare&fit',
      OPTIONS,
    );
    expect(state).toEqual({
      engine: 'jolt',
      garment: 'nightgown',
      display: 'form',
      style: 'long-v',
      teeStyle: 'oversized',
      size: 'xl',
      fabric: 'lace',
      robe: null,
      print: 'floral',
      color: 'blush',
      compare: 'engines',
      versus: null,
      versusFabric: null,
      breeze: false,
      wind: DEFAULT_WIND,
      fit: true,
      motion: null,
      body: null,
    });
  });

  it('ignores unknown values instead of failing', () => {
    const state = readState('?engine=physx&garment=cape&style=tutu&size=xxxl&color=ff00', OPTIONS);
    expect(state).toEqual(defaultState(OPTIONS));
  });

  it('opens links from when prints were fabrics as the same look', () => {
    expect(readState('?fabric=dots', OPTIONS)).toMatchObject({ fabric: 'satin', print: 'dots' });
    expect(readState('?fabric=gingham', OPTIONS)).toMatchObject({
      fabric: 'cotton',
      robe: null,
      print: 'gingham',
    });
  });

  it('reads a custom color, with or without its #', () => {
    expect(readState('?color=C45A3B', OPTIONS).color).toBe('#c45a3b');
    expect(readState('?color=%23c45a3b', OPTIONS).color).toBe('#c45a3b');
    expect(readState('?color=red', OPTIONS).color).toBe('ivory');
  });
});

describe('embedState', () => {
  it('keeps the garment, its look, its breeze and its motion', () => {
    const state: AppState = {
      ...defaultState(OPTIONS),
      fabric: 'cotton',
      print: 'gingham',
      breeze: true,
      display: 'form',
      motion: 'turn',
    };
    expect(embedState(state)).toEqual(state);
    expect(stateToSearch(embedState(state), OPTIONS, false, true)).toBe(
      '?display=form&fabric=cotton&print=gingham&breeze&motion=turn&embed',
    );
  });

  it('leaves out the engine, comparisons and the fit map', () => {
    const state: AppState = {
      ...defaultState(OPTIONS),
      engine: 'nedo',
      compare: 'engines',
      fit: true,
    };
    expect(embedState(state)).toEqual(defaultState(OPTIONS));
    expect(stateToSearch(embedState(state), OPTIONS, false, true)).toBe('?embed');
  });
});

describe('the mannequin', () => {
  // The nightgown may also be shown on the whole mannequin.
  const options: StateOptions = {
    ...OPTIONS,
    garments: OPTIONS.garments.map((g, i) =>
      i === 0 ? { ...g, displays: [...g.displays, 'mannequin'] } : g,
    ),
  };

  it('is a display of its own in the link, and old links read as before', () => {
    const state = readState('?display=mannequin&motion=walk', options);
    expect(state).toMatchObject({ display: 'mannequin', motion: 'walk' });
    expect(stateToSearch(state, options)).toBe('?display=mannequin&motion=walk');
    expect(readState('?display=form', options).display).toBe('form');
    expect(readState('', options).display).toBe('hanger');
  });

  it('is not offered for a garment that does not go on it', () => {
    expect(readState(`?garment=${TOP}&display=mannequin`, options).display).toBe('form');
  });

  it('walks in any garment it wears, a top included, which its own form cannot', () => {
    const tops: StateOptions = {
      ...options,
      garments: options.garments.map((g) =>
        g.id === TOP ? { ...g, displays: [...g.displays, 'mannequin'] } : g,
      ),
    };
    expect(readState(`?garment=${TOP}&display=mannequin&motion=walk`, tops)).toMatchObject({
      display: 'mannequin',
      motion: 'walk',
    });
    expect(readState(`?garment=${TOP}&display=form&motion=walk`, tops).motion).toBeNull();
  });

  it('wears the robe, standing or swaying', () => {
    expect(readState('?display=mannequin&robe=velvet', options).robe).toBe('velvet');
    expect(readState('?display=mannequin&robe&motion=turn', options).robe).toBe('satin');
    expect(readState('?display=mannequin&robe&motion=walk', options).robe).toBeNull();
  });

  it('keeps the fit map and comparing engines, not two garments side by side', () => {
    expect(readState('?display=mannequin&fit', options).fit).toBe(true);
    expect(readState('?display=mannequin&compare', options).compare).toBe('engines');
    expect(readState('?display=mannequin&compare=sizes', options)).toMatchObject({
      display: 'mannequin',
      compare: null,
    });
    expect(readState('?display=mannequin&compare=modal', options).compare).toBeNull();
    expect(readState('?display=form&compare=sizes', options).compare).toBe('sizes');
  });
});

describe('stateToSearch', () => {
  it('is empty when everything is default', () => {
    expect(stateToSearch(defaultState(OPTIONS), OPTIONS)).toBe('');
  });

  it('writes only what differs from the defaults, in a fixed order', () => {
    const state = { ...defaultState(OPTIONS), fabric: 'lace', size: 'm', engine: 'jolt' } as const;
    expect(stateToSearch(state, OPTIONS)).toBe('?engine=jolt&size=m&fabric=lace');
  });

  it('writes the print between the fabric and the color', () => {
    const state = {
      ...defaultState(OPTIONS),
      fabric: 'cotton',
      print: 'gingham',
      color: 'blush',
    } as const;
    expect(stateToSearch(state, OPTIONS)).toBe('?fabric=cotton&print=gingham&color=blush');
  });

  it('writes the compare and fit switches before debug', () => {
    const state = { ...defaultState(OPTIONS), compare: 'engines', fit: true } as const;
    expect(stateToSearch(state, OPTIONS, true)).toBe('?compare&fit&debug');
  });

  it('reads and writes a moving form, on a form only, and without the fit map', () => {
    const moving = readState('?display=form&motion=turn', OPTIONS);
    expect(moving.motion).toBe('turn');
    expect(stateToSearch(moving, OPTIONS)).toBe('?display=form&motion=turn');
    expect(readState('?display=form&motion=cartwheel', OPTIONS).motion).toBeNull();
    expect(readState('?display=hanger&motion=turn', OPTIONS).motion).toBeNull();
    expect(readState('?motion=turn', OPTIONS).motion).toBeNull();
    // A form walks only under a garment with legs beneath it.
    const walking = readState(`?garment=${BOTTOM}&motion=walk`, OPTIONS);
    expect(walking.motion).toBe('walk');
    expect(stateToSearch(walking, OPTIONS)).toContain('motion=walk');
    expect(readState('?display=form&motion=walk', OPTIONS).motion).toBe('walk');
    expect(readState('?display=hanger&motion=walk', OPTIONS).motion).toBeNull();
    expect(readState(`?garment=${TOP}&motion=walk`, OPTIONS).motion).toBeNull();
    // The fit map measures against a form standing still.
    expect(readState('?display=form&fit&motion=turn', OPTIONS)).toMatchObject({
      fit: false,
      motion: 'turn',
    });
    // Moving the garment to the hanger stops it.
    expect(withGarment({ ...moving, display: 'hanger' }, OPTIONS).motion).toBeNull();
  });

  it('reads the fit map only on the dress form, where it is measured', () => {
    expect(readState('?display=form&fit', OPTIONS).fit).toBe(true);
    expect(readState('?display=hanger&fit', OPTIONS).fit).toBe(false);
    expect(readState('?fit', OPTIONS).fit).toBe(false);
  });

  it('compares sizes with compare=sizes, and reads it back', () => {
    const state = { ...defaultState(OPTIONS), compare: 'sizes' } as const;
    expect(stateToSearch(state, OPTIONS)).toBe('?compare=sizes');
    expect(readState('?compare=sizes', OPTIONS).compare).toBe('sizes');
    expect(readState('?compare=other', OPTIONS).compare).toBe('engines');
  });

  it('names the engine to compare with in compare=, and reads it back', () => {
    const state = { ...defaultState(OPTIONS), compare: 'engines', versus: 'jolt' } as const;
    expect(stateToSearch(state, OPTIONS)).toBe('?compare=jolt');
    expect(readState('?compare=jolt', OPTIONS)).toMatchObject({
      compare: 'engines',
      versus: 'jolt',
    });
    expect(readState('?compare', OPTIONS).versus).toBeNull();
    expect(readState('?compare=other', OPTIONS).versus).toBeNull();
  });

  it('stops comparing sizes when there is no size to compare with', () => {
    // XL on a body that L does not fit: nothing smaller to compare with.
    const state = readState('?size=xl&body=105-90-110&compare=sizes', OPTIONS);
    expect(state.compare).toBeNull();
  });

  it('keeps the debug switch', () => {
    expect(stateToSearch(defaultState(OPTIONS), OPTIONS, true)).toBe('?debug');
    expect(stateToSearch(defaultState(OPTIONS), OPTIONS, true, true)).toBe('?embed&debug');
  });

  it('round-trips through readState', () => {
    const state = readState('?display=form&style=babydoll&size=l&color=midnight', OPTIONS);
    expect(readState(stateToSearch(state, OPTIONS), OPTIONS)).toEqual(state);
  });

  it('writes a custom color without its #, and reads it back', () => {
    const state = { ...defaultState(OPTIONS), color: '#c45a3b' } as const;
    expect(stateToSearch(state, OPTIONS)).toBe('?color=c45a3b');
    expect(readState(stateToSearch(state, OPTIONS), OPTIONS)).toEqual(state);
  });
});

describe('the breeze', () => {
  it('is on with ?breeze, blowing the default wind', () => {
    const state = readState('?breeze', OPTIONS);
    expect(state).toMatchObject({ breeze: true, wind: DEFAULT_WIND });
    expect(stateToSearch(state, OPTIONS)).toBe('?breeze');
  });

  it('names its strength and heading once set, and reads them back', () => {
    const state = {
      ...defaultState(OPTIONS),
      breeze: true,
      wind: { strength: 1.5, heading: 90 },
    } as const;
    expect(stateToSearch(state, OPTIONS)).toBe('?breeze=1.5&wind=90');
    expect(readState('?breeze=1.5&wind=90', OPTIONS)).toEqual(state);
  });

  it('is left out of the link while it is off, however it was set', () => {
    const state = { ...defaultState(OPTIONS), wind: { strength: 1.5, heading: 90 } } as const;
    expect(stateToSearch(state, OPTIONS)).toBe('');
  });

  it('holds a link within the strengths offered and a whole turn', () => {
    expect(readState('?breeze=99&wind=-90', OPTIONS).wind).toEqual({
      strength: WIND_LIMITS.max,
      heading: 270,
    });
    expect(readState('?breeze=0&wind=725', OPTIONS).wind).toEqual({
      strength: WIND_LIMITS.min,
      heading: 5,
    });
    expect(readState('?breeze=gale&wind=north', OPTIONS).wind).toEqual(DEFAULT_WIND);
  });
});

describe('comparing fabrics', () => {
  const compared = (search: string) => {
    const { fabric, compare, versusFabric } = readState(search, OPTIONS);
    return { fabric, compare, versusFabric };
  };

  it('names both fabrics in the link, even the default one, and reads them back', () => {
    const state = withGarment(
      { ...defaultState(OPTIONS), compare: 'fabrics', versusFabric: 'lace' },
      OPTIONS,
    );
    expect(stateToSearch(state, OPTIONS)).toBe('?fabric=satin&compare=lace');
    expect(readState('?fabric=satin&compare=lace', OPTIONS)).toEqual(state);
  });

  it('starts with the fabric that moves most differently', () => {
    expect(compared('?compare=fabrics')).toEqual({
      fabric: 'satin',
      compare: 'fabrics',
      versusFabric: 'cotton',
    });
  });

  it('never compares a fabric with itself, or with one the garment is not made in', () => {
    expect(compared('?fabric=cotton&compare=cotton').versusFabric).toBe('modal');
    expect(compared(`?garment=${TOP}&compare=lace`)).toEqual({
      fabric: 'cotton',
      compare: 'fabrics',
      versusFabric: 'modal',
    });
  });

  it('picks another right one when the left becomes it', () => {
    const state = readState('?fabric=satin&compare=cotton', OPTIONS);
    expect(withGarment({ ...state, fabric: 'cotton' }, OPTIONS).versusFabric).toBe('modal');
    expect(withGarment({ ...state, fabric: 'lace' }, OPTIONS).versusFabric).toBe('cotton');
  });

  it('turns off for a garment made in a single fabric', () => {
    expect(compared(`?garment=${BOTTOM}&compare=fabrics`)).toEqual({
      fabric: 'cotton',
      compare: null,
      versusFabric: null,
    });
  });

  it('forgets the right fabric when comparing stops or changes', () => {
    const state = readState('?compare=lace', OPTIONS);
    expect(withGarment({ ...state, compare: null }, OPTIONS).versusFabric).toBeNull();
    expect(withGarment({ ...state, compare: 'sizes' }, OPTIONS).versusFabric).toBeNull();
  });
});

describe('the robe', () => {
  const read = (search: string) => readState(search, OPTIONS);

  it('is read by its fabric, satin when it names none, and written after the fabric', () => {
    expect(read('?display=form&robe=velvet').robe).toBe('velvet');
    expect(read('?robe').robe).toBe('satin');
    const worn = { ...read('?display=form&fabric=modal&color=blush'), robe: 'cotton' as const };
    const search = stateToSearch(worn, OPTIONS);
    expect(search).toBe('?display=form&fabric=modal&robe=cotton&color=blush');
    expect(read(search)).toEqual(worn);
  });

  it('opens on the form, unless the link names the hanger, where it is not worn', () => {
    expect(read('?robe=velvet')).toMatchObject({ display: 'form', robe: 'velvet' });
    expect(read('?robe=velvet&display=hanger')).toMatchObject({ display: 'hanger', robe: null });
  });

  it('is ignored in a fabric it is not made in, and the link opens as without it', () => {
    expect(read('?robe=chiffon')).toEqual(read(''));
  });

  it('comes off where it is not offered: other styles, other garments, and comparing', () => {
    const worn = read('?robe&style=long-v');
    expect(worn).toMatchObject({ robe: 'satin', style: 'long-v' });
    const settle = (change: object) => withGarment({ ...worn, ...change }, OPTIONS).robe;
    expect(settle({})).toBe('satin');
    expect(settle({ style: 'babydoll' })).toBeNull();
    expect(settle({ garment: TOP })).toBeNull();
    expect(settle({ display: 'hanger' })).toBeNull();
    expect(settle({ compare: 'sizes' })).toBeNull();
    expect(settle({ compare: 'engines' })).toBeNull();
    expect(settle({ motion: 'walk' })).toBeNull();
    expect(settle({ motion: 'turn' })).toBe('satin');
  });
});

describe('the try-on body', () => {
  it('is read from bust-waist-hips and written right after the size', () => {
    const state = readState('?display=form&size=l&body=95-76-100&fabric=lace', OPTIONS);
    expect(state.body).toEqual({ bust: 95, waist: 76, hips: 100 });
    expect(stateToSearch(state, OPTIONS)).toBe('?display=form&size=l&body=95-76-100&fabric=lace');
  });

  it('never leaves the garment smaller than the size recommended for the body', () => {
    // Bust 95 and hips 100 need an L; a link asking for S opens in L.
    expect(readState('?size=s&body=95-76-100', OPTIONS).size).toBe('l');
    expect(
      withBody({ ...defaultState(OPTIONS), body: { bust: 95, waist: 76, hips: 100 } }).size,
    ).toBe('l');
  });

  it("sizes a bottom by its own rule: a large bust doesn't size up a pair of jeans", () => {
    const body = { bust: 107, waist: 66, hips: 92 };
    expect(withBody({ ...defaultState(OPTIONS), body }, OPTIONS).size).toBe('xl');
    expect(
      withBody({ ...defaultState(OPTIONS), garment: BOTTOM, display: 'legs', body }, OPTIONS).size,
    ).toBe('s');
  });

  it('is ignored when malformed', () => {
    expect(readState('?body=tall', OPTIONS).body).toBeNull();
  });
});

describe('the garment', () => {
  it('starts on its own first display, fabric and print, and writes only the garment', () => {
    const state = readState(`?garment=${TOP}`, OPTIONS);
    expect(state).toMatchObject({ garment: TOP, display: 'form', fabric: 'cotton', print: 'none' });
    expect(stateToSearch(state, OPTIONS)).toBe(`?garment=${TOP}`);
  });

  it('reads only what the garment is offered in', () => {
    const state = readState(`?garment=${TOP}&display=hanger&fabric=lace&print=stripes`, OPTIONS);
    expect(state).toMatchObject({ display: 'form', fabric: 'cotton', print: 'stripes' });
  });

  it('leaves the style out of the URL of garments without styles, and keeps it for later', () => {
    const state = { ...defaultState(OPTIONS), garment: BOTTOM, style: 'babydoll' } as const;
    const fitted = withGarment(state, OPTIONS);
    expect(fitted.style).toBe('babydoll');
    expect(stateToSearch(fitted, OPTIONS)).not.toContain('style');
  });

  it("writes the style of the garment on show, and keeps the other garment's for later", () => {
    const tee = readState(`?garment=${TOP}&style=fitted`, OPTIONS);
    expect(tee).toMatchObject({ style: 'slip', teeStyle: 'fitted' });
    expect(stateToSearch(tee, OPTIONS)).toBe(`?garment=${TOP}&style=fitted`);
    const gown = { ...tee, garment: 'nightgown', display: 'hanger', style: 'babydoll' } as const;
    expect(stateToSearch(withGarment(gown, OPTIONS), OPTIONS)).toBe(
      '?style=babydoll&fabric=cotton',
    );
    // Back on the tee (cotton), its style is still fitted; its default style stays out of the URL.
    expect(stateToSearch({ ...gown, garment: TOP, display: 'form' }, OPTIONS)).toBe(
      `?garment=${TOP}&style=fitted`,
    );
    expect(stateToSearch({ ...tee, teeStyle: 'oversized' }, OPTIONS)).toBe(`?garment=${TOP}`);
  });

  it('brings what the new garment is offered in when the visitor switches', () => {
    const state = { ...defaultState(OPTIONS), fabric: 'lace', print: 'dots', fit: false } as const;
    expect(withGarment({ ...state, garment: TOP }, OPTIONS)).toMatchObject({
      display: 'form',
      fabric: 'cotton',
      print: 'none',
    });
    // What the new garment has too stays.
    expect(withGarment({ ...state, fabric: 'modal', garment: TOP }, OPTIONS).fabric).toBe('modal');
  });

  it('returns the same state when nothing has to change', () => {
    const state = defaultState(OPTIONS);
    expect(withGarment(state, OPTIONS)).toBe(state);
  });

  it('comes in its own swatches, the first by default, and keeps a custom color', () => {
    const state = readState(`?garment=${BOTTOM}`, OPTIONS);
    expect(state.color).toBe('midnight');
    expect(stateToSearch(state, OPTIONS)).toBe(`?garment=${BOTTOM}`);
    expect(readState(`?garment=${BOTTOM}&color=blush`, OPTIONS).color).toBe('midnight');
    expect(readState(`?garment=${BOTTOM}&color=ivory`, OPTIONS).color).toBe('ivory');
    expect(stateToSearch(readState(`?garment=${BOTTOM}&color=ivory`, OPTIONS), OPTIONS)).toBe(
      `?garment=${BOTTOM}&color=ivory`,
    );
    // Switching to it from a swatch it doesn't come in brings its first; one it has stays.
    const blush = { ...defaultState(OPTIONS), color: 'blush' } as const;
    expect(withGarment({ ...blush, garment: BOTTOM }, OPTIONS).color).toBe('midnight');
    const ivory = { ...defaultState(OPTIONS), color: 'ivory' } as const;
    expect(withGarment({ ...ivory, garment: BOTTOM }, OPTIONS).color).toBe('ivory');
    const custom = { ...defaultState(OPTIONS), color: '#c45a3b' } as const;
    expect(withGarment({ ...custom, garment: BOTTOM }, OPTIONS).color).toBe('#c45a3b');
  });
});

describe('switchGarment', () => {
  /** As OPTIONS, but the top hangs on the hanger too (its default stays the form). */
  const options: StateOptions = {
    ...OPTIONS,
    garments: OPTIONS.garments.map((g) =>
      g.id === TOP ? { ...g, displays: ['form', 'hanger'] } : g,
    ),
  };

  it("takes the new kind's default display from its kind's default", () => {
    const state = defaultState(options);
    expect(state.display).toBe('hanger');
    expect(switchGarment(state, TOP, options)).toMatchObject({ garment: TOP, display: 'form' });
    const top = { ...state, garment: TOP, display: 'form' } as const;
    expect(switchGarment(top, 'nightgown', options).display).toBe('hanger');
  });

  it('keeps a display the visitor chose where the new kind is offered on it', () => {
    const onForm = { ...defaultState(options), display: 'form' } as const;
    expect(switchGarment(onForm, TOP, options).display).toBe('form');
    const topOnHanger = { ...onForm, garment: TOP, display: 'hanger' } as const;
    expect(switchGarment(topOnHanger, 'nightgown', options).display).toBe('hanger');
  });

  it("leaves one the new kind isn't offered on for withGarment to settle", () => {
    const topOnHanger = { ...defaultState(options), garment: TOP, display: 'hanger' } as const;
    const next = switchGarment(topOnHanger, BOTTOM, options);
    expect(withGarment(next, options).display).toBe('legs');
  });
});

describe('isDebug', () => {
  it('detects ?debug with or without a value', () => {
    expect(isDebug('?debug')).toBe(true);
    expect(isDebug('?style=slip&debug=1')).toBe(true);
    expect(isDebug('?style=slip')).toBe(false);
  });
});
