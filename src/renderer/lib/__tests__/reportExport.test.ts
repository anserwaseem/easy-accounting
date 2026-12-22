import { exportReportToExcel } from '../reportExport';

interface RecordedCell {
  value: unknown;
  font?: { color?: { argb?: string } };
  alignment?: { horizontal?: string; readingOrder?: string };
}

const cells = new Map<string, RecordedCell>();

const cellKey = (row: number, col: number): string => `${row}:${col}`;

jest.mock('exceljs', () => {
  const getCell = (row: number, col: number): RecordedCell => {
    const key = cellKey(row, col);
    const existing = cells.get(key);
    if (existing) return existing;
    const created: RecordedCell = { value: undefined };
    cells.set(key, created);
    return created;
  };

  class Workbook {
    addWorksheet() {
      return {
        addRows: (rows: unknown[][]) => {
          rows.forEach((row, rowIndex) => {
            row.forEach((value, colIndex) => {
              getCell(rowIndex + 1, colIndex + 1).value = value;
            });
          });
        },
        getRow: (row: number) => ({
          getCell: (col: number) => getCell(row, col),
        }),
        columns: [],
      };
    }

    xlsx = {
      writeBuffer: async () => new ArrayBuffer(0),
    };
  }

  return { __esModule: true, Workbook, default: { Workbook } };
});

const exportCityColumn = async (urdu: boolean): Promise<void> => {
  cells.clear();
  URL.createObjectURL = () => 'blob:report-export';
  URL.revokeObjectURL = () => undefined;
  HTMLAnchorElement.prototype.click = () => undefined;
  await exportReportToExcel({
    title: 'Bills Aging',
    sheetName: 'Bills Aging',
    suggestedFileName: 'aging.xlsx',
    columns: [
      {
        key: 'city',
        header: urdu ? 'شہر' : 'City',
        format: 'string',
        ...(urdu
          ? { readingOrder: 'rtl' as const, horizontal: 'right' as const }
          : {}),
      },
    ],
    rows: [{ city: urdu ? 'باجوڑ' : 'Bajaur' }, { city: '//' }],
  });
};

describe('reportExport repeated city marker', () => {
  it('right-aligns the whole Urdu city column and keeps // gray', async () => {
    await exportCityColumn(true);
    const city = cells.get(cellKey(3, 1));
    expect(city?.value).toBe('باجوڑ');
    expect(city?.alignment?.horizontal).toBe('right');
    expect(city?.alignment?.readingOrder).toBe('rtl');
    const marker = cells.get(cellKey(4, 1));
    expect(marker?.value).toBe('//');
    expect(marker?.alignment?.horizontal).toBe('right');
    expect(marker?.alignment?.readingOrder).toBe('rtl');
    expect(marker?.font?.color?.argb).toBe('FFBDBDBD');
  });

  it('leaves // on the default side when the column is not rtl', async () => {
    await exportCityColumn(false);
    const cell = cells.get(cellKey(4, 1));
    expect(cell?.value).toBe('//');
    expect(cell?.alignment?.horizontal).toBeUndefined();
    expect(cell?.font?.color?.argb).toBe('FFBDBDBD');
  });
});
