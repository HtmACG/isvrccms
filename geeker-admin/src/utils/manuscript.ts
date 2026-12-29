import { onActivated } from "vue";
import { useUserStore } from "@/stores/modules/user";

export const canManage = (action: "review" | "edit" | "delete") =>
  useUserStore().userInfo.contentActions?.includes(action) === true;

export const contentUrl = (row: { type: string; id: number; slug?: string }) => {
  const path = row.type === "article" ? "article/" + encodeURIComponent(row.slug || row.id)
    : row.type === "work" || row.type === "video" ? row.type + "/" + row.id : "detail/" + row.id;
  return "/" + path + "?preview=1";
};

export const statusEnum = [
  { label: "待审核", value: "pending", tagType: "warning" },
  { label: "已定时", value: "scheduled", tagType: "primary" },
  { label: "已发布", value: "published", tagType: "success" },
  { label: "未通过", value: "rejected", tagType: "danger" },
  { label: "草稿", value: "draft", tagType: "info" },
  { label: "已下架", value: "offline", tagType: "info" }
];

// 缓存的其他页在返回时再刷新，避免后台标签页一起发起相同请求。
let changed = 0;
export function useManuscriptList(refresh: () => unknown) {
  let seen = changed;
  let busy = false;
  const reload = async () => {
    seen = ++changed;
    await refresh();
  };
  onActivated(() => {
    if (seen === changed) return;
    seen = changed;
    refresh();
  });
  const act = async (operation: () => Promise<boolean>) => {
    if (busy) return;
    busy = true;
    try {
      if (await operation()) await reload();
    } catch (error: any) {
      // 接口拦截器已提示失败。旧记录发生冲突时才重取当前页。
      if (error?.code === 409) await reload();
    } finally {
      busy = false;
    }
  };
  return { act, reload };
}
