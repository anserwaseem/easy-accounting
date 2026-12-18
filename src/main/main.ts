/**
 * This module executes inside of electron's main process. You can start
 * electron renderer process from here and communicate with the other processes
 * through IPC.
 *
 * When running `npm run build` or `npm run build:main`, this file is compiled to
 * `./src/main.js` using webpack. This gives us some performance wins.
 */
import dotenv from 'dotenv';
import path from 'path';
import nodeCrypto from 'crypto';
import {
  app,
  BrowserWindow,
  dialog,
  shell,
  ipcMain,
  Notification as ElectronNotification,
} from 'electron';
import log from 'electron-log';
import installer, { REACT_DEVELOPER_TOOLS } from 'electron-extension-installer';
import { isNil, size } from 'lodash';
import { addDays, format, parse } from 'date-fns';
import QRCode from 'qrcode';
import type {
  UserCredentials,
  BalanceSheet,
  InsertAccount,
  UpdateAccount,
  AccountCodeConflict,
  AccountUrduFieldPatch,
  InventoryUrduFieldPatch,
  InventoryAttributeFieldPatch,
  Journal,
  LedgerView,
  InventoryItem,
  Invoice,
  UpdateInventoryItem,
  InsertInventoryItem,
  InsertChart,
  AgentTourInput,
  AccountCollectionRole,
  UpdateJournalFields,
  SetOpeningStockItem,
  ApplyStockAdjustmentPayload,
  ReturnSaleInvoicePayload,
  CancelSaleReturnPayload,
  BulkPriceListPositionPatch,
  UpsertAttributeDefinition,
  PurchasesByVendorFilters,
  SalesByCustomerFilters,
  CreateVendorIssuePayload,
  UpdateVendorIssuePayload,
  VendorStockOpeningRow,
  VendorStockActivityFilters,
  InvoiceType,
  AgentCommissionConfig,
  PostCommissionSettlementPayload,
  RecordChequeInput,
  ClearChequeInput,
  UpdateChequeInput,
  ChequeStatus,
} from '../types';
import { parseAttributeKeyList } from './utils/catalog';
import MenuBuilder from './menu';
import { formatString, resolveHtmlPath, raise } from './utils/general';
import { enrichLedgerRowsWithJournalSummaries } from './utils/ledgerJournalEnrichment';
import { store } from './store';
import { AppUpdater } from './appUpdater';
import { MigrationRunner } from './migrations/index';
import { SyncManager, type SyncKv } from '../core';
import { bootstrapDatabase } from '../core/db/bootstrap';
import { createCoreServices, getCoreDriver } from './coreRuntime';
import {
  AuthService,
  BackupService,
  PrintService,
  PublishService,
} from './services';
import {
  getPublishConfig,
  savePublishConfig,
  type PublishConfigInput,
} from './utils/publishConfig';
import { migrateBusinessSettingsFromStore } from './utils/migrateBusinessSettings';
import {
  getEnabledAdvancedCapabilities,
  requireAdvancedCapability,
  setEnabledAdvancedCapabilities,
} from './utils/advancedCapabilities';
import {
  ADVANCED_CAPABILITIES,
  type AdvancedCapability,
} from '../core/advancedCapabilities';
import {
  getBackupConfig,
  saveBackupConfig,
  type BackupConfigInput,
} from './utils/backupConfig';
import type { SeedOptions } from './utils/priceSeeding';
import { ErrorManager } from './errorManager';

dotenv.config(); // still loads `.env` so backupConfig can migrate url/anon key once

// polyfill globalThis.crypto in Electron main process (Node 18.15 does not expose webcrypto on globalThis)
if (
  typeof globalThis.crypto === 'undefined' ||
  typeof globalThis.crypto.randomUUID === 'undefined'
) {
  try {
    Object.defineProperty(globalThis, 'crypto', {
      value: (nodeCrypto.webcrypto ?? nodeCrypto) as unknown as Crypto,
      configurable: true,
      writable: true,
    });
  } catch {
    // ignore if cannot define property
  }
}

// set proper app name for Windows notifications
if (process.platform === 'win32') {
  app.setAppUserModelId(formatString(app.name));
}

log.transports.file.level = 'info';
log.transports.console.level = 'info';
log.info('Main process started');

new ErrorManager().init();

let mainWindow: BrowserWindow | null = null;

ipcMain.on('electron-store-get', async (event, val) => {
  event.returnValue = store.get(val);
});

ipcMain.on('electron-store-set', async (_, key, val) => {
  if (isNil(val)) {
    return; // so app doesn't throw `TypeError: Use `delete()` to clear values`
  }
  store.set(key, val);
});

ipcMain.on('electron-store-delete', async (_, key) => {
  store.delete(key);
});

if (process.env.NODE_ENV === 'production') {
  const sourceMapSupport = require('source-map-support');
  sourceMapSupport.install();
}

const isDebug =
  process.env.NODE_ENV === 'development' || process.env.DEBUG_PROD === 'true';

if (isDebug) {
  require('electron-debug')();
}

const installExtensions = async () => {
  const forceDownload = !!process.env.UPGRADE_EXTENSIONS;
  const extensions = [REACT_DEVELOPER_TOOLS];

  try {
    return await installer(extensions, {
      forceDownload,
      loadExtensionOptions: { allowFileAccess: true },
    });
  } catch (error) {
    console.log(error);
  }
};

