/** RankFin league entry (`GET /rankfin/league?periode=`). Score is a 0-1000 ratio; no rupiah. */
export interface LeagueItem {
  regionId: string;
  regionName: string;
  score: number;
  tier: "gold" | "silver" | "bronze";
  rank: number;
  badges: string[];
}

/** DefisitWatch entry (`GET /defisitwatch/watchlist?periode=`). No rupiah. */
export interface WatchlistItem {
  regionId: string;
  regionName: string;
  irf: number;
  category: "red" | "orange" | "green";
  topReason: string;
}

/** Recorded IRF alert event (`GET /defisitwatch/alerts`), newest first. No rupiah. */
export interface RecentAlert {
  id: string;
  regionId: string;
  regionName: string;
  /** YYYY-MM */
  period: string;
  category: "red" | "orange";
  irf: number;
  reasons: string[];
  /** ISO timestamp */
  createdAt: string;
}

/** FiscalView ranking entry (`GET /rank?jenis=&period=&top=`). Rupiah amounts. */
export interface FiscalRankingItem {
  regionId: string;
  regionName: string;
  target: number;
  realization: number;
  percentage: number;
  yoy: number;
  rank: number;
}

/** Surplus/deficit per region (`GET /surplus-defisit?periode=`). Rupiah amounts. */
export interface SurplusDeficitItem {
  regionId: string;
  regionName: string;
  surplus: number;
  deficit: number;
  ytd: number;
}

/** DefisitWatch explanation for one region (`GET /defisitwatch/daerah/:id/penjelasan?periode=`). */
export interface RegionRiskDetail {
  regionId: string;
  regionName: string;
  irf: number;
  category: "red" | "orange" | "green";
  reasons: string[];
  projection: {
    target: number[];
    realization: number[];
    kas: number[];
  };
}
