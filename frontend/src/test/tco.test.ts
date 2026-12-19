import { describe, expect, it } from 'vitest';
import {
  AVG_BASE_TOKENS_PER_QUERY,
  MD_ELECTRICITY_MDL_PER_KWH,
  RO_TOKEN_TAX_MULTIPLIER,
  USD_TO_MDL,
  calculateMoldovaTco,
} from '../utils/tco';

describe('calculateMoldovaTco', () => {
  it('computes exact 3-year cloud, local, savings, and break-even metrics', () => {
    const res = calculateMoldovaTco({
      users: 25,
      queriesPerDayPerUser: 20,
      hardwareCostMdl: 12000,
      cloudPriceUsdPer1M: 10,
      includeRoTokenTax: false,
    });

    // 25 users => 1 local node
    expect(res.nodesRequired).toBe(1);
    expect(res.totalHardwareMdl).toBe(12000);

    // Monthly queries = 25 * 20 * 21 = 10,500
    expect(res.monthlyQueries).toBe(10500);

    // Monthly tokens = 10,500 * 850 = 8,925,000
    expect(res.monthlyTokens).toBe(10500 * AVG_BASE_TOKENS_PER_QUERY);

    const expectedMonthlyCloudUsd = (res.monthlyTokens / 1_000_000) * 10;
    const expectedMonthlyCloudMdl = expectedMonthlyCloudUsd * USD_TO_MDL;
    expect(res.monthlyCloudMdl).toBeCloseTo(expectedMonthlyCloudMdl, 4);
    expect(res.threeYearCloudMdl).toBeCloseTo(expectedMonthlyCloudMdl * 36, 4);

    // Electricity: 0.065 kW * 8 h * 21 days = 10.92 kWh/mo
    const expectedMonthlyElec = 0.065 * 8 * 21 * MD_ELECTRICITY_MDL_PER_KWH;
    expect(res.monthlyElectricityMdl).toBeCloseTo(expectedMonthlyElec, 4);

    expect(res.threeYearLocalMdl).toBeCloseTo(12000 + expectedMonthlyElec * 36, 4);
    expect(res.threeYearSavingsMdl).toBeCloseTo(res.threeYearCloudMdl - res.threeYearLocalMdl, 4);
    expect(res.breakEvenMonths).toBeGreaterThan(0);
    expect(res.yearlySeries).toHaveLength(3);
  });

  it('increases cloud cost by exactly +50% when RO token tax toggle is enabled', () => {
    const base = calculateMoldovaTco({
      users: 50,
      queriesPerDayPerUser: 25,
      hardwareCostMdl: 12500,
      cloudPriceUsdPer1M: 8,
      includeRoTokenTax: false,
    });
    const taxed = calculateMoldovaTco({
      users: 50,
      queriesPerDayPerUser: 25,
      hardwareCostMdl: 12500,
      cloudPriceUsdPer1M: 8,
      includeRoTokenTax: true,
    });

    expect(taxed.threeYearCloudMdl).toBeCloseTo(
      base.threeYearCloudMdl * RO_TOKEN_TAX_MULTIPLIER,
      4,
    );
    // Local cost is unaffected by foreign API token tax
    expect(taxed.threeYearLocalMdl).toBeCloseTo(base.threeYearLocalMdl, 4);
    expect(taxed.breakEvenMonths!).toBeLessThan(base.breakEvenMonths!);
  });

  it('scales local PC nodes per 25 users', () => {
    const res = calculateMoldovaTco({
      users: 100,
      queriesPerDayPerUser: 10,
      hardwareCostMdl: 15000,
      cloudPriceUsdPer1M: 5,
      includeRoTokenTax: true,
    });
    expect(res.nodesRequired).toBe(4);
    expect(res.totalHardwareMdl).toBe(60000);
  });
});
