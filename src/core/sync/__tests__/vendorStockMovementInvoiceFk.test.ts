import { MockSyncServer } from './mockServer';
import { insertAccount, makeDevice, seedChart } from './convergenceScenarios';

jest.mock('electron-log', () => ({
  error: jest.fn(),
  warn: jest.fn(),
  info: jest.fn(),
  verbose: jest.fn(),
  debug: jest.fn(),
  silly: jest.fn(),
  transports: {
    file: { level: 'debug', getFile: jest.fn() },
    console: { level: 'debug' },
  },
}));

describe('vendor_stock_movements invoiceId sync remap', () => {
  it('resolves invoiceId from invoiceId_uuid, ignoring the peer local id', async () => {
    const server = new MockSyncServer();
    const transportA = server.createDeviceTransport('A');
    const a = await makeDevice('deviceA', transportA);
    const b = await makeDevice('deviceB', server.createDeviceTransport('B'));

    await seedChart(a);
    await seedChart(b);

    const vendorA = await insertAccount(a, 'Binder', 'Current Asset');
    a.db
      .prepare(`UPDATE account SET tracksVendorStock = 1 WHERE id = ?`)
      .run(vendorA);
    const vendorUuid = (
      a.db.prepare(`SELECT uuid FROM account WHERE id = ?`).get(vendorA) as {
        uuid: string;
      }
    ).uuid;

    // B gets the same vendor account at a different local id
    await insertAccount(b, 'Binder', 'Current Asset');
    b.db
      .prepare(
        `UPDATE account SET tracksVendorStock = 1, uuid = ? WHERE name = 'Binder'`,
      )
      .run(vendorUuid);
    const vendorB = (
      b.db.prepare(`SELECT id FROM account WHERE uuid = ?`).get(vendorUuid) as {
        id: number;
      }
    ).id;

    const itemUuid = 'ffffffff-1111-4222-8333-444444444444';
    const movementUuid = '55555555-6666-4777-8888-999999999999';
    const invoiceUuid = '12121212-3434-4aba-8cdc-565656565656';

    a.db
      .prepare(
        `INSERT INTO inventory (name, price, quantity, uuid) VALUES ('Item', 10, 0, ?)`,
      )
      .run(itemUuid);
    b.db
      .prepare(
        `INSERT INTO inventory (name, price, quantity, uuid) VALUES ('Item', 10, 0, ?)`,
      )
      .run(itemUuid);
    const inventoryB = (
      b.db.prepare(`SELECT id FROM inventory WHERE uuid = ?`).get(itemUuid) as {
        id: number;
      }
    ).id;

    // peer A used local invoice id 9001; B will store the same invoice as a different id
    a.db
      .prepare(
        `INSERT INTO invoices (
           id, date, accountId, invoiceType, totalAmount, invoiceNumber, uuid
         ) VALUES (9001, '2026-09-02', ?, 'Purchase', 1, 2216, ?)`,
      )
      .run(vendorA, invoiceUuid);
    b.db
      .prepare(
        `INSERT INTO invoices (
           id, date, accountId, invoiceType, totalAmount, invoiceNumber, uuid
         ) VALUES (42, '2026-09-02', ?, 'Purchase', 1, 2216, ?)`,
      )
      .run(vendorB, invoiceUuid);

    // also plant a decoy Sale at A's invoice local id on B — the old bug class
    b.db
      .prepare(
        `INSERT INTO invoices (
           id, date, accountId, invoiceType, totalAmount, invoiceNumber, uuid
         ) VALUES (9001, '2008-01-31', ?, 'Sale', 1, 46, 'sale-decoy-uuid')`,
      )
      .run(vendorB);

    await transportA.push([
      {
        idempotencyKey: 'vsm:1',
        tableName: 'vendor_stock_movements',
        rowUuid: movementUuid,
        op: 'put',
        rowJson: JSON.stringify({
          vendorAccountId: 9001, // wrong raw id on purpose
          vendorAccountId_uuid: vendorUuid,
          inventoryId: 1,
          inventoryId_uuid: itemUuid,
          quantityDelta: -25,
          movementType: 'purchase',
          invoiceId: 9001, // would wrongly hit B's Sale without uuid remap
          invoiceId_uuid: invoiceUuid,
          vendorIssueId: null,
          date: '2026-09-02',
          notes: null,
          uuid: movementUuid,
        }),
      },
    ]);

    const pull = await b.engine.initialPull();
    expect(pull.applyConflicts).toBe(0);
    expect(pull.applied).toBeGreaterThanOrEqual(1);

    const movement = b.db
      .prepare(
        `SELECT invoiceId, vendorAccountId, inventoryId, quantityDelta
         FROM vendor_stock_movements WHERE uuid = ?`,
      )
      .get(movementUuid) as {
      invoiceId: number;
      vendorAccountId: number;
      inventoryId: number;
      quantityDelta: number;
    };

    expect(movement.invoiceId).toBe(42);
    expect(movement.vendorAccountId).toBe(vendorB);
    expect(movement.inventoryId).toBe(inventoryB);
    expect(movement.quantityDelta).toBe(-25);

    const linkedType = (
      b.db
        .prepare(`SELECT invoiceType FROM invoices WHERE id = ?`)
        .get(movement.invoiceId) as { invoiceType: string }
    ).invoiceType;
    expect(linkedType).toBe('Purchase');

    a.db.close();
    b.db.close();
  });
});
