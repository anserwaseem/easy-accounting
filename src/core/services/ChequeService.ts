import { trim, uniq } from 'lodash';
import type {
  Cheque,
  ChequeStatus,
  ClearChequeInput,
  PendingChequeHeldByAccount,
  RecordChequeInput,
  UpdateChequeInput,
  Journal,
} from '../../types';
import type { DatabaseDriver } from '../db/driver';
import type { SessionContext } from '../ports';
import type { JournalService } from './JournalService';
import { logErrors } from '../errorLogger';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

interface ChequeRow {
  id: number;
  chartId: number;
  tourId: number | null;
  chequeNumber: string;
  bankName: string | null;
  branchName: string | null;
  amount: number;
  receivedDate: string;
  expectedClearanceDate: string | null;
  status: ChequeStatus;
  clearedJournalId: number | null;
  actualClearanceDate: string | null;
  notes: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

interface AllocationRow {
  id: number;
  chequeId: number;
  accountId: number;
  amount: number;
  createdAt: string | null;
  updatedAt: string | null;
}

interface BounceRow {
  id: number;
  chequeId: number;
  bouncedOn: string;
  notes: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

const CHEQUE_COLS = `id, chartId, tourId, chequeNumber, bankName, branchName, amount,
      receivedDate, expectedClearanceDate, status, clearedJournalId,
      actualClearanceDate, notes, createdAt, updatedAt`;

const SQL = {
  getById: `SELECT ${CHEQUE_COLS} FROM cheques WHERE id = @id`,
  listByFilters: `SELECT ${CHEQUE_COLS}
    FROM cheques
    WHERE (@chartId IS NULL OR chartId = @chartId)
      AND (@tourId IS NULL OR tourId = @tourId)
      AND (@status IS NULL OR status = @status)
    ORDER BY receivedDate DESC, id DESC`,
  insertCheque: `INSERT INTO cheques (chartId, tourId, chequeNumber, bankName, branchName,
      amount, receivedDate, expectedClearanceDate, status, notes)
    VALUES (@chartId, @tourId, @chequeNumber, @bankName, @branchName, @amount,
      @receivedDate, @expectedClearanceDate, 'pending', @notes)`,
  insertAllocation: `INSERT INTO cheque_allocations (chequeId, accountId, amount)
    VALUES (@chequeId, @accountId, @amount)`,
  deleteAllocations: `DELETE FROM cheque_allocations WHERE chequeId = @chequeId`,
  getAllocations: `SELECT id, chequeId, accountId, amount, createdAt, updatedAt
    FROM cheque_allocations WHERE chequeId = @chequeId`,
  listDueOpen: `SELECT ${CHEQUE_COLS}
    FROM cheques
    WHERE status != 'cleared'
      AND expectedClearanceDate IS NOT NULL
      AND date(expectedClearanceDate) <= date(@asOf)
    ORDER BY expectedClearanceDate ASC, id ASC`,
  getBounces: `SELECT id, chequeId, bouncedOn, notes, createdAt, updatedAt
    FROM cheque_bounces WHERE chequeId = @chequeId ORDER BY id ASC`,
  insertBounce: `INSERT INTO cheque_bounces (chequeId, bouncedOn, notes)
    VALUES (@chequeId, @bouncedOn, @notes)`,
  updateCleared: `UPDATE cheques SET status = 'cleared',
      actualClearanceDate = @actualClearanceDate,
      clearedJournalId = @clearedJournalId WHERE id = @id`,
  updateCheque: `UPDATE cheques SET
      chartId = @chartId,
      tourId = @tourId,
      chequeNumber = @chequeNumber,
      bankName = @bankName,
      branchName = @branchName,
      amount = @amount,
      receivedDate = @receivedDate,
      expectedClearanceDate = @expectedClearanceDate,
      notes = @notes,
      actualClearanceDate = @actualClearanceDate,
      clearedJournalId = @clearedJournalId
    WHERE id = @id`,
  reopenCheque: `UPDATE cheques SET
      status = 'pending',
      actualClearanceDate = NULL,
      clearedJournalId = NULL
    WHERE id = @id`,
  // when a pending cheque has no positive allocation amounts, impute the
  // full cheque amount across its tags (1 tag → full; N tags → equal share)
  pendingHeldByAccountIds: `
    WITH pending_cheques AS (
      SELECT
        c.id AS chequeId,
        c.amount AS chequeAmount,
        COALESCE(SUM(CASE WHEN a.amount > 0 THEN a.amount ELSE 0 END), 0)
          AS positiveAllocated,
        COUNT(a.id) AS allocCount
      FROM cheques c
      LEFT JOIN cheque_allocations a ON a.chequeId = c.id
      WHERE c.status = 'pending'
      GROUP BY c.id, c.amount
    ),
    effective_alloc AS (
      SELECT
        a.accountId AS accountId,
        a.chequeId AS chequeId,
        CASE
          WHEN a.amount > 0 THEN a.amount
          WHEN pc.positiveAllocated = 0 AND pc.allocCount > 0
            THEN pc.chequeAmount * 1.0 / pc.allocCount
          ELSE 0
        END AS effectiveAmount,
        CASE
          WHEN a.amount > 0 THEN 0
          WHEN pc.positiveAllocated = 0 AND pc.allocCount > 0 THEN 0
          WHEN a.amount <= 0 THEN 1
          ELSE 0
        END AS isUnspecified
      FROM cheque_allocations a
      INNER JOIN pending_cheques pc ON pc.chequeId = a.chequeId
    )
    SELECT
      e.accountId AS accountId,
      COALESCE(SUM(e.effectiveAmount), 0) AS heldAmount,
      COUNT(DISTINCT CASE WHEN e.effectiveAmount > 0 THEN e.chequeId END)
        AS chequeCount,
      COUNT(DISTINCT CASE WHEN e.isUnspecified = 1 THEN e.chequeId END)
        AS unspecifiedCount
    FROM effective_alloc e
    WHERE e.accountId IN (
      SELECT CAST(j.value AS INTEGER) FROM json_each(@accountIdsJson) AS j
    )
    GROUP BY e.accountId`,
  listPendingForAccountIds: `
    SELECT DISTINCT c.id, c.chartId, c.tourId, c.chequeNumber, c.bankName,
      c.branchName, c.amount, c.receivedDate, c.expectedClearanceDate, c.status,
      c.clearedJournalId, c.actualClearanceDate, c.notes, c.createdAt, c.updatedAt
    FROM cheques c
    INNER JOIN cheque_allocations a ON a.chequeId = c.id
    WHERE c.status = 'pending'
      AND a.accountId IN (
        SELECT CAST(j.value AS INTEGER) FROM json_each(@accountIdsJson) AS j
      )
    ORDER BY (c.expectedClearanceDate IS NULL), c.expectedClearanceDate ASC, c.id ASC`,
};

const ensure = async (cond: boolean, msg: string): Promise<void> => {
  if (!cond) throw new Error(msg);
};

@logErrors
export class ChequeService {
  private db: DatabaseDriver;

