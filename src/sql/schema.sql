BEGIN TRANSACTION;

-- TABLES --

DROP TABLE IF EXISTS "users";
CREATE TABLE IF NOT EXISTS "users" (
	"id" INTEGER PRIMARY KEY AUTOINCREMENT, -- https://github.com/WiseLibs/better-sqlite3/blob/master/docs/tips.md#creating-good-tables
	"username" TEXT UNIQUE,
	"password_hash"	BLOB,
	"status" INTEGER DEFAULT 0,
  "createdAt"	DATETIME,
  "updatedAt"	DATETIME
);


DROP TABLE IF EXISTS "chart";
CREATE TABLE IF NOT EXISTS "chart" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "date" DATETIME,
  "name" STRING NOT NULL,
  "userId" INTEGER,
  "code" INTEGER,
  "type" STRING NOT NULL CHECK ("type" IN ('Asset', 'Liability', 'Equity')), -- 'Revenue', 'Expense' -- "001 migration"
  -- "parentId" INTEGER REFERENCES "chart"("id"), -- only used for custom heads e.g. "Agent abc", would be NULL for normal heads e.g. "Current Asset" -- "006 migration"
  -- "nameUrdu" TEXT, -- "027 migration"
  "createdAt"	DATETIME,
  "updatedAt"	DATETIME,

  FOREIGN KEY("userId") REFERENCES "users"("id") ON DELETE NO ACTION
);

DROP TABLE IF EXISTS "account";
CREATE TABLE IF NOT EXISTS "account" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "chartId" INTEGER NOT NULL,
  "date" DATETIME,
  "name" STRING NOT NULL,
  "code" INTEGER, -- VARCHAR(40) -- "008 migration"
  -- "address" TEXT, -- "007 migration"
  -- "phone1" VARCHAR(20), -- "007 migration"
  -- "phone2" VARCHAR(20), -- "007 migration"
  -- "goodsName" TEXT, -- "007 migration"
  -- "nameUrdu" TEXT, -- "026 migration"
  -- "addressUrdu" TEXT, -- "026 migration"
  -- "goodsNameUrdu" TEXT, -- "026 migration"
  -- "isActive" BOOLEAN NOT NULL DEFAULT 1, -- "012 migration"
  -- "discountProfileId" INTEGER REFERENCES "discount_profiles"("id"), -- "015 migration"
  -- "tracksVendorStock" BOOLEAN NOT NULL DEFAULT 0, -- "025 migration"
  -- "city" TEXT, -- "049 migration"
  -- "cityUrdu" TEXT, -- "049 migration"
  -- "collectionRole" TEXT CHECK ("collectionRole" IN ('receipt', 'exclude')), -- NULL = default receipt rule -- "050_agent_tours migration"
  "createdAt"	DATETIME,
  "updatedAt"	DATETIME,

  FOREIGN KEY("chartId") REFERENCES "chart"("id"),
  UNIQUE("chartId", "name", "code") -- meaning: same account name and code can't be used in the same chart - "011 migration"
);

-- agent tours (custom head trips) are created by "050_agent_tours migration" (src/core/db/migrations), not here:
-- CREATE TABLE IF NOT EXISTS "agent_tours" (
--   "id" INTEGER PRIMARY KEY AUTOINCREMENT,
--   "chartId" INTEGER NOT NULL REFERENCES "chart"("id"),
--   "name" TEXT NOT NULL,
--   "startDate" TEXT NOT NULL, -- yyyy-MM-dd
--   "endDate" TEXT, -- yyyy-MM-dd, NULL = tour still running
--   "notes" TEXT,
--   "createdAt" DATETIME,
--   "updatedAt" DATETIME,
--   "uuid" TEXT,
--   CHECK ("endDate" IS NULL OR "endDate" >= "startDate")
-- );

