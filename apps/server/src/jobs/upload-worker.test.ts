import { describe, expect, it, vi, beforeEach } from 'vitest';
import ExcelJS from 'exceljs';

import { getPgPool } from '../db/postgres';
import { clearScopeCache } from '../services/scope-service';

import { isFuturePeriod, processUpload } from './upload-worker';

import type { Job } from 'bullmq';


vi.mock('../db/postgres', () => {
  // Direct-persist payment INSERTs run on a transaction client (pool.connect()).
  const mockClient = {
    query: vi.fn(),
    release: vi.fn(),
  };
  const mockPool = {
    query: vi.fn(),
    connect: vi.fn(async () => mockClient),
    client: mockClient,
  };
  return {
    getPgPool: () => mockPool,
  };
});

vi.mock('../services/audit-service', () => ({ logAudit: vi.fn().mockResolvedValue(undefined) }));

vi.mock('../services/geo-service', () => ({
  invalidateChoroplethCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../services/region-service', () => ({
  invalidateRegionCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../services/fiscal-service', () => ({
  invalidateFiscalCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../services/defisitwatch-service', () => ({
  invalidateDefisitwatchCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../services/rankfin-service', () => ({
  invalidateRankfinCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../utils/metrics', () => ({
  workerJobsTotal: { inc: vi.fn() },
  workerJobDuration: { observe: vi.fn() },
  uploadsTotal: { inc: vi.fn() },
  uploadParseErrorsTotal: { inc: vi.fn() },
}));

async function createExcelBufferB64(rows: string[][]): Promise<string> {
  const headers = ['kode_bps', 'nama_wilayah', 'periode', 'nominal', 'sumber'];
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Data');
  ws.addRows([headers, ...rows]);
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return buf.toString('base64');
}

