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
