import type { Request } from "express";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

/**
 * Reads `?page` and `?pageSize` for a list endpoint.
 *
 * One row more than a page is fetched: if it comes back there is a next page,
 * which saves a second `countDocuments` query.
 */
export function paging(req: Request) {
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const asked = Math.floor(Number(req.query.pageSize) || DEFAULT_PAGE_SIZE);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, asked));
  return { skip: (page - 1) * pageSize, limit: pageSize + 1, pageSize };
}

/** Drops the extra row and says whether it was there. */
export function toPage<T>(found: T[], pageSize: number) {
  return { docs: found.slice(0, pageSize), hasMore: found.length > pageSize };
}
