'use client';
import * as React from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useIsMobile } from '@/lib/viewport';

// 只接管手柄上的单指拖动。面板内容继续使用浏览器原生滚动。
export function SheetHandle({ close }: { close: () => void }) {
  const start = React.useRef<{ x: number; y: number; id: number } | null>(null);
  return (
    <div aria-hidden="true" className="mx-auto grid h-10 w-32 touch-none place-items-center md:hidden"
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        if (start.current?.id !== e.pointerId) return;
        const distance = Math.max(0, e.clientY - start.current.y);
        e.currentTarget.parentElement!.style.transform = `translateY(${distance}px)`;
      }}
      onLostPointerCapture={e => {
        if (e.pointerId !== start.current?.id) return;
        start.current = null;
        e.currentTarget.parentElement!.style.removeProperty('transform');
      }}
      onPointerUp={e => {
        const point = start.current;
        if (point?.id !== e.pointerId) return;
        if (e.clientY - point.y > Math.max(52, Math.abs(e.clientX - point.x))) close();
      }}>
      <span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
    </div>
  );
}

export function MobileSheet({ title, open, close, children }: {
  title: string; open: boolean; close: () => void; children: React.ReactNode;
}) {
  const mobile = useIsMobile();
  React.useEffect(() => {
    if (!mobile && open) close();
  }, [mobile, open, close]);
  return (
    <Dialog open={open && mobile} onOpenChange={(v) => { if (!v) close(); }}>
      <DialogContent className="gap-0 px-3 pt-0" onOpenAutoFocus={e => e.preventDefault()} aria-describedby={undefined}>
        <SheetHandle close={close} />
        <DialogTitle className="sr-only">{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}
