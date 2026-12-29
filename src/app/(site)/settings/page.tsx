'use client';
import { apiFetch } from '@/lib/client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ChevronRight, X } from 'lucide-react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/components/auth-provider';
import { UserAvatar } from '@/components/user-avatar';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, patch } from '@/lib/client';
import type { User } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useSettingsDialog } from '@/components/site/settings-dialog';
import { AvatarPickerDialog } from '@/components/site/avatar-picker-dialog';
import { CloudDrivePicker } from '@/components/site/cloud-drive-picker';
import { ProfileCoverPicker } from '@/components/site/profile-cover-picker';
import { useSite } from '@/components/site-provider';
import { ChangePasswordDialog } from '@/components/site/change-password-dialog';
import { EmailBindDialog } from '@/components/site/email-bind-dialog';
import { useLoginDialog } from '@/components/site/login-dialog';
import { SettingsPageSkeleton } from '@/components/skeletons';
import { isCreatorUser } from '@/lib/roles';

type EditKey = 'nickname' | 'birthday' | 'bio' | 'tags';
const EDIT_TITLES: Record<EditKey, string> = { nickname: '修改昵称', birthday: '修改生日', bio: '修改简介', tags: '个性标签' };

export default function SettingsPage() {
  const { user, loading, setUser, refresh, logout } = useAuth();
  const router = useRouter();
  const [form, setForm] = React.useState<any>({});
  const [saving, setSaving] = React.useState(false);
  const [editKey, setEditKey] = React.useState<EditKey | null>(null);
  const [editValue, setEditValue] = React.useState('');
  const [tags, setTags] = React.useState<string[]>([]);
  const [tagInput, setTagInput] = React.useState('');
  const [pwdOpen, setPwdOpen] = React.useState(false);
  const [emailOpen, setEmailOpen] = React.useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = React.useState(false);
  const [coverDriveOpen, setCoverDriveOpen] = React.useState(false);
  const [dark, setDark] = React.useState(false);
  const coverInput = React.useRef<HTMLInputElement>(null);
  const site = useSite();
  const maxMb = site?.upload?.imageMaxSize ?? 10;
  React.useEffect(() => { const on = document.documentElement.classList.contains('dark'); setDark(on); }, []);
  const toggleDark = (on: boolean) => { setDark(on); document.documentElement.classList.toggle('dark', on); localStorage.setItem('isvrc_theme', on ? 'dark' : 'light'); };
  const { openLogin } = useLoginDialog();
  // 需登录页面：未登录直接唤起登录弹窗（每次进入只弹一次，关闭后不立即重弹）
  const askedLogin = React.useRef(false);
  React.useEffect(() => {
    if (loading) return;
    if (user) { askedLogin.current = false; return; }
    if (askedLogin.current) return;
    askedLogin.current = true;
    openLogin('/settings');
  }, [loading, openLogin, user]);
  React.useEffect(() => { if (user) setForm({ ...user, birthday: (user as any).birthday || '' }); }, [user]);
  const { openSettings } = useSettingsDialog();
  const oauthQuery = useQuery({
    queryKey: ['me-oauth'],
    queryFn: () => api<{ configured: boolean; bound: boolean; qqAvatar: string | null }>('/me/oauth'),
    enabled: Boolean(user),
    staleTime: 0,
  });
  const oauthHandled = React.useRef(false);
  // QQ 绑定回跳：提示结果、刷新绑定状态；PC 端直接唤起「账户设置」并回到首页（保持设置弹窗全局打开）
  React.useEffect(() => {
    if (loading || !user || oauthHandled.current) return;
    const sp = new URLSearchParams(window.location.search);
    const result = sp.get('oauth');
    const err = sp.get('oauth_error');
    if (!result && !err) return;
    oauthHandled.current = true;
    if (err) toast.error(err);
    if (result === 'qq_bound') { toast.success('QQ 绑定成功'); void refresh(); }
    const clean = new URL(window.location.href);
    clean.searchParams.delete('oauth');
    clean.searchParams.delete('oauth_error');
    window.history.replaceState({}, '', clean.pathname + clean.search);
    if (window.matchMedia('(min-width: 768px)').matches) {
      openSettings('account');
      router.replace('/');
    }
  }, [loading, user, refresh, openSettings, router]);
  React.useEffect(() => {
    if (!user || oauthHandled.current) return;
    if (window.matchMedia('(min-width: 768px)').matches) {
      const sp = new URLSearchParams(window.location.search);
      if (sp.has('oauth') || sp.has('oauth_error')) return;
      openSettings();
      router.replace('/');
    }
  }, [user, openSettings, router]);
  if (!user) return <SettingsPageSkeleton />;
  const set = (key: string, value: any) => setForm((f: any) => ({ ...f, [key]: value }));
  const save = async () => {
    setSaving(true);
    try {
      const updated = await patch<User>('/me/profile', form);
      setUser(updated); await refresh(); toast.success('资料已保存');
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  const upload = async (file: File, key: 'avatar' | 'cover') => {
    if (file.size > maxMb * 1024 * 1024) { toast.error(`图片不能超过 ${maxMb}MB（跟随后台媒体设置）`); return; }
    const fd = new FormData(); fd.append('file', file);
    try {
      const res = await apiFetch('/api/upload', { method: 'POST', credentials: 'include', body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      set(key, json.data.url); toast.success(key === 'avatar' ? '头像已上传，请保存' : '封面已上传，请保存');
    } catch (e) { toast.error((e as Error).message); }
  };
  const openEdit = (key: EditKey) => {
    if (key === 'tags') { setTags(String(form.user_tags || '').split(/[,，]/).map((s: string) => s.trim()).filter(Boolean)); setTagInput(''); }
    else setEditValue(key === 'nickname' ? form.nickname || '' : key === 'birthday' ? form.birthday || '' : form.bio || '');
    setEditKey(key);
  };
  const addTag = () => {
    const t = tagInput.trim().slice(0, 8);
    if (!t) return;
    if (tags.includes(t)) return toast.error('标签已存在');
    if (tags.length >= 10) return toast.error('最多 10 个标签');
    setTags([...tags, t]); setTagInput('');
  };
  const confirmEdit = () => {
    if (!editKey) return;
    if (editKey === 'tags') set('user_tags', tags.join(','));
    else set(editKey, editValue);
    setEditKey(null);
  };
  const doLogout = async () => { await logout(); router.push('/'); };
  const qqConfigured = Boolean(oauthQuery.data?.configured ?? site?.features.oauthQq);
  const qqBound = Boolean(oauthQuery.data?.bound);
  const pickAvatar = (url: string, source: 'qq' | 'custom' | 'default' = 'custom') => {
    set('avatar', url);
    set('avatar_source', source);
    toast.success(source === 'qq' ? '已切换为 QQ 头像，请保存' : source === 'default' ? '已切换为默认头像，请保存' : '头像已更新，请保存');
  };
  const bound = (v: string) => v ? <span className="chip bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">已绑定</span> : <span className="chip bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400">未绑定</span>;
  return (
    <>
      <div className="mobile-settings md:hidden">
      <input ref={coverInput} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f, 'cover'); e.target.value = ''; }} />
      <header className="sticky top-0 z-30 grid min-h-12 grid-cols-[1fr_auto_1fr] items-center border-b border-border bg-card px-3 pt-[env(safe-area-inset-top)]">
        <button onClick={() => router.push('/mine')} aria-label="返回" className="-ml-2 grid size-11 place-items-center justify-self-start rounded-md text-secondary-foreground active:bg-muted"><ArrowLeft className="size-5" /></button>
        <h1 className="text-base font-semibold">资料设置</h1>
        <button onClick={save} disabled={saving} className="-mr-1 inline-flex min-h-11 items-center justify-self-end px-2 text-sm font-medium text-primary disabled:opacity-50 active:opacity-70">{saving ? '保存中...' : '保存'}</button>
      </header>

      <div className="space-y-3 px-3 pt-3">
      <section className="card-surface overflow-hidden">
        <p className="border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-secondary-foreground">基本资料</p>
        <div className="divide-y divide-border">
          <Cell label="头像" onClick={() => setAvatarPickerOpen(true)}><UserAvatar user={form} size={40} /><Arrow /></Cell>
          <Cell label="昵称" value={form.nickname || '未设置'} onClick={() => openEdit('nickname')}><Arrow /></Cell>
          <div className="flex items-center gap-2 px-3 py-2">
            <span className="shrink-0 text-[13px]">性别</span>
            <div className="ml-auto flex gap-1.5">
              <GenderChip active={form.gender === 1} onClick={() => set('gender', 1)}>♂ 男</GenderChip>
              <GenderChip active={form.gender === 2} onClick={() => set('gender', 2)}>♀ 女</GenderChip>
              <GenderChip active={!form.gender} onClick={() => set('gender', 0)}>保密</GenderChip>
            </div>
          </div>
          <Cell label="生日" value={form.birthday || '未设置'} onClick={() => openEdit('birthday')}><Arrow /></Cell>
          <Cell label="简介" value={form.bio || '未设置'} onClick={() => openEdit('bio')}><Arrow /></Cell>
          <Cell label="标签" value={tagsPreview(form.user_tags) || '添加个性标签'} onClick={() => openEdit('tags')}><Arrow /></Cell>
          <div className="px-3 py-2.5">
            <p className="text-sm">主页背景</p>
            <div className="mt-2">
              <ProfileCoverPicker value={String(form.cover || '')} onChange={(v) => set('cover', v)} isCreator={isCreatorUser(user)} maxMb={maxMb} onUpload={() => coverInput.current?.click()} onDrive={() => setCoverDriveOpen(true)} />
            </div>
          </div>
        </div>
      </section>

      <section className="card-surface overflow-hidden">
        <p className="border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-secondary-foreground">账号信息</p>
        <div className="divide-y divide-border">
          <Cell label="账号UID" value={'#' + (form.fur_id || '')} />
          <Cell label="用户名" value={form.username || ''} />
          {isCreatorUser(user)
            ? <Cell label="云盘" value="管理我的图片与视频" href="/settings/cloud"><Arrow /></Cell>
            : <Cell label="创作者认证" value="申请认证解锁云盘" href="/settings/creator"><Arrow /></Cell>}
        </div>
      </section>

      <section className="card-surface overflow-hidden">
        <p className="border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-secondary-foreground">账户安全</p>
        <div className="divide-y divide-border">
          <Cell label="邮箱" value={form.email || '未绑定'} onClick={() => setEmailOpen(true)}>
            {qqBound && !form.email ? <span className="text-xs font-medium text-primary">绑定 QQ 邮箱</span> : bound(form.email)}
            <Arrow />
          </Cell>
          <Cell label="密码" value="修改登录密码" onClick={() => setPwdOpen(true)}><Arrow /></Cell>
          <Cell label="实名认证" value={(user as any).realname_status === 2 ? '已认证' : '未开启'} href="/settings/realname"><Arrow /></Cell>
        </div>
      </section>

      <section className="card-surface overflow-hidden">
        <p className="border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-secondary-foreground">社交账号绑定</p>
        <div className="divide-y divide-border">
          <div className="flex items-center gap-3 px-3 py-2.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-md bg-[#12b7f5]"><img src="/old/qq.svg" alt="" className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm">QQ</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{qqBound ? '已绑定，可使用 QQ 快捷登录' : '绑定后可使用 QQ 快捷登录'}</p>
            </div>
            {qqBound ? (
              <Button variant="outline" size="sm" className="max-md:h-9" disabled>已绑定</Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="max-md:h-9"
                disabled={!qqConfigured || oauthQuery.isLoading}
                onClick={() => { if (qqConfigured) window.location.href = '/api/auth/oauth/qq/authorize?mode=bind'; }}
              >
                {oauthQuery.isLoading ? '加载中…' : qqConfigured ? '绑定' : '未开放'}
              </Button>
            )}
          </div>
        </div>
      </section>

      <section className="card-surface overflow-hidden">
        <p className="border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-secondary-foreground">隐私设置</p>
        <div className="divide-y divide-border">
          <Toggle label="隐藏喜欢列表" desc="开启后其他人无法看到你喜欢的内容" checked={!!form.hide_likes} onChange={(v) => set('hide_likes', v)} />
          <Toggle label="隐藏关注列表" desc="开启后其他人无法看到你关注了谁" checked={!!form.hide_following} onChange={(v) => set('hide_following', v)} />
          <Toggle label="隐藏粉丝列表" desc="开启后其他人无法看到你的粉丝" checked={!!form.hide_followers} onChange={(v) => set('hide_followers', v)} />
          <Toggle label="隐藏收藏列表" desc="开启后其他人无法在你的主页看到你的收藏" checked={!!form.hide_favorites} onChange={(v) => set('hide_favorites', v)} />
          <Toggle label="隐藏我的发布" desc="其他人无法在你的主页看到发布内容" checked={!!form.hide_status} onChange={(v) => set('hide_status', v)} />
          <Toggle label="限制陌生人私信" desc="仅允许关注的人给你发私信" checked={!!form.limit_stranger_dm} onChange={(v) => set('limit_stranger_dm', v)} />
        </div>
      </section>

      <section className="card-surface overflow-hidden">
        <p className="border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-secondary-foreground">通知设置</p>
        <div className="divide-y divide-border">
          <Toggle label="私信" desc="新私信与约稿沟通" checked={form.notify_message !== 0} onChange={(v) => set('notify_message', v)} />
          <Toggle label="点赞" desc="作品和动态收到新的喜欢" checked={form.notify_like !== 0} onChange={(v) => set('notify_like', v)} />
          <Toggle label="评论与回复" desc="评论、回复和提及你的消息" checked={form.notify_comment !== 0} onChange={(v) => set('notify_comment', v)} />
          <Toggle label="系统消息" desc="账号安全与重要站内通知" checked={form.notify_system !== 0} onChange={(v) => set('notify_system', v)} />
        </div>
      </section>

      <section className="card-surface overflow-hidden">
        <p className="border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-secondary-foreground">外观设置</p>
        <div className="divide-y divide-border">
          <Toggle label="夜间模式" desc="深色界面，夜间浏览更省眼" checked={dark} onChange={toggleDark} />
        </div>
      </section>

      <section className="card-surface overflow-hidden">
        <div className="divide-y divide-border">
          <Cell label="我的举报" value="查看受理进度" href="/settings/reports"><Arrow /></Cell>
          <Cell label="协议与规则" value="查看" href="/settings/agreement"><Arrow /></Cell>
        </div>
      </section>

      <section className="card-surface overflow-hidden">
        <button onClick={doLogout} className="w-full py-3.5 text-center text-sm font-medium text-rose-600 active:bg-muted">退出登录</button>
      </section>
      </div>

    </div>
      <Dialog open={editKey !== null} onOpenChange={(o) => !o && setEditKey(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>{editKey ? EDIT_TITLES[editKey] : ''}</DialogTitle></DialogHeader>
          {editKey === 'nickname' ? <Input value={editValue} onChange={(e) => setEditValue(e.target.value)} maxLength={30} placeholder="请输入昵称" /> : null}
          {editKey === 'birthday' ? <Input type="date" value={editValue} onChange={(e) => setEditValue(e.target.value)} /> : null}
          {editKey === 'bio' ? <Textarea value={editValue} onChange={(e) => setEditValue(e.target.value)} maxLength={255} className="min-h-20" placeholder="介绍一下自己" /> : null}
          {editKey === 'tags' ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => <span key={t} className="chip inline-flex items-center gap-1 bg-muted text-foreground/80">{t}<button onClick={() => setTags(tags.filter((x) => x !== t))} aria-label={`删除标签${t}`} className="p-0.5 text-muted-foreground hover:text-foreground"><X className="size-3" /></button></span>)}
              </div>
              <div className="flex gap-2">
                <Input value={tagInput} onChange={(e) => setTagInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }} maxLength={8} placeholder="输入标签，回车添加" className="h-8 text-xs" />
                <Button variant="outline" size="sm" onClick={addTag}>添加</Button>
              </div>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditKey(null)}>取消</Button>
            <Button onClick={confirmEdit}>确定</Button>
          </div>
        </DialogContent>
      </Dialog>

      <AvatarPickerDialog open={avatarPickerOpen} onOpenChange={setAvatarPickerOpen} onSelect={pickAvatar} />
      <CloudDrivePicker open={coverDriveOpen} onClose={() => setCoverDriveOpen(false)} single onInsert={(urls) => { if (urls[0]) { set('cover', urls[0]); toast.success('封面已选择，请保存'); } setCoverDriveOpen(false); }} />
      <ChangePasswordDialog open={pwdOpen} onOpenChange={setPwdOpen} email={String(form.email || '')} />
      <EmailBindDialog open={emailOpen} onOpenChange={setEmailOpen} currentEmail={String(form.email || '')} qqBound={qqBound} onSaved={(email) => set('email', email)} />
    </>
  );
}

