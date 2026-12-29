'use client';
import * as React from 'react';
import Link from 'next/link';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useSite } from '@/components/site-provider';

const KEY = 'isvrc_agreement_v1';

export function AgreementDialog() {
  const site = useSite();
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!localStorage.getItem(KEY)) setOpen(true);
  }, []);
  const agree = () => {
    localStorage.setItem(KEY, String(Date.now()));
    setOpen(false);
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-[380px]">
        <DialogTitle className="text-center text-lg">用户协议与隐私政策提示</DialogTitle>
        <DialogDescription className="text-[13px] leading-7 text-foreground/80">
          <span className="block">欢迎使用 {site?.site.name || 'InkCharmSeerPro'}。我们非常重视您的个人信息与权益保护。在您开始使用前，请认真阅读并充分理解
            <Link href="/settings/agreement" className="text-primary">《服务协议与社区规则》</Link>和
            <Link href="/settings/agreement" className="text-primary">《隐私政策》</Link>。
          </span>
          <span className="mt-2 block">点击「同意并继续」即表示您已阅读、理解并同意以上全部内容；若您不同意，将无法使用本平台的完整服务，仅可浏览公开内容。</span>
        </DialogDescription>
        <div className="mt-2 flex flex-col items-center gap-2">
          <Button className="w-full max-md:h-11" onClick={agree}>同意并继续</Button>
          <button className="text-xs text-muted-foreground max-md:min-h-11 max-md:px-4" onClick={() => setOpen(false)}>不同意</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}