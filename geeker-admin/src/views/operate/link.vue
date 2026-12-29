<template>
  <div class="table-box">
    <ProTable ref="proTable" title="友情链接" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #tableHeader>
        <el-button type="primary" :icon="CirclePlus" @click="openDialog()">新增友链</el-button>
      </template>
      <template #logo="scope">
        <el-image v-if="scope.row.logo" :src="scope.row.logo" fit="contain" class="link-logo" />
        <span v-else>-</span>
      </template>
      <template #operation="scope">
        <el-button type="primary" link :icon="EditPen" @click="openDialog(scope.row)">编辑</el-button>
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>

    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑友链' : '新增友链'" width="560px" draggable>
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="站点名称" prop="name">
          <el-input v-model="form.name" />
        </el-form-item>
        <el-form-item label="站点地址" prop="url">
          <el-input v-model="form.url" placeholder="https://" />
        </el-form-item>
        <el-form-item label="Logo 地址">
          <MediaInput v-model="form.logo" placeholder="图片地址，可从媒体库选择" />
        </el-form-item>
        <el-form-item label="简介">
          <el-input v-model="form.description" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="form.sort" :min="0" />
        </el-form-item>
        <el-form-item label="审核状态">
          <el-select v-model="form.status">
            <el-option label="待审核" value="pending" />
            <el-option label="已通过" value="approved" />
            <el-option label="已拒绝" value="rejected" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="tsx" name="operateLink">
import { CirclePlus, Delete, EditPen } from "@element-plus/icons-vue";
import type { ElForm } from "element-plus";
import { ElMessage } from "element-plus";
import { reactive, ref } from "vue";

import { cmsCreate, cmsDelete, cmsList, cmsUpdate } from "@/api/modules/cms";
import MediaInput from "@/components/MediaInput/index.vue";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const getTableList = () => cmsList("links");

const statusEnum = [
  { label: "待审核", value: "pending", tagType: "warning" },
  { label: "已通过", value: "approved", tagType: "success" },
  { label: "已拒绝", value: "rejected", tagType: "info" }
];

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 70 },
  { prop: "logo", label: "Logo", width: 80 },
  { prop: "name", label: "站点", minWidth: 130 },
  { prop: "url", label: "地址", minWidth: 200, showOverflowTooltip: true },
  { prop: "description", label: "简介", minWidth: 160, showOverflowTooltip: true },
  { prop: "sort", label: "排序", width: 80 },
  { prop: "status", label: "状态", width: 100, enum: statusEnum },
  { prop: "operation", label: "操作", fixed: "right", width: 160 }
]);

const dialogVisible = ref(false);
const saving = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();
const form = reactive<any>({ id: 0, name: "", url: "", logo: "", description: "", sort: 0, status: "pending" });
const rules = {
  name: [{ required: true, message: "请输入站点名称", trigger: "blur" }],
  url: [{ required: true, message: "请输入站点地址", trigger: "blur" }]
};

const openDialog = (row?: any) => {
  Object.assign(form, row ? { ...row } : { id: 0, name: "", url: "", logo: "", description: "", sort: 0, status: "pending" });
  dialogVisible.value = true;
};

const save = () => {
  formRef.value?.validate(async valid => {
    if (!valid) return;
    saving.value = true;
    try {
      const body = { name: form.name, url: form.url, logo: form.logo, description: form.description, sort: form.sort, status: form.status };
      if (form.id) await cmsUpdate("links", form.id, body);
      else await cmsCreate("links", body);
      ElMessage.success("已保存");
      dialogVisible.value = false;
      proTable.value?.getTableList();
    } finally {
      saving.value = false;
    }
  });
};

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("links", p.id), { id: row.id }, `删除友链「${row.name}」`).catch(() => false);
  if (done) proTable.value?.getTableList();
};
</script>

<style scoped lang="scss">
.link-logo {
  width: 32px;
  height: 32px;
}
</style>