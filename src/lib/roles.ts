/** 创作者身份判定（前后端共用，纯函数不放服务端依赖）。
 *  统一口径与后端 getCreatorState 一致：role 为 creator / admin / super，或「认证通过 + 实名通过」。
 *  云盘、创作者云存储等能力以此为唯一口径。 */
export const CREATOR_ROLES = ['creator', 'admin', 'super'] as const;

export function isCreatorRole(role?: string | null) {
  return CREATOR_ROLES.includes(String(role || '') as (typeof CREATOR_ROLES)[number]);
}

/** 前端投稿门槛 / 云盘 / 背景等能力口径：与 getCreatorState().isCreator 一致 */
export function isCreatorAccount(user?: { role?: string | null; certified?: boolean | null; realnameVerified?: boolean | null } | null) {
  if (!user) return false;
  return isCreatorRole(user.role) || (Boolean(user.certified) && Boolean(user.realnameVerified));
}

/** 兼容旧函数名：统一走 isCreatorAccount（role 或 认证通过+实名通过） */
export function isCreatorUser(user?: { role?: string | null; certified?: boolean | null; realnameVerified?: boolean | null } | null) {
  return isCreatorAccount(user);
}