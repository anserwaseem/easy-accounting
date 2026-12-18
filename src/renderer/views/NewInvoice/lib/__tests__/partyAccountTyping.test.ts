import {
  buildPartyTypingContext,
  findBasePartyRowForSingleAccountId,
  getHeaderTypedSuffixFromCode,
  isTypedPartyAccount,
  resolvePartyRowForSplitByType,
  splitPartyCode,
  splitPartyName,
} from '../partyAccountTyping';

describe('partyAccountTyping', () => {
  describe('splitPartyName / splitPartyCode', () => {
    it('splits last dash segment', () => {
      expect(splitPartyName('Acme-TT')).toEqual({
        baseName: 'Acme',
        suffix: 'TT',
      });
      expect(splitPartyCode('RET-TT')).toEqual({
        baseCode: 'RET',
        suffix: 'TT',
      });
    });

    it('no dash returns whole string as base', () => {
      expect(splitPartyName('Acme')).toEqual({ baseName: 'Acme', suffix: '' });
      expect(splitPartyCode('RET')).toEqual({ baseCode: 'RET', suffix: '' });
    });
  });

  describe('getHeaderTypedSuffixFromCode', () => {
    const base = { id: 10, name: 'Acme', code: 'AC', chartId: 1 };
    const typedTt = { id: 55, name: 'Acme-TT', code: 'AC-TT', chartId: 1 };
    const ctx = buildPartyTypingContext([base, typedTt], ['TT']);

    it('returns suffix from code when display name is base but code is suffixed', () => {
      expect(getHeaderTypedSuffixFromCode({ code: 'AC-TT' }, ctx)).toEqual({
        headerIsTyped: true,
        headerSuffix: 'TT',
      });
    });

    it('returns untyped when code has no typed suffix', () => {
      expect(getHeaderTypedSuffixFromCode(base, ctx)).toEqual({
        headerIsTyped: false,
        headerSuffix: '',
      });
    });

    it('ignores misleading name suffix when code is base', () => {
      expect(getHeaderTypedSuffixFromCode({ code: 'AC' }, ctx)).toEqual({
        headerIsTyped: false,
        headerSuffix: '',
      });
    });
  });

  describe('isTypedPartyAccount', () => {
    const ctx = buildPartyTypingContext(
      [
        { name: 'Acme', code: 'AC' },
        { name: 'Acme-TT', code: 'AC-TT' },
      ],
      ['TT'],
    );

    it('detects name-suffixed typed row', () => {
      expect(isTypedPartyAccount({ name: 'Acme-TT', code: 'x' }, ctx)).toBe(
        true,
      );
    });

    it('detects code-suffixed typed row', () => {
      expect(isTypedPartyAccount({ name: 'Other', code: 'AC-TT' }, ctx)).toBe(
        true,
      );
    });

    it('returns false for base row', () => {
      expect(isTypedPartyAccount({ name: 'Acme', code: 'AC' }, ctx)).toBe(
        false,
      );
    });
  });

  describe('findBasePartyRowForSingleAccountId', () => {
    const base = { id: 10, name: 'Acme', code: 'AC', chartId: 1 };
    const typed = { id: 55, name: 'Acme-TT', code: 'AC-TT', chartId: 1 };
    const ctx = buildPartyTypingContext([base, typed], ['TT']);

    it('returns base row when singleId is base id', () => {
      expect(
        findBasePartyRowForSingleAccountId(10, [base], [base, typed], ctx),
      ).toEqual(base);
    });

    it('maps typed id to base party', () => {
      expect(
        findBasePartyRowForSingleAccountId(55, [base], [base, typed], ctx),
      ).toEqual(base);
    });

    it('matches typed accounts by code before a shared display name', () => {
      const sameNameOtherParty = {
        id: 11,
        name: 'Acme',
        code: 'OTHER',
        chartId: 1,
      };
      const codeMatchedBase = {
        id: 12,
        name: 'Different Display Name',
        code: 'AC',
        chartId: 1,
      };
      const context = buildPartyTypingContext(
        [sameNameOtherParty, codeMatchedBase, typed],
        ['TT'],
      );

      expect(
        findBasePartyRowForSingleAccountId(
          typed.id,
          [sameNameOtherParty, codeMatchedBase],
          [sameNameOtherParty, codeMatchedBase, typed],
          context,
        ),
      ).toEqual(codeMatchedBase);
    });

    it('returns undefined when id unknown', () => {
      expect(
        findBasePartyRowForSingleAccountId(999, [base], [base], ctx),
      ).toBeUndefined();
    });
  });

  describe('resolvePartyRowForSplitByType', () => {
    const base = { id: 10, name: 'Acme', code: 'AC', chartId: 1 };
    const typed = { id: 55, name: 'Acme-TT', code: 'AC-TT', chartId: 1 };
    const ctx = buildPartyTypingContext([base, typed], ['TT']);

    it('returns base row for base header id', () => {
      expect(
        resolvePartyRowForSplitByType(10, [base], [base, typed], ctx),
      ).toEqual(base);
    });

    it('returns base row for typed header id when base exists', () => {
      expect(
        resolvePartyRowForSplitByType(55, [base], [base, typed], ctx),
      ).toEqual(base);
    });

    it('synthetic base name when typed has no base row but chartId present', () => {
      const r = resolvePartyRowForSplitByType(55, [], [typed], ctx);
      expect(r?.name).toBe('Acme');
      expect(r?.chartId).toBe(1);
    });
  });
});