  private session: SessionContext;

  private journalService: JournalService;

  constructor(deps: {
    db: DatabaseDriver;
    session: SessionContext;
    journalService: JournalService;
  }) {
    this.db = deps.db;
    this.session = deps.session;
    this.journalService = deps.journalService;
  }

  private async ownsCheque(id: number): Promise<ChequeRow> {
    const row = await this.db.get<ChequeRow>(SQL.getById, { id });
    if (!row) throw new Error('Cheque not found');
    return row;
  }

  private mapCheque(
    row: ChequeRow,
    allocations: AllocationRow[],
    bounces: BounceRow[],
  ): Cheque {
    return {
      id: row.id,
      chartId: row.chartId,
      tourId: row.tourId,
      chequeNumber: row.chequeNumber,
      bankName: row.bankName,
      branchName: row.branchName,
      amount: row.amount,
      receivedDate: row.receivedDate,
      expectedClearanceDate: row.expectedClearanceDate,
      status: row.status,
      clearedJournalId: row.clearedJournalId,
      actualClearanceDate: row.actualClearanceDate,
      notes: row.notes,
      allocations: allocations.map((a) => ({
        id: a.id,
        chequeId: a.chequeId,
        accountId: a.accountId,
        amount: a.amount,
        createdAt: a.createdAt ?? undefined,
        updatedAt: a.updatedAt ?? undefined,
      })),
      bounces: bounces.map((b) => ({
        id: b.id,
        chequeId: b.chequeId,
        bouncedOn: b.bouncedOn,
        notes: b.notes,
        createdAt: b.createdAt ?? undefined,
        updatedAt: b.updatedAt ?? undefined,
      })),
      createdAt: row.createdAt ?? undefined,
      updatedAt: row.updatedAt ?? undefined,
    };
  }