const createWindow = async () => {
  if (isDebug) {
    await installExtensions();
  }

  const RESOURCES_PATH = app.isPackaged
    ? path.join(process.resourcesPath, 'assets')
    : path.join(__dirname, '../../assets');

  const getAssetPath = (...paths: string[]): string => {
    return path.join(RESOURCES_PATH, ...paths);
  };

  mainWindow = new BrowserWindow({
    show: false,
    height: 1024,
    width: 1440,
    icon: getAssetPath('icon.png'),
    webPreferences: {
      preload: app.isPackaged
        ? path.join(__dirname, 'preload.js')
        : path.join(__dirname, '../../.erb/dll/preload.js'),
    },
  });

  const htmlPath = resolveHtmlPath('index.html');

  // A window that cannot load its own UI is indistinguishable from a window
  // that is still loading: `ready-to-show` never fires, so nothing is ever
  // shown and the app sits there as a dock icon. In development that means the
  // renderer dev server is not up; in a packaged build it means the bundled
  // renderer is missing or unreadable. Neither is guessable from the outside,
  // so name it rather than leaving a blank rectangle.
  mainWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame) return;

      log.error(
        `Failed to load renderer at ${validatedURL}: ${errorDescription} (${errorCode})`,
      );

      dialog.showErrorBox(
        'Easy Accounting could not load its interface',
        isDebug
          ? `The renderer dev server did not respond at ${validatedURL}.\n\nStart it with "npm start" and check that nothing else is using the port.\n\n${errorDescription} (${errorCode})`
          : `The application interface could not be loaded.\n\nPlease reinstall Easy Accounting.\n\n${errorDescription} (${errorCode})`,
      );
    },
  );

  mainWindow.loadURL(htmlPath);

  mainWindow.on('ready-to-show', () => {
    const validMainWindow = mainWindow ?? raise('"mainWindow" is not defined');
    if (process.env.START_MINIMIZED) {
      validMainWindow.minimize();
    } else {
      validMainWindow.show();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const menuBuilder = new MenuBuilder(mainWindow);
  menuBuilder.buildMenu();

  // Open urls in the user's browser
  mainWindow.webContents.setWindowOpenHandler((edata) => {
    shell.openExternal(edata.url);
    return { action: 'deny' };
  });

  new AppUpdater(mainWindow);
  // Check for updates immediately when the app starts
  AppUpdater.checkForUpdates();
  // Check for updates every hour
  setInterval(() => AppUpdater.checkForUpdates(), 60 * 60 * 1000);
};

/**
 * Add event listeners...
 */

app.on('window-all-closed', () => {
  // Respect the OSX convention of having the application in memory even
  // after all windows have been closed
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

/**
 * Startup is all-or-nothing, and the window is the last thing it does.
 *
 * Migrations run first, then every service is constructed — and each service
 * prepares its statements in its constructor, against tables a migration was
 * supposed to have created. So anything that throws up there skips
 * `createWindow()` entirely: the process starts, no window appears, and the
 * user is looking at a dock icon with no way to tell what went wrong. Logging
 * is not enough, because in a packaged build nobody is watching a console.
 *
 * Say it out loud in a dialog, name the log file so the report is useful, and
 * exit rather than leaving a running process with no window to close.
 */
const reportFatalStartupError = (error: unknown) => {
  log.error('Fatal error during startup:', error);

  const message = error instanceof Error ? error.message : String(error);
  let logPath = '';
  try {
    logPath = log.transports.file.getFile().path;
  } catch {
    logPath = '';
  }

  dialog.showErrorBox(
    'Easy Accounting could not start',
    [
      message,
      '',
      'Your existing data has not been changed by the step that failed.',
      logPath && `Please send this log file to support:\n${logPath}`,
    ]
      .filter(Boolean)
      .join('\n'),
  );

  app.exit(1);
};

app
  .whenReady()
  .then(async () => {
    // Migrations must finish before any service is constructed: services
    // prepare their statements eagerly, so a service built against a
    // not-yet-migrated schema throws `SqliteError: no such table`. A migration
    // that fails now stops the run and rejects, which lands in
    // reportFatalStartupError below instead of half-starting the app.
    const migrationRunner = new MigrationRunner();
    await migrationRunner.waitForMigrations();
    // 001.js–028.js (released main) then CORE_MIGRATIONS. Do not add more
    // src/main/migrations/*.js files — append src/core/db/migrations instead.
    await bootstrapDatabase(getCoreDriver());
    try {
      const compacted = await getCoreDriver().compactIfNeeded?.();
      if (compacted) {
        log.info('Startup compact reclaimed unused SQLite pages');
      }
    } catch (err) {
      log.warn('Startup compact failed:', err);
    }

    const authService = new AuthService();
    // Business services are the platform-free core (src/core) via
    // coreRuntime.ts. Auth/Print/Publish/Backup stay on the Electron-coupled
    // stack (OS keychain, filesystem, native menus).
    const {
      accountService,
      agentTourService,
      chartService,
      ledgerService,
      pricingService,
      journalService,
      statementService,
      inventoryService,
      invoiceService,
      vendorStockService,
      commissionService,
      settingsService,
      chequeService,
    } = createCoreServices();
    const printService = new PrintService();
    const publishService = new PublishService();
    const backupService = new BackupService();

    const syncKv: SyncKv = {
      get: (key: string) => store.get(key),
      setAwaited: async (key: string, value: unknown) => {
        store.set(key, value);
      },
      deleteAwaited: async (key: string) => {
        store.delete(key);
      },
    };

    const syncManager = new SyncManager({
      db: getCoreDriver(),
      kv: syncKv,
      notify: (msg) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (msg.type === 'sync-pull-progress') {
            mainWindow.webContents.send('sync:pull-progress', msg);
            return;
          }
          mainWindow.webContents.send('sync:applied', msg);
        }
      },
    });

    getCoreDriver().setMutationListener?.(() => {
      syncManager.scheduleDebouncedSync();
    });

    try {
      await migrateBusinessSettingsFromStore(settingsService);
    } catch (err) {
      log.warn('Business settings migration failed:', err);
    }

    try {
      // same session signal the renderer's useAuth reads; logged out means
      // the login screen, where polling would only burn Supabase egress
      await syncManager.bootIfConfigured({
        startLoop: size(store.get('username') as string | undefined) > 0,
      });
    } catch (err) {
      log.warn('Sync boot failed:', err);
    }

    ipcMain.handle('sync:getStatus', async () => syncManager.getStatus());
    ipcMain.handle(
      'sync:connect',
      async (
        _,
        config: {
          url: string;
          anonKey: string;
          mock?: boolean;
          force?: boolean;
        },
      ) => syncManager.connect(config),
    );
    ipcMain.handle('sync:disconnect', async () => syncManager.disconnect());
    ipcMain.handle('sync:syncNow', async () => syncManager.syncNow());
    ipcMain.handle(
      'sync:join',
      async (
        _,
        config: {
          url: string;
          anonKey: string;
          mock?: boolean;
        },
      ) => {
        const result = await syncManager.join(config);
        if (result.ok) {
          try {
            await migrateBusinessSettingsFromStore(settingsService);
          } catch (err) {
            log.warn('Post-join settings migration failed:', err);
          }
        }
        return result;
      },
    );
    ipcMain.handle('sync:rebuild', async () => syncManager.rebuild());
    ipcMain.handle('sync:getJoinInvite', async () =>
      syncManager.getJoinInvite(),
    );
    ipcMain.handle('sync:renderJoinQr', async (_, text: string) =>
      QRCode.toDataURL(text, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: 'M',
      }),
    );

    ipcMain.handle('settings:get', async (_, key: string) =>
      settingsService.get(key),
    );
    ipcMain.handle('settings:set', async (_, key: string, value: unknown) =>
      settingsService.set(key, value),
    );
    ipcMain.handle('settings:delete', async (_, key: string) =>
      settingsService.delete(key),
    );
    ipcMain.handle('settings:getAll', async () => settingsService.getAll());

    // Advanced capabilities — device-local, NOT business settings, so they
    // live in electron-store rather than the `settings` table (which
    // replicates across devices and ships in backups). See
    // src/core/advancedCapabilities.ts for the full rationale.
    ipcMain.handle('advanced:getCapabilities', async () =>
      Array.from(getEnabledAdvancedCapabilities()),
    );
    ipcMain.handle(
      'advanced:setCapabilities',
      async (_, capabilities: AdvancedCapability[]) =>
        setEnabledAdvancedCapabilities(capabilities),
    );

    ipcMain.handle('publish:getConfig', async () => getPublishConfig());
    ipcMain.handle('publish:saveConfig', async (_, input: PublishConfigInput) =>
      savePublishConfig(input),
    );
    ipcMain.handle('publish:getPriceListNames', async () =>
      publishService.getPriceListNames(),
    );
    ipcMain.handle('publish:preview', async () => {
      const config = await getPublishConfig();
      return publishService.previewCatalog({
        publicAttributeKeys: publishService.getPublicAttributeKeys(),
        publicPriceList: config.publicPriceList,
        imagesManifestUrl: config.imagesManifestUrl,
        requireImage: !config.publishWithoutImages,
        requireTitle: config.requireTitle,
        requiredAttributeKeys: parseAttributeKeyList(
          config.requiredAttributeKeys,
        ),
      });
    });
    ipcMain.handle('publish:itemStatuses', async () => {
      const config = await getPublishConfig();
      return publishService.getItemPublishStatuses({
        publicPriceList: config.publicPriceList,
        publicAttributeKeys: publishService.getPublicAttributeKeys(),
        imagesManifestUrl: config.imagesManifestUrl,
        requireImage: !config.publishWithoutImages,
        requireTitle: config.requireTitle,
        requiredAttributeKeys: parseAttributeKeyList(
          config.requiredAttributeKeys,
        ),
      });
    });
    ipcMain.handle('publish:run', async (_, force?: boolean) =>
      publishService.publish(force ?? false),
    );
    ipcMain.handle('priceList:getAll', async () =>
      publishService.getPriceLists(),
    );
    ipcMain.handle('priceList:create', async (_, name: string) =>
      publishService.createPriceList(name),
    );
    ipcMain.handle('priceList:rename', async (_, id: number, name: string) =>
      publishService.renamePriceList(id, name),
    );
    ipcMain.handle(
      'priceList:previewSeed',
      async (_, priceListId: number, options: SeedOptions, ids?: number[]) =>
        publishService.previewSeed(priceListId, options, ids),
    );
    ipcMain.handle(
      'priceList:applySeed',
      async (_, priceListId: number, options: SeedOptions, ids?: number[]) =>
        publishService.applySeed(priceListId, options, ids),
    );
    ipcMain.handle(
      'priceList:setActive',
      async (_, id: number, isActive: boolean) =>
        publishService.setPriceListActive(id, isActive),
    );
    ipcMain.handle('publish:getLastResult', async () =>
      PublishService.getLastResult(),
    );

    ipcMain.handle('backup:getConfig', async () => getBackupConfig());
    ipcMain.handle('backup:saveConfig', async (_, input: BackupConfigInput) =>
      saveBackupConfig(input),
    );

    // packaged version from release/app/package.json; dev reads root package.json
    ipcMain.handle('app:getVersion', async () => app.getVersion());

    ipcMain.handle('auth:login', async (_, user: UserCredentials) => {
      const result = await authService.login(user);
      if (result) {
        syncManager.resumeBackgroundLoop();
      }
      return result;
    });
    ipcMain.handle('auth:register', async (_, user: UserCredentials) => {
      return authService.register(user);
    });
    ipcMain.handle('auth:logout', async () => {
      syncManager.pauseBackgroundLoop();
      return AuthService.logout();
    });
    // read-only metadata for the sidebar staleness indicator; takes no
    // renderer input and returns no file paths or credentials
    ipcMain.handle('backup:lastInfo', async () =>
      backupService.getLastBackupInfo(),
    );
    // same operation as the native Backup menu's "Create Backup"; the local
    // backup path is stripped so the renderer only sees success/error
    ipcMain.handle('backup:create', async () => {
      const { success, error } = await backupService.createBackup();
      return { success, error };
    });
    ipcMain.handle('backup:listBackups', async () => {
      return new BackupService().listBackups();
    });
    ipcMain.handle('backup:restoreFromDate', async (_, dateString: string) => {
      const restoreService = new BackupService();
      const result = await restoreService.restoreFromDate(dateString);
      if (result.success) {
        if (process.platform === 'darwin') {
          app.hide();
        }
        app.relaunch();
        app.exit();
      }
      return result;
    });
    ipcMain.handle(
      'balanceSheet:save',
      async (_, balanceSheet: BalanceSheet) => {
        try {
          const saved = await statementService.saveBalanceSheet(balanceSheet);
          return saved;
        } catch (error) {
          log.error('Error in saveBalanceSheet', error);
        }
      },
    );
    ipcMain.handle('account:getAll', async () => accountService.getAccounts());
    ipcMain.handle('account:getByHeadName', (_, headName: string) =>
      accountService.getAccountsByHeadName(headName),
    );
    ipcMain.handle('account:getByIds', (_, ids: number[]) =>
      accountService.getAccountsByIds(ids),
    );
    ipcMain.handle('account:getByName', (_, name: string) =>
      accountService.getAccountByName(name),
    );
    ipcMain.handle(
      'account:getByNameAndCode',
      (_, name: string, code?: string) =>
        accountService.getAccountByNameAndCode(name, code),
    );
    ipcMain.handle(
      'account:getByNameAndChart',
      (_, chartId: number, name: string) =>
        accountService.getAccountByNameAndChart(chartId, name),
    );
    ipcMain.handle(
      'account:checkCode',
      (
        _,
        code: string | number,
        excludeAccountId?: number,
      ): Promise<AccountCodeConflict[]> =>
        accountService.findAccountCodeConflicts(code, excludeAccountId),
    );
    ipcMain.handle(
      'account:insertAccount',
      async (_, account: InsertAccount) => {
        // a new account starts with the advanced fields off, so creating one
        // with them already set is the same action as turning them on
        if (account.tracksVendorStock) {
          requireAdvancedCapability(
            ADVANCED_CAPABILITIES.accountTrackVendorStock,
          );
        }
        if (account.collectionRole) {
          requireAdvancedCapability(
            ADVANCED_CAPABILITIES.accountCollectionRole,
          );
        }
        return accountService.insertAccount(account);
      },
    );
    ipcMain.handle(
      'account:updateAccount',
      async (_, account: UpdateAccount) => {
        // This one call writes both advanced account fields alongside the
        // ordinary ones (name, phone, address...), so the guard compares
        // against what is already stored: a rename must keep working without
        // the flag, while a change to "track stock" or "counts as collection"
        // must not.
        const advanced = await accountService.getAccountAdvancedFields(
          account.id!,
        );
        if (
          account.tracksVendorStock !== undefined &&
          account.tracksVendorStock !== advanced.tracksVendorStock
        ) {
          requireAdvancedCapability(
            ADVANCED_CAPABILITIES.accountTrackVendorStock,
          );
        }
        if (
          account.collectionRole !== undefined &&
          account.collectionRole !== advanced.collectionRole
        ) {
          requireAdvancedCapability(
            ADVANCED_CAPABILITIES.accountCollectionRole,
          );
        }
        return accountService.updateAccount(account);
      },
    );
    ipcMain.handle(
      'account:bulkUpdateUrduFields',
      async (_, patches: AccountUrduFieldPatch[]) =>
        accountService.bulkUpdateUrduFields(patches),
    );
    ipcMain.handle(
      'account:updateDiscountProfile',
      async (_, accountId: number, discountProfileId: number | null) =>
        accountService.updateAccountDiscountProfile(
          accountId,
          discountProfileId,
        ),
    );
    ipcMain.handle('account:hasJournalEntries', (_, accountId: number) =>
      accountService.hasJournalEntries(accountId),
    );
    ipcMain.handle('account:deleteAccount', (_, accountId: number) => {
      requireAdvancedCapability(ADVANCED_CAPABILITIES.accountDelete);
      return accountService.deleteAccount(accountId);
    });
    ipcMain.handle(
      'account:toggleActive',
      (_, accountId: number, isActive: boolean) =>
        accountService.toggleAccountActive(accountId, isActive),
    );
    ipcMain.handle(
      'account:setCollectionRole',
      (_, accountId: number, role: AccountCollectionRole | null) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.accountCollectionRole);
        return accountService.setCollectionRole(accountId, role);
      },
    );
    ipcMain.handle('chart:getAll', async () => chartService.getCharts());
    ipcMain.handle('ledger:get', async (_, accountId: number) => {
      const rows = await ledgerService.getLedger(accountId);
      return enrichLedgerRowsWithJournalSummaries(rows, journalService);
    });
    ipcMain.handle(
      'ledger:getBalance',
      async (_, accountId: number) =>
        (await ledgerService.getBalance(accountId)) ?? null,
    );
    ipcMain.handle(
      'ledger:getBalancesForAccountIds',
      async (_, accountIds: number[]) =>
        ledgerService.getBalancesForAccountIds(accountIds),
    );
    ipcMain.handle(
      'ledger:getBalancesForAccountIdsAsOfDate',
      async (_, accountIds: number[], asOfDate: string) =>
        ledgerService.getBalancesForAccountIdsAsOfDate(accountIds, asOfDate),
    );
    ipcMain.handle(
      'ledger:getLatestLedgerDatesForAccountIds',
      async (_, accountIds: number[]) =>
        ledgerService.getLatestLedgerDatesForAccountIds(accountIds),
    );
    ipcMain.handle(
      'ledger:getReceiptSumsForAccountIdsInRange',
      async (_, accountIds: number[], startDate: string, endDate: string) =>
        ledgerService.getReceiptSumsForAccountIdsInRange(
          accountIds,
          startDate,
          endDate,
        ),
    );
    ipcMain.handle(
      'ledger:getTourCollectionsForAccountIds',
      async (
        _,
        accountIds: number[],
        tourIds: number[],
        startDate?: string | null,
        endDate?: string | null,
      ) =>
        ledgerService.getTourCollectionsForAccountIds(
          accountIds,
          tourIds,
          startDate,
          endDate,
        ),
    );
    ipcMain.handle(
      'ledger:getTourBalancesForAccountIds',
      async (
        _,
        accountIds: number[],
        tourIds: number[],
        endDate?: string | null,
      ) =>
        ledgerService.getTourBalancesForAccountIds(
          accountIds,
          tourIds,
          endDate,
        ),
    );
    ipcMain.handle(
      'ledger:getUntouredCollectionsForAccountIds',
      async (
        _,
        accountIds: number[],
        chartId: number,
        startDate: string,
        endDate: string,
      ) =>
        ledgerService.getUntouredCollectionsForAccountIds(
          accountIds,
          chartId,
          startDate,
          endDate,
        ),
    );
    ipcMain.handle(
      'ledger:getCollectionSources',
      async (_, chartId: number, startDate: string, endDate: string) =>
        ledgerService.getCollectionSources(chartId, startDate, endDate),
    );
    ipcMain.handle(
      'ledger:getLedgerRangeForAccountIds',
      async (_, accountIds: number[], startDate: string, endDate: string) => {
        const map = await ledgerService.getLedgerRangeForAccountIds(
          accountIds,
          startDate,
          endDate,
        );
        const unique = [
          ...new Set(accountIds.filter((id) => Number.isInteger(id) && id > 0)),
        ].sort((a, b) => a - b);
        const flat = unique.flatMap((id) => map[id] ?? []);
        const enriched = await enrichLedgerRowsWithJournalSummaries(
          flat,
          journalService,
        );
        const result: Record<number, LedgerView[]> = {};
        for (const id of unique) {
          result[id] = [];
        }
        for (const row of enriched) {
          result[row.accountId].push(row);
        }
        return result;
      },
    );
    ipcMain.handle(
      'ledger:getLedgersUpToDateForAccountIds',
      async (_, accountIds: number[], endDate: string) =>
        ledgerService.getLedgersUpToDateForAccountIds(accountIds, endDate),
    );
    ipcMain.handle('journal:getNextId', async () =>
      journalService.getNextJournalId(),
    );
    ipcMain.handle('journal:insert', async (_, journal: Journal) =>
      journalService.insertJournal(journal),
    );
    ipcMain.handle('journal:getAll', async () => journalService.getJournals());
    ipcMain.handle('journal:get', async (_, journalId: number) =>
      journalService.getJournal(journalId),
    );
    ipcMain.handle(
      'journal:getNarrationSummariesByIds',
      async (_, journalIds: number[]) =>
        journalService.getJournalNarrationSummariesByIds(journalIds),
    );
    ipcMain.handle('journal:getByInvoiceId', async (_, invoiceId: number) =>
      journalService.getJournalsByInvoiceId(invoiceId),
    );
    ipcMain.handle(
      'journal:updateNarration',
      async (_, journalId: number, narration: string) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.journalEditFields);
        return journalService.updateJournalNarration(journalId, narration);
      },
    );
    ipcMain.handle(
      'journal:updateInfo',
      async (_, journalId: number, fields: UpdateJournalFields) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.journalEditFields);
        return journalService.updateJournalInfo(journalId, fields);
      },
    );
    ipcMain.handle(
      'journal:reverse',
      async (
        _,
        journalId: number,
        options?: { date?: string; narration?: string },
      ) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.journalReverse);
        return journalService.reverseJournal(journalId, options);
      },
    );
    ipcMain.handle('journal:deleteManual', async (_, journalId: number) => {
      requireAdvancedCapability(ADVANCED_CAPABILITIES.journalDelete);
      return journalService.deleteManualJournal(journalId);
    });
    ipcMain.handle('inventory:save', (_, inventory: InventoryItem[]) =>
      inventoryService.saveInventory(inventory),
    );
    ipcMain.handle('inventory:get', () => inventoryService.getInventory());
    ipcMain.handle('attributeDefinition:getAll', () =>
      inventoryService.getAttributeDefinitions(),
    );
    ipcMain.handle(
      'attributeDefinition:upsert',
      (_, input: UpsertAttributeDefinition) =>
        inventoryService.upsertAttributeDefinition(input),
    );
    ipcMain.handle(
      'attributeDefinition:delete',
      (_, id: number, force?: boolean) =>
        inventoryService.deleteAttributeDefinition(id, force ?? false),
    );
    ipcMain.handle('attributeDefinition:reorder', (_, ids: number[]) =>
      inventoryService.reorderAttributeDefinitions(ids),
    );
    ipcMain.handle(
      'attributeDefinition:setActive',
      (_, id: number, isActive: boolean) =>
        inventoryService.setAttributeDefinitionActive(id, isActive),
    );
    ipcMain.handle(
      'attributeDefinition:setPublic',
      (_, id: number, isPublic: boolean) =>
        inventoryService.setAttributeDefinitionPublic(id, isPublic),
    );
    ipcMain.handle(
      'inventory:setExcludedFromCatalog',
      (_, id: number, excluded: boolean) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.inventoryCatalogHold);
        return inventoryService.setItemExcludedFromCatalog(id, excluded);
      },
    );
    ipcMain.handle(
      'inventory:updateAttributes',
      (_, id: number, attributes: Record<string, unknown>) =>
        inventoryService.updateInventoryAttributes(id, attributes),
    );
    ipcMain.handle('inventory:exist', () =>
      inventoryService.doesInventoryExist(),
    );
    ipcMain.handle('inventory:insert', (_, item: InsertInventoryItem) =>
      inventoryService.insertItem(item),
    );
    ipcMain.handle('inventory:update', (_, item: UpdateInventoryItem) =>
      inventoryService.updateItem(item),
    );
    ipcMain.handle(
      'inventory:toggleActive',
      (_, id: number, isActive: boolean) =>
        inventoryService.toggleInventoryActive(id, isActive),
    );
    ipcMain.handle('inventory:hasInvoiceItems', (_, id: number) =>
      inventoryService.hasInvoiceItems(id),
    );
    ipcMain.handle('inventory:canDelete', (_, id: number) =>
      inventoryService.canDeleteInventoryItem(id),
    );
    ipcMain.handle('inventory:delete', (_, id: number) => {
      requireAdvancedCapability(ADVANCED_CAPABILITIES.inventoryDelete);
      return inventoryService.deleteInventoryItem(id);
    });
    ipcMain.handle(
      'inventory:bulkUpdateUrduFields',
      async (_, patches: InventoryUrduFieldPatch[]) =>
        inventoryService.bulkUpdateUrduFields(patches),
    );
    ipcMain.handle(
      'inventory:bulkUpdateAttributeFields',
      async (_, patches: InventoryAttributeFieldPatch[]) =>
        inventoryService.bulkUpdateAttributeFields(patches),
    );
    ipcMain.handle(
      'inventory:setParentId',
      (_, inventoryId: number, parentId: number | null) =>
        inventoryService.setInventoryParentId(inventoryId, parentId),
    );
    ipcMain.handle(
      'inventory:bulkUpdatePricesAndListPositions',
      (_, patches: BulkPriceListPositionPatch[]) =>
        inventoryService.bulkUpdatePricesAndListPositions(patches),
    );
    ipcMain.handle(
      'inventory:applyListPositions',
      (_, rows: Array<{ name: string; listPosition: number }>) =>
        inventoryService.applyListPositions(rows),
    );
    ipcMain.handle('inventory:getOpeningStock', () =>
      inventoryService.getOpeningStock(),
    );
    ipcMain.handle(
      'inventory:setOpeningStock',
      (
        _,
        items: SetOpeningStockItem[],
        asOfDate?: string,
        resetOthersToZero?: boolean,
      ) => {
        requireAdvancedCapability(
          ADVANCED_CAPABILITIES.inventorySetOpeningStock,
        );
        return inventoryService.setOpeningStock(
          items,
          asOfDate,
          resetOthersToZero,
        );
      },
    );
    ipcMain.handle(
      'inventory:applyStockAdjustment',
      (_, payload: ApplyStockAdjustmentPayload) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.inventoryAdjustStock);
        return inventoryService.applyStockAdjustment(payload);
      },
    );
    ipcMain.handle('inventory:getStockAdjustments', (_, inventoryId?: number) =>
      inventoryService.getStockAdjustments(inventoryId),
    );
    ipcMain.handle('inventory:getInventoryIdsWithHistory', () =>
      inventoryService.getInventoryIdsWithHistory(),
    );
    ipcMain.handle('itemType:getAll', () => pricingService.getItemTypes());
    ipcMain.handle('itemType:insert', (_, name: string) =>
      pricingService.insertItemType(name),
    );
    ipcMain.handle('itemType:updateName', (_, id: number, name: string) =>
      pricingService.updateItemTypeName(id, name),
    );
    ipcMain.handle(
      'itemType:toggleActive',
      (_, id: number, isActive: boolean) =>
        pricingService.toggleItemType(id, isActive),
    );
    ipcMain.handle('itemType:delete', (_, id: number) =>
      pricingService.deleteItemType(id),
    );
    ipcMain.handle('itemType:getPrimary', () =>
      pricingService.getPrimaryItemType(),
    );
    ipcMain.handle('itemType:setPrimary', (_, itemTypeId: number) =>
      pricingService.setPrimaryItemType(itemTypeId),
    );
    ipcMain.handle('itemType:clearPrimary', () =>
      pricingService.clearPrimaryItemType(),
    );
    ipcMain.handle('discountProfile:getAll', () =>
      pricingService.getDiscountProfiles(),
    );
    ipcMain.handle('discountProfile:insert', (_, name: string) =>
      pricingService.insertDiscountProfile(name),
    );
    ipcMain.handle(
      'discountProfile:updateName',
      (_, id: number, name: string) =>
        pricingService.updateDiscountProfileName(id, name),
    );
    ipcMain.handle(
      'discountProfile:toggleActive',
      (_, id: number, isActive: boolean) =>
        pricingService.toggleDiscountProfile(id, isActive),
    );
    ipcMain.handle('discountProfile:delete', (_, id: number) =>
      pricingService.deleteDiscountProfile(id),
    );
    ipcMain.handle(
      'discountProfile:deleteFromAccount',
      (_, accountId: number, profileId: number) =>
        pricingService.deleteDiscountProfileFromAccount(accountId, profileId),
    );
    ipcMain.handle('discountProfile:getTypeDiscounts', (_, profileId: number) =>
      pricingService.getProfileTypeDiscounts(profileId),
    );
    ipcMain.handle(
      'discountProfile:saveTypeDiscounts',
      (
        _,
        profileId: number,
        discounts: Array<{ itemTypeId: number; discountPercent: number }>,
      ) => pricingService.saveProfileTypeDiscounts(profileId, discounts),
    );
    ipcMain.handle('invoice:getId', (_, invoiceType: InvoiceType) =>
      invoiceService.getNextInvoiceNumber(invoiceType),
    );
    ipcMain.handle('invoice:getNextSaleReturnNumber', () =>
      invoiceService.getNextSaleReturnNumber(),
    );
    ipcMain.handle('invoice:getSaleReturns', () =>
      invoiceService.getSaleReturns(),
    );
    ipcMain.handle('invoice:getSaleReturnSource', (_, invoiceId: number) =>
      invoiceService.getSaleReturnSource(invoiceId),
    );
    ipcMain.handle(
      'invoice:insert',
      (_, invoiceType: InvoiceType, invoice: Invoice) =>
        invoiceService.insertInvoice(invoiceType, invoice),
    );
    ipcMain.handle(
      'invoice:update',
      (_, invoiceType: InvoiceType, invoiceId: number, invoice: Invoice) =>
        invoiceService.updateInvoice(invoiceType, invoiceId, invoice),
    );
    ipcMain.handle('invoice:getAll', (_, invoiceType: InvoiceType) =>
      invoiceService.getInvoices(invoiceType),
    );
    ipcMain.handle('invoice:get', (_, invoiceId: number) =>
      invoiceService.getInvoice(invoiceId),
    );
    ipcMain.handle(
      'invoice:insertQuotation',
      (_, invoiceType: InvoiceType, invoice: Invoice) =>
        invoiceService.insertQuotationInvoice(invoiceType, invoice),
    );
    ipcMain.handle('invoice:getQuotations', (_, invoiceType: InvoiceType) =>
      invoiceService.getQuotationInvoices(invoiceType),
    );
    ipcMain.handle(
      'invoice:updateQuotation',
      (_, invoiceId: number, invoice: Invoice) =>
        invoiceService.updateQuotationInvoice(invoiceId, invoice),
    );
    ipcMain.handle('invoice:convertQuotation', (_, invoiceId: number) =>
      invoiceService.convertQuotationInvoice(invoiceId),
    );
    ipcMain.handle(
      'invoice:returnSale',
      (_, invoiceId: number, payload?: ReturnSaleInvoicePayload) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.invoiceReturnSale);
        return invoiceService.returnSaleInvoice(invoiceId, payload);
      },
    );
    ipcMain.handle(
      'invoice:cancelSaleReturn',
      (_, invoiceId: number, payload?: CancelSaleReturnPayload) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.invoiceReturnSale);
        return invoiceService.cancelSaleReturn(invoiceId, payload);
      },
    );
    ipcMain.handle(
      'invoice:returnPurchase',
      (_, invoiceId: number, payload?: ReturnSaleInvoicePayload) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.invoiceReturnPurchase);
        return invoiceService.returnPurchaseInvoice(invoiceId, payload);
      },
    );
    ipcMain.handle(
      'invoice:getEditDateBounds',
      (
        _,
        invoiceId: number,
        accountId: number,
        invoiceNumber: number,
        invoiceType: InvoiceType,
      ) =>
        invoiceService.getInvoiceEditDateBounds(
          invoiceId,
          accountId,
          invoiceNumber,
          invoiceType,
        ),
    );
    ipcMain.handle(
      'invoice:updateBiltyAndCartons',
      (
        _,
        invoiceId: number,
        biltyNumber: string | undefined,
        cartons: number | undefined,
      ) =>
        invoiceService.updateInvoiceBiltyAndCartons(
          invoiceId,
          biltyNumber,
          cartons,
        ),
    );
    ipcMain.handle(
      'invoice:exportExcel',
      async (_, startDate?: string, endDate?: string) =>
        invoiceService.exportSaleInvoices(startDate, endDate),
    );
    ipcMain.handle(
      'invoice:exist',
      (_, invoiceId: number, invoiceType: InvoiceType) =>
        invoiceService.doesInvoiceExists(invoiceId, invoiceType),
    );
    ipcMain.handle(
      'invoice:getAdjacentId',
      (
        _,
        invoiceId: number,
        invoiceType: InvoiceType,
        direction: 'next' | 'previous',
        scope?: 'posted' | 'quotation',
      ) =>
        invoiceService.getAdjacentInvoiceId(
          invoiceId,
          invoiceType,
          direction,
          scope ?? 'posted',
        ),
    );
    ipcMain.handle('invoice:getLastNumber', (_, invoiceType: InvoiceType) =>
      invoiceService.getLastInvoiceNumber(invoiceType),
    );
    ipcMain.handle(
      'invoice:getSaleBillsForAccountIdsInRange',
      (_, accountIds: number[], startDate: string, endDate: string) =>
        invoiceService.getSaleBillsForAccountIdsInRange(
          accountIds,
          startDate,
          endDate,
        ),
    );
    ipcMain.handle(
      'invoice:getIdsFromMinId',
      (
        _,
        invoiceType: InvoiceType,
        fromInvoiceId: number,
        scope?: 'posted' | 'quotation',
      ) =>
        invoiceService.getInvoiceIdsFromMinId(
          invoiceType,
          fromInvoiceId,
          scope ?? 'posted',
        ),
    );
    ipcMain.handle(
      'invoice:getPdfOutputBaseName',
      (_, invoiceId: number, invoiceType: InvoiceType) =>
        invoiceService.getInvoicePdfOutputBaseName(invoiceId, invoiceType),
    );
    ipcMain.handle(
      'invoice:getAutoDiscount',
      (_, accountId: number, inventoryId: number) =>
        pricingService.getAutoDiscount(accountId, inventoryId),
    );
    ipcMain.handle('print:toPDF', (_, outputBaseName: string | number) =>
      printService.printPDF(String(outputBaseName)),
    );
    ipcMain.handle('print:withDialog', () => printService.printWithDialog());
    ipcMain.handle('print:outputDir', () => printService.outputDirectory);
    ipcMain.handle('chart:insertCustomHead', (_, chart: InsertChart) =>
      chartService.insertCustomHead(chart),
    );
    ipcMain.handle(
      'chart:updateCustomHeadName',
      (_, chartId: number, name: string) =>
        chartService.updateCustomHeadName(chartId, name),
    );
    ipcMain.handle(
      'chart:updateCustomHeadUrdu',
      (_, chartId: number, nameUrdu: string | null) =>
        chartService.updateCustomHeadUrdu(chartId, nameUrdu),
    );
    ipcMain.handle('agentTour:getAll', (_, chartId: number) =>
      agentTourService.getAgentTours(chartId),
    );
    ipcMain.handle('agentTour:insert', (_, tour: AgentTourInput) =>
      agentTourService.insertAgentTour(tour),
    );
    ipcMain.handle('agentTour:insertMany', (_, tours: AgentTourInput[]) =>
      agentTourService.insertAgentTours(tours),
    );
    ipcMain.handle('agentTour:update', (_, id: number, tour: AgentTourInput) =>
      agentTourService.updateAgentTour(id, tour),
    );
    ipcMain.handle('agentTour:delete', (_, id: number) =>
      agentTourService.deleteAgentTour(id),
    );
    ipcMain.handle('agentTour:suggest', (_, chartId: number) =>
      agentTourService.suggestAgentTours(chartId),
    );

    ipcMain.handle('cheque:get', (_, id: number) =>
      chequeService.getCheque(id),
    );
    ipcMain.handle(
      'cheque:list',
      (
        _,
        filters?: {
          chartId?: number;
          tourId?: number;
          status?: ChequeStatus;
        },
      ) => chequeService.listCheques(filters),
    );
    ipcMain.handle('cheque:listDue', (_, asOf?: string) =>
      chequeService.listDueCheques(asOf),
    );
    ipcMain.handle('cheque:showDueNotification', (_, count: number) => {
      if (!count || count < 1) return;
      try {
        const note = new ElectronNotification({
          title: 'Cheques due',
          body: `${count} cheque(s) due or overdue`,
          silent: false,
        });
        note.on('click', () => {
          if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
            mainWindow.webContents.send('cheque-open-due-register');
          }
        });
        note.show();
      } catch (err) {
        log.warn('cheque due notification failed', err);
      }
    });
    ipcMain.handle('cheque:record', (_, input: RecordChequeInput) =>
      chequeService.recordReceivedCheque(input),
    );
    ipcMain.handle('cheque:update', (_, input: UpdateChequeInput) =>
      chequeService.updateCheque(input),
    );
    ipcMain.handle('cheque:reopen', (_, chequeId: number) =>
      chequeService.reopenCheque(chequeId),
    );
    ipcMain.handle('cheque:clear', (_, input: ClearChequeInput) =>
      chequeService.clearCheque(input),
    );
    ipcMain.handle(
      'cheque:bounce',
      (_, chequeId: number, bouncedOn: string, notes?: string | null) =>
        chequeService.markBounced(chequeId, bouncedOn, notes),
    );

    ipcMain.handle(
      'report:getLedgerRange',
      async (
        _,
        params: { accountId: number; startDate: string; endDate: string },
      ) => {
        // opening balance should be "as of before startDate"
        // closing balance should include endDate (use endDate + 1 day with the existing "< date" query)
        const closingExclusiveDate = format(
          addDays(parse(params.endDate, 'yyyy-MM-dd', new Date()), 1),
          'yyyy-MM-dd',
        );
        const [open, entries, close] = await Promise.all([
          ledgerService.getBalanceAtDate(params.accountId, params.startDate),
          ledgerService.getLedgerRange(
            params.accountId,
            params.startDate,
            params.endDate,
          ),
          ledgerService.getBalanceAtDate(
            params.accountId,
            closingExclusiveDate,
          ),
        ]);
        const enrichedEntries = await enrichLedgerRowsWithJournalSummaries(
          entries,
          journalService,
        );
        return {
          openingBalance: open,
          entries: enrichedEntries,
          closingBalance: close,
        };
      },
    );

    ipcMain.handle(
      'report:getInventoryHealth',
      async (
        _,
        filters: { startDate: string; endDate: string; itemTypeIds?: number[] },
      ) => inventoryService.getInventoryHealth(filters),
    );

    ipcMain.handle(
      'report:getStockAsOf',
      async (_, filters: { asOfDate: string; itemTypeIds?: number[] }) =>
        inventoryService.getStockAsOf(filters),
    );

    ipcMain.handle(
      'report:getSalesPerformance',
      async (_, filters: { startDate: string; endDate: string }) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.salesPerformanceReport);
        return invoiceService.getSalesPerformance(filters);
      },
    );

    ipcMain.handle(
      'report:getPurchasesByVendor',
      async (_, filters: PurchasesByVendorFilters) =>
        invoiceService.getPurchasesByVendor(filters),
    );

    ipcMain.handle(
      'report:getSalesByCustomer',
      async (_, filters: SalesByCustomerFilters) =>
        invoiceService.getSalesByCustomer(filters),
    );

    ipcMain.handle(
      'vendorStock:getOnHand',
      async (_, vendorAccountId?: number) =>
        vendorStockService.getOnHand(vendorAccountId),
    );

    ipcMain.handle('vendorStock:getTrackedVendors', () =>
      vendorStockService.getTrackedVendorAccounts(),
    );

    ipcMain.handle(
      'vendorStock:setOpeningStock',
      async (
        _,
        vendorAccountId: number,
        items: Array<{ name: string; quantity: number }>,
        asOfDate: string,
        resetOthersToZero?: boolean,
      ) => {
        requireAdvancedCapability(
          ADVANCED_CAPABILITIES.vendorStockSetOpeningStock,
        );
        return vendorStockService.setOpeningStock(
          vendorAccountId,
          items,
          asOfDate,
          resetOthersToZero,
        );
      },
    );

    ipcMain.handle(
      'vendorStock:importOpeningStock',
      async (
        _,
        rows: VendorStockOpeningRow[],
        asOfDate: string,
        resetOthersToZero?: boolean,
      ) => {
        requireAdvancedCapability(
          ADVANCED_CAPABILITIES.vendorStockSetOpeningStock,
        );
        return vendorStockService.importOpeningStock(
          rows,
          asOfDate,
          resetOthersToZero,
        );
      },
    );

    ipcMain.handle('vendorStock:getNextIssueNumber', () =>
      vendorStockService.getNextIssueNumber(),
    );

    ipcMain.handle(
      'vendorStock:createIssue',
      async (_, payload: CreateVendorIssuePayload) =>
        vendorStockService.createIssue(payload),
    );

    ipcMain.handle(
      'vendorStock:updateIssue',
      async (_, issueId: number, payload: UpdateVendorIssuePayload) =>
        vendorStockService.updateIssue(issueId, payload),
    );

    ipcMain.handle('vendorStock:deleteIssue', async (_, issueId: number) => {
      requireAdvancedCapability(ADVANCED_CAPABILITIES.vendorStockDelete);
      return vendorStockService.deleteIssue(issueId);
    });

    ipcMain.handle('vendorStock:getIssues', () =>
      vendorStockService.getIssues(),
    );

    ipcMain.handle('vendorStock:getIssue', async (_, issueId: number) =>
      vendorStockService.getIssue(issueId),
    );

    ipcMain.handle(
      'vendorStock:getActivity',
      async (_, filters: VendorStockActivityFilters) =>
        vendorStockService.getActivity(filters),
    );

    ipcMain.handle('commission:getConfig', async (_, chartId: number) => {
      requireAdvancedCapability(ADVANCED_CAPABILITIES.commissionModule);
      return commissionService.getCommissionConfig(chartId);
    });

    ipcMain.handle(
      'commission:saveConfig',
      async (_, config: AgentCommissionConfig) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.commissionModule);
        return commissionService.saveCommissionConfig(config);
      },
    );

    ipcMain.handle(
      'commission:getReport',
      async (_, chartId: number, startDate: string, endDate: string) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.commissionModule);
        return commissionService.getCommissionReport(
          chartId,
          startDate,
          endDate,
        );
      },
    );

    ipcMain.handle(
      'commission:postSettlement',
      async (_, payload: PostCommissionSettlementPayload) => {
        requireAdvancedCapability(ADVANCED_CAPABILITIES.commissionModule);
        return commissionService.postCommissionSettlement(payload);
      },
    );

    ipcMain.handle(
      'commission:unpostSettlement',
      async (_, settlementId: number) => {
        // two gates: the whole module, and the extra one for the destructive
        // unpost. Turning the module on does not turn unposting on.
        requireAdvancedCapability(ADVANCED_CAPABILITIES.commissionModule);
        requireAdvancedCapability(
          ADVANCED_CAPABILITIES.commissionUnpostSettlement,
        );
        return commissionService.unpostCommissionSettlement(settlementId);
      },
    );

    ipcMain.handle(
      'commission:getTourCollectionBase',
      async (_, chartId: number, startDate: string, endDate: string) =>
        commissionService.getTourCollectionBase(chartId, startDate, endDate),
    );

    ipcMain.handle(
      'commission:postTourCollectionSettlement',
      async (
        _,
        params: {
          chartId: number;
          startDate: string;
          endDate: string;
          postingDate: string;
          payableAccountId: number;
          expenseAccountId: number;
          adjustments?: { id: string; description: string; amount: number }[];
          ratePercent?: number;
        },
      ) => commissionService.postTourCollectionCommissionSettlement(params),
    );

    ipcMain.handle(
      'commission:unpostTourCollectionSettlement',
      async (_, settlementId: number) =>
        commissionService.unpostTourCollectionCommissionSettlement(
          settlementId,
        ),
    );

    ipcMain.handle(
      'commission:getTourCollectionReport',
      async (_, chartId: number, startDate: string, endDate: string) =>
        commissionService.getTourCollectionCommissionReport(
          chartId,
          startDate,
          endDate,
        ),
    );

    ipcMain.handle(
      'cheque:unresolved',
      async (_, filters?: { chartId?: number; tourId?: number }) =>
        chequeService.getUnresolvedCheques(filters),
    );
    ipcMain.handle(
      'cheque:pendingHeldByAccountIds',
      (_, accountIds: number[]) =>
        chequeService.getPendingChequeHeldByAccountIds(accountIds),
    );
    ipcMain.handle(
      'cheque:listPendingForAccountIds',
      (_, accountIds: number[]) =>
        chequeService.listPendingChequesForAccountIds(accountIds),
    );

    ipcMain.handle('dev:setCpuThrottle', async (_, rate: number) => {
      if (!mainWindow) return false;
      const targetRate = Math.max(1, Number(rate) || 1);
      try {
        if (!mainWindow.webContents.debugger.isAttached()) {
          mainWindow.webContents.debugger.attach('1.3');
        }
        await mainWindow.webContents.debugger.sendCommand(
          'Emulation.setCPUThrottlingRate',
          { rate: targetRate },
        );
        log.info(`[Dev] CPU throttling rate set to ${targetRate}x`);
        return true;
      } catch (error) {
        log.warn('Failed to set CPU throttling rate:', error);
        return false;
      }
    });

    createWindow();
    app.on('activate', () => {
      // On macOS it's common to re-create a window in the app when the
      // dock icon is clicked and there are no other windows open.
      if (mainWindow === null) createWindow();
    });
  })
  .catch(reportFatalStartupError);
