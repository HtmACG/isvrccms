import { getProfileApi, resolvePermissions } from "@/api/modules/login";
import { useUserStore } from "@/stores/modules/user";

/**
 * 统一会话：后台不再保留独立登录页。
 * 真实凭证为前台种下的 HttpOnly Cookie；未登录 / 会话失效时跳前台统一登录页，并带 next 回到后台当前页。
 */
export const siteLoginUrl = (next?: string) => {
  const hash = window.location.hash.replace(/^#/, "") || "/home/index";
  return `/login?next=${encodeURIComponent(next || `/admin#${hash}`)}`;
};

export const exitToSiteLogin = (next?: string) => {
  window.location.replace(siteLoginUrl(next));
};

/** 刷新 / 直接访问后台时从 Cookie 恢复会话与权限；未登录或无后台身份返回 false */
export const restoreSession = async (): Promise<boolean> => {
  const userStore = useUserStore();
  try {
    const { data } = await getProfileApi();
    if (!data || (!["super", "admin"].includes(data.role) && !data.admin_role_id)) return false;
    const permissions = await resolvePermissions(data);
    userStore.setToken("cookie-session");
    userStore.setUserInfo({ name: data.nickname || data.username, ...data, permissions });
    return true;
  } catch {
    return false;
  }
};