import { filterAndRankFamilyHeadOptions } from '../familyHeadOptions';

describe('filterAndRankFamilyHeadOptions', () => {
  const options = [
    { id: 0, name: 'Stand alone', childCount: 0 },
    { id: 1, name: '103', childCount: 2 },
    { id: 2, name: '103-ART', childCount: 0 },
    { id: 3, name: 'AZG', childCount: 1 },
    { id: 4, name: 'orphan-sku', childCount: 0 },
    { id: 5, name: 'Urdu 11', childCount: 0 },
  ];

  it('idle list keeps sentinel + heads with variants only', () => {
    const ranked = filterAndRankFamilyHeadOptions(options, '');
    expect(ranked.map((o) => o.id)).toEqual([0, 1, 3]);
  });

  it('pins current orphan head even when idle', () => {
    const ranked = filterAndRankFamilyHeadOptions(options, '', {
      alwaysIncludeIds: [2],
    });
    expect(ranked.map((o) => o.id)).toEqual([0, 1, 2, 3]);
  });

  it('search unlocks orphans and prefers prefix matches', () => {
    const ranked = filterAndRankFamilyHeadOptions(options, '103');
    expect(ranked.map((o) => o.name)).toEqual(['103', '103-ART']);
  });

  it('search ranks real parents above orphan substring matches', () => {
    const ranked = filterAndRankFamilyHeadOptions(
      [
        { id: 10, name: 'X-ART', childCount: 0 },
        { id: 11, name: 'X', childCount: 3 },
        { id: 12, name: 'prefix-X', childCount: 0 },
      ],
      'x',
    );
    expect(ranked.map((o) => o.id)).toEqual([11, 10, 12]);
  });
});