describe('upload-worker', () => {
  describe('isFuturePeriod', () => {
    const refDate = new Date(2026, 7, 11);

    it('returns false for past periods in a previous year', () => {
      expect(isFuturePeriod('2025-12', refDate)).toBe(false);
      expect(isFuturePeriod('2024-01', refDate)).toBe(false);
    });

    it('returns false for past periods in the same year', () => {
      expect(isFuturePeriod('2026-01', refDate)).toBe(false);
      expect(isFuturePeriod('2026-07', refDate)).toBe(false);
    });

    it('returns false for current period', () => {
      expect(isFuturePeriod('2026-08', refDate)).toBe(false);
    });

    it('returns true for future periods in the same year', () => {
      expect(isFuturePeriod('2026-09', refDate)).toBe(true);
      expect(isFuturePeriod('2026-12', refDate)).toBe(true);
    });

    it('returns true for future periods in a future year', () => {
      expect(isFuturePeriod('2027-01', refDate)).toBe(true);
      expect(isFuturePeriod('2030-05', refDate)).toBe(true);
    });

    it('handles year boundary transition from Dec 31 to Jan 1 correctly', () => {
      const dec31 = new Date(2026, 11, 31, 23, 59, 59);
      expect(isFuturePeriod('2027-01', dec31)).toBe(true);
      expect(isFuturePeriod('2026-12', dec31)).toBe(false);

      const jan1 = new Date(2027, 0, 1, 0, 0, 0);
      expect(isFuturePeriod('2026-12', jan1)).toBe(false);
      expect(isFuturePeriod('2027-01', jan1)).toBe(false);
      expect(isFuturePeriod('2027-02', jan1)).toBe(true);
    });

    it('returns false for invalid period strings', () => {
      expect(isFuturePeriod('invalid')).toBe(false);
      expect(isFuturePeriod('2026-13')).toBe(false);
      expect(isFuturePeriod('2026-00')).toBe(false);
      expect(isFuturePeriod('')).toBe(false);
      expect(isFuturePeriod('2026-8')).toBe(false);
      expect(isFuturePeriod('2026-08-01')).toBe(false);
    });
  });

  describe('processUpload warning tagging', () => {
    type MockClient = { query: ReturnType<typeof vi.fn>; release: ReturnType<typeof vi.fn> };
    type MockPool = { query: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; client: MockClient };
    let mockPgPool: MockPool;

    beforeEach(() => {
      vi.clearAllMocks();
      mockPgPool = getPgPool() as unknown as MockPool;
      mockPgPool.client.query.mockReset();
      mockPgPool.client.query.mockResolvedValue({ rows: [], rowCount: 1 });
      clearScopeCache();
    });

    it('tags future period payment rows with meta: { forecast: false } and valid past/current with meta: {} during bulk UPSERT', async () => {
      const bufferB64 = await createExcelBufferB64([
        ['3171', 'Jakarta Selatan', '2099-01', '1000000', 'PAD'],
        ['3172', 'Jakarta Timur', '2020-05', '500000', 'DAU'],
      ]);

      const mockJob = {
        data: {
          uploadId: 'upload-uuid-123',
          buffer: bufferB64,
        },
      } as unknown as Job;

      mockPgPool.query.mockImplementation((sql: string, params?: unknown[]) => {
        if (sql.includes('SELECT id::text FROM regions')) {
          const code = params?.[0];
          return Promise.resolve({
            rows: [{ id: `region-uuid-${code}` }],
          });
        }
        if (sql.includes('UPDATE uploads')) {
          return Promise.resolve({ rowCount: 1 });
        }
        if (sql.includes('refresh_mv_payments_with_cut')) {
          return Promise.resolve({ rows: [] });
        }
        return Promise.resolve({ rows: [] });
      });

      await processUpload(mockJob);

      // Verify INSERT INTO payments queries (all on the transaction client, none on the pool)
      expect(mockPgPool.query.mock.calls.some((call) => String(call[0]).includes('INSERT INTO payments'))).toBe(false);
      const insertCalls = mockPgPool.client.query.mock.calls.filter((call) =>
        String(call[0]).includes('INSERT INTO payments')
      );
      expect(insertCalls).toHaveLength(2);
      const clientStatements = mockPgPool.client.query.mock.calls.map((call) => String(call[0]));
      expect(clientStatements[0]).toBe('BEGIN');
      expect(clientStatements.at(-1)).toBe('COMMIT');
      expect(mockPgPool.client.release).toHaveBeenCalledOnce();

      // First row (future period 2099-01)
      const firstCallParams = insertCalls[0]?.[1] as unknown[];
      expect(firstCallParams[0]).toBe('region-uuid-3171');
      expect(firstCallParams[1]).toBe('2099-01');
      expect(firstCallParams[2]).toBe(1000000);
      expect(firstCallParams[3]).toBe('PAD');
      expect(JSON.parse(String(firstCallParams[4]))).toEqual({ forecast: false });

      // Second row (past period 2020-05)
      const secondCallParams = insertCalls[1]?.[1] as unknown[];
      expect(secondCallParams[0]).toBe('region-uuid-3172');
      expect(secondCallParams[1]).toBe('2020-05');
      expect(secondCallParams[2]).toBe(500000);
      expect(secondCallParams[3]).toBe('DAU');
      expect(JSON.parse(String(secondCallParams[4]))).toEqual({});

      // Verify SQL contains meta column and EXCLUDED.meta
      const insertSql = insertCalls[0][0];
      expect(insertSql).toContain('meta');
      expect(insertSql).toContain('$5::jsonb');
      expect(insertSql).toContain('meta = EXCLUDED.meta');
    });
  });
  describe('processUpload direct persist (region scope, period locks, transaction)', () => {
    type MockClient = { query: ReturnType<typeof vi.fn>; release: ReturnType<typeof vi.fn> };
    type MockPool = { query: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; client: MockClient };
    let mockPgPool: MockPool;

    const job = (buffer: string) => ({ id: 'job-1', data: { uploadId: 'upload-1', buffer } }) as unknown as Job;

    /** Pool answers; `uploader` has DB scope {region-uuid-35} expanding to {35, 3578}. */
    function poolAnswers(options: { uploader?: string | null; lockedPeriods?: string[] } = {}) {
      mockPgPool.query.mockImplementation((sql: string, params?: unknown[]) => {
        if (sql.includes('SELECT id::text FROM regions')) {
          return Promise.resolve({ rows: [{ id: `region-uuid-${String(params?.[0])}` }] });
        }
        if (sql.includes('SELECT created_by FROM uploads')) {
          return Promise.resolve({ rows: [{ created_by: options.uploader ?? null }] });
        }
        if (sql.includes('FROM user_region_scopes WHERE user_sub')) {
          return Promise.resolve({ rows: params?.[0] === 'op-jatim' ? [{ region_id: 'region-uuid-35' }] : [] });
        }
        if (sql.includes('WITH RECURSIVE scope_tree')) {
          return Promise.resolve({ rows: [{ id: 'region-uuid-35' }, { id: 'region-uuid-3578' }] });
        }
        if (sql.includes('FROM fiscal_period_locks')) {
          return Promise.resolve({ rows: (options.lockedPeriods ?? []).map((period) => ({ period })) });
        }
        return Promise.resolve({ rows: [], rowCount: 1 });
      });
    }

    function finalUploadUpdate(): { status: string; errors: Array<Record<string, unknown>> } {
      const call = [...mockPgPool.query.mock.calls]
        .reverse()
        .find((c) => String(c[0]).includes('UPDATE uploads') && String(c[0]).includes('errors')) as [string, unknown[]];
      const sql = call[0];
      const params = call[1];
      const status = sql.includes("status = 'failed'") ? 'failed' : String(params[1]);
      const errorsParam = sql.includes("status = 'failed'") && !sql.includes('summary') ? params[1] : params[sql.includes("status = 'failed'") ? 2 : 3];
      return { status, errors: JSON.parse(String(errorsParam)) as Array<Record<string, unknown>> };
    }

    function paymentInserts(): unknown[][] {
      return [...mockPgPool.query.mock.calls, ...mockPgPool.client.query.mock.calls].filter((c) =>
        String(c[0]).includes('INSERT INTO payments')
      );
    }

    beforeEach(() => {
      vi.clearAllMocks();
      mockPgPool = getPgPool() as unknown as MockPool;
      mockPgPool.client.query.mockReset();
      mockPgPool.client.query.mockResolvedValue({ rows: [], rowCount: 1 });
      clearScopeCache();
    });

    it('an out-of-scope row fails the whole upload with REGION_OUT_OF_SCOPE in uploads.errors, no payments, no retry', async () => {
      poolAnswers({ uploader: 'op-jatim' });
      const buffer = await createExcelBufferB64([
        ['3578', 'Kota Surabaya', '2020-05', '1000', 'PAD'],
        ['3273', 'Kota Bandung', '2020-05', '2000', 'PAD'],
      ]);

      await expect(processUpload(job(buffer))).resolves.toBeUndefined();

      expect(paymentInserts()).toHaveLength(0);
      expect(mockPgPool.connect).not.toHaveBeenCalled();
      const update = finalUploadUpdate();
      expect(update.status).toBe('failed');
      expect(update.errors).toEqual([
        { row: 3, column: 'kode_bps', code: 'REGION_OUT_OF_SCOPE', message: 'Wilayah di luar cakupan akses pengunggah' },
      ]);
      // Findings go to uploads.errors, never to upload_validation_findings (no staged rows on this path).
      expect(mockPgPool.query.mock.calls.some((c) => String(c[0]).includes('upload_validation_findings'))).toBe(false);
    });

    it('a locked period fails the whole upload with the Indonesian locked_period finding, no partial rows, no retry', async () => {
      poolAnswers({ lockedPeriods: ['2020-06'] });
      const buffer = await createExcelBufferB64([
        ['3578', 'Kota Surabaya', '2020-05', '1000', 'PAD'],
        ['3578', 'Kota Surabaya', '2020-06', '2000', 'PAD'],
      ]);

      await expect(processUpload(job(buffer))).resolves.toBeUndefined();

      expect(paymentInserts()).toHaveLength(0);
      const update = finalUploadUpdate();
      expect(update.status).toBe('failed');
      expect(update.errors).toEqual([
        { row: 3, column: 'periode', code: 'locked_period', message: 'Periode 2020-06 telah dikunci oleh admin' },
      ]);
    });

    it('a lock trigger (23514) firing inside the transaction rolls back every insert and fails the upload without rethrowing', async () => {
      poolAnswers();
      let inserts = 0;
      mockPgPool.client.query.mockImplementation((sql: string) => {
        if (String(sql).includes('INSERT INTO payments')) {
          inserts += 1;
          if (inserts === 2) {
            return Promise.reject(Object.assign(new Error('Fiscal period 2020-06 is locked'), { code: '23514' }));
          }
        }
        return Promise.resolve({ rows: [], rowCount: 1 });
      });
      const buffer = await createExcelBufferB64([
        ['3578', 'Kota Surabaya', '2020-05', '1000', 'PAD'],
        ['3578', 'Kota Surabaya', '2020-06', '2000', 'PAD'],
      ]);

      await expect(processUpload(job(buffer))).resolves.toBeUndefined();

      const statements = mockPgPool.client.query.mock.calls.map((c) => String(c[0]));
      expect(statements).toContain('ROLLBACK');
      expect(statements).not.toContain('COMMIT');
      expect(mockPgPool.client.release).toHaveBeenCalledOnce();
      const update = finalUploadUpdate();
      expect(update.status).toBe('failed');
      expect(update.errors).toEqual([
        { row: 3, column: 'periode', code: 'locked_period', message: 'Periode 2020-06 telah dikunci oleh admin' },
      ]);
      expect(mockPgPool.query.mock.calls.some((c) => String(c[0]).includes('refresh_mv_payments_with_cut'))).toBe(false);
    });

    it('any other transaction error rolls back and rethrows (BullMQ retries as before)', async () => {
      poolAnswers();
      mockPgPool.client.query.mockImplementation((sql: string) =>
        String(sql).includes('INSERT INTO payments') ? Promise.reject(new Error('connection reset')) : Promise.resolve({ rows: [] })
      );
      const buffer = await createExcelBufferB64([['3578', 'Kota Surabaya', '2020-05', '1000', 'PAD']]);

      await expect(processUpload(job(buffer))).rejects.toThrow('connection reset');
      expect(mockPgPool.client.query.mock.calls.map((c) => String(c[0]))).toContain('ROLLBACK');
    });

    it('ordinary row-validation errors keep the partial-persist behaviour (valid rows persisted, status persisted)', async () => {
      poolAnswers({ uploader: 'op-jatim' });
      const buffer = await createExcelBufferB64([
        ['3578', 'Kota Surabaya', '2020-05', '1000', 'PAD'],
        ['3578', 'Kota Surabaya', 'bukan-periode', '2000', 'PAD'],
      ]);

      await expect(processUpload(job(buffer))).resolves.toBeUndefined();

      expect(paymentInserts()).toHaveLength(1);
      const update = finalUploadUpdate();
      expect(update.status).toBe('persisted');
      expect(update.errors).toEqual([{ row: 3, column: 'periode', message: 'Format periode harus YYYY-MM' }]);
    });
  });
});