  private async loadCheque(id: number, row?: ChequeRow): Promise<Cheque> {
    const cheque = row ?? (await this.ownsCheque(id));
    const allocations = await this.db.all<AllocationRow>(SQL.getAllocations, {
      chequeId: id,
    });
    const bounces = await this.db.all<BounceRow>(SQL.getBounces, {
      chequeId: id,
    });
    return this.mapCheque(cheque, allocations, bounces);
  }

  async getCheque(id: number): Promise<Cheque> {
    return this.loadCheque(id);
  }

  async listCheques(filters?: {
    chartId?: number;
    tourId?: number;
    status?: ChequeStatus;
  }): Promise<Cheque[]> {
    const rows = await this.db.all<ChequeRow>(SQL.listByFilters, {
      chartId: filters?.chartId ?? null,
      tourId: filters?.tourId ?? null,
      status: filters?.status ?? null,
    });
    const out: Cheque[] = [];
    for (const r of rows) {
      out.push(await this.loadCheque(r.id, r));
    }
    return out;
  }

  private normalizeAllocations(
    allocations:
      | Array<{ accountId: number; amount?: number | null }>
      | undefined,
    chequeAmount: number,
    opts: { requireExactSum: boolean },
  ): Array<{ accountId: number; amount: number }> {
    const rows = (allocations ?? [])
      .map((a) => ({
        accountId: Number(a.accountId),
        amount: Math.max(0, Number(a.amount ?? 0) || 0),
      }))
      .filter((a) => a.accountId > 0);

    const seen = new Set<number>();
    for (const a of rows) {
      if (seen.has(a.accountId)) {
        throw new Error('Duplicate allocation account');
      }
      seen.add(a.accountId);
    }

    const allocated = rows.reduce((s, a) => s + a.amount, 0);
    if (allocated - Number(chequeAmount) > 0.001) {
      throw new Error('Allocation amounts exceed cheque amount');
    }

    if (opts.requireExactSum) {
      if (rows.length === 0) {
        throw new Error('Allocations are required to post a clearance journal');
      }
      if (rows.some((a) => a.amount <= 0)) {
        throw new Error('Allocation amounts must be > 0 to post a journal');
      }
      if (Math.abs(allocated - Number(chequeAmount)) >= 0.001) {
        throw new Error('Allocation amounts must sum to cheque amount');
      }
    }

    return rows;
  }

  private async replaceAllocations(
    chequeId: number,
    rows: Array<{ accountId: number; amount: number }>,
  ): Promise<void> {
    await this.db.run(SQL.deleteAllocations, { chequeId });
    for (const a of rows) {
      await this.db.run(SQL.insertAllocation, {
        chequeId,
        accountId: a.accountId,
        amount: a.amount,
      });
    }
  }

