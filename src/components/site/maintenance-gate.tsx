'use client';
import { useSite } from '@/components/site-provider';

export function MaintenanceGate({ children }: { children: React.ReactNode }) {
  const site = useSite();
  if (site && site.site.status === 0) {
    return (
      <div className="page-wrap flex min-h-[60dvh] items-center justify-center py-10">
        <div className="max-w-md card-surface p-8 text-center">
          <img src="/brand/maintenance.png" alt="" className="mx-auto h-32 w-auto" />
          <h1 className="mt-4 text-lg font-bold">站点维护中</h1>
          <p className="mt-2 text-xs leading-6 text-muted-foreground">{site.site.closeNotice || '站点正在维护，请稍后再来。'}</p>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
