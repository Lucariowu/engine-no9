export const USD_TO_MDL = 17.8;
export const MD_ELECTRICITY_MDL_PER_KWH = 3.6;
export const WORK_DAYS_PER_YEAR = 252;
export const AVG_BASE_TOKENS_PER_QUERY = 850;
export const RO_TOKEN_TAX_MULTIPLIER = 1.5;
export const LOCAL_NODE_WATTS = 65;
export const ACTIVE_HOURS_PER_DAY = 8;
export const USERS_PER_LOCAL_NODE = 25;
export const YEARS = 3;

export interface TcoInputs {
  users: number;
  queriesPerDayPerUser: number;
  hardwareCostMdl: number;
  cloudPriceUsdPer1M: number;
  includeRoTokenTax: boolean;
}

export interface TcoBreakdown {
  nodesRequired: number;
  tokensPerQuery: number;
  monthlyQueries: number;
  monthlyTokens: number;
  monthlyCloudUsd: number;
  monthlyCloudMdl: number;
  threeYearCloudMdl: number;
  totalHardwareMdl: number;
  monthlyElectricityMdl: number;
  threeYearElectricityMdl: number;
  threeYearLocalMdl: number;
  threeYearSavingsMdl: number;
  savingsPct: number;
  breakEvenMonths: number | null;
  yearlySeries: Array<{
    year: string;
    cloudMdl: number;
    localMdl: number;
  }>;
}

export function calculateMoldovaTco(inputs: TcoInputs): TcoBreakdown {
  const users = Math.max(1, inputs.users);
  const qpd = Math.max(1, inputs.queriesPerDayPerUser);
  const hwUnitMdl = Math.max(0, inputs.hardwareCostMdl);
  const priceUsdPer1M = Math.max(0, inputs.cloudPriceUsdPer1M);

  const tokensPerQuery = inputs.includeRoTokenTax
    ? AVG_BASE_TOKENS_PER_QUERY * RO_TOKEN_TAX_MULTIPLIER
    : AVG_BASE_TOKENS_PER_QUERY;

  const monthlyDays = WORK_DAYS_PER_YEAR / 12; // 21 working days/month
  const monthlyQueries = users * qpd * monthlyDays;
  const monthlyTokens = monthlyQueries * tokensPerQuery;

  const monthlyCloudUsd = (monthlyTokens / 1_000_000) * priceUsdPer1M;
  const monthlyCloudMdl = monthlyCloudUsd * USD_TO_MDL;
  const threeYearCloudMdl = monthlyCloudMdl * 12 * YEARS;

  // One modest office PC easily serves up to 25 concurrent staff/students locally
  const nodesRequired = Math.max(1, Math.ceil(users / USERS_PER_LOCAL_NODE));
  const totalHardwareMdl = nodesRequired * hwUnitMdl;

  const kwhPerNodePerMonth = (LOCAL_NODE_WATTS / 1000) * ACTIVE_HOURS_PER_DAY * monthlyDays;
  const monthlyElectricityMdl = nodesRequired * kwhPerNodePerMonth * MD_ELECTRICITY_MDL_PER_KWH;
  const threeYearElectricityMdl = monthlyElectricityMdl * 12 * YEARS;

  const threeYearLocalMdl = totalHardwareMdl + threeYearElectricityMdl;
  const threeYearSavingsMdl = threeYearCloudMdl - threeYearLocalMdl;
  const savingsPct = threeYearCloudMdl > 0 ? (threeYearSavingsMdl / threeYearCloudMdl) * 100 : 0;

  const monthlyNetSaving = monthlyCloudMdl - monthlyElectricityMdl;
  const breakEvenMonths =
    monthlyNetSaving > 0 ? Math.max(0.1, totalHardwareMdl / monthlyNetSaving) : null;

  const yearlySeries = [1, 2, 3].map((yr) => ({
    year: `Year ${yr}`,
    cloudMdl: Math.round(monthlyCloudMdl * 12 * yr),
    localMdl: Math.round(totalHardwareMdl + monthlyElectricityMdl * 12 * yr),
  }));

  return {
    nodesRequired,
    tokensPerQuery,
    monthlyQueries,
    monthlyTokens,
    monthlyCloudUsd,
    monthlyCloudMdl,
    threeYearCloudMdl,
    totalHardwareMdl,
    monthlyElectricityMdl,
    threeYearElectricityMdl,
    threeYearLocalMdl,
    threeYearSavingsMdl,
    savingsPct,
    breakEvenMonths,
    yearlySeries,
  };
}

export function formatMdl(amount: number): string {
  const rounded = Math.round(amount);
  return `${rounded.toLocaleString('en-US')} MDL`;
}