  private async validateChequeFields(input: {
    chequeNumber: string;
    amount: number;
    receivedDate: string;
    expectedClearanceDate?: string | null;
  }): Promise<string> {
    const chequeNumber = trim(input.chequeNumber ?? '');
    await ensure(Boolean(chequeNumber), 'Cheque number is required');
    await ensure(
      ISO_DAY.test(input.receivedDate ?? ''),
      'Received date must be yyyy-MM-dd',
    );
    await ensure(Number(input.amount) > 0, 'Cheque amount must be > 0');
    if (
      input.expectedClearanceDate != null &&
      input.expectedClearanceDate !== ''
    ) {
      await ensure(
        ISO_DAY.test(input.expectedClearanceDate),
        'Expected clearance date must be yyyy-MM-dd',
      );
    }
    return chequeNumber;
  }

  private allocationsSignature(
    rows: Array<{ accountId: number; amount: number }>,
  ): string {
    return rows
      .slice()
      .sort((a, b) => a.accountId - b.accountId)
      .map((a) => `${a.accountId}:${a.amount.toFixed(4)}`)
      .join('|');
  }

  private async postClearanceJournal(opts: {
    chequeNumber: string;
    amount: number;
    actualClearanceDate: string;
    bankAccountId: number;
    allocations: Array<{ accountId: number; amount: number }>;
  }): Promise<number> {
    const narration = `Cheque clearance #${opts.chequeNumber} (${opts.actualClearanceDate})`;
    const journalEntries = [
      {
        id: -1,
        journalId: 0,
        accountId: opts.bankAccountId,
        debitAmount: opts.amount,
        creditAmount: 0,
      },
      ...opts.allocations.map((a) => ({
        id: -1,
        journalId: 0,
        accountId: a.accountId,
        debitAmount: 0,
        creditAmount: a.amount,
      })),
    ];
    await this.journalService.insertJournal({
      id: -1,
      date: opts.actualClearanceDate,
      narration,
      isPosted: true,
      journalEntries,
    } as unknown as Journal);

    const latest = await this.db.get<{ id: number }>(
      `SELECT id FROM journal WHERE narration = @narration AND date = @date ORDER BY id DESC LIMIT 1`,
      { narration, date: opts.actualClearanceDate },
    );
    await ensure(latest?.id != null, 'Failed to post clearance journal');
    return latest!.id;
  }

  private async bankAccountIdFromClearanceJournal(
    journalId: number,
  ): Promise<number> {
    const journal = await this.journalService.getJournal(journalId);
    await ensure(Boolean(journal?.id), 'Clearance journal not found');
    const debit = (journal.journalEntries ?? []).find(
      (e) => Number(e.debitAmount) > 0,
    );
    await ensure(
      debit != null && Number(debit.accountId) > 0,
      'Clearance journal has no bank debit entry',
    );
    return Number(debit!.accountId);
  }

  async recordReceivedCheque(input: RecordChequeInput): Promise<number> {
    const chequeNumber = await this.validateChequeFields(input);

    const allocations = this.normalizeAllocations(
      input.allocations,
      input.amount,
      { requireExactSum: false },
    );

    return this.db.transaction(async () => {
      const res = await this.db.run(SQL.insertCheque, {
        chartId: input.chartId,
        tourId: input.tourId ?? null,
        chequeNumber,
        bankName: input.bankName ?? null,
        branchName: input.branchName ?? null,
        amount: input.amount,
        receivedDate: input.receivedDate,
        expectedClearanceDate: input.expectedClearanceDate ?? null,
        notes: input.notes ?? null,
      });
      const chequeId = Number(res.lastInsertRowid);
      await this.replaceAllocations(chequeId, allocations);
      return chequeId;
    });
  }

