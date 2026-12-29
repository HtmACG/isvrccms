import http from "@/api";
import { ResPage } from "@/api/interface";

/**
 * IsvrcCMS 后台统一 API 适配层
 * 后端：/api/admin/[...path]，响应 { code, message, data }
 * 列表：{ items, pagination: { page, limit, total, totalPages } }
 */

/** 分页列表适配：Geeker pageNum/pageSize → 后端 page/limit；items/pagination → list/total（供 ProTable/useTable 使用） */
export const cmsPage = async <T = any>(resource: string, params: any = {}): Promise<{ data: ResPage<T> }> => {
  const { pageNum, pageSize, ...rest } = params;
  const manuscript = resource === "contents" || resource === "recycle";
  const res = await http.get<{ items: T[]; pagination: { page: number; limit: number; total: number } }>(`/admin/${resource}`, {
    page: pageNum,
    limit: pageSize,
    ...rest
  }, manuscript ? { inlineError: true, loading: false, cancel: false } : {});
  return {
    data: {
      list: res.data.items,
      pageNum: res.data.pagination.page,
      pageSize: res.data.pagination.limit,
      total: res.data.pagination.total
    }
  } as any;
};

/** 非分页列表 */
export const cmsList = <T = any>(resource: string, params: any = {}) => http.get<T[]>(`/admin/${resource}`, params);

/** 新建 */
export const cmsCreate = <T = any>(resource: string, body: any) => http.post<T>(`/admin/${resource}`, body);

/** 更新（后端统一使用 PATCH） */
export const cmsUpdate = <T = any>(resource: string, id: number | string, body: any) => http.patch<T>(`/admin/${resource}/${id}`, body);

/** 删除 */
export const cmsDelete = <T = any>(resource: string, id: number | string, revision?: number) =>
  http.delete<T>(`/admin/${resource}/${id}`, undefined, revision === undefined ? {} : { headers: { "X-Content-Revision": String(revision) } });

/** 仪表盘总览 */
export const getOverviewApi = () => http.get<any>(`/admin/overview`);

/** 站点设置读取 */
export const getSettingsApi = () => http.get<Record<string, string>>(`/admin/settings`);

/** 站点设置保存（PATCH /admin/settings，键值对批量提交） */
export const saveSettingsApi = (body: Record<string, any>) => http.patch(`/admin/settings`, body);

/** 邮件连通性测试（POST /admin/mail-test） */
export const testMailApi = (email: string) => http.post(`/admin/mail-test`, { email });

/** 图床连通性测试（POST /admin/imagebed-test） */
export const testImagebedApi = () => http.post<{ mode: string }>(`/admin/imagebed-test`, {});

/** 媒体元信息补全（POST /admin/media/meta，浏览器探测分辨率/时长后批量回写） */
export const fillMediaMetaApi = (items: { url: string; width?: number | null; height?: number | null; duration?: number | null }[]) =>
  http.post<{ updated: number }>(`/admin/media/meta`, { items });

/** 管理员列表（独立路由，数组） */
export const getAdminsApi = () => http.get<any[]>(`/admin/admins`);

/** 私信会话列表（独立路由，数组，最多 100 条） */
export const getConversationsApi = () => http.get<any[]>(`/admin/conversations`);

/** 投票列表（独立路由，数组） */
export const getVotesApi = () => http.get<any[]>(`/admin/votes`);

/** 全站通知记录（独立路由，数组，最多 100 条） */
export const getNoticeListApi = () => http.get<any[]>(`/admin/notifications`);

/** 文件上传（POST /api/upload，multipart，返回 { id, url, name, kind }；视频可附分辨率/时长元信息） */
export const uploadFileApi = (file: File, meta?: { width?: number | null; height?: number | null; duration?: number | null }) => {
  const form = new FormData();
  form.append("file", file);
  if (meta) {
    if (meta.width) form.append("width", String(meta.width));
    if (meta.height) form.append("height", String(meta.height));
    if (meta.duration) form.append("duration", String(meta.duration));
  }
  return http.post<{ id: number; url: string; name: string; kind: string }>(`/upload`, form, {
    headers: { "Content-Type": "multipart/form-data" }
  });
};

/** Redis 缓存状态（GET /admin/cache） */
export const getCacheStatsApi = () => http.get<any>(`/admin/cache`);

/** Redis 缓存运维（POST /admin/cache）：test=重连并 PING / flush=清空本项目缓存 / start=拉起本机 redis */
export const cacheActionApi = (action: "test" | "flush" | "start") => http.post<any>(`/admin/cache`, { action });