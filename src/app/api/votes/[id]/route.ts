import { getSettings, featureInfo } from '@/lib/settings';
import { canViewContent } from '@/lib/content';
import type { NextRequest } from 'next/server';
import { one, withTransaction } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const id = Number((await params).id);
    if (!featureInfo(await getSettings()).vote) throw new ApiError(403,'投票功能已关闭');
    const vote = await one<any>('SELECT * FROM votes WHERE id=?', [id]);
    if (!vote) throw new ApiError(404, '投票不存在', 'not_found');
    const parent = await one<{ user_id: number; visibility: string }>("SELECT user_id,visibility FROM contents WHERE id=? AND status='published' AND deleted_at IS NULL", [vote.content_id]);
    if (!parent || !(await canViewContent(parent, viewer))) throw new ApiError(404, '内容不存在', 'not_found');
    if (vote.deadline && new Date(vote.deadline).getTime() < Date.now()) throw new ApiError(400, '投票已结束', 'bad_request');
    const body = await request.json();
    // 去重 + 过滤非法值：重复选项不再触发唯一键 500，也不产生半截投票
    const optionIds = Array.from(new Set<number>((Array.isArray(body.optionIds) ? body.optionIds : [body.optionId]).map((v: unknown) => Number(v)).filter((n: number) => Number.isInteger(n) && n > 0)));
    if (!optionIds.length) throw new ApiError(400, '请选择选项', 'bad_request');
    if (vote.vote_type === 'single' && optionIds.length > 1) throw new ApiError(400, '单选投票只能选择一个选项', 'bad_request');
    // 事务 + FOR UPDATE：同一 (vote_id,user_id) 的并发请求被串行化，
    // 杜绝单选投票并发投两个不同选项 / 多选并发重复计票。
    // 间隙锁场景下并发 INSERT 可能触发死锁（1213）/锁等待（1205）：败者已整体回滚，
    // 重试一次即可读到胜者已提交的记录并返回 409，而不是把数据库错误抛成 500。
    const castVote = () => withTransaction(async (conn) => {
      await conn.query('SELECT id FROM votes WHERE id=? FOR UPDATE',[id]);
      const [existing] = await conn.query('SELECT id FROM vote_records WHERE vote_id=? AND user_id=? FOR UPDATE', [id, viewer.id]);
      if ((existing as unknown[]).length) throw new ApiError(409, '你已经投过票了', 'conflict');
      for (const optionId of optionIds) {
        const [option] = await conn.query('SELECT id FROM vote_options WHERE id=? AND vote_id=?', [optionId, id]);
        if (!(option as unknown[]).length) throw new ApiError(400, '选项不存在', 'bad_request');
        await conn.execute('INSERT INTO vote_records (vote_id,option_id,user_id) VALUES (?,?,?)', [id, optionId, viewer.id]);
        await conn.execute('UPDATE vote_options SET vote_count=vote_count+1 WHERE id=?', [optionId]);
      }
    });
    for (let attempt = 0; ; attempt++) {
      try { await castVote(); break; } catch (error: any) {
        if ((error?.errno === 1213 || error?.errno === 1205) && attempt < 2) continue;
        throw error;
      }
    }
    return ok({ voted: optionIds });
  } catch (error) { return fail(error); }
}