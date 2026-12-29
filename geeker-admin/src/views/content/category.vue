<template>
  <div class="table-box">
    <ProTable ref="proTable" title="分类列表" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #tableHeader>
        <el-button type="primary" :icon="CirclePlus" @click="openDialog()">新增分类</el-button>
      </template>
      <template #operation="scope">
        <el-button type="primary" link :icon="EditPen" @click="openDialog(scope.row)">编辑</el-button>
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>

    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑分类' : '新增分类'" width="520px" draggable>
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="所属模块" prop="kind">
          <el-select v-model="form.kind" :disabled="!!form.id">
            <el-option label="帖子" value="post" />
            <el-option label="图文" value="work" />
            <el-option label="文章" value="article" />
          </el-select>
        </el-form-item>
        <el-form-item label="分类名称" prop="name">
          <el-input v-model="form.name" placeholder="分类名称" />
        </el-form-item>
        <el-form-item label="标识 slug" prop="slug">
          <el-input v-model="form.slug" placeholder="留空自动生成" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.description" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="form.sort" :min="0" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="form.status" :active-value="1" :inactive-value="0" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="tsx" name="contentCategory">
import { CirclePlus, Delete, EditPen } from "@element-plus/icons-vue";
import type { ElForm } from "element-plus";
import { ElMessage } from "element-plus";
import { reactive, ref } from "vue";

import { cmsCreate, cmsDelete, cmsList, cmsUpdate } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const getTableList = () => cmsList("categories");

const kindName = (k: string) => (({ post: "帖子", work: "图文", article: "文章" }) as any)[k] || k;

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 80 },
  { prop: "name", label: "分类名称", minWidth: 150 },
  { prop: "kind", label: "模块", width: 100, render: scope => <el-tag size="small" effect="plain">{kindName(scope.row.kind)}</el-tag> },
  { prop: "slug", label: "标识", minWidth: 140 },
  { prop: "content_count", label: "内容数", width: 90 },
  { prop: "sort", label: "排序", width: 80 },
  { prop: "status", label: "状态", width: 90, render: scope => (scope.row.status ? <el-tag size="small" type="success">启用</el-tag> : <el-tag size="small" type="info">停用</el-tag>) },
  { prop: "operation", label: "操作", fixed: "right", width: 160 }
]);

const dialogVisible = ref(false);
const saving = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();
const form = reactive<any>({ id: 0, kind: "post", name: "", slug: "", description: "", sort: 0, status: 1 });
const rules = { name: [{ required: true, message: "请输入分类名称", trigger: "blur" }] };

const openDialog = (row?: any) => {
  Object.assign(form, row ? { ...row, status: row.status ? 1 : 0 } : { id: 0, kind: "post", name: "", slug: "", description: "", sort: 0, status: 1 });
  dialogVisible.value = true;
};

const save = () => {
  formRef.value?.validate(async valid => {
    if (!valid) return;
    saving.value = true;
    try {
      const body = { kind: form.kind, name: form.name, slug: form.slug, description: form.description, sort: form.sort, status: form.status };
      if (form.id) await cmsUpdate("categories", form.id, body);
      else await cmsCreate("categories", body);
      ElMessage.success("已保存");
      dialogVisible.value = false;
      proTable.value?.getTableList();
    } finally {
      saving.value = false;
    }
  });
};

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("categories", p.id), { id: row.id }, `删除分类「${row.name}」`).catch(() => false);
  if (done) proTable.value?.getTableList();
};
</script>