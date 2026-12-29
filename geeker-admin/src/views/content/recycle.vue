<template>
  <div class="table-box manuscript-table">
    <ProTable ref="proTable" :border="false" title="回收站" :columns="columns" :request-api="getTableList">
      <template #compact="{ row }">
        <ManuscriptRow :row="row" deleted />
      </template>
      <template #operation="scope">
        <el-button v-if="canManage('edit')" type="primary" link :icon="RefreshLeft" @click="restore(scope.row)">恢复</el-button>
        <el-button v-if="canManage('delete')" type="danger" link :icon="Delete" @click="destroy(scope.row)">彻底删除</el-button>
      </template>
    </ProTable>
  </div>
</template>

<script setup lang="tsx" name="contentRecycle">
import { Delete, RefreshLeft } from "@element-plus/icons-vue";
import dayjs from "dayjs";
import { reactive, ref } from "vue";

import { cmsCreate, cmsDelete, cmsPage } from "@/api/modules/cms";
import ManuscriptRow from "@/components/ManuscriptRow.vue";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useManuscriptList, canManage } from "@/utils/manuscript";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const { act } = useManuscriptList(() => proTable.value?.getTableList());

const getTableList = (params: any) => cmsPage("recycle", { ...params, projection: "queue" });

const typeName = (t: string) => (({ post: "帖子", work: "图文", article: "文章", video: "视频" }) as any)[t] || t;

const columns = reactive<ColumnProps[]>([
  { prop: "id", label: "ID", width: 80 },
  { prop: "title", label: "标题", align: "left", showOverflowTooltip: false, minWidth: 220, search: { el: "input", key: "q", props: { placeholder: "标题或作者" } } },
  { prop: "type", label: "类型", width: 90, render: scope => <span>{typeName(scope.row.type)}</span> },
  { prop: "author", label: "作者", width: 150, render: scope => <span>{scope.row.author?.nickname || "-"}</span> },
  { prop: "deleted_at", label: "删除时间", width: 170, render: scope => <span>{scope.row.deleted_at ? dayjs(scope.row.deleted_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 200 }
]);

const restore = (row: any) => act(() =>
  useHandleData(() => cmsCreate("recycle", { id: row.id, revision: row.revision, action: "restore" }), {}, "将此内容恢复为非公开草稿")
);

const destroy = (row: any) => act(() =>
  useHandleData(() => cmsDelete("recycle", row.id, row.revision), {}, "彻底删除该内容（不可恢复）")
);
</script>