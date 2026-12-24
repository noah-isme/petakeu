import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export type UrlFilterValue = string | number | boolean | null;

export interface UrlFilterField<V extends UrlFilterValue> {
  /** Value used when the key is absent or invalid; a value equal to it is omitted from the URL. */
  default: V;
  /** Raw query value → typed value; return `null` for invalid input (falls back to `default`). Use it to clamp. */
  parse?: (raw: string) => V | null;
  /** Typed value → raw query value; return `null` to omit the key. */
  serialize?: (value: V) => string | null;
}

export type UrlFilterSpec<T extends Record<string, UrlFilterValue>> = { [K in keyof T]: UrlFilterField<T[K]> };

function defaultParse(raw: string, fallback: UrlFilterValue): UrlFilterValue | null {
  if (typeof fallback === "number") {
    if (raw.trim() === "") return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof fallback === "boolean") {
    if (raw === "1" || raw === "true") return true;
    if (raw === "0" || raw === "false") return false;
    return null;
  }
  return raw;
}

function defaultSerialize(value: UrlFilterValue): string | null {
  if (value === null) return null;
  if (typeof value === "boolean") return value ? "1" : "0";
  return String(value);
}

export function readUrlFilters<T extends Record<string, UrlFilterValue>>(spec: UrlFilterSpec<T>, search: string): T {
  const params = new URLSearchParams(search);
  const result = {} as T;
  for (const key of Object.keys(spec) as Array<keyof T & string>) {
    const field = spec[key];
    const raw = params.get(key);
    if (raw === null) {
      result[key] = field.default;
      continue;
    }
    const parsed = field.parse ? field.parse(raw) : (defaultParse(raw, field.default) as T[typeof key] | null);
    result[key] = parsed === null ? field.default : parsed;
  }
  return result;
}

export function applyUrlFilterPatch<T extends Record<string, UrlFilterValue>>(
  spec: UrlFilterSpec<T>,
  search: string,
  patch: Partial<T>
): string {
  const params = new URLSearchParams(search);
  for (const key of Object.keys(patch) as Array<keyof T & string>) {
    const field = spec[key];
    if (!field) continue;
    const value = patch[key] as T[typeof key];
    const raw = value === field.default ? null : field.serialize ? field.serialize(value) : defaultSerialize(value);
    if (raw === null) {
      params.delete(key);
    } else {
      params.set(key, raw);
    }
  }
  const next = params.toString();
  return next ? `?${next}` : "";
}

/**
 * Page-local filters persisted in the query string (`{ replace: true }`). Keys equal to their default
 * are omitted, unrelated params (`period`, `region`, `upload`, `public`, `scenario`, …) are preserved,
 * and several patches in the same tick compose because each one builds on the latest written search.
 */
export function useUrlFilters<T extends Record<string, UrlFilterValue>>(
  spec: UrlFilterSpec<T>
): [T, (patch: Partial<T>) => void] {
  const location = useLocation();
  const navigate = useNavigate();
  const latestSearchRef = useRef(location.search);
  const pathnameRef = useRef(location.pathname);
  const hashRef = useRef(location.hash);
  const specRef = useRef(spec);

  useLayoutEffect(() => {
    specRef.current = spec;
  });

  useLayoutEffect(() => {
    latestSearchRef.current = location.search;
    pathnameRef.current = location.pathname;
    hashRef.current = location.hash;
  }, [location.search, location.pathname, location.hash]);

  // Re-read only when the URL or the defaults change; `parse` functions are assumed to be pure.
  const defaultsKey = JSON.stringify(Object.keys(spec).map((key) => [key, spec[key as keyof T].default]));
  const values = useMemo(
    () => readUrlFilters(spec, location.search),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [location.search, defaultsKey]
  );

  const setFilters = useCallback(
    (patch: Partial<T>) => {
      const nextSearch = applyUrlFilterPatch(specRef.current, latestSearchRef.current, patch);
      if (nextSearch === latestSearchRef.current) return;
      latestSearchRef.current = nextSearch;
      navigate({ pathname: pathnameRef.current, search: nextSearch, hash: hashRef.current }, { replace: true });
    },
    [navigate]
  );

  return [values, setFilters];
}
