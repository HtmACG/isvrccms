'use client';
/**
 * ⚠️ 遗留代码，别在这里加功能。
 *
 * 这是 Next 侧的旧后台，唯一引用方 `src/app/_admin_legacy/` 以下划线开头、不参与路由，
 * 实际访问 `/admin` 拿到的是 `public/admin` 下的 Vue 后台（源码在 `geeker-admin/`）。
 * 现役后台的「系统设置」「页面管理」都在 geeker-admin 里；这个文件的导航标签页签已经
 * 和页面管理重复，但因为它不再上线，没有跟着合并。
 */
import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bell, Check, ChevronLeft, ChevronRight, FileText, Flag, Heart, Image as ImageIcon, Layers, Loader2, MessageSquare, PenLine, RefreshCw, Search, Settings, ShieldCheck, Trash2, UserCheck, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { UserAvatar } from '@/components/user-avatar';
import { Input, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { api, del, patch, post } from '@/lib/client';
import { useAuth } from '@/components/auth-provider';
import { cn, formatCount, formatDate, timeAgo } from '@/lib/utils';
import { previewFrame } from '@/lib/video-frame';
import { BlocksAdmin } from '@/components/admin/blocks-admin';
import { NAV_ITEMS, BADGE_COLORS, parseNavBadges } from '@/lib/nav';

export function AdminApp({ path }: { path: string[] }) {
  const key = path[0] || 'dashboard';
  if (key === 'blocks') return <BlocksAdmin />;
  if (key === 'content') return <ContentAdmin />;
  if (key === 'recycle') return <ContentAdmin recycle />;
  if (key === 'users') return <UsersAdmin />;
  if (key === 'comments') return <CommentsAdmin />;
  if (key === 'reports') return <ReportsAdmin />;
  if (key === 'bottle') return <BottleAdmin />;
  if (key === 'settings') return <SettingsAdmin />;
  if (key === 'logs') return <LogsAdmin />;
  if (key === 'realname') return <ReviewAdmin kind="realname" />;
  if (key === 'certs') return <ReviewAdmin kind="certs" />;
  if (key === 'media') return <MediaAdmin />;
  if (key === 'messages') return <MessagesAdmin />;
  if (key === 'votes') return <VotesAdmin />;
  if (key === 'admins') return <AdminsAdmin />;
  if (key === 'notifications') return <NotificationsAdmin />;
  if (key === 'cert-templates') return <CrudAdmin kind="cert-templates" />;
  if (key === 'profile') return <AdminProfile />;
  if (key === 'sensitive') return <SensitiveAdmin />;
  if (['categories', 'tags', 'banners', 'roles', 'announcements', 'links'].includes(key)) return <CrudAdmin kind={key as CrudKind} />;
  return <Dashboard />;
}

function Dashboard() {
  const q = useQuery({ queryKey: ['admin-overview'], queryFn: () => api<any>('/admin/overview') });
  const d = q.data;
  const stats = d?.stats || {};
  const cards = [
    { label: '用户总数', value: stats.users, sub: `今日新增 ${stats.today_users || 0}`, icon: Users, color: 'bg-admin-soft text-admin' },
    { label: '内容总数', value: stats.contents, sub: `今日新增 ${stats.today_contents || 0}`, icon: FileText, color: 'bg-admin-soft text-admin' },
    { label: '待审核', value: stats.pending, sub: '需要处理', icon: ShieldCheck, color: 'bg-admin-soft text-admin' },
    { label: '评论总数', value: stats.comments, sub: `今日 ${stats.today_comments || 0}`, icon: MessageSquare, color: 'bg-admin-soft text-admin' },
    { label: '待处理举报', value: stats.reports, sub: '优先处理', icon: Flag, color: 'bg-admin-soft text-admin' },
  ];
  const trend = (d?.trend || []).map((x: any) => ({ day: String(x.day).slice(5), count: Number(x.count) }));
  const types = (d?.types || []).map((x: any) => ({ name: typeName(x.type), value: Number(x.count), type: x.type }));
  const colors = ['#4f7cff', '#7d9dff', '#a8bdff', '#cdd9ff'];
  return <div className="space-y-4">
    <PageTitle title="工作台" desc="社区运营概览与待办事项" action={<button onClick={() => q.refetch()} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800"><RefreshCw className="size-3.5" />刷新</button>} />
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{cards.map((card) => <div key={card.label} className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#212226]"><div className="flex items-center justify-between"><span className={cn('grid size-8 place-items-center rounded-md', card.color)}><card.icon className="size-4" /></span><span className="text-[10px] text-slate-400">{card.sub}</span></div><b className="mt-3 block text-2xl text-slate-800 dark:text-slate-100">{formatCount(Number(card.value || 0))}</b><p className="mt-0.5 text-[11px] text-slate-400">{card.label}</p></div>)}</div>
    <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
      <Panel title="内容发布趋势" desc="近 7 天">
        <div className="h-56">{trend.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={trend}><CartesianGrid strokeDasharray="3 3" stroke="#eef1f6" /><XAxis dataKey="day" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} /><Tooltip contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e5e7eb' }} /><Area type="monotone" dataKey="count" stroke="#4f7cff" strokeWidth={2} fill="#4f7cff" fillOpacity={0.08} /></AreaChart></ResponsiveContainer> : <Empty text="暂无趋势数据" />}</div>
      </Panel>
      <Panel title="内容类型分布" desc="全部内容">
        <div className="flex h-56 items-center justify-center gap-4 max-sm:h-auto max-sm:flex-col max-sm:gap-2 max-sm:py-2">{types.length ? <><div className="h-40 w-full sm:h-full sm:w-[55%]"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={types} dataKey="value" innerRadius={45} outerRadius={70} paddingAngle={3}>{types.map((x: any, i: number) => <Cell key={x.type} fill={colors[i % colors.length]} />)}</Pie><Tooltip contentStyle={{ fontSize: 11, borderRadius: 8 }} /></PieChart></ResponsiveContainer></div><div className="space-y-2">{types.map((x: any, i: number) => <div key={x.type} className="flex items-center gap-2 text-[11px]"><span className="size-2 rounded-full" style={{ background: colors[i % colors.length] }} />{x.name}<b className="ml-2">{x.value}</b></div>)}</div></> : <Empty text="暂无数据" />}</div>
      </Panel>
    </div>
    <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
      <Panel title="最新内容" desc="最近发布/提交的内容" action={<Link href="/admin/content" className="text-[11px] text-[#4f7cff]">全部内容</Link>}>
        <AdminTable empty="暂无内容" rows={d?.recent || []} cols={[
          { key: 'title', label: '标题', className: 'max-w-[260px] truncate', render: (item) => <Link href={`/detail/${item.id}`} target="_blank" className="hover:text-[#4f7cff]">{item.title}</Link> },
          { key: 'author', label: '作者', render: (item) => item.author?.nickname },
          { key: 'status', label: '状态', render: (item) => <StatusBadge status={item.status} /> },
          { key: 'created_at', label: '时间', className: 'text-slate-400', render: (item) => timeAgo(item.created_at) },
        ]} />
      </Panel>
      <div className="space-y-4">
        <Panel title="待办事项" desc="需要管理员处理">
          <div className="space-y-2"><Link href="/admin/content?status=pending" className="flex items-center gap-3 rounded-lg bg-muted p-3 text-foreground"><ShieldCheck className="size-4" /><span className="text-xs">待审核内容</span><b className="ml-auto">{stats.pending || 0}</b></Link><Link href="/admin/reports" className="flex items-center gap-3 rounded-lg bg-muted p-3 text-foreground"><Flag className="size-4" /><span className="text-xs">待处理举报</span><b className="ml-auto">{stats.reports || 0}</b></Link><Link href="/admin/realname" className="flex items-center gap-3 rounded-lg bg-muted p-3 text-foreground"><UserCheck className="size-4" /><span className="text-xs">实名认证审核</span><b className="ml-auto">›</b></Link></div>
        </Panel>
        <Panel title="快捷入口" desc="常用管理功能"><div className="grid grid-cols-2 gap-2">{[[Users, '用户管理', '/admin/users'], [FileText, '内容管理', '/admin/content'], [MessageSquare, '评论管理', '/admin/comments'], [Settings, '系统设置', '/admin/settings']].map(([Icon, label, href]: any) => <Link key={label} href={href} className="flex items-center gap-2 rounded-lg border border-slate-100 p-2.5 text-[11px] text-slate-500 hover:border-[#4f7cff]/40 hover:text-[#4f7cff] dark:border-slate-700"><Icon className="size-3.5" />{label}</Link>)}</div></Panel>
      </div>
    </div>
  </div>;
}

function typeName(type: string) { return ({ post: '帖子', work: '图文', article: '文章', video: '视频' } as any)[type] || type; }

function PageTitle({ title, desc, action }: { title: string; desc?: string; action?: React.ReactNode }) {
  return <div className="flex flex-wrap items-end justify-between gap-2"><div><h1 className="text-lg font-semibold text-slate-800 dark:text-slate-100">{title}</h1>{desc ? <p className="mt-1 text-[11px] text-slate-400">{desc}</p> : null}</div>{action}</div>;
}

function Panel({ title, desc, action, children }: { title: string; desc?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]"><div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-700"><div><h2 className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">{title}</h2>{desc ? <p className="text-[10px] text-slate-400">{desc}</p> : null}</div>{action ? <div className="ml-auto">{action}</div> : null}</div><div className="p-4">{children}</div></div>;
}

function StatusBadge({ status }: { status: string }) {
  const map: any = { published: ['已发布', 'bg-emerald-50 text-emerald-600'], pending: ['待审核', 'bg-amber-50 text-amber-600'], rejected: ['未通过', 'bg-rose-50 text-rose-600'], draft: ['草稿', 'bg-slate-100 text-slate-500'], offline: ['已下架', 'bg-slate-100 text-slate-500'], visible: ['正常', 'bg-emerald-50 text-emerald-600'], hidden: ['已隐藏', 'bg-slate-100 text-slate-500'] };
  const [label, cls] = map[status] || [status, 'bg-slate-100 text-slate-500'];
  return <span className={cn('inline-flex rounded-sm px-1.5 py-0.5 text-[10px]', cls)}>{label}</span>;
}

function Empty({ text }: { text: string }) { return <div className="py-10 text-center"><img src="/brand/empty.png" alt="" className="mx-auto h-20 w-auto" /><p className="mt-2 text-[11px] text-slate-400">{text}</p></div>; }

type AdminCol = { key: string; label: string; className?: string; render?: (r: any) => React.ReactNode; hideMobile?: boolean };
function AdminTable({ cols, rows, actions, empty }: { cols: AdminCol[]; rows: any[]; actions?: (r: any) => React.ReactNode; empty?: string }) {
  const cell = (c: AdminCol, r: any) => (c.render ? c.render(r) : String(r[c.key] ?? ''));
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="admin-table">
          <thead><tr>{cols.map((c) => <th key={c.key}>{c.label}</th>)}{actions ? <th className="text-right">操作</th> : null}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}>{cols.map((c) => <td key={c.key} className={c.className}>{cell(c, r)}</td>)}{actions ? <td><div className="flex justify-end gap-1">{actions(r)}</div></td> : null}</tr>)}</tbody>
        </table>
        {!rows.length ? <Empty text={empty || '暂无数据'} /> : null}
      </div>
      <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-700">
        {rows.map((r) => {
          const [primary, ...rest] = cols;
          const act = actions?.(r);
          return (
            <div key={r.id} className="p-3">
              <div className="text-xs">{cell(primary, r)}</div>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                {rest.filter((c) => !c.hideMobile).map((c) => <div key={c.key} className="min-w-0"><dt className="text-[10px] text-slate-400">{c.label}</dt><dd className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">{cell(c, r)}</dd></div>)}
              </dl>
              {act ? <div className="mt-2.5 flex gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-700 [&_button]:min-h-9 [&_button]:flex-1 [&_button]:rounded-md [&_button]:border [&_button]:border-slate-200 [&_button]:px-2 [&_button]:text-[11px] dark:[&_button]:border-slate-700">{act}</div> : null}
            </div>
          );
        })}
        {!rows.length ? <Empty text={empty || '暂无数据'} /> : null}
      </div>
    </>
  );
}
function SettingsIcon(props: any) { return <Layers {...props} />; }
function ContentAdmin({ recycle = false }: { recycle?: boolean }) {
  const [status, setStatus] = React.useState(recycle ? 'deleted' : 'all');
  React.useEffect(() => { const s = new URLSearchParams(window.location.search).get('status'); if (s) setStatus(s); }, []);
  const [type, setType] = React.useState('all');
  const [q, setQ] = React.useState('');
  const [page, setPage] = React.useState(1);
  const query = useQuery({ queryKey: ['admin-contents', recycle, status, type, q, page], queryFn: () => api<any>(`/admin/${recycle ? 'recycle' : 'contents'}?status=${status}&type=${type}&q=${encodeURIComponent(q)}&page=${page}`) });
  const refresh = () => query.refetch();
  const act = async (id: number, action: string, value?: any) => {
    try {
      if (action === 'delete') await del(`/admin/contents/${id}`);
      else if (action === 'purge') await del(`/admin/recycle/${id}`);
      else if (action === 'restore') await post('/admin/recycle', { id, action: 'restore' });
      else await patch(`/admin/contents/${id}`, { status: value });
      toast.success('操作成功'); refresh();
    } catch (e) { toast.error((e as Error).message); }
  };
  return <div className="space-y-4">
    <PageTitle title={recycle ? '回收站' : '内容管理'} desc={recycle ? '已删除内容可恢复或彻底删除' : '审核、下架与管理社区内容'} />
    <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 dark:border-slate-700">
        {!recycle ? <div className="flex flex-wrap gap-1">{['all', 'pending', 'published', 'rejected', 'draft', 'offline'].map((s) => <button key={s} onClick={() => { setStatus(s); setPage(1); }} className={cn('rounded-md px-2.5 py-2.5 text-[11px] md:py-1.5', status === s ? 'bg-[#eef3ff] font-medium text-[#4f7cff]' : 'text-slate-500 hover:bg-slate-50')}>{statusName(s)}</button>)}</div> : null}
        <select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] dark:border-slate-700 dark:bg-slate-800"><option value="all">全部类型</option><option value="post">帖子</option><option value="work">图文</option><option value="article">文章</option><option value="video">视频</option></select>
        <div className="relative w-full sm:ml-auto sm:w-44"><Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="搜索标题/作者" className="h-9 w-full rounded-md border border-slate-200 bg-white pl-8 pr-2 text-[11px] outline-none md:h-8 dark:border-slate-700 dark:bg-slate-800" /></div>
      </div>
      <AdminTable empty={query.isLoading ? '加载中...' : '暂无内容'} rows={query.data?.items || []} cols={[
        { key: 'title', label: '内容', render: (item) => <div className="flex items-center gap-2"><div className="size-9 shrink-0 overflow-hidden rounded bg-slate-100">{item.cover || item.images?.[0] ? <img src={item.cover || item.images[0]} alt="" className="size-full object-cover" /> : item.type === 'video' && item.video_url ? <video src={item.video_url} preload="metadata" muted playsInline onLoadedMetadata={previewFrame} className="size-full object-cover" /> : <div className="grid size-full place-items-center text-slate-300"><FileText className="size-4" /></div>}</div><div className="min-w-0"><Link href={item.type === 'article' ? `/article/${item.slug}` : item.type === 'work' ? `/work/${item.id}` : `/detail/${item.id}`} target="_blank" className="line-clamp-1 max-w-[260px] text-xs font-medium hover:text-[#4f7cff]">{item.title}</Link><p className="text-[10px] text-slate-400">ID {item.id}</p></div></div> },
        { key: 'type', label: '类型', render: (item) => <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700 dark:text-slate-300">{typeName(item.type)}</span> },
        { key: 'author', label: '作者', className: 'text-[11px]', render: (item) => item.author?.nickname },
        { key: 'status', label: '状态', render: (item) => <StatusBadge status={item.status} /> },
        { key: 'stats', label: '数据', className: 'text-[10px] text-slate-400', render: (item) => <>{formatCount(item.view_count)} 浏览<br />{formatCount(item.like_count)} 喜欢 · {formatCount(item.comment_count)} 评论</> },
        { key: 'created_at', label: '时间', className: 'whitespace-nowrap text-[10px] text-slate-400', render: (item) => formatDate(item.created_at) },
      ]} actions={(item) => recycle ? <>
        <button onClick={() => act(item.id, 'restore')} className="rounded-md px-2 py-1 text-[11px] text-emerald-600 hover:bg-emerald-50">恢复</button>
        <button onClick={() => act(item.id, 'purge')} className="rounded-md px-2 py-1 text-[11px] text-rose-500 hover:bg-rose-50">彻底删除</button>
      </> : <>
        {item.status === 'pending' ? <><button onClick={() => act(item.id, 'review', 'published')} className="rounded-md px-2 py-1 text-[11px] text-emerald-600 hover:bg-emerald-50">通过</button><button onClick={() => act(item.id, 'review', 'rejected')} className="rounded-md px-2 py-1 text-[11px] text-amber-600 hover:bg-amber-50">驳回</button></> : null}
        {item.status === 'published' ? <button onClick={() => act(item.id, 'review', 'offline')} className="rounded-md px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-50">下架</button> : null}
        <button onClick={() => act(item.id, 'delete')} className="rounded-md px-2 py-1 text-[11px] text-rose-500 hover:bg-rose-50">删除</button>
      </>} />
      <Pagination data={query.data?.pagination} page={page} setPage={setPage} />
    </div>
  </div>;
}

function statusName(s: string) { return ({ all: '全部', pending: '待审核', published: '已发布', rejected: '未通过', draft: '草稿', offline: '已下架', deleted: '已删除' } as any)[s] || s; }

function UsersAdmin() {
  const [q, setQ] = React.useState('');
  const [role, setRole] = React.useState('');
  const [page, setPage] = React.useState(1);
  const users = useQuery({ queryKey: ['admin-users', q, role, page], queryFn: () => api<any>(`/admin/users?q=${encodeURIComponent(q)}&role=${role}&page=${page}`) });
  const roles = useQuery({ queryKey: ['admin-roles'], queryFn: () => api<any[]>('/admin/roles') });
  const update = async (id: number, body: any) => { try { await patch(`/admin/users/${id}`, body); toast.success('已更新'); users.refetch(); } catch (e) { toast.error((e as Error).message); } };
  return <div className="space-y-4">
    <PageTitle title="用户管理" desc="管理用户状态、角色与后台权限" />
    <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 dark:border-slate-700"><div className="relative w-full sm:w-56"><Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="搜索用户名/昵称/邮箱" className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2 text-[11px] outline-none md:h-8 dark:border-slate-700 dark:bg-slate-800" /></div><select value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] dark:border-slate-700 dark:bg-slate-800"><option value="">全部角色</option><option value="user">普通用户</option><option value="creator">创作者</option><option value="admin">管理员</option><option value="super">超级管理员</option></select><span className="ml-auto text-[10px] text-slate-400">共 {users.data?.pagination?.total || 0} 位用户</span></div>
      <AdminTable empty="暂无用户" rows={users.data?.items || []} cols={[
        { key: 'nickname', label: '用户', render: (u) => <div className="flex items-center gap-2"><UserAvatar user={u} size={28} /><div><Link href={`/furid/${u.fur_id}`} target="_blank" className="text-xs font-medium hover:text-[#4f7cff]">{u.nickname}</Link><p className="text-[10px] text-slate-400">@{u.username} · UID {u.fur_id}</p></div></div> },
        { key: 'role', label: '角色', render: (u) => <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] dark:bg-slate-700">{u.role}</span> },
        { key: 'admin_role', label: '后台角色', render: (u) => <select value={u.admin_role?.code ? roles.data?.find((r: any) => r.code === u.admin_role.code)?.id || '' : ''} onChange={(e) => update(u.id, { admin_role_id: e.target.value ? Number(e.target.value) : null })} className="h-7 rounded border border-slate-200 bg-white px-1 text-[10px] max-md:h-9 dark:border-slate-700 dark:bg-slate-800"><option value="">无</option>{(roles.data || []).map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}</select> },
        { key: 'content_count', label: '内容', className: 'text-[11px]' },
        { key: 'follower_count', label: '粉丝', className: 'text-[11px]' },
        { key: 'status', label: '状态', render: (u) => <span className={cn('rounded-sm px-1.5 py-0.5 text-[10px]', u.status === 1 ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600')}>{u.status === 1 ? '正常' : '已停用'}</span> },
        { key: 'created_at', label: '注册时间', className: 'whitespace-nowrap text-[10px] text-slate-400', render: (u) => formatDate(u.created_at), hideMobile: true },
      ]} actions={(u) => <>
        <button onClick={() => { const pwd = prompt(`为 ${u.nickname} 设置新密码（至少 6 位）`); if (pwd) update(u.id, { newPassword: pwd }); }} className="rounded-md px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-50">重置密码</button>
        <button onClick={() => update(u.id, { forceLogout: true })} className="rounded-md px-2 py-1 text-[11px] text-amber-600 hover:bg-amber-50">强制下线</button>
        <button onClick={() => update(u.id, { status: u.status === 1 ? 0 : 1 })} className={cn('rounded-md px-2 py-1 text-[11px]', u.status === 1 ? 'text-rose-500 hover:bg-rose-50' : 'text-emerald-600 hover:bg-emerald-50')}>{u.status === 1 ? '停用' : '启用'}</button>
      </>} />
      <Pagination data={users.data?.pagination} page={page} setPage={setPage} />
    </div>
  </div>;
}

function CommentsAdmin() {
  const [status, setStatus] = React.useState('');
  const [q, setQ] = React.useState('');
  const [page, setPage] = React.useState(1);
  const query = useQuery({ queryKey: ['admin-comments', status, q, page], queryFn: () => api<any>(`/admin/comments?status=${status}&q=${encodeURIComponent(q)}&page=${page}`) });
  const update = async (id: number, value: string) => { try { await patch(`/admin/comments/${id}`, { status: value }); toast.success('已更新'); query.refetch(); } catch (e) { toast.error((e as Error).message); } };
  return <div className="space-y-4"><PageTitle title="评论管理" desc="查看、隐藏或恢复社区评论" />
    <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 dark:border-slate-700"><div className="flex gap-1">{['', 'visible', 'hidden'].map((s) => <button key={s} onClick={() => { setStatus(s); setPage(1); }} className={cn('rounded-md px-2.5 py-2.5 text-[11px] md:py-1.5', status === s ? 'bg-[#eef3ff] text-[#4f7cff]' : 'text-slate-500')}>{s === '' ? '全部' : s === 'visible' ? '正常' : '已隐藏'}</button>)}</div><div className="relative w-full sm:ml-auto sm:w-52"><Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="搜索评论/用户" className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2 text-[11px] md:h-8 dark:border-slate-700 dark:bg-slate-800" /></div></div>
      <AdminTable empty="暂无评论" rows={query.data?.items || []} cols={[
        { key: 'content', label: '评论内容', className: 'max-w-[340px]', render: (c) => <p className="line-clamp-2 text-xs">{c.content}</p> },
        { key: 'nickname', label: '用户', className: 'text-[11px]' },
        { key: 'content_title', label: '所属内容', render: (c) => <Link href={`/detail/${c.content_id}`} target="_blank" className="line-clamp-1 max-w-[180px] text-[10px] text-[#4f7cff]">{c.content_title}</Link> },
        { key: 'status', label: '状态', render: (c) => <StatusBadge status={c.status} /> },
        { key: 'created_at', label: '时间', className: 'whitespace-nowrap text-[10px] text-slate-400', render: (c) => timeAgo(c.created_at), hideMobile: true },
      ]} actions={(c) => <button onClick={() => update(c.id, c.status === 'visible' ? 'hidden' : 'visible')} className="rounded-md px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-50">{c.status === 'visible' ? '隐藏' : '恢复'}</button>} />
      <Pagination data={query.data?.pagination} page={page} setPage={setPage} />
    </div>
  </div>;
}

function ReportsAdmin() {
  const [status, setStatus] = React.useState('');
  const [page, setPage] = React.useState(1);
  const query = useQuery({ queryKey: ['admin-reports', status, page], queryFn: () => api<any>(`/admin/reports?status=${status}&page=${page}`) });
  const handle = async (id: number, value: number) => { try { await patch(`/admin/reports/${id}`, { status: value, handle_note: value === 1 ? '已处理' : '已忽略' }); toast.success('已处理'); query.refetch(); } catch (e) { toast.error((e as Error).message); } };
  return <div className="space-y-4"><PageTitle title="举报处理" desc="及时处理社区举报，维护社区氛围" />
    <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]">
      <div className="flex gap-1 border-b border-slate-100 p-3 dark:border-slate-700">{['', '0', '1'].map((s) => <button key={s} onClick={() => { setStatus(s); setPage(1); }} className={cn('rounded-md px-2.5 py-2.5 text-[11px] md:py-1.5', status === s ? 'bg-[#eef3ff] text-[#4f7cff]' : 'text-slate-500')}>{s === '' ? '全部' : s === '0' ? '待处理' : '已处理'}</button>)}</div>
      <AdminTable empty="暂无举报" rows={query.data?.items || []} cols={[
        { key: 'reporter', label: '举报人', className: 'text-[11px]' },
        { key: 'reason', label: '原因', render: (r) => <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] text-rose-600">{r.reason}</span> },
        { key: 'detail', label: '说明', className: 'max-w-[200px] text-[10px] text-slate-500', render: (r) => r.detail || '-' },
        { key: 'content_title', label: '内容', render: (r) => <Link href={`/detail/${r.target_id}`} target="_blank" className="text-[10px] text-[#4f7cff]">{r.content_title || `#${r.target_id}`}</Link> },
        { key: 'status', label: '状态', render: (r) => <span className={cn('rounded-sm px-1.5 py-0.5 text-[10px]', r.status === 0 ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-500')}>{r.status === 0 ? '待处理' : '已处理'}</span> },
        { key: 'created_at', label: '时间', className: 'whitespace-nowrap text-[10px] text-slate-400', render: (r) => timeAgo(r.created_at), hideMobile: true },
      ]} actions={(r) => r.status === 0 ? <>
        <button onClick={() => handle(r.id, 1)} className="rounded-md px-2 py-1 text-[11px] text-emerald-600 hover:bg-emerald-50">标记处理</button>
        <button onClick={() => handle(r.id, 2)} className="rounded-md px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-50">忽略</button>
      </> : null} />
      <Pagination data={query.data?.pagination} page={page} setPage={setPage} />
    </div>
  </div>;
}

function BottleAdmin() {
  const [status, setStatus] = React.useState('0');
  const [page, setPage] = React.useState(1);
  const query = useQuery({ queryKey: ['admin-bottle', status, page], queryFn: () => api<any>(`/admin/bottle?status=${status}&page=${page}`) });
  const review = async (id: number, value: number) => { try { await patch(`/admin/bottle/${id}`, { status: value }); toast.success(value === 1 ? '已通过，留言墙可见' : '已拒绝'); query.refetch(); } catch (e) { toast.error((e as Error).message); } };
  const remove = async (id: number) => { if (!confirm('确定删除这条留言吗？')) return; try { await del(`/admin/bottle/${id}`); toast.success('已删除'); query.refetch(); } catch (e) { toast.error((e as Error).message); } };
  return <div className="space-y-4"><PageTitle title="留言墙审核" desc="匿名留言先审后发，通过后公开展示且不显示作者" />
    <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]">
      <div className="flex gap-1 border-b border-slate-100 p-3 dark:border-slate-700">{[['0', '待审核'], ['1', '已通过'], ['2', '已拒绝'], ['', '全部']].map(([s, label]) => <button key={s} onClick={() => { setStatus(s); setPage(1); }} className={cn('rounded-md px-2.5 py-2.5 text-[11px] md:py-1.5', status === s ? 'bg-[#eef3ff] text-[#4f7cff]' : 'text-slate-500')}>{label}</button>)}</div>
      <AdminTable empty="暂无留言" rows={query.data?.items || []} cols={[
        { key: 'content', label: '留言内容', className: 'max-w-[360px]', render: (r) => <span className="line-clamp-2 text-[11px] leading-5">{r.content}</span> },
        { key: 'author', label: '发表人（仅后台可见）', className: 'text-[11px]', render: (r) => r.author || '已注销用户' },
        { key: 'status', label: '状态', render: (r) => <span className={cn('rounded-sm px-1.5 py-0.5 text-[10px]', r.status === 0 ? 'bg-amber-50 text-amber-600' : r.status === 1 ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600')}>{r.status === 0 ? '待审核' : r.status === 1 ? '已通过' : '已拒绝'}</span> },
        { key: 'created_at', label: '时间', className: 'whitespace-nowrap text-[10px] text-slate-400', render: (r) => timeAgo(r.created_at), hideMobile: true },
      ]} actions={(r) => <>
        {r.status !== 1 ? <button onClick={() => review(r.id, 1)} className="rounded-md px-2 py-1 text-[11px] text-emerald-600 hover:bg-emerald-50">通过</button> : null}
        {r.status !== 2 ? <button onClick={() => review(r.id, 2)} className="rounded-md px-2 py-1 text-[11px] text-amber-600 hover:bg-amber-50">拒绝</button> : null}
        <button onClick={() => remove(r.id)} className="rounded-md px-2 py-1 text-[11px] text-rose-600 hover:bg-rose-50">删除</button>
      </>} />
      <Pagination data={query.data?.pagination} page={page} setPage={setPage} />
    </div>
  </div>;
}

function Pagination({ data, page, setPage }: { data: any; page: number; setPage: (n: number) => void }) {
  if (!data || data.totalPages <= 1) return <div className="border-t border-slate-100 px-4 py-2 text-[10px] text-slate-400 dark:border-slate-700">共 {data?.total || 0} 条</div>;
  return <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-[10px] text-slate-400 dark:border-slate-700"><span>共 {data.total} 条 · 第 {page}/{data.totalPages} 页</span><div className="flex gap-1"><button disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="上一页" className="grid size-8 place-items-center rounded-md border border-slate-200 disabled:opacity-40 dark:border-slate-700"><ChevronLeft className="size-3.5" /></button><button disabled={page >= data.totalPages} onClick={() => setPage(page + 1)} aria-label="下一页" className="grid size-8 place-items-center rounded-md border border-slate-200 disabled:opacity-40 dark:border-slate-700"><ChevronRight className="size-3.5" /></button></div></div>;
}
type FieldDef = { key: string; label: string; type?: 'text' | 'password' | 'number' | 'textarea' | 'switch' | 'select'; options?: { value: string; label: string }[]; placeholder?: string; full?: boolean; hint?: string; invert?: boolean };

const settingTabs: { key: string; label: string; fields: FieldDef[] }[] = [
  { key: 'site', label: '站点设置', fields: [
    { key: 'site_name', label: '站点名称' }, { key: 'site_browser_title', label: '浏览器标签标题', placeholder: '留空则使用站点名称', hint: '浏览器标签页显示的标题' }, { key: 'site_slogan', label: '站点标语' },
    { key: 'site_description', label: '站点描述', type: 'textarea', full: true }, { key: 'site_keywords', label: 'SEO 关键词', full: true },
    { key: 'site_url', label: '站点地址' }, { key: 'site_icp', label: 'ICP 备案号' }, { key: 'site_police', label: '公安备案号' },
    { key: 'site_licenses', label: '许可证 / 备案清单', type: 'textarea', full: true, placeholder: '每行一项，格式：许可证文本|链接（链接可省略）', hint: '展示在页脚备案区；留空使用内置默认清单，竖线后填该项证照链接' },
    { key: 'profile_default_covers', label: '主页默认封面', type: 'textarea', full: true, placeholder: '每行一个图片 URL，共 3 个', hint: '普通用户的主页背景仅可选这 3 个默认封面或自定义纯色；留空使用内置默认封面' },
    { key: 'site_logo', label: 'Logo 地址' }, { key: 'site_logo_light', label: '浅色 Logo' }, { key: 'site_logo_dark', label: '深色 Logo' },
    { key: 'site_status', label: '站点开放', type: 'switch' }, { key: 'theme_color', label: '主题色' },
    { key: 'card_radius', label: '前台圆角角度', type: 'number', hint: '单位 px，作用于卡片、按钮、搜索框、轮播图、下拉框、弹窗等；0 为直角' },
    { key: 'site_close_notice', label: '维护公告', type: 'textarea', full: true },
    { key: 'home_hero_title', label: '首页标题' }, { key: 'home_hero_desc', label: '首页描述' },
    { key: 'announcement', label: '站点公告', type: 'textarea', full: true },
    { key: 'footer_copyright', label: '版权信息', full: true }, { key: 'footer_email', label: '联系邮箱' },
    { key: 'footer_bilibili', label: 'Bilibili' }, { key: 'footer_xiaohongshu', label: '小红书' },
    { key: 'footer_help', label: '帮助中心' }, { key: 'footer_privacy', label: '隐私政策链接' },
    { key: 'footer_terms', label: '服务条款链接' }, { key: 'footer_contact', label: '联系我们链接' },
  ] },
  { key: 'seo', label: 'SEO 设置', fields: [
    { key: 'site_name', label: '站点标题', full: true, hint: '显示在搜索引擎结果中' },
    { key: 'site_browser_title', label: '浏览器标签标题', full: true, placeholder: '留空则使用站点名称', hint: '浏览器标签页显示的标题；留空自动使用站点名称' },
    { key: 'site_slogan', label: '站点副标题', full: true, hint: '用于首页 slogan 展示' },
    { key: 'site_keywords', label: '站点关键词', full: true, hint: '多个关键词用英文逗号分隔' },
    { key: 'site_description', label: '站点描述', type: 'textarea', full: true, hint: '建议 80-160 字，显示在搜索引擎结果中' },
  ] },
  { key: 'register', label: '注册登录', fields: [
    { key: 'register_enabled', label: '开放注册', type: 'switch' },
    { key: 'captcha_enable', label: '启用验证码', type: 'switch' }, { key: 'captcha_login', label: '登录验证码', type: 'switch' },
    { key: 'password_min_length', label: '密码最小长度', type: 'number' },
    { key: 'password_complex', label: '密码复杂度', type: 'switch' }, { key: 'login_fail_lock', label: '登录失败锁定次数', type: 'number' },
    { key: 'session_timeout', label: '会话有效期（分钟）', type: 'number' },
    { key: 'code_login_enable', label: '邮箱验证码登录', type: 'switch' },
    { key: 'oauth_qq_appid', label: 'QQ 互联 AppID' }, { key: 'oauth_qq_appkey', label: 'QQ 互联 AppKey', type: 'password' },
    { key: 'oauth_qq_callback_domain', label: 'QQ 回调地址（网站回调域）', full: true, placeholder: 'https://www.htmacg.com/login', hint: '必须与 QQ 互联后台「网站回调域」填写的地址完全一致（含协议与路径，如 https://www.htmacg.com/login 或 https://www.htmacg.com/api/auth/oauth/qq/callback）；只填域名时自动补 /api/auth/oauth/qq/callback；不能带端口或 localhost，留空回退站点地址。' },
  ] },
  { key: 'security', label: '内容安全', fields: [
    { key: 'comment_enable', label: '关闭全局评论区', type: 'switch', invert: true, hint: '开启后全站评论区关闭，所有内容均不可评论；单条内容可在内容编辑器中单独开关评论' }, { key: 'like_enable', label: '允许喜欢', type: 'switch' },
    { key: 'favorite_enable', label: '允许收藏', type: 'switch' }, { key: 'share_enable', label: '允许分享', type: 'switch' },
    { key: 'vote_enable', label: '允许投票', type: 'switch' },
    { key: 'post_audit', label: '帖子先审后发', type: 'switch' }, { key: 'article_audit', label: '文章先审后发', type: 'switch' },
    { key: 'video_audit', label: '视频先审后发', type: 'switch' }, { key: 'post_edit_enable', label: '允许编辑', type: 'switch' },
    { key: 'post_delete_enable', label: '允许删除', type: 'switch' }, { key: 'post_edit_window', label: '编辑时限（分钟）', type: 'number' },
    { key: 'comment_max_depth', label: '评论最大层级', type: 'number' }, { key: 'rate_limit_enable', label: '启用频率限制', type: 'switch' },
    { key: 'sensitive_filter_enable', label: '敏感词过滤', type: 'switch' }, { key: 'sensitive_filter_mode', label: '处理方式', type: 'select', options: [{ value: 'reject', label: '拒绝发布' }, { value: 'replace', label: '替换敏感词' }, { value: 'review', label: '转人工审核' }] },
    { key: 'sensitive_filter_min_length', label: '最小检测长度', type: 'number' },
  ] },
  { key: 'mail', label: '邮件设置', fields: [
    { key: 'mail_smtp_host', label: 'SMTP 主机' }, { key: 'mail_smtp_port', label: 'SMTP 端口', type: 'number' },
    { key: 'mail_smtp_secure', label: 'SSL 加密', type: 'switch' }, { key: 'mail_smtp_user', label: 'SMTP 账号' },
    { key: 'mail_smtp_pass', label: 'SMTP 密码', type: 'password' }, { key: 'mail_from', label: '发件地址' },
    { key: 'mail_from_name', label: '发件人名称' },
  ] },
  { key: 'upload', label: '上传设置', fields: [
    { key: 'upload_image_types', label: '图片类型', placeholder: 'jpg,png,gif,webp' }, { key: 'upload_image_max_size', label: '图片大小限制 MB', type: 'number' },
    { key: 'upload_image_max_count', label: '图片数量限制', type: 'number' }, { key: 'upload_video_enable', label: '允许视频', type: 'switch' },
    { key: 'upload_video_max_size', label: '视频大小限制 MB', type: 'number' }, { key: 'upload_date_folders', label: '目录规则', type: 'select', options: [{ value: 'month', label: '按年月' }, { value: 'day', label: '按日期' }] },
    { key: 'image_compress_level', label: '图片压缩', type: 'select', options: [{ value: 'none', label: '不压缩' }, { value: 'low', label: '低' }, { value: 'medium', label: '中' }, { value: 'high', label: '高' }] },
    { key: 'watermark_enable', label: '图片水印', type: 'switch' }, { key: 'watermark_text', label: '水印文字' },
    { key: 'watermark_position', label: '水印位置' }, { key: 'watermark_type', label: '水印类型' },
  ] },
  { key: 'api', label: 'API 接口', fields: [
    { key: 'api_enable', label: '启用开放 API', type: 'switch', hint: '开启后 AI 或脚本才能通过令牌发布、删除内容' },
    { key: 'api_author_uid', label: '发布账号', placeholder: 'UID / 用户名', hint: '必填且账号须存在（支持 FurID / 用户 ID / 用户名）；解析不到时 API 拒绝发布，不会回退超管' },
    { key: 'api_token', label: 'API 令牌', full: true, placeholder: '留空保存后自动生成', hint: '请求头 Authorization: Bearer <令牌>；AI 说明：/api/open/v1/skill（?format=md 返回 Markdown）' },
    { key: 'api_ip_whitelist', label: 'IP 白名单', type: 'textarea', full: true, placeholder: '每行一个 IP 或 CIDR，例如 1.2.3.4 或 10.0.0.0/8；留空表示不限制；支持 # 注释', hint: '仅允许名单内的 IP 调用写接口' },
  ] },
  { key: 'agreement', label: '协议管理', fields: [
    { key: 'agreement_service', label: '服务协议', type: 'textarea', full: true }, { key: 'agreement_privacy', label: '隐私政策', type: 'textarea', full: true },
    { key: 'agreement_rules', label: '社区规则', type: 'textarea', full: true }, { key: 'agreement_cancel', label: '账户注销协议', type: 'textarea', full: true },
  ] },
  { key: 'cache', label: '缓存与其他', fields: [
    { key: 'cache_enable', label: '启用缓存', type: 'switch' }, { key: 'review_strategy', label: '审核策略', type: 'textarea', full: true },
    { key: 'realname_enable', label: '开放实名认证', type: 'switch' }, { key: 'realname_force', label: '强制实名', type: 'switch' },
  ] },
  { key: 'nav', label: '导航标签', fields: [] },
];

function SettingsAdmin() {
  const [tab, setTab] = React.useState('site');
  const query = useQuery({ queryKey: ['admin-settings'], queryFn: () => api<Record<string, string>>('/admin/settings') });
  const [form, setForm] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => { if (query.data) setForm(query.data); }, [query.data]);
  const current = settingTabs.find((t) => t.key === tab)!;
  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const save = async () => {
    setSaving(true);
    try { await patch('/admin/settings', form); toast.success('设置已保存'); query.refetch(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  return <div className="space-y-4"><PageTitle title="系统设置" desc="站点、内容、邮件、存储、API 与协议配置" action={<Button size="sm" variant="admin" onClick={save} disabled={saving}>{saving ? <Loader2 className="animate-spin" /> : <Check />}保存设置</Button>} />
    <div className="grid gap-3 lg:grid-cols-[180px_minmax(0,1fr)]">
      <div className="h-fit rounded-lg border border-slate-200 bg-white p-1.5 max-lg:flex max-lg:gap-1 max-lg:overflow-x-auto dark:border-slate-700 dark:bg-[#212226]">{settingTabs.map((t) => <button key={t.key} onClick={() => setTab(t.key)} className={cn('block w-full rounded-lg px-3 py-2 text-left text-[11px] max-lg:w-auto max-lg:shrink-0 max-lg:whitespace-nowrap max-lg:py-2.5', tab === t.key ? 'bg-[#eef3ff] font-medium text-[#4f7cff]' : 'text-slate-500 hover:bg-slate-50')}>{t.label}</button>)}</div>
      <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-[#212226]">
        {tab === 'seo' ? <h3 className="mb-4 text-[13px] font-semibold text-slate-700 dark:text-slate-200">TDK 设置</h3> : null}
        {query.isLoading ? <p className="py-12 text-center text-xs text-slate-400">加载中...</p> : tab === 'nav' ? <NavBadgesEditor value={form.nav_badges || ''} onChange={(v) => set('nav_badges', v)} /> : <div className="grid gap-4 sm:grid-cols-2">{current.fields.map((field) => <SettingField key={`${tab}-${field.key}`} field={field} value={form[field.key] || ''} onChange={(v) => set(field.key, v)} />)}</div>}
        <div className="mt-5 flex justify-end border-t border-slate-100 pt-4 dark:border-slate-700"><Button size="sm" variant="admin" onClick={save} disabled={saving}>保存当前设置</Button></div>
      </div>
    </div>
  </div>;
}

function SettingField({ field, value, onChange }: { field: FieldDef; value: string; onChange: (v: string) => void }) {
  const rawOn = value === '1' || value === 'true';
  // 缺省时后端默认开启评论（comment_enable=true），反显字段应显示「未关闭」
  const on = field.invert ? !(value === '' ? true : rawOn) : rawOn;
  return (
    <label className={cn('block', field.full && 'sm:col-span-2')}>
      <span className="mb-1.5 block text-[11px] text-slate-500">{field.label}</span>
      {field.type === 'switch' ? (
        <div className="flex h-9 items-center"><Switch checked={on} onCheckedChange={(v) => onChange((field.invert ? !v : v) ? '1' : '0')} /></div>
      ) : field.type === 'textarea' ? (
        <Textarea value={value} onChange={(e) => onChange(e.target.value)} className="min-h-24 border-slate-200 text-xs dark:border-slate-700 dark:bg-slate-800" />
      ) : field.type === 'select' ? (
        <select value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs max-md:h-10 dark:border-slate-700 dark:bg-slate-800">{field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      ) : (
        <Input type={field.type === 'password' ? 'password' : field.type === 'number' ? 'number' : 'text'} value={value} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} className="h-9 border-slate-200 text-xs max-md:h-10 dark:border-slate-700 dark:bg-slate-800" />
      )}
      {field.hint ? <span className="mt-1 block text-[10px] leading-4 text-slate-400">{field.hint}</span> : null}
    </label>
  );
}

/** 导航标签可视化编辑：每个顶部导航项可配 ≤4 字小标签 + 颜色，实时预览，存 settings.nav_badges */
function NavBadgesEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const map = parseNavBadges(value);
  const setBadge = (href: string, patch: { text?: string; color?: string } | null) => {
    const next = { ...map };
    if (!patch) delete next[href];
    else next[href] = { text: patch.text ?? next[href]?.text ?? '', color: patch.color ?? next[href]?.color ?? '#1e80ff' };
    for (const k of Object.keys(next)) if (!next[k].text.trim()) delete next[k];
    onChange(JSON.stringify(next));
  };
  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-5 text-slate-400">为顶部导航标题右上角添加小标签（如「推荐」「NEW」「吐槽」），文字留空即不显示；保存后前台即时生效。</p>
      {NAV_ITEMS.map((item) => {
        const b = map[item.href];
        return (
          <div key={item.href} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
            <span className="relative w-24 shrink-0 text-xs font-medium text-slate-600 dark:text-slate-300">
              {item.label}
              {b?.text ? <span className="absolute -right-2 -top-2 rounded-[4px] px-[5px] py-[1px] text-[9px] font-medium leading-[12px] text-white shadow-sm ring-1 ring-white/40" style={{ backgroundColor: b.color }}>{b.text}</span> : null}
            </span>
            <Input value={b?.text || ''} maxLength={4} placeholder="标签文字（≤4字）" onChange={(e) => setBadge(item.href, { text: e.target.value })} className="h-9 w-40 border-slate-200 text-xs max-md:h-10 dark:border-slate-700 dark:bg-slate-800" />
            <div className="flex items-center gap-1.5">
              {BADGE_COLORS.map((c) => (
                <button key={c.value} type="button" title={c.label} aria-label={`颜色 ${c.label}`} onClick={() => setBadge(item.href, { color: c.value })} className={cn('size-5 rounded-full border-2 transition-transform', (b?.color || '#1e80ff') === c.value ? 'scale-110 border-slate-600 dark:border-white' : 'border-transparent hover:scale-105')} style={{ backgroundColor: c.value }} />
              ))}
            </div>
            {b?.text ? <button type="button" onClick={() => setBadge(item.href, null)} className="ml-auto text-[11px] text-slate-400 transition-colors hover:text-rose-500">清除</button> : null}
          </div>
        );
      })}
    </div>
  );
}

function LogsAdmin() {
  const [page, setPage] = React.useState(1);
  const query = useQuery({ queryKey: ['admin-logs', page], queryFn: () => api<any>(`/admin/logs?page=${page}`) });
  return <div className="space-y-4"><PageTitle title="操作日志" desc="记录管理员的关键操作，便于审计追溯" />
    <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]"><AdminTable empty="暂无日志" rows={query.data?.items || []} cols={[
      { key: 'created_at', label: '时间', className: 'whitespace-nowrap text-[10px] text-slate-400', render: (l) => l.created_at?.replace('T', ' ') },
      { key: 'nickname', label: '操作人', className: 'text-[11px]', render: (l) => l.nickname || l.username || '系统' },
      { key: 'action', label: '动作', render: (l) => <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] text-blue-600">{l.action}</span> },
      { key: 'target', label: '对象', className: 'text-[10px] text-slate-500', render: (l) => <>{l.target_type} {l.target_id || ''}</> },
      { key: 'ip', label: 'IP', className: 'font-mono text-[10px] text-slate-400', hideMobile: true },
    ]} /><Pagination data={query.data?.pagination} page={page} setPage={setPage} /></div>
  </div>;
}

function ReviewAdmin({ kind }: { kind: 'realname' | 'certs' }) {
  const query = useQuery({ queryKey: ['admin-review', kind], queryFn: () => api<any[]>(`/admin/${kind}`) });
  const act = async (id: number, status: string) => { try { await patch(`/admin/${kind}/${id}`, { status, reject_reason: status === 'rejected' ? '材料不完整' : undefined, review_remark: status === 'rejected' ? '材料不完整' : '审核通过' }); toast.success('已处理'); query.refetch(); } catch (e) { toast.error((e as Error).message); } };
  return <div className="space-y-4"><PageTitle title={kind === 'realname' ? '实名认证' : '认证申请'} desc={kind === 'realname' ? '审核用户提交的实名信息' : '审核创作者认证申请'} />
    <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]"><AdminTable empty="暂无申请" rows={query.data || []} cols={[
      { key: 'nickname', label: '用户', className: 'text-[11px]', render: (r) => r.nickname || r.username },
      { key: 'name', label: kind === 'realname' ? '姓名' : '认证类型', className: 'text-[11px]', render: (r) => kind === 'realname' ? `${r.real_name} / ${r.id_no_masked}` : r.template_name },
      { key: 'reason', label: '说明', className: 'max-w-[240px] text-[10px] text-slate-500', render: (r) => r.reason || '-' },
      ...(kind === 'certs' ? [{ key: 'materials', label: '材料', className: 'max-w-[200px] text-[10px] text-slate-500', render: (r: any) => <span className="line-clamp-2 break-all">{r.materials || '-'}</span> }] : []),
      { key: 'status', label: '状态', render: (r) => <span className={cn('rounded-sm px-1.5 py-0.5 text-[10px]', r.status === 'approved' ? 'bg-emerald-50 text-emerald-600' : r.status === 'pending' ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600')}>{r.status}</span> },
      { key: 'created_at', label: '提交时间', className: 'text-[10px] text-slate-400', render: (r) => formatDate(r.created_at), hideMobile: true },
    ]} actions={(r) => r.status === 'pending' ? <>
      <button onClick={() => act(r.id, 'approved')} className="rounded-md px-2 py-1 text-[11px] text-emerald-600 hover:bg-emerald-50">通过</button>
      <button onClick={() => act(r.id, 'rejected')} className="rounded-md px-2 py-1 text-[11px] text-rose-500 hover:bg-rose-50">驳回</button>
    </> : null} /></div>
  </div>;
}

type CrudKind = 'categories' | 'tags' | 'banners' | 'roles' | 'announcements' | 'cert-templates' | 'links';

const crudConfig: Record<CrudKind, { title: string; desc: string; fields: FieldDef[]; columns: { key: string; label: string; render?: (row: any) => React.ReactNode }[] }> = {
  categories: {
    title: '分类管理', desc: '管理帖子、图文与文章分类',
    fields: [
      { key: 'kind', label: '所属模块', type: 'select', options: [{ value: 'post', label: '帖子' }, { value: 'work', label: '图文' }, { value: 'article', label: '文章' }] },
      { key: 'name', label: '分类名称' }, { key: 'slug', label: '分类标识' }, { key: 'description', label: '描述', full: true }, { key: 'icon', label: '图标' }, { key: 'sort', label: '排序', type: 'number' }, { key: 'status', label: '启用', type: 'switch' },
    ],
    columns: [{ key: 'name', label: '分类' }, { key: 'kind', label: '模块', render: (r) => typeName(r.kind === 'post' ? 'post' : r.kind === 'work' ? 'work' : 'article') }, { key: 'slug', label: '标识' }, { key: 'content_count', label: '内容数' }, { key: 'sort', label: '排序' }, { key: 'status', label: '状态', render: (r) => <span className={cn('rounded-sm px-1.5 py-0.5 text-[10px]', r.status ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500')}>{r.status ? '启用' : '停用'}</span> }],
  },
  tags: {
    title: '标签管理', desc: '社区内容标签',
    fields: [{ key: 'name', label: '标签名称' }, { key: 'slug', label: '标签标识' }, { key: 'is_hot', label: '热门', type: 'switch' }],
    columns: [{ key: 'name', label: '标签' }, { key: 'slug', label: '标识' }, { key: 'post_count', label: '内容数' }, { key: 'follow_count', label: '关注' }, { key: 'is_hot', label: '热门', render: (r) => r.is_hot ? '是' : '否' }],
  },
  banners: {
    title: '横幅管理', desc: '论坛 / 图文 / 文章各页轮播与运营位',
    fields: [{ key: 'title', label: '标题' }, { key: 'image', label: '图片地址', full: true }, { key: 'link', label: '跳转链接' }, { key: 'page', label: '所属页面', type: 'select', options: [{ value: 'home', label: '论坛首页' }, { value: 'explore', label: '图文页' }, { value: 'articles', label: '文章页' }] }, { key: 'position', label: '位置', type: 'select', options: [{ value: 'main', label: '左侧大轮播' }, { value: 'side_top', label: '右上小图' }, { value: 'side_bottom', label: '右下小图' }] }, { key: 'sort', label: '排序', type: 'number' }, { key: 'status', label: '启用', type: 'switch' }],
    columns: [{ key: 'title', label: '标题' }, { key: 'image', label: '图片', render: (r) => r.image ? <img src={r.image} alt="" className="h-9 w-16 rounded object-cover" /> : '-' }, { key: 'page', label: '页面', render: (r) => ({ home: '论坛', explore: '图文', articles: '文章' } as Record<string, string>)[r.page || 'home'] || r.page }, { key: 'position', label: '位置' }, { key: 'sort', label: '排序' }, { key: 'status', label: '状态', render: (r) => r.status ? '启用' : '停用' }],
  },
  roles: {
    title: '角色权限', desc: '后台角色与数据范围',
    fields: [{ key: 'code', label: '角色代码' }, { key: 'name', label: '角色名称' }, { key: 'data_scope', label: '数据范围', type: 'select', options: [{ value: 'self', label: '仅本人' }, { value: 'department', label: '本部门' }, { value: 'all', label: '全部' }] }, { key: 'remark', label: '备注', full: true }, { key: 'permissions', label: '权限（JSON 数组）', type: 'textarea', full: true }],
    columns: [{ key: 'name', label: '角色' }, { key: 'code', label: '代码' }, { key: 'data_scope', label: '数据范围' }, { key: 'user_count', label: '成员' }, { key: 'status', label: '状态', render: (r) => r.status ? '启用' : '停用' }],
  },
  announcements: {
    title: '公告管理', desc: '站点公告与通知',
    fields: [{ key: 'title', label: '公告标题' }, { key: 'content', label: '公告内容', type: 'textarea', full: true }, { key: 'status', label: '发布', type: 'switch' }],
    columns: [{ key: 'title', label: '标题' }, { key: 'content', label: '内容', render: (r) => <span className="line-clamp-1 max-w-[360px] text-[10px] text-slate-500">{r.content}</span> }, { key: 'status', label: '状态', render: (r) => r.status ? '已发布' : '草稿' }, { key: 'created_at', label: '时间', render: (r) => formatDate(r.created_at) }],
  },
  links: {
    title: '友情链接', desc: '审核站点友链申请与维护展示顺序',
    fields: [{ key: 'name', label: '站点名称' }, { key: 'sort', label: '排序', type: 'number' }, { key: 'url', label: '站点地址', full: true }, { key: 'logo', label: 'Logo 地址', full: true }, { key: 'description', label: '简介', full: true }, { key: 'status', label: '审核状态', type: 'select', options: [{ value: 'pending', label: '待审核' }, { value: 'approved', label: '已通过' }, { value: 'rejected', label: '已拒绝' }] }],
    columns: [{ key: 'logo', label: 'Logo', render: (r) => r.logo ? <img src={r.logo} alt="" className="size-8 rounded border border-slate-200 bg-white object-contain p-0.5" /> : '-' }, { key: 'name', label: '站点' }, { key: 'url', label: '地址', render: (r) => <span className="block max-w-[220px] truncate text-[10px] text-slate-500">{r.url}</span> }, { key: 'sort', label: '排序' }, { key: 'status', label: '状态', render: (r) => <span className={cn('rounded-sm px-1.5 py-0.5 text-[10px]', r.status === 'approved' ? 'bg-emerald-50 text-emerald-600' : r.status === 'pending' ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-500')}>{r.status === 'approved' ? '已通过' : r.status === 'pending' ? '待审核' : '已拒绝'}</span> }, { key: 'created_at', label: '申请时间', render: (r) => formatDate(r.created_at) }],
  },
  'cert-templates': {
    title: '认证模板', desc: '创作者认证类型与申请条件',
    fields: [{ key: 'name', label: '模板名称' }, { key: 'code', label: '模板代码' }, { key: 'category', label: '分类' }, { key: 'color', label: '标识颜色' }, { key: 'icon', label: '图标地址', full: true }, { key: 'description', label: '描述', full: true }, { key: 'requirement', label: '申请条件', type: 'textarea', full: true }, { key: 'need_materials', label: '需要材料', type: 'switch' }, { key: 'sort', label: '排序', type: 'number' }, { key: 'status', label: '启用', type: 'switch' }],
    columns: [{ key: 'name', label: '模板' }, { key: 'code', label: '代码' }, { key: 'category', label: '分类' }, { key: 'need_materials', label: '材料', render: (r) => r.need_materials ? '需要' : '不需要' }, { key: 'status', label: '状态', render: (r) => r.status ? '启用' : '停用' }],
  },
};

function CrudAdmin({ kind }: { kind: CrudKind }) {
  const config = crudConfig[kind];
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<any>(null);
  const [form, setForm] = React.useState<Record<string, any>>({});
  const query = useQuery({ queryKey: ['admin-crud', kind], queryFn: () => api<any[]>(`/admin/${kind}`) });
  const start = (row?: any) => {
    setEditing(row || null);
    const initial: Record<string, any> = {};
    for (const field of config.fields) initial[field.key] = row ? (row[field.key] ?? (field.type === 'switch' ? false : '')) : (field.type === 'switch' ? true : field.type === 'select' ? field.options?.[0]?.value : '');
    if (kind === 'roles') initial.permissions = JSON.stringify(row?.permissions || [], null, 2);
    setForm(initial); setOpen(true);
  };
  const save = async () => {
    try {
      const payload = { ...form };
      if (kind === 'roles') { try { payload.permissions = JSON.parse(form.permissions || '[]'); } catch { return toast.error('权限 JSON 格式不正确'); } }
      if (editing) await patch(`/admin/${kind}/${editing.id}`, payload); else await post(`/admin/${kind}`, payload);
      toast.success('保存成功'); setOpen(false); query.refetch();
    } catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (id: number) => { if (!confirm('确定删除吗？')) return; try { await del(`/admin/${kind}/${id}`); toast.success('已删除'); query.refetch(); } catch (e) { toast.error((e as Error).message); } };
  return <div className="space-y-4"><PageTitle title={config.title} desc={config.desc} action={<Button size="sm" variant="admin" onClick={() => start()}><PenLine className="size-3.5" />新增</Button>} />
    <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]"><AdminTable empty="暂无数据" rows={query.data || []} cols={config.columns.map((c) => ({ key: c.key, label: c.label, className: 'text-[11px]', render: c.render ? (r: any) => c.render!(r) : undefined }))} actions={(row) => <>
      <button onClick={() => start(row)} className="rounded-md px-2 py-1 text-[11px] text-[#4f7cff] hover:bg-blue-50">编辑</button>
      {kind !== 'roles' || !row.is_builtin ? <button onClick={() => remove(row.id)} className="rounded-md px-2 py-1 text-[11px] text-rose-500 hover:bg-rose-50">删除</button> : null}
    </>} /></div>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-lg max-md:bottom-0 max-md:left-0 max-md:top-auto max-md:max-h-[92dvh] max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-lg"><DialogTitle>{editing ? '编辑' : '新增'}{config.title}</DialogTitle><div className="grid max-h-[60vh] gap-3 overflow-y-auto pr-1 max-md:max-h-[62dvh] sm:grid-cols-2">{config.fields.map((field) => <div key={field.key} className={cn(field.full && 'sm:col-span-2')}><label className="mb-1 block text-[11px] text-slate-500">{field.label}</label>{field.type === 'switch' ? <Switch checked={!!form[field.key]} onCheckedChange={(v) => setForm({ ...form, [field.key]: v })} /> : field.type === 'textarea' ? <Textarea value={form[field.key] ?? ''} onChange={(e) => setForm({ ...form, [field.key]: e.target.value })} className="min-h-20 text-xs" /> : field.type === 'select' ? <select value={form[field.key] ?? ''} onChange={(e) => setForm({ ...form, [field.key]: e.target.value })} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs max-md:h-10 dark:border-slate-700 dark:bg-slate-800">{field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select> : <Input type={field.type === 'number' ? 'number' : 'text'} value={form[field.key] ?? ''} onChange={(e) => setForm({ ...form, [field.key]: e.target.value })} className="h-9 text-xs max-md:h-10" />}</div>)}</div><div className="flex justify-end gap-2 max-md:grid max-md:grid-cols-2"><Button variant="outline" size="sm" onClick={() => setOpen(false)} className="max-md:h-10">取消</Button><Button size="sm" variant="admin" onClick={save} className="max-md:h-10">保存</Button></div></DialogContent></Dialog>
  </div>;
}

function SensitiveAdmin() {
  const query = useQuery({ queryKey: ['admin-sensitive'], queryFn: () => api<any[]>('/admin/sensitive') });
  const [word, setWord] = React.useState('');
  const add = async () => { if (!word.trim()) return; try { await post('/admin/sensitive', { words: word.split(/[,，\n]/) }); setWord(''); query.refetch(); toast.success('已添加'); } catch (e) { toast.error((e as Error).message); } };
  const remove = async (id: number) => { try { await del(`/admin/sensitive/${id}`); query.refetch(); } catch (e) { toast.error((e as Error).message); } };
  return <div className="space-y-4"><PageTitle title="敏感词" desc="用于内容发布与评论的安全过滤" />
    <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#212226]"><div className="flex gap-2"><Input value={word} onChange={(e) => setWord(e.target.value)} placeholder="输入敏感词，多个用逗号分隔" className="h-9 border-slate-200 text-xs" /><Button size="sm" variant="admin" onClick={add}>添加</Button></div><div className="mt-4 flex flex-wrap gap-2">{(query.data || []).map((item: any) => <span key={item.id} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 dark:bg-slate-700 dark:text-slate-300">{item.word}<button onClick={() => remove(item.id)} className="text-slate-400 hover:text-rose-500"><X className="size-3" /></button></span>)}</div>{!query.data?.length ? <Empty text="暂无敏感词" /> : null}</div>
  </div>;
}
function MediaAdmin() {
  const [kind, setKind] = React.useState('');
  const query = useQuery({ queryKey: ['admin-media', kind], queryFn: () => api<any>(`/admin/media?kind=${kind}`) });
  const remove = async (id: number) => { if (!confirm('删除这条媒体记录？')) return; try { await del(`/admin/media/${id}`); toast.success('已删除'); query.refetch(); } catch (e) { toast.error((e as Error).message); } };
  return <div className="space-y-4"><PageTitle title="媒体库" desc="管理用户上传的图片与视频" /><div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-[#212226]"><div className="flex gap-1">{['', 'image', 'video'].map((k) => <button key={k} onClick={() => setKind(k)} className={cn('rounded-md px-2.5 py-2.5 text-[11px] md:py-1.5', kind === k ? 'bg-[#eef3ff] text-[#4f7cff]' : 'text-slate-500')}>{k === '' ? '全部' : k === 'image' ? '图片' : '视频'}</button>)}</div><div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-7">{(query.data?.items || []).map((m: any) => <div key={m.id} className="group relative overflow-hidden rounded-lg border border-slate-100 bg-slate-50 dark:border-slate-700"><div className="aspect-square">{m.kind === 'video' ? <video src={m.url} preload="metadata" muted playsInline onLoadedMetadata={previewFrame} className="size-full object-cover" /> : <img src={m.url} alt={m.name} className="size-full object-cover" />}</div><div className="p-1.5"><p className="truncate text-[10px] text-slate-500">{m.name}</p></div><button onClick={() => remove(m.id)} aria-label="删除媒体" className="absolute right-1 top-1 rounded bg-black/60 p-1.5 text-white opacity-100 md:opacity-0 md:group-hover:opacity-100"><Trash2 className="size-3" /></button></div>)}</div>{!query.data?.items?.length ? <Empty text="暂无媒体" /> : null}</div></div>;
}

function MessagesAdmin() {
  const query = useQuery({ queryKey: ['admin-messages'], queryFn: () => api<any[]>('/admin/messages') });
  return <div className="space-y-4"><PageTitle title="私信管理" desc="查看社区私信会话（只读）" /><div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]"><AdminTable empty="暂无私信会话" rows={query.data || []} cols={[
      { key: 'id', label: '会话', className: 'text-[11px]', render: (c) => `#${c.id}` },
      { key: 'members', label: '成员', className: 'text-[11px]', render: (c) => c.members || '-' },
      { key: 'message_count', label: '消息数', className: 'text-[11px]' },
      { key: 'last_message', label: '最近消息', className: 'max-w-[320px] truncate text-[10px] text-slate-500', render: (c) => c.last_message || '-' },
      { key: 'updated_at', label: '更新时间', className: 'text-[10px] text-slate-400', render: (c) => timeAgo(c.updated_at), hideMobile: true },
    ]} /></div></div>;
}

function VotesAdmin() {
  const query = useQuery({ queryKey: ['admin-votes'], queryFn: () => api<any[]>('/admin/votes') });
  const remove = async (id: number) => { if (!confirm('删除该投票？')) return; try { await del(`/admin/votes/${id}`); toast.success('已删除'); query.refetch(); } catch (e) { toast.error((e as Error).message); } };
  return <div className="space-y-4"><PageTitle title="投票管理" desc="管理帖子内投票" /><div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]"><AdminTable empty="暂无投票" rows={query.data || []} cols={[
      { key: 'question', label: '问题', className: 'text-[11px]' },
      { key: 'content_title', label: '所属内容', className: 'text-[10px] text-slate-500' },
      { key: 'option_count', label: '选项', className: 'text-[11px]' },
      { key: 'total_votes', label: '总票数', className: 'text-[11px]' },
      { key: 'deadline', label: '截止时间', className: 'text-[10px] text-slate-400', render: (v) => v.deadline ? formatDate(v.deadline) : '不限', hideMobile: true },
    ]} actions={(v) => <button onClick={() => remove(v.id)} className="rounded-md px-2 py-1 text-[11px] text-rose-500 hover:bg-rose-50">删除</button>} /></div></div>;
}

function AdminsAdmin() {
  const query = useQuery({ queryKey: ['admin-admins'], queryFn: () => api<any[]>('/admin/admins') });
  return <div className="space-y-4"><PageTitle title="管理员列表" desc="拥有后台权限的账号" /><div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]"><AdminTable empty="暂无管理员" rows={query.data || []} cols={[
      { key: 'nickname', label: '管理员', render: (a) => <div className="flex items-center gap-2"><UserAvatar user={a} size={28} /><div><p className="text-xs font-medium">{a.nickname}</p><p className="text-[10px] text-slate-400">@{a.username}</p></div></div> },
      { key: 'role', label: '角色', className: 'text-[11px]', render: (a) => a.admin_role?.name },
      { key: 'action_count', label: '操作次数', className: 'text-[11px]' },
      { key: 'status', label: '状态', render: (a) => <span className={cn('rounded-sm px-1.5 py-0.5 text-[10px]', a.status === 1 ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600')}>{a.status === 1 ? '正常' : '停用'}</span> },
      { key: 'last_login_at', label: '最近登录', className: 'text-[10px] text-slate-400', render: (a) => a.last_login_at ? formatDate(a.last_login_at) : '-', hideMobile: true },
    ]} /></div></div>;
}

function NotificationsAdmin() {
  const [form, setForm] = React.useState({ title: '', content: '' });
  const query = useQuery({ queryKey: ['admin-notifications'], queryFn: () => api<any[]>('/admin/notifications') });
  const send = async () => {
    if (!form.title.trim() || !form.content.trim()) return toast.error('请填写标题和内容');
    if (!confirm('确认向全部用户发送通知？')) return;
    try { const r = await post<{ count: number }>('/admin/broadcast', form); toast.success(`已发送给 ${r.count} 位用户`); setForm({ title: '', content: '' }); query.refetch(); } catch (e) { toast.error((e as Error).message); }
  };
  return <div className="space-y-4"><PageTitle title="通知管理" desc="查看系统通知并向全部用户广播" /><div className="grid gap-4 lg:grid-cols-[1fr_1.5fr]"><div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#212226]"><h3 className="text-[13px] font-semibold">发送系统通知</h3><div className="mt-3 space-y-3"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="通知标题" className="h-9 border-slate-200 text-xs" /><Textarea value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder="通知内容" className="min-h-24 border-slate-200 text-xs" /><Button size="sm" variant="admin" onClick={send}>发送广播</Button></div></div><div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]"><div className="overflow-x-auto"><table className="admin-table"><thead><tr><th>用户</th><th>标题</th><th>内容</th><th>时间</th></tr></thead><tbody>{(query.data || []).map((n: any) => <tr key={n.id}><td className="text-[10px]">{n.nickname || n.username || '-'}</td><td className="text-[11px]">{n.title}</td><td className="max-w-[220px] truncate text-[10px] text-slate-500">{n.content}</td><td className="text-[10px] text-slate-400">{timeAgo(n.created_at)}</td></tr>)}</tbody></table>{!query.data?.length ? <Empty text="暂无通知" /> : null}</div></div></div></div>;
}
function AdminProfile() {
  const { user, setUser, refresh } = useAuth();
  const [form, setForm] = React.useState<any>({});
  const [pwd, setPwd] = React.useState({ currentPassword: '', newPassword: '' });
  React.useEffect(() => { if (user) setForm({ nickname: user.nickname, email: user.email || '', phone: user.phone || '', bio: user.bio || '' }); }, [user]);
  const save = async () => { try { const u = await patch<any>('/me/profile', form); setUser(u); await refresh(); toast.success('资料已保存'); } catch (e) { toast.error((e as Error).message); } };
  const change = async () => { try { await patch('/me/password', pwd); toast.success('密码已修改'); setPwd({ currentPassword: '', newPassword: '' }); } catch (e) { toast.error((e as Error).message); } };
  return <div className="space-y-4"><PageTitle title="个人中心" desc="管理员个人资料与密码" /><div className="grid gap-4 lg:grid-cols-2"><div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-[#212226]"><div className="flex items-center gap-3"><UserAvatar user={user} size={52} /><div><p className="text-sm font-semibold">{user?.nickname}</p><p className="text-[10px] text-slate-400">@{user?.username} · UID {user?.fur_id}</p></div></div><div className="mt-4 space-y-3"><label className="block text-[11px] text-slate-500">昵称<Input value={form.nickname || ''} onChange={(e) => setForm({ ...form, nickname: e.target.value })} className="mt-1 h-9 text-xs" /></label><label className="block text-[11px] text-slate-500">邮箱<Input value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 h-9 text-xs" /></label><label className="block text-[11px] text-slate-500">手机号<Input value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1 h-9 text-xs" /></label><label className="block text-[11px] text-slate-500">简介<Textarea value={form.bio || ''} onChange={(e) => setForm({ ...form, bio: e.target.value })} className="mt-1 min-h-20 text-xs" /></label><Button size="sm" variant="admin" onClick={save}>保存资料</Button></div></div><div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-[#212226]"><h3 className="text-[13px] font-semibold">修改密码</h3><div className="mt-4 max-w-sm space-y-3"><Input type="password" value={pwd.currentPassword} onChange={(e) => setPwd({ ...pwd, currentPassword: e.target.value })} placeholder="当前密码" className="h-9 text-xs" /><Input type="password" value={pwd.newPassword} onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })} placeholder="新密码（至少 6 位）" className="h-9 text-xs" /><Button size="sm" variant="admin" onClick={change}>修改密码</Button></div></div></div></div>;
}