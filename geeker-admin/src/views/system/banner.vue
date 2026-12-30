<template>
  <div class="table-box">
    <ProTable ref="proTable" title="轮播设置" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #tableHeader>
        <el-button type="primary" :icon="CirclePlus" @click="openDialog()">新增轮播</el-button>
        <div class="layout-picker">
          <el-select v-model="page" aria-label="轮播页面" style="width: 124px" :disabled="layoutSaving">
            <el-option v-for="key in pages" :key="key" :label="pageName(key)" :value="key" />
          </el-select>
          <el-radio-group aria-label="轮播布局" :model-value="layouts?.[page]" :disabled="!layouts || layoutSaving" @change="changeLayout">
            <el-radio-button value="single">单图</el-radio-button>
            <el-radio-button value="triple">三图</el-radio-button>
          </el-radio-group>
        </div>
      </template>
      <template #operation="scope">
        <el-button type="primary" link :icon="EditPen" @click="openDialog(scope.row)">编辑</el-button>
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>

    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑轮播' : '新增轮播'" width="620px" draggable>
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="轮播图片" prop="image">
          <div class="image-field">
            <el-image v-if="form.image" :src="form.image" fit="cover" class="banner-preview" />
            <div v-else class="banner-preview empty">未设置</div>
            <div class="image-actions">
              <el-upload :show-file-list="false" accept="image/*" :http-request="doUpload">
                <el-button :loading="uploading" type="primary" plain>上传图片</el-button>
              </el-upload>
              <div style="margin-top: 8px">
                <MediaInput v-model="form.image" placeholder="或直接填写图片地址，也可点选择从媒体库挑" />
              </div>
            </div>
          </div>
        </el-form-item>
        <el-form-item label="轮播标题">
          <el-input v-model="form.title" maxlength="30" show-word-limit placeholder="展示在图片上的标题（可为空）" />
        </el-form-item>
        <el-form-item label="点击链接">
          <el-input v-model="form.link" placeholder="点击轮播图跳转的地址，如 /articles/python 或 https://" />
        </el-form-item>
        <el-form-item label="所属页面">
          <el-select v-model="form.page">
            <el-option label="论坛首页" value="home" />
            <el-option label="图文页" value="explore" />
            <el-option label="文章页" value="articles" />
          </el-select>
        </el-form-item>
        <el-form-item label="位置">
          <el-select v-model="form.position">
            <el-option label="左侧大轮播" value="main" />
            <el-option label="右上小图" value="side_top" />
            <el-option label="右下小图" value="side_bottom" />
          </el-select>
        </el-form-item>
        <el-form-item label="填充样式">
          <el-radio-group v-model="form.style">
            <el-radio value="cover">裁切填充</el-radio>
            <el-radio value="contain">完整显示</el-radio>
          </el-radio-group>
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

<script setup lang="tsx" name="systemBanner">
import { CirclePlus, Delete, EditPen } from "@element-plus/icons-vue";
import type { ElForm, UploadRequestOptions } from "element-plus";
import { ElMessage } from "element-plus";
import { onMounted, reactive, ref } from "vue";
import http from "@/api";

import { cmsCreate, cmsDelete, cmsList, cmsUpdate, uploadFileApi } from "@/api/modules/cms";
import MediaInput from "@/components/MediaInput/index.vue";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const getTableList = () => cmsList("banners");

const pageName = (p: string) => (({ home: "论坛首页", explore: "图文页", articles: "文章页" }) as any)[p] || p;
const pages = ["home", "explore", "articles"];
const page = ref("home");
const layouts = ref<Record<string, string>>();
const layoutSaving = ref(false);
onMounted(async () => {
  layouts.value = (await http.get<Record<string, string>>("/admin/banner-layout")).data;
});
const changeLayout = async (mode: unknown) => {
  if (!layouts.value || layoutSaving.value || typeof mode !== "string") return;
  const key = page.value;
  layoutSaving.value = true;
  try {
    await cmsUpdate("banner-layout", key, { mode });
    layouts.value[key] = mode;
  } finally {
    layoutSaving.value = false;
  }
};

const posName = (p: string) => (({ main: "左侧大轮播", side_top: "右上小图", side_bottom: "右下小图" }) as any)[p] || p;

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  {
    prop: "image",
    label: "图片",
    width: 150,
    render: scope => <el-image src={scope.row.image} fit="cover" style="width:120px;height:60px;border-radius:6px" preview-src-list={[scope.row.image]} preview-teleported lazy />
  },
  { prop: "title", label: "标题", minWidth: 180, showOverflowTooltip: true },
  { prop: "page", label: "页面", width: 110, render: scope => <el-tag size="small" effect="plain">{pageName(scope.row.page)}</el-tag> },
  { prop: "position", label: "位置", width: 120, render: scope => <span>{posName(scope.row.position)}</span> },
  { prop: "link", label: "跳转链接", minWidth: 160, showOverflowTooltip: true },
  { prop: "sort", label: "排序", width: 80 },
  { prop: "status", label: "状态", width: 90, render: scope => (scope.row.status ? <el-tag size="small" type="success">启用</el-tag> : <el-tag size="small" type="info">停用</el-tag>) },
  { prop: "operation", label: "操作", fixed: "right", width: 160 }
]);

const dialogVisible = ref(false);
const saving = ref(false);
const uploading = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();
const empty = { id: 0, title: "", image: "", link: "", page: "home", position: "main", style: "cover", sort: 0, status: 1 };
const form = reactive<any>({ ...empty });
const rules = { image: [{ required: true, message: "请上传或填写图片地址", trigger: "change" }] };

const openDialog = (row?: any) => {
  Object.assign(form, row ? { ...row, status: row.status ? 1 : 0 } : { ...empty });
  dialogVisible.value = true;
};

const doUpload = async (options: UploadRequestOptions) => {
  uploading.value = true;
  try {
    const res = await uploadFileApi(options.file as File);
    form.image = res.data.url;
    ElMessage.success("上传成功");
  } finally {
    uploading.value = false;
  }
};

const save = () => {
  formRef.value?.validate(async valid => {
    if (!valid) return;
    saving.value = true;
    try {
      const body = { title: form.title, image: form.image, link: form.link, page: form.page, position: form.position, style: form.style, sort: form.sort, status: form.status };
      if (form.id) await cmsUpdate("banners", form.id, body);
      else await cmsCreate("banners", body);
      ElMessage.success("已保存");
      dialogVisible.value = false;
      proTable.value?.getTableList();
    } finally {
      saving.value = false;
    }
  });
};

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("banners", p.id), { id: row.id }, `删除轮播「${row.title || row.id}」`).catch(() => false);
  if (done) proTable.value?.getTableList();
};
</script>

<style scoped lang="scss">
.image-field {
  display: flex;
  gap: 14px;
  width: 100%;
  .banner-preview {
    flex-shrink: 0;
    width: 180px;
    height: 100px;
    border-radius: 8px;
    background: var(--el-fill-color-light);
    &.empty {
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      color: var(--el-text-color-secondary);
    }
  }
  .image-actions {
    flex: 1;
  }
}
</style>
<style scoped>
.layout-picker {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-left: 14px;
  vertical-align: middle;
}
</style>
