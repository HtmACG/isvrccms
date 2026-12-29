'use client';

/** 根布局级错误兜底：看板娘维护插画 + 重试 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="zh-CN">
      <body style={{ margin: 0, minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#f4f5f5', fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ textAlign: 'center', padding: 24 }}>
          <img src="/brand/maintenance.png" alt="" style={{ height: 160, width: 'auto', margin: '0 auto' }} />
          <h1 style={{ fontSize: 18, margin: '16px 0 8px' }}>页面出了点小问题</h1>
          <p style={{ fontSize: 12, color: '#6b7280', margin: 0 }}>看板娘正在紧急抢修，请稍后重试</p>
          <button onClick={() => reset()} style={{ marginTop: 16, padding: '8px 20px', borderRadius: 4, border: 'none', background: '#1e80ff', color: '#fff', fontSize: 13, cursor: 'pointer' }}>重新加载</button>
        </div>
      </body>
    </html>
  );
}