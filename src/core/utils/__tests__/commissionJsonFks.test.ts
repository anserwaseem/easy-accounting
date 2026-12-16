import {
  commissionRatesFullyStamped,
  parseCommissionRatesJson,
  resolveCommissionOverrides,
  resolveCommissionRates,
  stampCommissionOverrides,
  stampCommissionRates,
} from '../commissionJsonFks';

describe('commissionJsonFks', () => {
  const itemTypeIdToUuid = new Map([
    [5, 'uuid-F'],
    [6, 'uuid-T'],
  ]);
  const itemTypeUuidToId = new Map([
    ['uuid-F', 5],
    ['uuid-T', 6],
  ]);
  const inventoryIdToUuid = new Map([[42, 'uuid-sku']]);
  const inventoryUuidToId = new Map([['uuid-sku', 42]]);

  it('parses legacy pct aliases and optional uuid', () => {
    expect(
      parseCommissionRatesJson(
        JSON.stringify([
          {
            itemTypeId: 1,
            normalCommissionPct: 5,
            netRateCommissionPct: 2,
            itemTypeUuid: 'uuid-F',
          },
        ]),
      ),
    ).toEqual([
      {
        itemTypeId: 1,
        percent: 5,
        netRatePercent: 2,
        itemTypeUuid: 'uuid-F',
      },
    ]);
  });

  it('stamps uuid from local id', () => {
    expect(
      stampCommissionRates(
        [{ itemTypeId: 5, percent: 4, netRatePercent: 4 }],
        itemTypeIdToUuid,
      ),
    ).toEqual([
      {
        itemTypeId: 5,
        itemTypeUuid: 'uuid-F',
        percent: 4,
        netRatePercent: 4,
      },
    ]);
    expect(
      commissionRatesFullyStamped(
        stampCommissionRates(
          [{ itemTypeId: 5, percent: 4, netRatePercent: 4 }],
          itemTypeIdToUuid,
        ),
      ),
    ).toBe(true);
  });

  it('resolves writer id to local id via uuid', () => {
    expect(
      resolveCommissionRates(
        [
          {
            itemTypeId: 1,
            itemTypeUuid: 'uuid-F',
            percent: 5,
            netRatePercent: 5,
          },
        ],
        itemTypeUuidToId,
      ),
    ).toEqual([
      {
        itemTypeId: 5,
        itemTypeUuid: 'uuid-F',
        percent: 5,
        netRatePercent: 5,
      },
    ]);
  });

  it('leaves orphan writer ids without uuid unchanged', () => {
    const rates = resolveCommissionRates(
      [{ itemTypeId: 1, percent: 4, netRatePercent: 4 }],
      itemTypeUuidToId,
    );
    expect(rates[0].itemTypeId).toBe(1);
    expect(rates[0].itemTypeUuid).toBeUndefined();
  });

  it('stamps and resolves inventory overrides', () => {
    expect(
      stampCommissionOverrides(
        [{ inventoryId: 42, rupeesPerUnit: 10 }],
        inventoryIdToUuid,
      )[0].inventoryUuid,
    ).toBe('uuid-sku');
    expect(
      resolveCommissionOverrides(
        [{ inventoryId: 7, inventoryUuid: 'uuid-sku', rupeesPerUnit: 10 }],
        inventoryUuidToId,
      )[0].inventoryId,
    ).toBe(42);
  });
});
