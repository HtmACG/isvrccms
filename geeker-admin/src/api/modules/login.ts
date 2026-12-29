import http from "@/api";
import { Login } from "@/api/interface/index";
import authMenuList from "@/assets/json/authMenuList.json";
import { useUserStore } from "@/stores/modules/user";

/**
 * @description 前端推导菜单权限码（后端零改动）：
 * super/admin 全量放行；自定义后台角色尝试读取角色表解析 permissions；
 * 无角色读取权限时回退全量菜单（后端接口自身仍逐资源鉴权，安全不受影响）
 */
export const resolvePermissions = async (user: Login.ResProfile): Promise<string[]> => {
  if (["super", "admin"].includes(user.role)) return ["*"];
  if (!user.admin_role_id) return [];
  try {
    const { data } = await http.get<any[]>(`/admin/roles`, {}, { loading: false });
    const role = (data || []).find((r: any) => r.id === user.admin_role_id);
    const raw = role?.permissions;
    const list = Array.isArray(raw) ? raw : JSON.parse(raw || "[]");
    return Array.isArray(list) ? list : ["*"];
  } catch {
    return ["*"];
  }
};

/**
 * @description 获取菜单列表：本地静态菜单 + 按当前管理员权限码过滤
 * meta.perm 对应后端 admin_roles.permissions 权限码；'*' 或 super/admin 全量放行
 */
export const getAuthMenuListApi = async (): Promise<{ code: number; data: Menu.MenuOptions[]; msg: string }> => {
  const userStore = useUserStore();
  const perms: string[] = (userStore.userInfo as any).permissions || ["*"];
  const allow = (item: any) => perms.includes("*") || !item.meta?.perm || perms.includes(item.meta.perm);
  const walk = (list: any[]): any[] =>
    list
      .filter(allow)
      .map(item => (item.children ? { ...item, children: walk(item.children) } : { ...item }))
      .filter(item => item.component || (item.children && item.children.length > 0));
  return { code: 200, data: walk(authMenuList.data as any[]) as Menu.MenuOptions[], msg: "ok" };
};

/**
 * @description 获取按钮权限（IsvrcCMS 采用菜单级权限码，按钮权限留空）
 */
export const getAuthButtonListApi = async (): Promise<{ code: number; data: Login.ResAuthButtons; msg: string }> => {
  return { code: 200, data: {}, msg: "ok" };
};

/**
 * @description 当前管理员资料（刷新后同步权限）
 */
export const getProfileApi = () => {
  return http.get<Login.ResProfile>(`/admin/profile`, {}, { loading: false });
};

/**
 * @description 用户退出登录（清除会话 Cookie）
 */
export const logoutApi = () => {
  return http.post(`/auth/logout`);
};