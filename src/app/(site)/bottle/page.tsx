'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { PenLine, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { useSite } from '@/components/site-provider';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, post } from '@/lib/client';
import { formatDate } from '@/lib/utils';
import { BottleWallSkeleton } from '@/components/skeletons';

interface BottleNote { id: number; content: string; created_at: string }

/* 旧版漂流瓶式匿名留言墙：浅色纸感底 + 随机倾斜的彩色便利贴 + 角落看板娘；先审后发，公开不显示作者 */
const NOTE_COLORS = ['#ffffff', '#fdf6c3', '#ffd9e8', '#d7f4f7'];

function Mascot({ size = 40 }: { size?: number }) {
  return (
    <img
      src="/brand/small/mascot-head.webp"
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="rounded-sm object-cover"
      draggable={false}
    />
  );
}

export default function BottlePage() {
  const { user, loading } = useAuth();
  const { openLogin } = useLoginDialog();
  const site = useSite();
  const wallEnabled = site?.features.secretWall !== false;
  const router = useRouter();
  const q = useQuery({ queryKey: ['bottle'], queryFn: () => api<{ items: BottleNote[]; total: number }>('/bottle') });
  const [reading, setReading] = React.useState<BottleNote | null>(null);
  const [writeOpen, setWriteOpen] = React.useState(false);
  const [text, setText] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const notes = q.data?.items || [];

  const openWrite = () => {
    if (loading) return;
    if (!user) { openLogin('/bottle'); return; }
    setWriteOpen(true);
  };
  const submit = async () => {
    if (submitting || !text.trim()) return;
    setSubmitting(true);
    try {
      await post('/bottle', { content: text.trim() });
      toast.success('已提交，审核通过后将匿名展示');
      setText(''); setWriteOpen(false);
    } catch (e) { toast.error((e as Error).message); }
    finally { setSubmitting(false); }
  };

  return (
    <div className="flex min-h-[72vh] flex-1 flex-col">
      <div className="page-wrap flex w-full flex-1 flex-col py-8 pb-28 md:py-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">匿名留言墙</h1>
            <p className="mt-1.5 text-xs text-muted-foreground">把心事写下来，漂给懂的人 · 留言匿名展示，先审后发</p>
          </div>
          <Button size="sm" onClick={openWrite} disabled={loading || !wallEnabled}><PenLine />写留言</Button>
        </div>
        {!wallEnabled ? <p className="mb-6 rounded-md border border-border bg-card/60 px-4 py-3 text-xs text-muted-foreground">匿名留言墙暂未开放，敬请期待。</p> : null}

        {q.isLoading ? (
          <BottleWallSkeleton />
        ) : notes.length ? (
          <>
            <div className="columns-2 gap-5 md:columns-3 lg:columns-4">
              {notes.map((n) => {
                const rot = ((n.id * 37) % 11) - 5;
                return (
                  <button
                    key={n.id}
                    onClick={() => setReading(n)}
                    style={{ '--rot': `${rot}deg`, backgroundColor: NOTE_COLORS[n.id % NOTE_COLORS.length] } as React.CSSProperties}
                    className="relative mb-7 block w-full break-inside-avoid rotate-[var(--rot)] rounded-sm border border-black/5 p-4 pb-9 text-left shadow-[0_8px_20px_rgb(0_0_0/0.10)] transition-transform duration-200 hover:rotate-0 hover:scale-[1.03] focus-visible:rotate-0 dark:border-black/20"
                  >
                    <span className="stat-num block text-[11px] text-slate-500">{formatDate(n.created_at)}</span>
                    <span className="mt-2.5 line-clamp-6 block whitespace-pre-wrap text-[13px] leading-6 text-slate-800">{n.content}</span>
                    <span className="absolute bottom-2.5 right-2.5"><Mascot /></span>
                  </button>
                );
              })}
            </div>
            <p className="stat-num mt-2 text-center text-[11px] text-muted-foreground">共 {q.data?.total || notes.length} 张便利贴 · 点击可查看全文</p>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center py-20 text-center">
            <img src="/brand/mascot.png" alt="看板娘" className="h-36 w-auto" draggable={false} />
            <p className="mt-4 text-sm text-muted-foreground">还没有留言，来写下第一张便利贴吧</p>
            <Button size="sm" className="mt-5" onClick={openWrite}><PenLine />写留言</Button>
          </div>
        )}
      </div>

      {/* 全文查看 */}
      <Dialog open={Boolean(reading)} onOpenChange={(v) => { if (!v) setReading(null); }}>
        <DialogContent className="max-w-md gap-3">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[15px]">
              <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: reading ? NOTE_COLORS[reading.id % NOTE_COLORS.length] : undefined, border: '1px solid var(--border)' }} />
              匿名留言
            </DialogTitle>
            <DialogDescription>{reading ? formatDate(reading.created_at) : ''} · 作者已匿名</DialogDescription>
          </DialogHeader>
          <p className="max-h-[50dvh] overflow-y-auto whitespace-pre-wrap text-sm leading-7">{reading?.content}</p>
        </DialogContent>
      </Dialog>

      {/* 写留言 */}
      <Dialog open={writeOpen} onOpenChange={setWriteOpen}>
        <DialogContent className="max-w-md gap-3">
          <DialogHeader>
            <DialogTitle className="text-[15px]">写一张便利贴</DialogTitle>
            <DialogDescription>登录后即可留言，内容将以匿名便利贴展示，不会显示你的昵称与 UID。</DialogDescription>
          </DialogHeader>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 300))}
            placeholder="写下想说的话，漂给下一个路过的人..."
            className="min-h-32 text-[13px]"
            autoFocus
          />
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3.5 shrink-0 text-amber-500" />
            <span>提交后进入审核队列，审核通过后才会公开显示</span>
            <span className="stat-num ml-auto shrink-0">{text.length}/300</span>
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button variant="outline" size="sm" onClick={() => setWriteOpen(false)}>取消</Button>
            <Button size="sm" disabled={submitting || !text.trim()} onClick={submit}>{submitting ? '提交中...' : '提交留言'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}