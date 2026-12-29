import { execute } from '@/lib/db';

/**
 * N-03：机会式清理过期认证残留行（captchas / email_codes / login_fails）。
 * 不依赖外部 cron：由验证码生成/邮箱码发送等高频入口顺手触发，进程内节流至多每 10 分钟一次；
 * fire-and-forget 不阻塞业务请求，失败静默（下次触发再试）。只删「已过期/远超锁定窗口」的行，
 * 不影响任何在途验证码与锁定计数。
 */
let lastPurge = 0;

export function purgeExpiredAuthRows() {
  const now = Date.now();
  if (now - lastPurge < 10 * 60 * 1000) return;
  lastPurge = now;
  void (async () => {
    try {
      await execute('DELETE FROM captchas WHERE expires_at < NOW()');
      await execute('DELETE FROM email_codes WHERE expires_at < NOW()');
      await execute('DELETE FROM login_fails WHERE updated_at < DATE_SUB(NOW(), INTERVAL 1 DAY)');
    } catch {
      /* 清理失败不影响业务，等待下次触发 */
    }
  })();
}