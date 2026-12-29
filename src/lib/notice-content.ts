import { visibilityWhere } from './content';
import { contentHref } from './content-path';

// 按读取时的资格关联稿件。作者可查看自己的审核结果，其他消息须指向当前可读的已发布稿件。
export function noticeContent(viewer: number) {
  const visible = visibilityWhere(viewer);
  return {
    join: `LEFT JOIN contents c ON n.target_type='content' AND n.target_id=c.id AND c.deleted_at IS NULL
      AND ((c.status='published' AND ${visible.sql}) OR (c.user_id=? AND n.category='system' AND n.link='/content'))`,
    params: [...visible.params, viewer],
  };
}

export function noticeForReader(row: any) {
  const { source_id, source_type, source_slug, ...notice } = row;
  if (notice.target_type !== 'content') return notice;
  // 保留已读状态、时间和分页位置，不回传已失效的快照和旧跳转。
  if (!source_id) return {
    ...notice, title: '内容不可用', content: null, preview: null, n_cover: null, link: null, target_id: null,
  };
  if (notice.category !== 'system') {
    notice.link = contentHref({ id: source_id, type: source_type, slug: source_slug });
  }
  return notice;
}