DROP TABLE IF EXISTS "journal";
CREATE TABLE IF NOT EXISTS "journal" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "date" DATETIME NOT NULL,
  "narration" STRING NOT NULL,
  "isPosted" BOOLEAN NOT NULL DEFAULT 0,
  -- "billNumber" INTEGER, -- "013 migration"
  -- "discountPercentage" DECIMAL(5, 2), -- "013 migration"
  -- "invoiceId" INTEGER REFERENCES "invoices"("id"), -- "016 migration" nullable for manual journals
  -- "reversesJournalUuid" TEXT, -- uuid of the journal this row reverses. null on a normal journal. "051_journal_reversal_link migration"
  "createdAt"	DATETIME,
  "updatedAt"	DATETIME
);

DROP TABLE IF EXISTS "journal_entry";
CREATE TABLE IF NOT EXISTS "journal_entry" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "journalId" INTEGER NOT NULL,
  "debitAmount" DECIMAL DEFAULT 0,
  "creditAmount" DECIMAL DEFAULT 0,
  "accountId" INTEGER NOT NULL,
  "createdAt"	DATETIME,
  "updatedAt"	DATETIME,

  FOREIGN KEY("journalId") REFERENCES "journal"("id"),
  FOREIGN KEY("accountId") REFERENCES "account"("id")
);

DROP TABLE IF EXISTS "ledger";
CREATE TABLE IF NOT EXISTS "ledger" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "date" DATETIME NOT NULL,
  "particulars" STRING NOT NULL,
  "accountId" INTEGER,
  "debit" DECIMAL DEFAULT 0,
  "credit" DECIMAL DEFAULT 0,
  "balance" DECIMAL NOT NULL DEFAULT 0,
  "balanceType" STRING NOT NULL,
  "linkedAccountId" INTEGER,
  "createdAt"	DATETIME,
  "updatedAt"	DATETIME,

  FOREIGN KEY("accountId") REFERENCES "account"("id"),
  CHECK ("balanceType" IN ('Cr', 'Dr'))
);

CREATE TABLE IF NOT EXISTS "inventory" ( -- "002 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    -- "descriptionUrdu" TEXT, -- "026 migration"
    "price" DECIMAL(10, 2) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    -- "itemTypeId" INTEGER REFERENCES "item_types"("id"), -- "015 migration"
    -- "listPosition" INTEGER, -- "019 migration"
    -- "parentId" INTEGER REFERENCES "inventory"("id"), -- variant grouping: head item of the family -- "020 migration"
    -- "attributes" TEXT, -- JSON object keyed by attribute_definitions.key -- "020 migration"
    -- "excludeFromCatalog" BOOLEAN NOT NULL DEFAULT 0, -- "022 migration"
    -- "title" TEXT, -- "023 migration"
    -- "isActive" BOOLEAN NOT NULL DEFAULT 1, -- "028 migration"
    "createdAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "item_types" ( -- "015 migration"
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "name" TEXT NOT NULL UNIQUE,
  "isActive" BOOLEAN NOT NULL DEFAULT 1,
  "isPrimary" BOOLEAN NOT NULL DEFAULT 0,
  "createdAt" DATETIME,
  "updatedAt" DATETIME
);

CREATE TABLE IF NOT EXISTS "discount_profiles" ( -- "015 migration"
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "name" TEXT NOT NULL UNIQUE,
  "isActive" BOOLEAN NOT NULL DEFAULT 1,
  "createdAt" DATETIME,
  "updatedAt" DATETIME
);

