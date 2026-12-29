'use client';
import * as React from 'react';
import { Copy, Link2, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { copyText } from '@/lib/utils';
import { MobileSheet } from './sheet-handle';

type ShareTarget = { url: string; title?: string | null };
const Ctx = React.createContext<{ share: (t: ShareTarget) => void }>({ share: () => undefined });
export const useShareSheet = () => React.useContext(Ctx);

/* 全局单实例分享抽屉：桌面直接复制链接，移动端唤起底部抽屉，避免各卡片重复挂载 */
export function ShareSheetProvider({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = React.useState<ShareTarget | null>(null);
  const lastTarget = React.useRef(target);
  if (target) lastTarget.current = target;
  const shown = target || lastTarget.current;
  const share = (t: ShareTarget) => {
    if (window.matchMedia('(min-width: 768px)').matches) {
      copyText(t.url).then((ok) => (ok ? toast.success('链接已复制') : toast.error('复制失败')));
      return;
    }
    setTarget(t);
  };
  const doCopy = async (text: string) => {
    const ok = await copyText(text);
    if (ok) toast.success('已复制'); else toast.error('复制失败');
    setTarget(null);
  };
  const sysShare = async () => {
    try { await navigator.share({ title: target?.title || undefined, url: target?.url }); } catch { /* 用户取消 */ }
    setTarget(null);
  };
  return (
    <Ctx.Provider value={{ share }}>
      {children}
      {shown ? (
        <MobileSheet title="分享" open={target !== null} close={() => setTarget(null)}>
          <p className="truncate px-4 pb-2 text-center text-[11px] text-muted-foreground">{shown.title || shown.url}</p>
          <div className="overflow-hidden rounded-lg bg-muted/60">
            <button onClick={() => doCopy(shown.url)} className="flex w-full items-center gap-3 border-b border-border/60 px-4 py-3.5 text-sm active:bg-muted"><Link2 className="size-4 text-muted-foreground" />复制链接</button>
            <button onClick={() => doCopy(`${shown.title ? `${shown.title} ` : ''}${shown.url}`)} className="flex w-full items-center gap-3 border-b border-border/60 px-4 py-3.5 text-sm active:bg-muted"><Copy className="size-4 text-muted-foreground" />复制标题和链接</button>
            {'share' in navigator ? <button onClick={sysShare} className="flex w-full items-center gap-3 px-4 py-3.5 text-sm active:bg-muted"><Share2 className="size-4 text-muted-foreground" />系统分享</button> : null}
          </div>
          <button onClick={() => setTarget(null)} className="mt-2 w-full rounded-lg bg-muted/60 py-3.5 text-sm active:bg-muted">取消</button>
        </MobileSheet>
      ) : null}
    </Ctx.Provider>
  );
}