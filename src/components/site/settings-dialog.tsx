'use client';
import { apiFetch } from '@/lib/client';
import * as React from 'react';
import Link from 'next/link';
import { BadgeCheck, Bell, Camera, EyeOff, Flag, HardDrive, ShieldCheck, UserRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/components/auth-provider';
import { UserAvatar } from '@/components/user-avatar';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, patch } from '@/lib/client';
import { CloudDrivePanel } from '@/components/site/cloud-drive';
import { CloudDrivePicker } from '@/components/site/cloud-drive-picker';
import { ProfileCoverPicker } from '@/components/site/profile-cover-picker';
import { useSite } from '@/components/site-provider';
import { AvatarPickerDialog } from '@/components/site/avatar-picker-dialog';
import { CreatorCertPanel } from '@/components/site/creator-cert-panel';
import { ChangePasswordDialog } from '@/components/site/change-password-dialog';
import { EmailBindDialog } from '@/components/site/email-bind-dialog';
import { isCreatorUser } from '@/lib/roles';
import { formatDate } from '@/lib/utils';
import type { User } from '@/lib/types';

/* 个人设置全局弹窗：PC 任意页面可由头像栏唤起；整页形态仅手机模式保留 */
const SettingsDialogCtx = React.createContext<{ open: boolean; openSettings: (menu?: string) => void; closeSettings: () => void }>({ open: false, openSettings: () => undefined, closeSettings: () => undefined });
export const useSettingsDialog = () => React.useContext(SettingsDialogCtx);

export function SettingsDialogProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const [initialMenu, setInitialMenu] = React.useState('profile');
  const value = React.useMemo(() => ({
    open,
    openSettings: (menu = 'profile') => { setInitialMenu(menu); setOpen(true); },
    closeSettings: () => setOpen(false),
  }), [open]);
  return (
    <SettingsDialogCtx.Provider value={value}>
      {children}
      <SettingsDialog open={open} initialMenu={initialMenu} close={() => setOpen(false)} />
    </SettingsDialogCtx.Provider>
  );
}

const PRIVACY_ROWS: [string, string, string][] = [
  ['hide_likes', '隐藏喜欢列表', '开启后其他人无法看到你喜欢的内容'],
  ['hide_following', '隐藏关注列表', '开启后其他人无法看到你关注了谁'],
  ['hide_followers', '隐藏粉丝列表', '开启后其他人无法看到你的粉丝'],
  ['hide_favorites', '隐藏收藏列表', '开启后其他人无法在你的主页看到你的收藏'],
  ['hide_status', '隐藏我的发布', '其他人无法在你的主页看到发布内容'],
  ['limit_stranger_dm', '限制陌生人私信', '仅允许关注的人给你发私信'],
];
const NOTIFY_ROWS: [string, string, string][] = [
  ['notify_message', '私信', '新私信与约稿沟通'],
  ['notify_like', '点赞', '作品和动态收到新的喜欢'],
  ['notify_comment', '评论与回复', '评论、回复和提及你的消息'],
  ['notify_system', '系统消息', '账号安全与重要站内通知'],
];
type MenuItem = { key: string; name: string; icon: typeof HardDrive };
const BASE_MENU: MenuItem[] = [
  { key: 'profile', name: '基本资料', icon: UserRound },
  { key: 'account', name: '账户设置', icon: ShieldCheck },
  { key: 'privacy', name: '隐私设置', icon: EyeOff },
  { key: 'notify', name: '通知设置', icon: Bell },
];
/* 云盘为创作者能力：认证创作者显示「云盘」，普通用户显示「创作者认证」入口 */
const CREATOR_ITEM: MenuItem = { key: 'storage', name: '云盘', icon: HardDrive };
const APPLY_ITEM: MenuItem = { key: 'cert', name: '创作者认证', icon: BadgeCheck };
const REPORTS_ITEM: MenuItem = { key: 'reports', name: '我的举报', icon: Flag };

