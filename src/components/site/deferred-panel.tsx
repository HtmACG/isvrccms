'use client';
import * as React from 'react';
import { LoaderCircle } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

// 仅在首次打开时下载弹窗。慢网可以提前关闭，失败后重新打开可再次请求。
export function useDeferredPanel<T>(open: boolean, load: () => Promise<T>) {
  const [panel, setPanel] = React.useState<T | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    if (!open || panel) return;
    let active = true;
    setFailed(false);
    load().then(value => { if (active) setPanel(() => value); },
      () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [open, load, panel]);
  return { panel, failed };
}

export function PanelPending({ failed, close }: { failed: boolean; close: () => void }) {
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 250);
    return () => window.clearTimeout(timer);
  }, []);
  if (!slow && !failed) return null;
  return (
    <Dialog open onOpenChange={v => { if (!v) close(); }}>
      <DialogContent aria-describedby={undefined} className="max-w-xs place-items-center">
        <DialogTitle className={failed ? 'text-sm' : 'sr-only'}>{failed ? '加载失败，请关闭后重试' : '正在加载'}</DialogTitle>
        {!failed && <LoaderCircle aria-hidden className="size-5 motion-safe:animate-spin" />}
      </DialogContent>
    </Dialog>
  );
}
