import { one, execute } from './db';
import { ApiError } from './http';
import { isCreatorRole } from './roles';
import { getSettings, numeric } from './settings';
import { notify } from './audit';

export interface CreatorState {
  role: string;
  /** 认证申请已通过（不含实名） */
  certApproved: boolean;
  /** 实名认证已通过 */
  realnameApproved: boolean;
  /** 兼容旧口径：认证申请通过 */
  certified: boolean;
  /** 真正解锁创作者能力：role 为创作者/管理，或「认证通过 + 实名通过」 */
  isCreator: boolean;
  /** 最近一次认证申请状态：pending / approved / rejected / null */
  latestStatus: string | null;
}

/** 从数据库取创作者身份（以最新数据为准，不依赖 JWT 里的旧 role）。
 *  权益口径：认证申请通过 且 实名通过 才成为创作者（grantCreatorBenefits 会把 role 提升为 creator）。 */
export async function getCreatorState(userId: number, allowAdmin = true): Promise<CreatorState> {
  const row = await one<{ role: string; cert_approved: number | boolean; realname_approved: number | boolean; latest_status: string | null }>(
    `SELECT u.role,
       (SELECT COUNT(*) FROM cert_applications WHERE user_id=u.id AND status='approved') > 0 cert_approved,
       (SELECT COUNT(*) FROM realname_applications WHERE user_id=u.id AND status='approved') > 0 realname_approved,
       (SELECT status FROM cert_applications WHERE user_id=u.id ORDER BY id DESC LIMIT 1) latest_status
     FROM users u WHERE u.id=? LIMIT 1`,
    [userId],
  );
  const role = String(row?.role || 'user');
  const certApproved = Boolean(row?.cert_approved);
  const realnameApproved = Boolean(row?.realname_approved);
  return {
    role,
    certApproved,
    realnameApproved,
    certified: certApproved,
    isCreator: (allowAdmin ? isCreatorRole(role) : role === 'creator') || (certApproved && realnameApproved),
    latestStatus: row?.latest_status || null,
  };
}

/** 申请创作者认证的注册天数门槛 */
export const CREATOR_MIN_AGE_DAYS = 7;

export interface CreatorEligibility {
  ok: boolean;
  /** 已注册天数 */
  days: number;
  registeredAt: string | null;
  /** 不满足的条件（满足时为空数组） */
  reasons: string[];
}

/** 申请条件：注册满 1 周 + 无生效封禁/小黑屋 + 无被核实成立的举报 */
export async function creatorEligibility(userId: number): Promise<CreatorEligibility> {
  const u = await one<{ created_at: string | null; status: number; ban_until: string | null }>(
    'SELECT created_at,status,ban_until FROM users WHERE id=? LIMIT 1', [userId],
  );
  const reasons: string[] = [];
  const created = u?.created_at ? new Date(u.created_at) : null;
  const days = created ? Math.floor((Date.now() - created.getTime()) / 86400000) : 0;
  if (days < CREATOR_MIN_AGE_DAYS) reasons.push(`注册账号满 ${CREATOR_MIN_AGE_DAYS} 天（当前 ${days} 天）`);
  const banned = Number(u?.status) === 2 || (u?.ban_until ? new Date(u.ban_until).getTime() > Date.now() : false);
  if (banned) reasons.push('账号处于封禁 / 小黑屋状态');
  const upheld = await one<{ c: number }>("SELECT COUNT(*) c FROM reports WHERE target_type='user' AND target_id=? AND status=1", [userId]);
  if (Number(upheld?.c || 0) > 0) reasons.push('存在被核实成立的举报记录');
  return { ok: reasons.length === 0, days, registeredAt: u?.created_at || null, reasons };
}

/** 云盘等创作者能力守卫：非创作者统一 403 */
export async function assertCreator(userId: number, allowAdmin: boolean): Promise<CreatorState> {
  const state = await getCreatorState(userId, allowAdmin);
  if (!state.isCreator) throw new ApiError(403, '云盘仅对认证创作者开放，请先申请创作者认证', 'forbidden');
  return state;
}

/** 认证通过 + 实名通过后发放创作者权益：role 提升为 creator、赠送云盘配额（默认 10G）、专有徽标随 role 生效。幂等。 */
export async function grantCreatorBenefits(userId: number): Promise<boolean> {
  const state = await getCreatorState(userId);
  if (!state.certApproved || !state.realnameApproved) {
    await execute("UPDATE users SET role='user',creator_source=NULL,cloud_quota_mb=NULL WHERE id=? AND role='creator' AND creator_source='cert'", [userId]);
    return false;
  }
  const u = await one<{ role: string; cloud_quota_mb: number | null }>('SELECT role,cloud_quota_mb FROM users WHERE id=? LIMIT 1', [userId]);
  if (!u) return false;
  const quota = numeric((await getSettings()).creator_quota_mb, 10240);
  if (isCreatorRole(u.role) && Number(u.cloud_quota_mb || 0) >= quota) return false;
  await execute("UPDATE users SET creator_source=IF(role='user','cert',creator_source),role=IF(role='user','creator',role), cloud_quota_mb=GREATEST(COALESCE(cloud_quota_mb,0),?) WHERE id=?", [quota, userId]);
  await notify({
    userId,
    category: 'system',
    title: '创作者权益已发放',
    content: `恭喜！你已成为认证创作者，解锁 ${Math.round(quota / 1024)}G 媒体云盘空间与创作者专有徽标 (ﾉ◕ヮ◕)ﾉ*:･ﾟ✧`,
    link: '/settings/creator',
  });
  return true;
}