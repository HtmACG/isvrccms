<template>
  <el-dialog v-model="visible" title="选择媒体" width="760px" append-to-body draggable>
    <div class="picker-bar">
      <el-radio-group v-model="kind" size="small" @change="reload">
        <el-radio-button value="">全部</el-radio-button>
        <el-radio-button value="image">图片</el-radio-button>
        <el-radio-button value="video">视频</el-radio-button>
      </el-radio-group>
      <el-upload :show-file-list="false" accept="image/*,video/*" multiple :http-request="doUpload">
        <el-button size="small" type="primary" plain :icon="Upload" :loading="uploading > 0">上传媒体</el-button>
      </el-upload>
    </div>

    <div v-loading="loading" class="picker-grid">
      <button v-for="m in items" :key="m.id" type="button" class="picker-item" :title="m.name" @click="pick(m)">
        <video v-if="m.kind === 'video'" :src="m.url" preload="metadata" muted playsInline class="picker-thumb" />
        <img v-else :src="m.url" :alt="m.name" loading="lazy" class="picker-thumb" />
        <span class="picker-name">{{ m.name }}</span>
      </button>
      <el-empty v-if="!loading && !items.length" description="暂无媒体，可先上传" :image-size="60" />
    </div>

    <template #footer>
      <div class="picker-foot">
        <span class="picker-tip">点击缩略图，把它的地址填回输入框</span>
        <el-pagination
          v-model:current-page="page"
          :page-size="pageSize"
          :total="total"
          size="small"
          background
          layout="prev, pager, next"
          @current-change="load"
        />
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts" name="MediaPicker">
import { Upload } from "@element-plus/icons-vue";
import { ElMessage, type UploadRequestOptions } from "element-plus";
import { ref } from "vue";

import { cmsPage, uploadFileApi } from "@/api/modules/cms";

const emit = defineEmits<{ (e: "pick", url: string): void }>();

const visible = ref(false);
const kind = ref("");
const page = ref(1);
const pageSize = 24;
const total = ref(0);
const items = ref<any[]>([]);
const loading = ref(false);

const load = async () => {
  loading.value = true;
  try {
    const res = await cmsPage("media", { pageNum: page.value, pageSize, kind: kind.value });
    items.value = res.data.list || [];
    total.value = res.data.total || 0;
  } finally {
    loading.value = false;
  }
};
const reload = () => {
  page.value = 1;
  load();
};
const open = () => {
  visible.value = true;
  reload();
};
const pick = (m: any) => {
  emit("pick", m.url);
  visible.value = false;
};

/** 选媒体时顺手上传：与媒体库页同一接口，传完刷新列表即可选用 */
const uploading = ref(0);
const doUpload = async (options: UploadRequestOptions) => {
  uploading.value++;
  try {
    await uploadFileApi(options.file as File);
    ElMessage.success(`「${(options.file as File).name}」上传成功`);
    reload();
  } catch (e: any) {
    ElMessage.error(e?.message || "上传失败");
  } finally {
    uploading.value--;
  }
};

defineExpose({ open });
</script>

<style scoped lang="scss">
.picker-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.picker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 10px;
  min-height: 180px;
  max-height: 52vh;
  overflow-y: auto;
  padding-right: 2px;
}
.picker-item {
  padding: 0;
  overflow: hidden;
  text-align: left;
  cursor: pointer;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  transition: border-color 0.15s;
  &:hover {
    border-color: var(--el-color-primary);
  }
}
.picker-thumb {
  display: block;
  width: 100%;
  height: 90px;
  object-fit: cover;
  background: var(--el-fill-color);
}
.picker-name {
  display: block;
  padding: 4px 6px;
  overflow: hidden;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.picker-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.picker-tip {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>