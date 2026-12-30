import type { NextRequest } from 'next/server';
import { one, query } from '@/lib/db';
import { currentUser, ok, fail, bad, notFound } from '@/lib/http';
import { publicUser } from '@/lib/serialize';
import { profileLists, profileTabs, type ProfileTab } from '@/lib/profile-lists';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const viewer = await currentUser(request);
    const user = await one<any>(`SELECT * FROM users WHERE ${/^\d+$/.test(id) ? '(id=? OR fur_id=?)' : 'username=?'} LIMIT 1`,
      /^\d+$/.test(id) ? [id, id] : [id]);
    if (!user) throw notFound('用户不存在');
    const isSelf = viewer?.id === user.id;
    const showPosts = isSelf || !user.hide_status;
    const showLiked = isSelf || !user.hide_likes;
    const showFavorites = isSelf || !user.hide_favorites;
    const sp = request.nextUrl.searchParams;
    if (sp.has('relation')) {
      const kind = sp.get('relation');
      const cursor = Number(sp.get('cursor') || 0);
      if ((kind !== 'followers' && kind !== 'following') || !Number.isSafeInteger(cursor) || cursor < 0) throw bad('无效列表参数');
      if (!isSelf && (user.status !== 1 || user['hide_' + kind])) return ok({ hidden: true, items: [], nextCursor: null });
      const fans = kind === 'followers';
      const rows = await query<{id:number;fur_id:number;nickname:string;avatar:string;bio:string}>(
        `SELECT f.id,u.fur_id,u.nickname,u.avatar,u.bio FROM follows f
         JOIN users u ON u.id=${fans ? 'f.follower_id' : 'f.target_id'} AND u.status=1
         WHERE f.target_type='user' AND ${fans ? 'f.target_id' : 'f.follower_id'}=? AND (?=0 OR f.id<?)
         ORDER BY f.id DESC LIMIT 21`, [user.id, cursor, cursor]);
      return ok({ items: rows.slice(0,20).map(({id, ...person}) => person), nextCursor: rows.length > 20 ? rows[19].id : null });
    }
    const lists = profileLists(user.id, viewer?.id ?? null);
    if (sp.has('tab')) {
      const tab = sp.get('tab') as ProfileTab;
      if (!profileTabs.includes(tab)) throw bad('无效分类');
      const allowed = tab === 'favorites' ? showFavorites : tab === 'liked' ? showLiked : tab === 'replies' || showPosts;
      if (!allowed) return ok({ items: [], nextCursor: null });
      return ok(await lists.page(tab, sp));
    }

    const [stats, { counts, likes }] = await Promise.all([
      one<any>(
        `SELECT
          (SELECT COUNT(*) FROM follows f JOIN users u ON u.id=f.follower_id AND u.status=1 WHERE f.target_type='user' AND f.target_id=?) followers,
          (SELECT COUNT(*) FROM follows f JOIN users u ON u.id=f.target_id AND u.status=1 WHERE f.follower_id=? AND f.target_type='user') following,
          EXISTS(SELECT 1 FROM cert_applications WHERE user_id=? AND status='approved') certified,
          EXISTS(SELECT 1 FROM follows WHERE follower_id=? AND target_type='user' AND target_id=?) followed`,
        [user.id, user.id, user.id, viewer?.id ?? null, user.id],
      ),
      lists.totals(showPosts, showLiked, showFavorites),
    ]);
    const { posts, works, articles, replies, favorites } = counts;
    const profile = {
      user: publicUser({ ...user, certified: !!stats.certified, followed: !!stats.followed, stats: {
        posts: posts + works + articles, replies, likes,
        followers: stats.followers, following: stats.following, favorites: favorites ?? 0,
      } }, isSelf),
      isSelf, counts,
    };
    if (sp.get('summary') === '1') return ok(profile);

    // 旧页面仍可读取原字段。详情页的作者侧栏只用近期内容和文章。
    const first = async (type: ProfileTab | 'contents') =>
      (await lists.page(type, new URLSearchParams(), type === 'replies' ? 30 : 20)).items;
    const [contents, recentArticles] = await Promise.all([showPosts ? first('contents') : [], articles ? first('articles') : []]);
    const recent = { ...profile, contents, articles: recentArticles };
    if (sp.get('recent') === '1') return ok(recent);
    const [workItems, replyItems, likedItems, savedItems] = await Promise.all([
      works ? first('works') : [], replies ? first('replies') : [],
      showLiked ? first('liked') : null, showFavorites ? first('favorites') : null,
    ]);
    return ok({ ...recent, works: workItems, replies: replyItems, liked: likedItems, favorites: savedItems });
  } catch (error) { return fail(error); }
}