function tagsPreview(v: string) {
  const list = String(v || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean);
  return list.join('、');
}

function Arrow() {
  return <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" />;
}

function Cell({ label, value, onClick, href, children }: { label: string; value?: string; onClick?: () => void; href?: string; children?: React.ReactNode }) {
  const inner = (
    <>
      <span className="shrink-0 text-[13px]">{label}</span>
      <span className="ml-auto flex min-w-0 items-center gap-2">
        {value ? <span className="min-w-0 max-w-[55vw] truncate text-[13px] text-muted-foreground md:max-w-[380px]">{value}</span> : null}
        {children}
      </span>
    </>
  );
  const cls = 'flex min-h-11 w-full items-center gap-2 px-3 py-2.5 text-left';
  if (href) return <Link href={href} className={cn(cls, 'active:bg-muted/60')}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cn(cls, 'active:bg-muted/60')}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}

function GenderChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={cn('relative inline-flex h-7 min-w-11 items-center justify-center whitespace-nowrap rounded-md px-2 text-xs after:absolute after:inset-x-0 after:-inset-y-2 transition-colors', active ? 'bg-accent font-medium text-primary-ink' : 'bg-muted/70 text-secondary-foreground hover:bg-muted')}>{children}</button>;
}

function Toggle({ label, desc, checked, onChange }: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <div className="min-w-0 flex-1"><p className="text-sm font-medium">{label}</p><p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{desc}</p></div>
      <Switch aria-label={label} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}