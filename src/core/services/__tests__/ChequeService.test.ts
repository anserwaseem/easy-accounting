import Database from 'better-sqlite3';
import { ChequeService } from '../ChequeService';
import { JournalService } from '../JournalService';
import { LedgerService } from '../LedgerService';
import type { SessionContext } from '../../ports';
import { BetterSqliteDriver } from '../../../main/adapters/BetterSqliteDriver';
import { bootstrapDatabase } from '../../db/bootstrap';
import { pendingHeldFromCheques } from '../../../lib/pendingChequeHeld';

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

const USERNAME = 'testuser';
const session: SessionContext = { getUsername: () => USERNAME };

const insertChart = (
  db: Database.Database,
  userId: number,
  name: string,
  type: string,
  parentId: number | null,
): number =>
  Number(
    db
      .prepare(
        `INSERT INTO chart (date, name, type, userId, parentId) VALUES ('2025-01-01', ?, ?, ?, ?)`,
      )
      .run(name, type, userId, parentId).lastInsertRowid,
  );

const insertAccountRow = (
  db: Database.Database,
  chartId: number,
  name: string,
): number =>
  Number(
    db
      .prepare(`INSERT INTO account (chartId, name, code) VALUES (?, ?, ?)`)
      .run(chartId, name, name).lastInsertRowid,
  );

interface Fixture {
  db: Database.Database;
  cheque: ChequeService;
  agentHeadId: number;
  currentAssetId: number;
  bankId: number;
  shopId: number;
}

const setup = async (): Promise<Fixture> => {
  const db = new Database(':memory:');
  const driver = new BetterSqliteDriver(db);
  await bootstrapDatabase(driver);
  db.prepare(
    `INSERT INTO users (username, password_hash, status) VALUES (?, ?, 1)`,
  ).run(USERNAME, Buffer.from('x'));

  const currentAssetId = insertChart(db, 1, 'Current Asset', 'Asset', null);
  const agentHeadId = insertChart(db, 1, 'Agent Head', 'Asset', currentAssetId);

  const ledger = new LedgerService({ db: driver, session });
  const journal = new JournalService({
    db: driver,
    session,
    ledgerService: ledger,
  });
  const cheque = new ChequeService({
    db: driver,
    session,
    journalService: journal,
  });

  const bankId = insertAccountRow(db, currentAssetId, 'Bank');
  const shopId = insertAccountRow(db, agentHeadId, 'Shop');

  return { db, cheque, agentHeadId, currentAssetId, bankId, shopId };
};

