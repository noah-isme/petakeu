/** Effective region scope of a user (Step 5.3). */
export interface UserScope {
  /** True for admins and for users with no `user_region_scopes` rows. */
  unrestricted: boolean;
  /** Expanded (ids + all descendants) region ids; empty when unrestricted. */
  regionIds: string[];
}

export interface ScopeRegion {
  regionId: string;
  name: string;
  level: number;
}

export interface MeResponse {
  sub: string;
  role: string;
  scope: UserScope & { regions: ScopeRegion[] };
}

export interface RegionScopeListItem {
  userSub: string;
  scoped: boolean;
  lastSeenAt: string | null;
  regions: ScopeRegion[];
}

export interface RegionScopeDetail {
  userSub: string;
  regions: ScopeRegion[];
}