  async updateCheque(input: UpdateChequeInput): Promise<Cheque> {
    const existing = await this.ownsCheque(input.chequeId);
    const chequeNumber = await this.validateChequeFields(input);

    const nextActualClearanceDate =
      existing.status === 'cleared'
        ? input.actualClearanceDate ?? existing.actualClearanceDate
        : existing.actualClearanceDate;

    if (existing.status === 'cleared') {
      await ensure(
        Boolean(nextActualClearanceDate) &&
          ISO_DAY.test(nextActualClearanceDate ?? ''),
        'Actual clearance date must be yyyy-MM-dd',
      );
    }

    const willRepostJournal =
      existing.status === 'cleared' && existing.clearedJournalId != null;

    const allocations = this.normalizeAllocations(
      input.allocations,
      input.amount,
      { requireExactSum: willRepostJournal },
    );

    return this.db.transaction(async () => {
      const priorAllocations = await this.db.all<AllocationRow>(
        SQL.getAllocations,
        { chequeId: input.chequeId },
      );
      const financialChanged =
        Number(existing.amount) !== Number(input.amount) ||
        (existing.actualClearanceDate ?? '') !==
          (nextActualClearanceDate ?? '') ||
        this.allocationsSignature(
          priorAllocations.map((a) => ({
            accountId: a.accountId,
            amount: a.amount,
          })),
        ) !== this.allocationsSignature(allocations);

      let nextJournalId = existing.clearedJournalId;

      if (willRepostJournal && financialChanged) {
        const bankAccountId = await this.bankAccountIdFromClearanceJournal(
          existing.clearedJournalId!,
        );
        await this.journalService.reverseJournal(existing.clearedJournalId!, {
          date: nextActualClearanceDate!,
          narration: `Reopen cheque #${existing.chequeNumber} (edit)`,
        });
        nextJournalId = await this.postClearanceJournal({
          chequeNumber,
          amount: input.amount,
          actualClearanceDate: nextActualClearanceDate!,
          bankAccountId,
          allocations,
        });
      }

      await this.replaceAllocations(input.chequeId, allocations);
      await this.db.run(SQL.updateCheque, {
        id: input.chequeId,
        chartId: input.chartId,
        tourId: input.tourId ?? null,
        chequeNumber,
        bankName: input.bankName ?? null,
        branchName: input.branchName ?? null,
        amount: input.amount,
        receivedDate: input.receivedDate,
        expectedClearanceDate: input.expectedClearanceDate ?? null,
        notes: input.notes ?? null,
        actualClearanceDate: nextActualClearanceDate,
        clearedJournalId: nextJournalId,
      });

      return this.loadCheque(input.chequeId);
    });
  }

  async reopenCheque(chequeId: number): Promise<Cheque> {
    const existing = await this.ownsCheque(chequeId);
    await ensure(
      existing.status === 'cleared' || existing.status === 'bounced',
      'Only cleared or bounced cheques can be reopened',
    );

    return this.db.transaction(async () => {
      if (existing.clearedJournalId != null) {
        const reopenDate =
          existing.actualClearanceDate &&
          ISO_DAY.test(existing.actualClearanceDate)
            ? existing.actualClearanceDate
            : new Date().toLocaleDateString('en-CA');
        await this.journalService.reverseJournal(existing.clearedJournalId, {
          date: reopenDate,
          narration: `Reopen cheque #${existing.chequeNumber}`,
        });
      }
      await this.db.run(SQL.reopenCheque, { id: chequeId });
      return this.loadCheque(chequeId);
    });
  }

  async clearCheque(input: ClearChequeInput): Promise<Cheque> {
    const cheque = await this.ownsCheque(input.chequeId);
    await ensure(cheque.status !== 'cleared', 'Cheque is already cleared');
    await ensure(
      ISO_DAY.test(input.actualClearanceDate),
      'Actual clearance date must be yyyy-MM-dd',
    );

    const postJournal = Boolean(input.postJournal);

    return this.db.transaction(async () => {
      if (input.allocations) {
        const normalized = this.normalizeAllocations(
          input.allocations,
          cheque.amount,
          { requireExactSum: postJournal },
        );
        await this.replaceAllocations(input.chequeId, normalized);
      }

      let allocations = await this.db.all<AllocationRow>(SQL.getAllocations, {
        chequeId: input.chequeId,
      });

      if (postJournal) {
        this.normalizeAllocations(
          allocations.map((a) => ({
            accountId: a.accountId,
            amount: a.amount,
          })),
          cheque.amount,
          { requireExactSum: true },
        );
        await ensure(
          Number(input.bankAccountId) > 0,
          'Bank account is required to post a clearance journal',
        );
      }

      let journalId: number | null = null;

      if (postJournal) {
        allocations = await this.db.all<AllocationRow>(SQL.getAllocations, {
          chequeId: input.chequeId,
        });
        journalId = await this.postClearanceJournal({
          chequeNumber: cheque.chequeNumber,
          amount: cheque.amount,
          actualClearanceDate: input.actualClearanceDate,
          bankAccountId: Number(input.bankAccountId),
          allocations: allocations.map((a) => ({
            accountId: a.accountId,
            amount: a.amount,
          })),
        });
      }

      await this.db.run(SQL.updateCleared, {
        actualClearanceDate: input.actualClearanceDate,
        clearedJournalId: journalId,
        id: input.chequeId,
      });

      return this.loadCheque(input.chequeId);
    });
  }

