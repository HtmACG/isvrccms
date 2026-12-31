export async function register() {
  // 独立部署的生产进程（NODE_ENV=production）同样要运行到期发布与私信媒体 24 小时回收；
  // 开发模式只有经 panel.cjs 启动（CMS_PANEL=1）才启用调度，避免 next dev 误触后台任务。
  const scheduled = process.env.CMS_SCHEDULER !== '0' && (process.env.CMS_PANEL === '1' || process.env.NODE_ENV === 'production');
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !scheduled) return;
  const { publishDue } = await import('./lib/content-service');
  const scan = async () => {
    try { await publishDue(); }
    catch { console.error('[cms] 到期稿件扫描失败，下轮重试'); }
    finally { setTimeout(scan, 15000).unref(); }
  };
  void scan();
  const { cleanVoiceFiles } = await import('./lib/voice');
  const sweep = async () => {
    try { await cleanVoiceFiles(); }
    catch { console.error('[cms] 语音清理失败，下轮重试'); }
    finally { setTimeout(sweep, 60000).unref(); }
  };
  void sweep();
}
