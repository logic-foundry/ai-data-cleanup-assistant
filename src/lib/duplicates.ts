import type { DuplicateGroup } from "./profile";

const BLOCK_SIZE = 256;
export type DuplicateReview = ReturnType<typeof createDuplicateReview>;

/** Original one-based row IDs never shift. Exclusions do not copy dataset rows. */
export function createDuplicateReview(rowCount: number, groups: DuplicateGroup[]) {
  return {
    rowCount,
    groups: new Map(groups.map(group => [group.rows[0], group])),
    decisions: new Map<number, "accepted" | "rejected">(),
    excluded: new Set<number>(),
    visiblePerBlock: Array.from({ length: Math.ceil(rowCount / BLOCK_SIZE) }, (_, block) => Math.min(BLOCK_SIZE, rowCount - block * BLOCK_SIZE)),
  };
}

/** O(group size). Mutated only from event handlers, never during React state updates. */
export function decideDuplicate(review: DuplicateReview, group: DuplicateGroup, status?: "accepted" | "rejected") {
  const id = group.rows[0];
  if (review.groups.get(id) !== group) throw new Error("This duplicate group is stale.");
  const wasAccepted = review.decisions.get(id) === "accepted";
  if (wasAccepted !== (status === "accepted")) {
    for (let i = 1; i < group.rows.length; i++) {
      const row = group.rows[i];
      const block = Math.floor((row - 1) / BLOCK_SIZE);
      if (status === "accepted") { review.excluded.add(row); review.visiblePerBlock[block]--; }
      else { review.excluded.delete(row); review.visiblePerBlock[block]++; }
    }
  }
  if (status) review.decisions.set(id, status);
  else review.decisions.delete(id);
}

/** Skip entirely excluded blocks, allocating only the preview's row IDs. */
export function duplicatePreviewRows(review: DuplicateReview, limit: number, offset = 0): number[] {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError("Invalid preview size.");
  if (!Number.isSafeInteger(offset) || offset < 0) throw new RangeError("Invalid preview offset.");
  const rows: number[] = [];
  for (let block = 0; block < review.visiblePerBlock.length && rows.length < limit; block++) {
    if (offset >= review.visiblePerBlock[block]) {
      offset -= review.visiblePerBlock[block];
      continue;
    }
    const end = Math.min(review.rowCount, (block + 1) * BLOCK_SIZE);
    for (let row = block * BLOCK_SIZE + 1; row <= end && rows.length < limit; row++) {
      if (review.excluded.has(row)) continue;
      if (offset > 0) offset--;
      else rows.push(row);
    }
  }
  return rows;
}