  async listDueCheques(asOf?: string): Promise<Cheque[]> {
    const day =
      asOf && ISO_DAY.test(asOf)
        ? asOf
        : new Date().toLocaleDateString('en-CA');
    const rows = await this.db.all<ChequeRow>(SQL.listDueOpen, { asOf: day });
    const out: Cheque[] = [];
    for (const r of rows) {
      out.push(await this.loadCheque(r.id, r));
    }
    return out;
  }

  async markBounced(
    chequeId: number,
    bouncedOn: string,
    notes?: string | null,
  ): Promise<number> {
    const cheque = await this.ownsCheque(chequeId);
    await ensure(cheque.status !== 'cleared', 'Cheque is already cleared');
    await ensure(ISO_DAY.test(bouncedOn), 'Bounce date must be yyyy-MM-dd');

    return this.db.transaction(async () => {
      const res = await this.db.run(SQL.insertBounce, {
        chequeId,
        bouncedOn,
        notes: notes ?? null,
      });
      await this.db.run(
        `UPDATE cheques SET status = 'bounced' WHERE id = @id AND status != 'cleared'`,
        { id: chequeId },
      );
      return Number(res.lastInsertRowid);
    });
  }

  async getUnresolvedCheques(filters?: {
    chartId?: number;
    tourId?: number;
  }): Promise<Cheque[]> {
    const all = await this.listCheques({
      chartId: filters?.chartId,
      tourId: filters?.tourId,
    });
    return all.filter((c) => c.status !== 'cleared');
  }

  /**
   * pending allocation overlay for account reports (status=pending only).
   * amount>0 uses the split; if every tag on the cheque is amount<=0, the
   * full cheque amount is shared equally across tags (single tag → full).
   * leftover zero tags beside positive splits stay unspecified (TBD).
   */
  async getPendingChequeHeldByAccountIds(
    accountIds: number[],
  ): Promise<PendingChequeHeldByAccount[]> {
    const unique = uniq(
      (accountIds ?? []).map((id) => Number(id)).filter((id) => id > 0),
    );
    if (unique.length === 0) return [];

    const rows = await this.db.all<{
      accountId: number;
      heldAmount: number;
      chequeCount: number;
      unspecifiedCount: number;
    }>(SQL.pendingHeldByAccountIds, {
      accountIdsJson: JSON.stringify(unique),
    });

    return rows.map((r) => ({
      accountId: Number(r.accountId),
      heldAmount: Number(r.heldAmount) || 0,
      chequeCount: Number(r.chequeCount) || 0,
      unspecifiedCount: Number(r.unspecifiedCount) || 0,
    }));
  }

  /** pending cheques that allocate to any of the given accounts (with allocations loaded) */
  async listPendingChequesForAccountIds(
    accountIds: number[],
  ): Promise<Cheque[]> {
    const unique = uniq(
      (accountIds ?? []).map((id) => Number(id)).filter((id) => id > 0),
    );
    if (unique.length === 0) return [];

    const rows = await this.db.all<ChequeRow>(SQL.listPendingForAccountIds, {
      accountIdsJson: JSON.stringify(unique),
    });
    const out: Cheque[] = [];
    for (const r of rows) {
      out.push(await this.loadCheque(r.id, r));
    }
    return out;
  }
}
