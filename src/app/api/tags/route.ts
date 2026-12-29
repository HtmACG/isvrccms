import { query } from '@/lib/db';
import { ok, fail } from '@/lib/http';
import { mapTag } from '@/lib/serialize';
import { cacheWrap } from '@/lib/cache';

/** 标签是全公开数据，且几乎每个页面都会拉一次 */
export async function GET() {
  try {
    const tags = await cacheWrap('tags:list', 120, async () => {
      const rows = await query('SELECT * FROM tags ORDER BY is_hot DESC, post_count DESC, id');
      return rows.map(mapTag);
    }, ['taxonomy']);
    return ok(tags);
  } catch (error) { return fail(error); }
}
