'use client';
/** 迁移页确认弹窗：框架 Dialog 拼接（旧版 ElMessageBox.confirm 的文案与语义） */
import * as React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface AskOpts { title: string; message: string; okText?: string; danger?: boolean }

export function useChatConfirm() {
  const [opts, setOpts] = React.useState<AskOpts | null>(null);
  const resolver = React.useRef<((v: boolean) => void) | null>(null);
  const ask = (o: AskOpts) => new Promise<boolean>((resolve) => {
    resolver.current = resolve;
    setOpts(o);
  });
  const done = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpts(null);
  };
  const node = (
    <Dialog open={!!opts} onOpenChange={(v) => { if (!v) done(false); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{opts?.title}</DialogTitle>
          <DialogDescription>{opts?.message}</DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="rounded-md border border-border px-4 py-1.5 text-sm" onClick={() => done(false)}>取消</button>
          <button
            type="button"
            className={`rounded-md px-4 py-1.5 text-sm text-white ${opts?.danger ? 'bg-destructive' : 'bg-primary'}`}
            onClick={() => done(true)}
          >{opts?.okText || '确定'}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
  return { ask, node };
}