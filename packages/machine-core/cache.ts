export interface CacheConfig {
  lines: number;
  block: number;
}
export interface CacheAccess {
  address: number;
  blockNumber: number;
  index: number;
  tag: number;
  hit: boolean;
  evicted: number | null;
  tags: (number | null)[];
}
export function simulateCache(
  addresses: readonly number[],
  { lines, block }: CacheConfig,
): CacheAccess[] {
  if (
    ![1, 2, 4, 8].includes(lines) ||
    ![1, 2, 4, 8].includes(block) ||
    addresses.length > 512
  )
    throw RangeError("Invalid cache configuration or sequence");
  const tags: (number | null)[] = Array(lines).fill(null);
  return addresses.map((address) => {
    if (!Number.isInteger(address) || address < 0 || address >= 64)
      throw RangeError("Invalid data address");
    const blockNumber = Math.floor(address / block),
      index = blockNumber % lines,
      tag = Math.floor(blockNumber / lines);
    const previous = tags[index],
      hit = previous === tag;
    tags[index] = tag;
    return {
      address,
      blockNumber,
      index,
      tag,
      hit,
      evicted: hit ? null : previous,
      tags: [...tags],
    };
  });
}