describe('ChequeService', () => {
  let fx: Fixture;

  beforeEach(async () => {
    fx = await setup();
  });

  afterEach(() => fx.db.close());

  it('records a pending cheque with allocations', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'CHQ-1',
      amount: 100,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId, amount: 100 }],
      notes: null,
    });
    const c = await fx.cheque.getCheque(id);
    expect(c.status).toBe('pending');
    expect(c.amount).toBe(100);
    expect(c.allocations).toHaveLength(1);
    expect(c.allocations?.[0].amount).toBe(100);
    expect(c.bounces).toHaveLength(0);
    expect(c.chequeNumber).toBe('CHQ-1');
  });

  it('allows partial or missing allocation amounts on record', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'CHQ-2',
      amount: 100,
      receivedDate: '2026-01-01',
      expectedClearanceDate: '2026-01-15',
      allocations: [{ accountId: fx.shopId, amount: 90 }],
    });
    const c = await fx.cheque.getCheque(id);
    expect(c.allocations?.[0].amount).toBe(90);

    const id2 = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'CHQ-2b',
      amount: 50,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId }],
    });
    expect((await fx.cheque.getCheque(id2)).allocations?.[0].amount).toBe(0);
  });

  it('rejects allocation amounts that exceed the cheque', async () => {
    await expect(
      fx.cheque.recordReceivedCheque({
        chartId: fx.agentHeadId,
        chequeNumber: 'CHQ-2x',
        amount: 100,
        receivedDate: '2026-01-01',
        allocations: [{ accountId: fx.shopId, amount: 120 }],
      }),
    ).rejects.toThrow('exceed cheque amount');
  });

  it('clears without journal by default', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'CHQ-3a',
      amount: 100,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId }],
    });
    const cleared = await fx.cheque.clearCheque({
      chequeId: id,
      actualClearanceDate: '2026-01-15',
    });
    expect(cleared.status).toBe('cleared');
    expect(cleared.actualClearanceDate).toBe('2026-01-15');
    expect(cleared.clearedJournalId).toBeNull();
    const journalCount = fx.db
      .prepare(`SELECT COUNT(*) AS c FROM journal`)
      .get() as { c: number };
    expect(journalCount.c).toBe(0);
  });

  it('clears a cheque and posts a receipt when postJournal is set', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'CHQ-3',
      amount: 100,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId, amount: 100 }],
    });
    const cleared = await fx.cheque.clearCheque({
      chequeId: id,
      bankAccountId: fx.bankId,
      actualClearanceDate: '2026-01-15',
      postJournal: true,
    });
    expect(cleared.status).toBe('cleared');
    expect(cleared.actualClearanceDate).toBe('2026-01-15');
    expect(cleared.clearedJournalId).not.toBeNull();
    await expect(
      fx.cheque.clearCheque({
        chequeId: id,
        bankAccountId: fx.bankId,
        actualClearanceDate: '2026-01-20',
        postJournal: true,
      }),
    ).rejects.toThrow('already cleared');
  });

  it('marks bounced (with history) and allows later clearance', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'CHQ-4',
      amount: 50,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId, amount: 50 }],
    });
    const b1 = await fx.cheque.markBounced(id, '2026-01-05', 'bounced once');
    expect(b1).toBeGreaterThan(0);
    const after = await fx.cheque.getCheque(id);
    expect(after.status).toBe('bounced');
    expect(after.bounces).toHaveLength(1);
    expect(after.bounces?.[0].bouncedOn).toBe('2026-01-05');
    expect(after.bounces?.[0].notes).toBe('bounced once');

    const b2 = await fx.cheque.markBounced(id, '2026-01-08', 'bounced again');
    expect(b2).toBeGreaterThan(0);
    expect((await fx.cheque.getCheque(id)).bounces).toHaveLength(2);

    const cleared = await fx.cheque.clearCheque({
      chequeId: id,
      bankAccountId: fx.bankId,
      actualClearanceDate: '2026-01-12',
      postJournal: true,
    });
    expect(cleared.status).toBe('cleared');
    expect(cleared.actualClearanceDate).toBe('2026-01-12');
    expect(cleared.bounces).toHaveLength(2);
  });

  it('lists due open cheques by expected clearance date', async () => {
    await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'DUE-1',
      amount: 10,
      receivedDate: '2026-01-01',
      expectedClearanceDate: '2026-01-10',
    });
    await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'FUTURE-1',
      amount: 10,
      receivedDate: '2026-01-01',
      expectedClearanceDate: '2026-02-01',
    });
    const due = await fx.cheque.listDueCheques('2026-01-15');
    expect(due.map((c) => c.chequeNumber)).toEqual(['DUE-1']);
  });

  it('updates a pending cheque fields and allocations', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'EDIT-1',
      amount: 100,
      receivedDate: '2026-01-01',
      bankName: 'Old Bank',
      allocations: [{ accountId: fx.shopId, amount: 100 }],
    });
    const updated = await fx.cheque.updateCheque({
      chequeId: id,
      chartId: fx.agentHeadId,
      chequeNumber: 'EDIT-1b',
      amount: 150,
      receivedDate: '2026-01-02',
      expectedClearanceDate: '2026-01-20',
      bankName: 'New Bank',
      branchName: 'Main',
      notes: 'fixed',
      allocations: [{ accountId: fx.shopId, amount: 150 }],
    });
    expect(updated.chequeNumber).toBe('EDIT-1b');
    expect(updated.amount).toBe(150);
    expect(updated.receivedDate).toBe('2026-01-02');
    expect(updated.expectedClearanceDate).toBe('2026-01-20');
    expect(updated.bankName).toBe('New Bank');
    expect(updated.branchName).toBe('Main');
    expect(updated.notes).toBe('fixed');
    expect(updated.status).toBe('pending');
    expect(updated.allocations?.[0].amount).toBe(150);
  });

  it('updates a cleared cheque without a journal', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'EDIT-CLR',
      amount: 100,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId }],
    });
    await fx.cheque.clearCheque({
      chequeId: id,
      actualClearanceDate: '2026-01-15',
    });
    const updated = await fx.cheque.updateCheque({
      chequeId: id,
      chartId: fx.agentHeadId,
      chequeNumber: 'EDIT-CLR-2',
      amount: 120,
      receivedDate: '2026-01-01',
      actualClearanceDate: '2026-01-16',
      allocations: [{ accountId: fx.shopId, amount: 80 }],
    });
    expect(updated.status).toBe('cleared');
    expect(updated.chequeNumber).toBe('EDIT-CLR-2');
    expect(updated.amount).toBe(120);
    expect(updated.actualClearanceDate).toBe('2026-01-16');
    expect(updated.clearedJournalId).toBeNull();
    expect(updated.allocations?.[0].amount).toBe(80);
  });

  it('reposts clearance journal when editing financial fields on a cleared cheque', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'EDIT-J',
      amount: 100,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId, amount: 100 }],
    });
    const cleared = await fx.cheque.clearCheque({
      chequeId: id,
      bankAccountId: fx.bankId,
      actualClearanceDate: '2026-01-15',
      postJournal: true,
    });
    const oldJournalId = cleared.clearedJournalId!;
    expect(oldJournalId).toBeGreaterThan(0);

    const updated = await fx.cheque.updateCheque({
      chequeId: id,
      chartId: fx.agentHeadId,
      chequeNumber: 'EDIT-J',
      amount: 110,
      receivedDate: '2026-01-01',
      actualClearanceDate: '2026-01-15',
      allocations: [{ accountId: fx.shopId, amount: 110 }],
    });
    expect(updated.status).toBe('cleared');
    expect(updated.amount).toBe(110);
    expect(updated.clearedJournalId).not.toBeNull();
    expect(updated.clearedJournalId).not.toBe(oldJournalId);

    const oldJournal = fx.db
      .prepare(
        `SELECT EXISTS(SELECT 1 FROM journal rev WHERE rev.reversesJournalUuid = j.uuid) AS reversed
         FROM journal j WHERE j.id = ?`,
      )
      .get(oldJournalId) as { reversed: number };
    expect(oldJournal.reversed).toBe(1);

    const newJournal = fx.db
      .prepare(
        `SELECT SUM(CASE WHEN debitAmount > 0 THEN debitAmount ELSE 0 END) AS debit
         FROM journal_entry WHERE journalId = ?`,
      )
      .get(updated.clearedJournalId) as { debit: number };
    expect(newJournal.debit).toBe(110);
  });

  it('reopens a cleared cheque without a journal', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'REOPEN-1',
      amount: 40,
      receivedDate: '2026-01-01',
    });
    await fx.cheque.clearCheque({
      chequeId: id,
      actualClearanceDate: '2026-01-10',
    });
    const reopened = await fx.cheque.reopenCheque(id);
    expect(reopened.status).toBe('pending');
    expect(reopened.actualClearanceDate).toBeNull();
    expect(reopened.clearedJournalId).toBeNull();
  });

  it('reopens a cleared cheque and reverses its clearance journal', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'REOPEN-J',
      amount: 75,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId, amount: 75 }],
    });
    const cleared = await fx.cheque.clearCheque({
      chequeId: id,
      bankAccountId: fx.bankId,
      actualClearanceDate: '2026-01-12',
      postJournal: true,
    });
    const journalId = cleared.clearedJournalId!;
    const reopened = await fx.cheque.reopenCheque(id);
    expect(reopened.status).toBe('pending');
    expect(reopened.clearedJournalId).toBeNull();
    expect(reopened.actualClearanceDate).toBeNull();

    const reversed = fx.db
      .prepare(
        `SELECT EXISTS(SELECT 1 FROM journal rev WHERE rev.reversesJournalUuid = j.uuid) AS reversed
         FROM journal j WHERE j.id = ?`,
      )
      .get(journalId) as { reversed: number };
    expect(reversed.reversed).toBe(1);
  });

  it('discards a pending cheque and keeps it out of due and pending lists', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'DISC-1',
      amount: 25,
      receivedDate: '2026-01-01',
      expectedClearanceDate: '2026-01-10',
      notes: 'held',
      allocations: [{ accountId: fx.shopId, amount: 25 }],
    });
    const discarded = await fx.cheque.discardCheque(id, 'paid online');
    expect(discarded.status).toBe('discarded');
    expect(discarded.notes).toBe('paid online');
    expect(discarded.discardedOn).toBe(new Date().toLocaleDateString('en-CA'));

    const due = await fx.cheque.listDueCheques('2026-01-15');
    expect(due.map((c) => c.chequeNumber)).not.toContain('DISC-1');
    const pending = await fx.cheque.listPendingChequesForAccountIds([
      fx.shopId,
    ]);
    expect(pending.map((c) => c.chequeNumber)).not.toContain('DISC-1');
    const open = await fx.cheque.getUnresolvedCheques();
    expect(open.map((c) => c.chequeNumber)).not.toContain('DISC-1');

    await expect(
      fx.cheque.clearCheque({
        chequeId: id,
        actualClearanceDate: '2026-01-16',
      }),
    ).rejects.toThrow(/reopened/);
    await expect(fx.cheque.markBounced(id, '2026-01-16')).rejects.toThrow(
      /reopened/,
    );

    const reopened = await fx.cheque.reopenCheque(id);
    expect(reopened.status).toBe('pending');
    expect(reopened.discardedOn).toBeNull();
    expect(reopened.notes).toBe('paid online');

    const discardedAgain = await fx.cheque.discardCheque(id, reopened.notes);
    expect(discardedAgain.notes).toBe('paid online');
  });

  it('refuses to discard a cleared cheque', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'DISC-CLR',
      amount: 15,
      receivedDate: '2026-01-01',
    });
    await fx.cheque.clearCheque({
      chequeId: id,
      actualClearanceDate: '2026-01-10',
    });
    await expect(fx.cheque.discardCheque(id)).rejects.toThrow(
      /pending or bounced/,
    );
  });

  it('reopens a bounced cheque and keeps bounce history', async () => {
    const id = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'REOPEN-B',
      amount: 30,
      receivedDate: '2026-01-01',
    });
    await fx.cheque.markBounced(id, '2026-01-05', 'nsf');
    const reopened = await fx.cheque.reopenCheque(id);
    expect(reopened.status).toBe('pending');
    expect(reopened.bounces).toHaveLength(1);
    expect(reopened.bounces?.[0].notes).toBe('nsf');
  });

  it('aggregates pending held by account and ignores cleared/unallocated', async () => {
    const shopB = Number(
      fx.db
        .prepare(`INSERT INTO account (chartId, name, code) VALUES (?, ?, ?)`)
        .run(fx.agentHeadId, 'Shop-T', 'Shop-T').lastInsertRowid,
    );

    await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'HELD-1',
      amount: 100,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId, amount: 60 }],
    });
    await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'HELD-2',
      amount: 50,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: shopB, amount: 50 }],
    });
    await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'HELD-0',
      amount: 80,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId }],
    });
    const clearedId = await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'HELD-CLR',
      amount: 20,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId, amount: 20 }],
    });
    await fx.cheque.clearCheque({
      chequeId: clearedId,
      actualClearanceDate: '2026-01-10',
    });
    await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'HELD-NONE',
      amount: 15,
      receivedDate: '2026-01-01',
    });

    const listed = await fx.cheque.listPendingChequesForAccountIds([
      fx.shopId,
      shopB,
      99999,
    ]);
    const held = pendingHeldFromCheques(listed, [fx.shopId, shopB, 99999]);
    const byId = new Map(held.map((h) => [h.accountId, h]));
    // HELD-0 has a single tag with no amount → full 80 imputed
    expect(byId.get(fx.shopId)).toEqual({
      accountId: fx.shopId,
      heldAmount: 140,
      unspecifiedCount: 0,
    });
    expect(byId.get(shopB)).toEqual({
      accountId: shopB,
      heldAmount: 50,
      unspecifiedCount: 0,
    });
    expect(byId.has(99999)).toBe(false);

    const listedForShop = await fx.cheque.listPendingChequesForAccountIds([
      fx.shopId,
    ]);
    expect(listedForShop.map((c) => c.chequeNumber).sort()).toEqual([
      'HELD-0',
      'HELD-1',
    ]);
  });

  it('shares full cheque amount across multiple unspecified tags', async () => {
    const shopB = Number(
      fx.db
        .prepare(`INSERT INTO account (chartId, name, code) VALUES (?, ?, ?)`)
        .run(fx.agentHeadId, 'Shop-B', 'Shop-B').lastInsertRowid,
    );

    await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'HELD-SPLIT',
      amount: 90,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId }, { accountId: shopB }],
    });

    const listed = await fx.cheque.listPendingChequesForAccountIds([
      fx.shopId,
      shopB,
    ]);
    const held = pendingHeldFromCheques(listed, [fx.shopId, shopB]);
    const byId = new Map(held.map((h) => [h.accountId, h]));
    expect(byId.get(fx.shopId)).toEqual({
      accountId: fx.shopId,
      heldAmount: 45,
      unspecifiedCount: 0,
    });
    expect(byId.get(shopB)).toEqual({
      accountId: shopB,
      heldAmount: 45,
      unspecifiedCount: 0,
    });
  });

  it('keeps zero tags TBD when the cheque already has a positive split', async () => {
    const shopB = Number(
      fx.db
        .prepare(`INSERT INTO account (chartId, name, code) VALUES (?, ?, ?)`)
        .run(fx.agentHeadId, 'Shop-C', 'Shop-C').lastInsertRowid,
    );

    await fx.cheque.recordReceivedCheque({
      chartId: fx.agentHeadId,
      chequeNumber: 'HELD-PARTIAL',
      amount: 100,
      receivedDate: '2026-01-01',
      allocations: [{ accountId: fx.shopId, amount: 70 }, { accountId: shopB }],
    });

    const listed = await fx.cheque.listPendingChequesForAccountIds([
      fx.shopId,
      shopB,
    ]);
    const held = pendingHeldFromCheques(listed, [fx.shopId, shopB]);
    const byId = new Map(held.map((h) => [h.accountId, h]));
    expect(byId.get(fx.shopId)).toEqual({
      accountId: fx.shopId,
      heldAmount: 70,
      unspecifiedCount: 0,
    });
    expect(byId.get(shopB)).toEqual({
      accountId: shopB,
      heldAmount: 0,
      unspecifiedCount: 1,
    });
  });
});
