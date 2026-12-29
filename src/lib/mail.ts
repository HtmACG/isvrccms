import nodemailer from 'nodemailer';
import { getSettings, truthy, numeric } from './settings';
import { assertPublicHost } from './safe-url';

export async function sendMail(to: string, subject: string, html: string) {
  const s = await getSettings();
  if (!s.mail_smtp_host || !s.mail_smtp_user) return { sent: false };
  // SSRF 防护：SMTP 主机由后台配置，发送前校验解析结果禁止指向回环 / 私网 / 链路本地
  await assertPublicHost(s.mail_smtp_host);
  const transporter = nodemailer.createTransport({
    host: s.mail_smtp_host,
    port: numeric(s.mail_smtp_port, 465),
    secure: truthy(s.mail_smtp_secure, true),
    auth: { user: s.mail_smtp_user, pass: s.mail_smtp_pass },
  });
  await transporter.sendMail({ from: `"${s.mail_from_name || 'InkCharmSeerPro'}" <${s.mail_from || s.mail_smtp_user}>`, to, subject, html });
  return { sent: true };
}
