export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.CMS_PANEL !== '1' || process.env.CMS_SCHEDULER === '0') return;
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
