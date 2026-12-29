'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { patch } from '@/lib/client';
import type { User } from '@/lib/types';

type Fields = Record<string, string | number | null>;

// 用户刷新时只覆盖未编辑的字段。邮箱绑定由单独的验证流程提交。
export function useProfileForm(open: boolean, close?: () => void) {
  const { user, refresh, setUser } = useAuth();
  const router = useRouter();
  const [changes, update] = React.useState<Fields>({});
  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState<Fields>({});
  const [leave, setLeave] = React.useState<(() => void) | null>(null);
  const resume = React.useRef<HTMLButtonElement>(null);
  const currentId = React.useRef(user?.id);
  currentId.current = user?.id;
  const base = { ...user, birthday: user?.birthday?.slice(0, 10) || '' };
  const form = { ...base, ...changes, ...notice } as User & Fields;
  const dirty = Object.keys(changes).length > 0;
  React.useEffect(() => {
    update({}); setLeave(null); setNotice({});
  }, [open, user?.id]);

  function set(key: string, value: string | number | boolean | null) {
    const next = typeof value === 'boolean' ? Number(value) : value;
    update(prev => {
      const result = { ...prev };
      if ((base[key as keyof typeof base] ?? '') === (next ?? '')) delete result[key];
      else result[key] = next;
      return result;
    });
  }

  async function save() {
    if (!user || saving || !dirty) return;
    if (typeof changes.nickname === 'string' && !changes.nickname.trim()) {
      toast.error('请输入昵称'); return;
    }
    setSaving(true);
    try {
      const data = { ...changes };
      if ('avatar' in data || 'avatar_source' in data) {
        data.avatar = form.avatar;
        data.avatar_source = form.avatar_source ?? null;
      }
      const updated = await patch<User>('/me/profile', data);
      if (currentId.current !== user.id) return;
      setUser(updated);
      update(prev => Object.fromEntries(Object.entries(prev).filter(([key, v]) => changes[key] !== v)));
      await refresh();
      toast.success('资料已保存');
      if (leave) { setLeave(null); leave(); }
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  }

  async function notifySave(key: string, value: number) {
    if (key in notice) return;
    setNotice(prev => ({ ...prev, [key]: value }));
    try {
      await patch('/me/profile', { [key]: value });
      await refresh();
    } catch (e) { toast.error((e as Error).message); }
    finally { setNotice(prev => { const next = { ...prev }; delete next[key]; return next; }); }
  }

  function requestLeave(action: () => void) {
    if (saving) return;
    if (dirty) setLeave(() => action);
    else action();
  }

  React.useEffect(() => {
    if (!open || !dirty) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const navigate = (event: MouseEvent) => {
      const a = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
      if (!a || a.target === '_blank' || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey ||
          a.origin !== location.origin || a.pathname.startsWith('/api/')) return;
      event.preventDefault();
      event.stopPropagation();
      if (!saving) setLeave(() => () => { close?.(); router.push(a.pathname + a.search + a.hash); });
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', navigate, true);
    return () => {
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', navigate, true);
    };
  }, [open, dirty, saving, router, close]);

  const guard = (
    <Dialog open={!!leave} onOpenChange={v => { if (!v && !saving) setLeave(null); }}>
      <DialogContent className="max-w-sm gap-3 rounded-2xl" onOpenAutoFocus={e => { e.preventDefault(); resume.current?.focus(); }}>
        <DialogTitle>有未保存的修改</DialogTitle>
        <DialogDescription>离开前是否保存这次修改？</DialogDescription>
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" disabled={saving} onClick={() => { update({}); setLeave(null); leave?.(); }}>放弃修改</Button>
          <Button ref={resume} size="sm" variant="outline" disabled={saving} onClick={() => setLeave(null)}>继续编辑</Button>
          <Button size="sm" disabled={saving} onClick={save}>{saving ? '保存中…' : '保存并离开'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
  return { form, set, saving, save, dirty, notifySave, requestLeave, guard };
}
