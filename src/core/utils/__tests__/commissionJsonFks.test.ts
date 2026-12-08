import {
  commissionRatesFullyStamped,
  parseCommissionOverridesJson,
  parseCommissionRatesJson,
  remapCommissionJsonBlobs,
  remapCommissionOverrides,
  remapCommissionRates,
} from '../commissionJsonFks';

describe('commissionJsonFks', () => {
  const itemTypeIdToUuid = new Map<number, string>([
    [5, 'uuid-F'],
    [6, 'uuid-T'],
    [7, 'uuid-TT'],
  ]);
  const itemTypeUuidToId = new Map<string, number>([
    ['uuid-F', 5],
    ['uuid-T', 6],
    ['uuid-TT', 7],
  ]);
  const inventoryIdToUuid = new Map<number, string>([[42, 'uuid-sku']]);
  const inventoryUuidToId = new Map<string, number>([['uuid-sku', 42]]);

  it('parses rates with legacy pct aliases and optional uuid', () => {
    const rates = parseCommissionRatesJson(
      JSON.stringify([
        {
          itemTypeId: 1,
          normalCommissionPct: 5,
          netRateCommissionPct: 2,
          itemTypeUuid: 'uuid-F',
        },
      ]),
    );
    expect(rates).toEqual([
      {
        itemTypeId: 1,
        percent: 5,
        netRatePercent: 2,
        itemTypeUuid: 'uuid-F',
      },
    ]);
  });

  it('remaps writer itemTypeIds to local ids via uuid', () => {
    const { rates, changed } = remapCommissionRates(
      [
        {
          itemTypeId: 1,
          itemTypeUuid: 'uuid-F',
          percent: 4,
          netRatePercent: 4,
        },
        {
          itemTypeId: 2,
          itemTypeUuid: 'uuid-T',
          percent: 5,
          netRatePercent: 5,
        },
      ],
      { itemTypeIdToUuid, itemTypeUuidToId },
    );
    expect(changed).toBe(true);
    expect(rates).toEqual([
      {
        itemTypeId: 5,
        itemTypeUuid: 'uuid-F',
        percent: 4,
        netRatePercent: 4,
      },
      {
        itemTypeId: 6,
        itemTypeUuid: 'uuid-T',
        percent: 5,
        netRatePercent: 5,
      },
    ]);
  });

  it('stamps uuid from local id only when stampFromLocalIds is set', () => {
    const withoutFlag = remapCommissionRates(
      [{ itemTypeId: 5, percent: 4, netRatePercent: 4 }],
      { itemTypeIdToUuid, itemTypeUuidToId },
    );
    expect(withoutFlag.changed).toBe(false);
    expect(withoutFlag.rates[0].itemTypeUuid).toBeUndefined();

    const { rates, changed } = remapCommissionRates(
      [{ itemTypeId: 5, percent: 4, netRatePercent: 4 }],
      { itemTypeIdToUuid, itemTypeUuidToId },
      { stampFromLocalIds: true },
    );
    expect(changed).toBe(true);
    expect(rates[0].itemTypeUuid).toBe('uuid-F');
    expect(commissionRatesFullyStamped(rates)).toBe(true);
  });

  it('leaves orphan writer ids without uuid unchanged and does not stamp colliding local ids', () => {
    // peer has local id 1 for an unrelated type; writer orphan also used id 1
    const maps = {
      itemTypeIdToUuid: new Map([[1, 'uuid-unrelated']]),
      itemTypeUuidToId: new Map([['uuid-unrelated', 1]]),
    };
    const { rates, changed } = remapCommissionRates(
      [{ itemTypeId: 1, percent: 4, netRatePercent: 4 }],
      maps,
    );
    expect(changed).toBe(false);
    expect(rates[0].itemTypeId).toBe(1);
    expect(rates[0].itemTypeUuid).toBeUndefined();
    expect(commissionRatesFullyStamped(rates)).toBe(false);
  });

  it('remaps inventory overrides via uuid', () => {
    const { overrides, changed } = remapCommissionOverrides(
      [{ inventoryId: 7, inventoryUuid: 'uuid-sku', rupeesPerUnit: 10 }],
      { inventoryIdToUuid, inventoryUuidToId },
    );
    expect(changed).toBe(true);
    expect(overrides[0].inventoryId).toBe(42);
  });

  it('remapCommissionJsonBlobs rewrites both blobs and reports safeToPush', () => {
    const result = remapCommissionJsonBlobs(
      JSON.stringify([
        {
          itemTypeId: 1,
          itemTypeUuid: 'uuid-F',
          percent: 4,
          netRatePercent: 4,
        },
      ]),
      JSON.stringify([
        { inventoryId: 99, inventoryUuid: 'uuid-sku', rupeesPerUnit: 3 },
      ]),
      {
        itemTypeIdToUuid,
        itemTypeUuidToId,
        inventoryIdToUuid,
        inventoryUuidToId,
      },
    );
    expect(result.changed).toBe(true);
    expect(result.safeToPush).toBe(true);
    expect(parseCommissionRatesJson(result.ratesJson)[0].itemTypeId).toBe(5);
    expect(
      parseCommissionOverridesJson(result.overridesJson)[0].inventoryId,
    ).toBe(42);
  });
});
