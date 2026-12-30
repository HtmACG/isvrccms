import { cacheWrap } from './cache';
import { visibilityWhere } from './content';
import { query } from './db';
import { mapBanner } from './serialize';

export function publicBoards() {
  return cacheWrap('boards:list', 120, async () => {
    const rows = await query<any>(
      `SELECT b.id, b.name, b.slug, b.icon, b.description, b.sort,
        (SELECT COUNT(*) FROM contents x WHERE ${visibilityWhere(null, false, 'x').sql} AND x.board_id=b.id AND x.deleted_at IS NULL AND x.status='published') post_count,
        (SELECT COUNT(*) FROM follows f WHERE f.target_type='board' AND f.target_id=b.id) sub_count
       FROM forum_boards b WHERE b.status=1 ORDER BY b.sort, b.id`,
    );
    return rows;
  }, ['taxonomy']);
}

export async function pageBanners(page: string) {
  if (!['home', 'explore', 'articles'].includes(page)) return [];
  return cacheWrap(`banners:${page}`, 120, async () => {
    const rows = await query<any>('SELECT * FROM banners WHERE status=1 AND page=? ORDER BY sort,id', [page]);
    return rows.map(mapBanner);
  }, ['taxonomy']);
}
