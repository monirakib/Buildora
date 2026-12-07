/**
 * Page/limit pagination for the list endpoints that used to return everything.
 *
 * Kept deliberately small: read `page` and `pageSize` from the query, clamp
 * them, and describe the result. Each endpoint keeps its existing response key
 * (`projects`, `orders`, …) and gains a `pagination` object beside it, so a
 * client that ignores the new field keeps working exactly as before — it just
 * receives the first page instead of the whole collection.
 *
 * Every paginated query also sorts on `_id` after its real sort key. Without a
 * tie-breaker, documents sharing a timestamp (a seed script's insertMany, a
 * cart checkout's orders) can come back in a different order on each query,
 * and a page boundary that falls among them shows one twice and skips another.
 */

export interface PageParams {
  page: number;
  pageSize: number;
  skip: number;
}

export interface PageInfo {
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

export function parsePage(
  query: Record<string, unknown>,
  { defaultSize, maxSize }: { defaultSize: number; maxSize: number }
): PageParams {
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const requested = Math.floor(Number(query.pageSize));
  const pageSize = Math.min(maxSize, Math.max(1, requested || defaultSize));
  return { page, pageSize, skip: (page - 1) * pageSize };
}

export function pageInfo(params: PageParams, total: number): PageInfo {
  return {
    page: params.page,
    pageSize: params.pageSize,
    total,
    hasMore: params.skip + params.pageSize < total,
  };
}
