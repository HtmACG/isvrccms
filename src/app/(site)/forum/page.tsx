'use client';
import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

/* 社区页已合并进首页：/forum 连同 board/sort/featured 参数一起重定向到 /，旧链接不失效 */
export default function ForumPage() {
  return (
    <React.Suspense fallback={null}>
      <ForumRedirect />
    </React.Suspense>
  );
}

function ForumRedirect() {
  const router = useRouter();
  const params = useSearchParams();
  React.useEffect(() => {
    const qs = params.toString();
    router.replace(qs ? `/?${qs}` : '/', { scroll: false });
  }, [router, params]);
  return null;
}