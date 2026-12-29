<template>
  <div class="table-box">
    <ProTable ref="proTable" title="操作日志" :columns="columns" :request-api="getTableList" :tool-button="['refresh']">
      <template #detail="scope">
        <el-popover v-if="scope.row.detail" placement="left" width="360" trigger="click">
          <template #reference>
            <el-button type="primary" link>查看</el-button>
          </template>
          <pre class="detail-pre">{{ formatDetail(scope.row.detail) }}</pre>
        </el-popover>
        <span v-else>-</span>
      </template>
    </ProTable>
  </div>
</template>

<script setup lang="tsx" name="systemLog">
import dayjs from "dayjs";
import { reactive, ref } from "vue";

import { cmsPage } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";

const proTable = ref<ProTableInstance>();
const getTableList = (params: any) => cmsPage("logs", params);

const formatDetail = (raw: string) => {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
};

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 90 },
  { prop: "nickname", label: "操作人", width: 140, render: scope => <span>{scope.row.nickname || scope.row.username || `UID ${scope.row.actor_id}`}</span> },
  { prop: "action", label: "操作", width: 160, render: scope => <el-tag size="small" effect="plain">{scope.row.action}</el-tag> },
  { prop: "target_type", label: "目标类型", width: 110, render: scope => <span>{scope.row.target_type || "-"}</span> },
  { prop: "target_id", label: "目标 ID", width: 90, render: scope => <span>{scope.row.target_id ?? "-"}</span> },
  { prop: "detail", label: "详情", width: 90 },
  { prop: "ip", label: "IP", width: 130 },
  { prop: "created_at", label: "时间", width: 170, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm:ss") : "-"}</span> }
]);
</script>

<style scoped lang="scss">
.detail-pre {
  max-height: 300px;
  margin: 0;
  overflow: auto;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>