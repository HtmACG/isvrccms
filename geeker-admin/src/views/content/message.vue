<template>
  <div class="table-box">
    <ProTable ref="proTable" title="私信会话" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #tableHeader>
        <el-alert type="info" :closable="false" show-icon title="展示最近 100 个会话；消息内容巡查见「互动管理 → 私信监控」（最新 50 条）" />
      </template>
    </ProTable>
  </div>
</template>

<script setup lang="tsx" name="contentMessage">
import dayjs from "dayjs";
import { reactive, ref } from "vue";

import { getConversationsApi } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";

const proTable = ref<ProTableInstance>();
const getTableList = async (params: any) => {
  const res = await getConversationsApi();
  let list = res.data || [];
  if (params.q) {
    const q = String(params.q).toLowerCase();
    list = list.filter((r: any) => String(r.id).includes(q) || String(r.members || "").toLowerCase().includes(q));
  }
  return { data: list };
};

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "会话 ID", width: 100, search: { el: "input", key: "q", props: { placeholder: "会话 ID / 成员昵称" } } },
  { prop: "members", label: "对话双方", minWidth: 240, showOverflowTooltip: true },
  {
    prop: "type",
    label: "类型",
    width: 90,
    render: scope => <el-tag size="small" effect="plain">{scope.row.type === "group" ? "群聊" : "单聊"}</el-tag>
  },
  { prop: "message_count", label: "消息数", width: 90 },
  { prop: "last_message", label: "最近消息", minWidth: 220, showOverflowTooltip: true, render: scope => <span>{String(scope.row.last_message || "-").replace(/\[emoji:\d{1,3}\]/g, "[表情]")}</span> },
  { prop: "created_at", label: "开始时间", width: 160, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "updated_at", label: "最后消息时间", width: 160, render: scope => <span>{scope.row.updated_at ? dayjs(scope.row.updated_at).format("YYYY-MM-DD HH:mm") : "-"}</span> }
]);
</script>