CREATE TABLE IF NOT EXISTS "profile_type_discounts" ( -- "015 migration"
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "profileId" INTEGER NOT NULL,
  "itemTypeId" INTEGER NOT NULL,
  "discountPercent" DECIMAL(5, 2) NOT NULL DEFAULT 0 CHECK ("discountPercent" >= 0 AND "discountPercent" <= 100),
  "createdAt" DATETIME,
  "updatedAt" DATETIME,
  UNIQUE("profileId", "itemTypeId"),
  FOREIGN KEY ("profileId") REFERENCES "discount_profiles"("id") ON DELETE CASCADE,
  FOREIGN KEY ("itemTypeId") REFERENCES "item_types"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "attribute_definitions" ( -- "020 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "key" TEXT NOT NULL UNIQUE,
    "label" TEXT NOT NULL,
    "unit" TEXT,
    "valueType" TEXT NOT NULL DEFAULT 'text',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT 1,
    "isPublic" BOOLEAN NOT NULL DEFAULT 0, -- "021 migration"
    "createdAt" DATETIME,
    "updatedAt" DATETIME
);

CREATE TABLE IF NOT EXISTS "price_lists" ( -- "020 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL UNIQUE,
    "isActive" BOOLEAN NOT NULL DEFAULT 1,
    "createdAt" DATETIME,
    "updatedAt" DATETIME
);

CREATE TABLE IF NOT EXISTS "inventory_prices" ( -- "020 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "inventoryId" INTEGER NOT NULL,
    "priceListId" INTEGER NOT NULL,
    "price" REAL NOT NULL DEFAULT 0,
    "createdAt" DATETIME,
    "updatedAt" DATETIME,
    UNIQUE("inventoryId", "priceListId"),
    FOREIGN KEY ("inventoryId") REFERENCES "inventory"("id") ON DELETE CASCADE,
    FOREIGN KEY ("priceListId") REFERENCES "price_lists"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "invoices" ( -- "002 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "invoiceNumber" INTEGER NOT NULL,
    "accountId" INTEGER NOT NULL,
    "invoiceType" TEXT NOT NULL CHECK ("invoiceType" IN ('Purchase', 'Sale')),
    "date" DATETIME NOT NULL,
    "totalAmount" DECIMAL(10, 2) NOT NULL,
    "createdAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    -- "extraDiscount" DECIMAL(10, 4) NOT NULL DEFAULT 0, -- "005 migration"
    -- "biltyNumber" INTEGER, -- "009 migration"
    -- "cartons" INTEGER, -- "009 migration"
    -- "extraDiscountAccountId" INTEGER REFERENCES "account"("id"), -- "016 migration"
    -- "isReturned" BOOLEAN NOT NULL DEFAULT 0, -- "017 migration"
    -- "returnedAt" DATETIME, -- "017 migration"
    -- "returnReason" TEXT, -- "017 migration"
    -- "isQuotation" BOOLEAN NOT NULL DEFAULT 0, -- "018 migration"
    -- "shippingCharges" DECIMAL(10, 2) NOT NULL DEFAULT 0, -- "045 migration"
    -- "shippingAccountId" INTEGER REFERENCES "account"("id"), -- "045 migration"
    -- "isSaleReturn" BOOLEAN NOT NULL DEFAULT 0, -- "052 migration"
    -- "sourceInvoiceId" INTEGER REFERENCES "invoices"("id"), -- "052 migration"
    -- "paymentPromiseCount" INTEGER, -- "067 migration"
    -- "paymentPromiseUnit" TEXT, -- "067 migration"

    UNIQUE("invoiceNumber", "invoiceType"),
    FOREIGN KEY ("accountId") REFERENCES "account"("id")
);

CREATE TABLE IF NOT EXISTS "invoice_items" ( -- "002 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "invoiceId" INTEGER NOT NULL,
    "inventoryId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    -- "discount" DECIMAL(10, 2) NOT NULL DEFAULT 0, -- "004 migration"
    -- "accountId" INTEGER DEFAULT NULL, -- "010 migration"
    -- "netPrice" DECIMAL(10, 2), -- "045 migration"
    -- "sourceInvoiceItemId" INTEGER, -- "052 migration"
    "price" DECIMAL(10, 2) NOT NULL,
    "createdAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY ("inventoryId") REFERENCES "inventory"("id"),
    FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id")
    --, FOREIGN KEY ("accountId") REFERENCES "account"("id") -- "010 migration"
);

CREATE TABLE IF NOT EXISTS "inventory_opening_stock" ( -- "014 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "inventoryId" INTEGER NOT NULL UNIQUE,
    "quantity" INTEGER NOT NULL,
    "asOfDate" DATETIME,
    "old_quantity" INTEGER,
    "createdAt" DATETIME,
    "updatedAt" DATETIME,
    FOREIGN KEY ("inventoryId") REFERENCES "inventory"("id")
);

CREATE TABLE IF NOT EXISTS "stock_adjustments" ( -- "014 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "inventoryId" INTEGER NOT NULL,
    "quantityDelta" INTEGER NOT NULL,
    "reason" TEXT,
    "date" DATETIME NOT NULL,
    "createdAt" DATETIME,
    "updatedAt" DATETIME,
    FOREIGN KEY ("inventoryId") REFERENCES "inventory"("id")
);

CREATE TABLE IF NOT EXISTS "vendor_stock" ( -- "025 migration"; inventoryId = family head
    "vendorAccountId" INTEGER NOT NULL,
    "inventoryId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME,
    "updatedAt" DATETIME,
    PRIMARY KEY ("vendorAccountId", "inventoryId"),
    FOREIGN KEY ("vendorAccountId") REFERENCES "account"("id"),
    FOREIGN KEY ("inventoryId") REFERENCES "inventory"("id")
);

CREATE TABLE IF NOT EXISTS "vendor_issues" ( -- "025 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "issueNumber" INTEGER NOT NULL UNIQUE,
    "vendorAccountId" INTEGER NOT NULL,
    "date" DATETIME NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME,
    "updatedAt" DATETIME,
    FOREIGN KEY ("vendorAccountId") REFERENCES "account"("id")
);

CREATE TABLE IF NOT EXISTS "vendor_issue_items" ( -- "025 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "issueId" INTEGER NOT NULL,
    "inventoryId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" DATETIME,
    "updatedAt" DATETIME,
    FOREIGN KEY ("issueId") REFERENCES "vendor_issues"("id"),
    FOREIGN KEY ("inventoryId") REFERENCES "inventory"("id")
);

CREATE TABLE IF NOT EXISTS "vendor_stock_movements" ( -- "025 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "vendorAccountId" INTEGER NOT NULL,
    "inventoryId" INTEGER NOT NULL,
    "quantityDelta" INTEGER NOT NULL,
    "movementType" TEXT NOT NULL CHECK (
      "movementType" IN (
        'opening',
        'issue',
        'purchase',
        'purchase_return',
        'adjustment'
      )
    ),
    "referenceType" TEXT, -- dropped by "060 migration"
    "referenceId" INTEGER, -- dropped by "060 migration"
    -- "invoiceId" INTEGER REFERENCES "invoices"("id"), -- "060 migration"
    -- "vendorIssueId" INTEGER REFERENCES "vendor_issues"("id"), -- "060 migration"
    -- unique (invoiceId, inventoryId, vendorAccountId, movementType) for purchase* — "062 migration"
    "date" DATETIME NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME,
    "updatedAt" DATETIME,
    FOREIGN KEY ("vendorAccountId") REFERENCES "account"("id"),
    FOREIGN KEY ("inventoryId") REFERENCES "inventory"("id")
);

CREATE TABLE IF NOT EXISTS "agent_commissions" ( -- "047 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "chartId" INTEGER NOT NULL UNIQUE,
    "payableAccountId" INTEGER,
    "expenseAccountId" INTEGER,
    "ratesJson" TEXT NOT NULL DEFAULT '[]',
    "overridesJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME,
    "updatedAt" DATETIME,
    "uuid" TEXT,
    FOREIGN KEY ("chartId") REFERENCES "chart"("id") ON DELETE CASCADE,
    FOREIGN KEY ("payableAccountId") REFERENCES "account"("id") ON DELETE SET NULL,
    FOREIGN KEY ("expenseAccountId") REFERENCES "account"("id") ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS "agent_commission_settlements" ( -- "047 migration"
    "id" INTEGER PRIMARY KEY AUTOINCREMENT,
    "chartId" INTEGER NOT NULL,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "journalId" INTEGER,
    "grossCommission" DECIMAL(10, 2) NOT NULL DEFAULT 0,
    "adjustmentsJson" TEXT NOT NULL DEFAULT '[]',
    "netCommission" DECIMAL(10, 2) NOT NULL DEFAULT 0,
    "snapshotJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME,
    "updatedAt" DATETIME,
    "uuid" TEXT,
    FOREIGN KEY ("chartId") REFERENCES "chart"("id") ON DELETE CASCADE,
    FOREIGN KEY ("journalId") REFERENCES "journal"("id") ON DELETE SET NULL
);


-- TRIGGERS --
-- ledger
CREATE TRIGGER IF NOT EXISTS after_insert_ledger_add_timestamp
AFTER INSERT ON ledger
BEGIN
  UPDATE ledger SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_ledger_add_timestamp
AFTER UPDATE ON ledger
BEGIN
  UPDATE ledger SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- account
CREATE TRIGGER IF NOT EXISTS after_insert_account_add_timestamp
AFTER INSERT ON account
BEGIN
  UPDATE account SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_account_add_timestamp
AFTER UPDATE ON account
BEGIN
  UPDATE account SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- chart
CREATE TRIGGER IF NOT EXISTS after_insert_chart_add_timestamp
AFTER INSERT ON chart
BEGIN
  UPDATE chart SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_chart_add_timestamp
AFTER UPDATE ON chart
BEGIN
  UPDATE chart SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- users
CREATE TRIGGER IF NOT EXISTS after_insert_users_add_timestamp
AFTER INSERT ON users
BEGIN
  UPDATE users SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_users_add_timestamp
AFTER UPDATE ON users
BEGIN
  UPDATE users SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- journal
CREATE TRIGGER IF NOT EXISTS after_insert_journal_add_timestamp
AFTER INSERT ON journal
BEGIN
  UPDATE journal SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_journal_add_timestamp
AFTER UPDATE ON journal
BEGIN
  UPDATE journal SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- journal_entry
CREATE TRIGGER IF NOT EXISTS after_insert_journal_entry_add_timestamp
AFTER INSERT ON journal_entry
BEGIN
  UPDATE journal_entry SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_journal_entry_add_timestamp
AFTER UPDATE ON journal_entry
BEGIN
  UPDATE journal_entry SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- inventory -- "002 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_inventory_add_timestamp
AFTER INSERT ON inventory
BEGIN
  UPDATE inventory SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_inventory_add_timestamp
AFTER UPDATE ON inventory
BEGIN
  UPDATE inventory SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- inventory_opening_stock -- "014 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_inventory_opening_stock_add_timestamp
AFTER INSERT ON inventory_opening_stock
BEGIN
  UPDATE inventory_opening_stock SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_inventory_opening_stock_add_timestamp
AFTER UPDATE ON inventory_opening_stock
BEGIN
  UPDATE inventory_opening_stock SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- stock_adjustments -- "014 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_stock_adjustments_add_timestamp
AFTER INSERT ON stock_adjustments
BEGIN
  UPDATE stock_adjustments SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_stock_adjustments_add_timestamp
AFTER UPDATE ON stock_adjustments
BEGIN
  UPDATE stock_adjustments SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- vendor_stock -- "025 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_vendor_stock_add_timestamp
AFTER INSERT ON vendor_stock
BEGIN
  UPDATE vendor_stock SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE vendorAccountId = NEW.vendorAccountId
    AND inventoryId = NEW.inventoryId;
END;

CREATE TRIGGER IF NOT EXISTS after_update_vendor_stock_add_timestamp
AFTER UPDATE ON vendor_stock
BEGIN
  UPDATE vendor_stock SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE vendorAccountId = NEW.vendorAccountId
    AND inventoryId = NEW.inventoryId;
END;

-- vendor_issues -- "025 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_vendor_issues_add_timestamp
AFTER INSERT ON vendor_issues
BEGIN
  UPDATE vendor_issues SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_vendor_issues_add_timestamp
AFTER UPDATE ON vendor_issues
BEGIN
  UPDATE vendor_issues SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- vendor_issue_items -- "025 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_vendor_issue_items_add_timestamp
AFTER INSERT ON vendor_issue_items
BEGIN
  UPDATE vendor_issue_items SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_vendor_issue_items_add_timestamp
AFTER UPDATE ON vendor_issue_items
BEGIN
  UPDATE vendor_issue_items SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- vendor_stock_movements -- "025 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_vendor_stock_movements_add_timestamp
AFTER INSERT ON vendor_stock_movements
BEGIN
  UPDATE vendor_stock_movements SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_vendor_stock_movements_add_timestamp
AFTER UPDATE ON vendor_stock_movements
BEGIN
  UPDATE vendor_stock_movements SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- item_types -- "015 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_item_types_add_timestamp
AFTER INSERT ON item_types
BEGIN
  UPDATE item_types SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_item_types_add_timestamp
AFTER UPDATE ON item_types
BEGIN
  UPDATE item_types SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- discount_profiles -- "015 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_discount_profiles_add_timestamp
AFTER INSERT ON discount_profiles
BEGIN
  UPDATE discount_profiles SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_discount_profiles_add_timestamp
AFTER UPDATE ON discount_profiles
BEGIN
  UPDATE discount_profiles SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- profile_type_discounts -- "015 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_profile_type_discounts_add_timestamp
AFTER INSERT ON profile_type_discounts
BEGIN
  UPDATE profile_type_discounts SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_profile_type_discounts_add_timestamp
AFTER UPDATE ON profile_type_discounts
BEGIN
  UPDATE profile_type_discounts SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- invoices -- "002 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_invoices_add_timestamp
AFTER INSERT ON invoices
BEGIN
  UPDATE invoices SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_invoices_add_timestamp
AFTER UPDATE ON invoices
BEGIN
  UPDATE invoices SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- invoice_items -- "003 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_invoice_items_add_timestamp
AFTER INSERT ON invoice_items
BEGIN
  UPDATE invoice_items SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_invoice_items_add_timestamp
AFTER UPDATE ON invoice_items
BEGIN
  UPDATE invoice_items SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

COMMIT;

-- attribute_definitions -- "020 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_attribute_definitions_add_timestamp
AFTER INSERT ON attribute_definitions
BEGIN
  UPDATE attribute_definitions SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_attribute_definitions_add_timestamp
AFTER UPDATE ON attribute_definitions
BEGIN
  UPDATE attribute_definitions SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- price_lists -- "020 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_price_lists_add_timestamp
AFTER INSERT ON price_lists
BEGIN
  UPDATE price_lists SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_price_lists_add_timestamp
AFTER UPDATE ON price_lists
BEGIN
  UPDATE price_lists SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- inventory_prices -- "020 migration"
CREATE TRIGGER IF NOT EXISTS after_insert_inventory_prices_add_timestamp
AFTER INSERT ON inventory_prices
BEGIN
  UPDATE inventory_prices SET
    createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS after_update_inventory_prices_add_timestamp
AFTER UPDATE ON inventory_prices
BEGIN
  UPDATE inventory_prices SET
    updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
  WHERE id = NEW.id;
END;

-- indexes -- "020 migration"
-- idx_inventory_parentId is created by the migration, not here: "parentId" is a
-- migration-added column so it does not exist in this baseline schema.
CREATE INDEX IF NOT EXISTS idx_inventory_prices_inventoryId ON inventory_prices(inventoryId);
CREATE INDEX IF NOT EXISTS idx_inventory_prices_priceListId ON inventory_prices(priceListId);

-- cheque register (received cheques, allocations, bounce history) is created
-- by "058_cheques migration" (src/core/db/migrations), not here.
-- "064_cheque_discarded_status" widens cheques.status to include discarded.
-- "066_cheque_discarded_on" adds cheques.discardedOn:
-- CREATE TABLE IF NOT EXISTS "cheques" ( ... );
-- CREATE TABLE IF NOT EXISTS "cheque_allocations" ( ... );
-- CREATE TABLE IF NOT EXISTS "cheque_bounces" ( ... );