function SettingsDialog({ open, initialMenu, close }: { open: boolean; initialMenu?: string; close: () => void }) {
  const { user, setUser, refresh } = useAuth();
  const [isPc, setIsPc] = React.useState(false);
  const [menu, setMenu] = React.useState<string>(initialMenu || 'profile');
  const [form, setForm] = React.useState<any>({});
  const [saving, setSaving] = React.useState(false);
  const [tagInput, setTagInput] = React.useState('');
  const heading = React.useRef<HTMLHeadingElement>(null);
  const [pwdOpen, setPwdOpen] = React.useState(false);
  const [emailOpen, setEmailOpen] = React.useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = React.useState(false);
  const [coverDriveOpen, setCoverDriveOpen] = React.useState(false);
  const coverInput = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const on = () => setIsPc(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  React.useEffect(() => { if (open) { setMenu(initialMenu || 'profile'); setTagInput(''); } }, [open, initialMenu]);
  React.useEffect(() => { if (open && user) setForm({ ...user, birthday: (user as any).birthday ? String((user as any).birthday).slice(0, 10) : '' }); }, [open, user]);
  const isCreator = isCreatorUser(user);
  const site = useSite();
  const maxMb = site?.upload?.imageMaxSize ?? 10;
  const menuItems = [...BASE_MENU, isCreator ? CREATOR_ITEM : APPLY_ITEM, REPORTS_ITEM];
  const activeMenu = menuItems.some((m) => m.key === menu) ? menu : 'profile';
  const reports = useQuery({ queryKey: ['my-reports'], queryFn: () => api<any[]>('/me/list/reports'), enabled: open && activeMenu === 'reports' && Boolean(user) });
  const oauthQuery = useQuery({
    queryKey: ['me-oauth'],
    queryFn: () => api<{ configured: boolean; bound: boolean; qqAvatar: string | null }>('/me/oauth'),
    enabled: open && activeMenu === 'account' && Boolean(user),
    staleTime: 0,
  });
  if (!isPc || !user) return null;
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const tags = String(form.user_tags || '').split(/[,，]/).map((t) => t.trim()).filter(Boolean);
  const addTag = () => {
    const v = tagInput.trim();
    if (!v) return;
    if (tags.length >= 5) { toast.error('最多 5 个标签'); return; }
    if (v.length > 8) { toast.error('每个标签不超过 8 个字'); return; }
    set('user_tags', [...tags, v].join(','));
    setTagInput('');
  };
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
  const pickAvatar = (url: string, source: 'qq' | 'custom' | 'default' = 'custom') => {
    set('avatar', url);
    set('avatar_source', source);
    toast.success(source === 'qq' ? '已切换为 QQ 头像，请保存' : source === 'default' ? '已切换为默认头像，请保存' : '头像已更新，请保存');
  };
  const qqConfigured = Boolean(oauthQuery.data?.configured ?? site?.features.oauthQq);
  const qqBound = Boolean(oauthQuery.data?.bound);
  const notifySave = async (key: string, v: any) => {
    const prev = form[key];
    set(key, v);
    try { await patch('/me/profile', { [key]: v }); } catch (e) { set(key, prev); toast.error((e as Error).message); }
  };
  const realnameStatus = Number((user as any)?.realname_status || 0);
  const fieldLabel = 'mb-1.5 flex items-center justify-between text-[13px] font-medium';
  const rowBtnCls = 'shrink-0';
  return (
    <>
      <input ref={coverInput} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f, 'cover'); e.target.value = ''; }} />
      <Dialog open={open} onOpenChange={(v) => !v && close()}>
        <DialogContent
          className="settings-panel flex h-[640px] max-h-[calc(100dvh-48px)] max-w-[804px] flex-col gap-0 overflow-hidden rounded-2xl p-0"
          onOpenAutoFocus={event => { event.preventDefault(); heading.current?.focus(); }}
        >
          <DialogHeader className="sr-only"><DialogTitle>个人设置</DialogTitle><DialogDescription>修改个人资料、账户安全、隐私与通知偏好</DialogDescription></DialogHeader>
          <div className="flex min-h-0 flex-1">
            <aside className="scroll-thin w-[184px] shrink-0 overflow-y-auto border-r border-border bg-muted/60 px-3 py-5">
              <div className="mb-5 px-3">
                <h2 className="text-[17px] font-semibold">个人设置</h2>
                <p className="mt-1 break-all text-xs text-muted-foreground">UID {user.fur_id}</p>
              </div>
              {menuItems.map(item => (
                <button key={item.key} onClick={() => setMenu(item.key)} aria-current={activeMenu === item.key ? 'page' : undefined}
                  className="mb-1 flex h-10 w-full items-center gap-2.5 rounded-lg px-3 text-[14px] text-secondary-foreground hover:bg-card aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-primary-ink">
                  <item.icon className="size-[17px]" strokeWidth={1.7} />{item.name}
                </button>
              ))}
            </aside>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex min-h-0 flex-1 flex-col">
                <h3 ref={heading} tabIndex={-1} className="flex h-14 shrink-0 items-center border-b border-border px-7 text-base font-semibold outline-none">{menuItems.find(m => m.key === activeMenu)?.name}</h3>
                <div key={activeMenu} className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain">
                  <div className={`px-7 pb-5 [overflow-wrap:anywhere] ${activeMenu === 'privacy' || activeMenu === 'notify' ? 'pt-1' : 'space-y-4 pt-5'}`}>
                  {activeMenu === 'profile' && (<>
                    <div className="flex items-center gap-4">
                      <UserAvatar user={{ ...user, avatar: form.avatar || user.avatar }} size={60} />
                      <div>
                        <Button variant="outline" size="sm" onClick={() => setAvatarPickerOpen(true)}><Camera />更换头像</Button>
                        <p className="mt-1.5 text-xs text-muted-foreground">支持裁切图片，上传大小不超过 {maxMb} MB</p>
                      </div>
                    </div>
                    <div>
                      <label className={fieldLabel} htmlFor="profile-nickname">昵称</label>
                      <Input id="profile-nickname" value={form.nickname || ''} maxLength={30} onChange={e => set('nickname', e.target.value)} />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="min-w-0">
                        <span className={fieldLabel}>性别</span>
                        <SelectField label="性别" value={String(Number(form.gender || 0))} onChange={v => set('gender', Number(v))}
                          options={[{value: '0', label: '保密'}, {value: '1', label: '男'}, {value: '2', label: '女'}]} />
                      </div>
                      <div className="min-w-0">
                        <label className={fieldLabel} htmlFor="profile-birthday">生日</label>
                        <Input type="date" id="profile-birthday" value={form.birthday || ''} onChange={e => set('birthday', e.target.value)} />
                      </div>
                    </div>
                    <div>
                      <label className={fieldLabel} htmlFor="profile-bio">个人说明 <span className="text-xs font-normal text-muted-foreground">{String(form.bio || '').length}/200</span></label>
                      <Textarea id="profile-bio" rows={2} maxLength={200} className="min-h-16" value={form.bio || ''} onChange={e => set('bio', e.target.value)} placeholder="写点什么介绍自己吧..." />
                    </div>
                    <div>
                      <div className={fieldLabel}>个性标签 <span className="text-xs font-normal text-muted-foreground">最多 5 个，每个不超过 8 字</span></div>
                      <div className="flex flex-wrap items-center gap-2">
                        {tags.map((tag, index) => (
                          <span key={index} className="inline-flex min-h-7 items-center gap-1 rounded-md bg-accent pl-2.5 pr-1 text-xs text-primary-ink">
                            {tag}<button aria-label={`删除标签${tag}`} onClick={() => set('user_tags', tags.filter((_, i) => i !== index).join(','))} className="grid size-6 place-items-center rounded-md hover:bg-card"><X className="size-3" /></button>
                          </span>
                        ))}
                        {tags.length < 5 && (
                          <Input aria-label="添加个性标签" value={tagInput} onChange={e => setTagInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addTag(); } }} placeholder="输入后回车" className="h-7 w-28 border-dashed px-2 text-xs" />
                        )}
                      </div>
                    </div>
                    <div>
                      <div className={fieldLabel}>个人主页背景</div>
                      <ProfileCoverPicker value={String(form.cover || '')} onChange={v => set('cover', v)} isCreator={isCreator} maxMb={maxMb} onUpload={() => coverInput.current?.click()} onDrive={() => setCoverDriveOpen(true)} />
                    </div>
                  </>)}
                  {activeMenu === 'account' && (<>
                    <div className="rounded-md border border-border bg-muted/50 px-4">
                      {([['UID', user.fur_id], ['用户名', user.username]] as const).map(([k, v]) => (
                        <div key={k} className="flex items-center justify-between border-b border-border py-2.5 text-[13px] last:border-0"><span className="text-muted-foreground">{k}</span><span className="font-medium">{v}</span></div>
                      ))}
                    </div>
                    <div className="flex items-center gap-3.5 border-b border-border py-3.5">
                      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-blue-50 dark:bg-blue-950"><img src="/old/email.svg" alt="" className="size-5" /></span>
                      <div className="min-w-0 flex-1"><p className="text-[13px]">邮箱</p><span className="text-xs text-muted-foreground">{form.email || (qqBound ? '使用 QQ 注册，可绑定你的 QQ 邮箱' : '绑定邮箱后可用于登录和接收通知')}</span></div>
                      <Button variant="outline" size="sm" className={rowBtnCls} onClick={() => setEmailOpen(true)}>{form.email ? '更换' : qqBound ? '绑定 QQ 邮箱' : '绑定'}</Button>
                    </div>
                    <div className="flex items-center gap-3.5 border-b border-border py-3.5">
                      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-amber-50 dark:bg-amber-950"><img src="/old/login-password.svg" alt="" className="size-5" /></span>
                      <div className="min-w-0 flex-1"><p className="text-[13px]">登录密码</p><span className="text-xs text-muted-foreground">定期修改密码有助于保护账号安全</span></div>
                      <Button variant="outline" size="sm" className={rowBtnCls} onClick={() => setPwdOpen(true)}>修改</Button>
                    </div>
                    <div className="flex items-center gap-3.5 border-b border-border py-3.5">
                      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-violet-50 dark:bg-violet-950"><img src="/old/realname-cert.svg" alt="" className="size-5" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 text-[13px]">实名认证
                          <span className={`chip ${realnameStatus === 2 ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400' : realnameStatus === 1 ? 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400' : realnameStatus === 3 ? 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400' : 'bg-muted text-muted-foreground'}`}>
                            {realnameStatus === 2 ? '已实名' : realnameStatus === 1 ? '审核中' : realnameStatus === 3 ? '已驳回' : '未开启'}
                          </span>
                        </p>
                        <span className="text-xs text-muted-foreground">认证后可解锁全部功能，信息仅用于审核</span>
                      </div>
                      {realnameStatus === 2 ? <Button variant="outline" size="sm" className={rowBtnCls} disabled>已认证</Button> : <Button asChild variant="outline" size="sm" className={rowBtnCls}><Link href="/settings/realname" onClick={close}>去认证</Link></Button>}
                    </div>
                    <p className="text-[13px] font-medium">社交账号绑定</p>
                    <div className="flex items-center gap-3.5 py-3.5">
                      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-[#12b7f5]"><img src="/old/qq.svg" alt="" className="size-5" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px]">QQ</p>
                        <span className="text-xs text-muted-foreground">{qqBound ? '已绑定，可使用 QQ 快捷登录' : '绑定后可使用 QQ 快捷登录'}</span>
                      </div>
                      {qqBound ? (
                        <Button variant="outline" size="sm" className={rowBtnCls} disabled>已绑定</Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          className={rowBtnCls}
                          disabled={!qqConfigured || oauthQuery.isLoading}
                          onClick={() => { if (qqConfigured) window.location.href = '/api/auth/oauth/qq/authorize?mode=bind'; }}
                        >
                          {oauthQuery.isLoading ? '加载中…' : qqConfigured ? '绑定' : '未开放'}
                        </Button>
                      )}
                    </div>
                  </>)}
                  {activeMenu === 'privacy' && PRIVACY_ROWS.map(([key, label, desc]) => (
                    <div key={key} className="flex items-center justify-between gap-4 border-b border-border py-3.5 last:border-0">
                      <div className="min-w-0 flex-1"><p className="text-[13px]">{label}</p><span className="text-xs text-muted-foreground">{desc}</span></div>
                      <Switch aria-label={label} checked={Boolean(form[key])} onCheckedChange={(v) => set(key, v ? 1 : 0)} />
                    </div>
                  ))}
                  {activeMenu === 'notify' && NOTIFY_ROWS.map(([key, label, desc]) => (
                    <div key={key} className="flex items-center justify-between gap-4 border-b border-border py-3.5 last:border-0">
                      <div className="min-w-0 flex-1"><p className="text-[13px]">{label}</p><span className="text-xs text-muted-foreground">{desc}</span></div>
                      <Switch aria-label={label} checked={form[key] !== 0} onCheckedChange={(v) => notifySave(key, v ? 1 : 0)} />
                    </div>
                  ))}
                  {activeMenu === 'storage' && <CloudDrivePanel />}
                  {activeMenu === 'cert' && <CreatorCertPanel onChanged={() => { void refresh(); }} />}
                  {activeMenu === 'reports' && (reports.data?.length ? reports.data.map((item) => (
                    <div key={item.id} className="rounded-md border border-border p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] font-medium">{item.reason}</span>
                        <span className={`chip inline-flex items-center gap-1 ${item.status === 0 ? 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400' : item.status === 2 ? 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400' : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400'}`}>
                          <i className="size-1.5 rounded-full bg-current" />{item.status === 0 ? '待受理' : item.status === 2 ? '已驳回' : '已处理'}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-muted-foreground">{item.detail || '无补充说明'}</p>
                      <p className="mt-2 text-[10px] text-muted-foreground">{formatDate(item.created_at)}</p>
                    </div>
                  )) : (
                    <div className="flex flex-col items-center gap-2 py-12 text-muted-foreground"><img src="/brand/small/stickers/ok.webp" alt="" className="h-16 w-auto" /><span className="text-xs">你还没有提交过举报</span><span className="text-[10px]">在作品或评论的更多菜单中可发起举报</span></div>
                  ))}
                  </div>
                </div>
              </div>
              {activeMenu === 'profile' || activeMenu === 'privacy' ? (
                <div className="flex shrink-0 justify-end gap-2.5 border-t border-border px-7 py-3">
                  <Button variant="outline" className="min-w-20" onClick={close}>取消</Button>
                  <Button className="min-w-20" onClick={save} disabled={saving}>{saving ? '保存中…' : '保存'}</Button>
                </div>
              ) : null}
            </div>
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