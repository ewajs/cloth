import { describe, expect, it } from 'vitest';
import { defaultState, isDebug, readState, stateToSearch, type StateOptions } from './state';

const OPTIONS: StateOptions = {
  engines: ['nedo', 'jolt'],
  displays: ['hanger', 'form'],
  styles: ['slip', 'long-v', 'babydoll'],
  sizes: ['s', 'xs', 'm', 'l', 'xl'],
  fabrics: ['satin', 'modal', 'cotton', 'lace'],
  prints: ['none', 'dots', 'gingham', 'floral'],
  colors: ['ivory', 'blush', 'midnight'],
};

describe('readState', () => {
  it('uses the defaults for an empty query', () => {
    expect(readState('', OPTIONS)).toEqual({
      engine: null,
      display: 'hanger',
      style: 'slip',
      size: 's',
      fabric: 'satin',
      print: 'none',
      color: 'ivory',
      compare: false,
    });
  });

  it('reads every field', () => {
    const state = readState(
      '?engine=jolt&display=form&style=long-v&size=xl&fabric=lace&print=floral&color=blush&compare',
      OPTIONS,
    );
    expect(state).toEqual({
      engine: 'jolt',
      display: 'form',
      style: 'long-v',
      size: 'xl',
      fabric: 'lace',
      print: 'floral',
      color: 'blush',
      compare: true,
    });
  });

  it('ignores unknown values instead of failing', () => {
    const state = readState('?engine=physx&style=tutu&size=xxxl&color=ff00', OPTIONS);
    expect(state).toEqual(defaultState(OPTIONS));
  });

  it('opens links from when prints were fabrics as the same look', () => {
    expect(readState('?fabric=dots', OPTIONS)).toMatchObject({ fabric: 'satin', print: 'dots' });
    expect(readState('?fabric=gingham', OPTIONS)).toMatchObject({
      fabric: 'cotton',
      print: 'gingham',
    });
  });

  it('reads a custom color, with or without its #', () => {
    expect(readState('?color=C45A3B', OPTIONS).color).toBe('#c45a3b');
    expect(readState('?color=%23c45a3b', OPTIONS).color).toBe('#c45a3b');
    expect(readState('?color=red', OPTIONS).color).toBe('ivory');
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

  it('writes the compare switch before debug', () => {
    const state = { ...defaultState(OPTIONS), compare: true };
    expect(stateToSearch(state, OPTIONS, true)).toBe('?compare&debug');
  });

  it('keeps the debug switch', () => {
    expect(stateToSearch(defaultState(OPTIONS), OPTIONS, true)).toBe('?debug');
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

describe('isDebug', () => {
  it('detects ?debug with or without a value', () => {
    expect(isDebug('?debug')).toBe(true);
    expect(isDebug('?style=slip&debug=1')).toBe(true);
    expect(isDebug('?style=slip')).toBe(false);
  });
});
