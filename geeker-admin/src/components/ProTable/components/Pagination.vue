<template>
  <!-- 分页组件 -->
  <el-pagination
    :background="true"
    :current-page="pageable.pageNum"
    :page-size="pageable.pageSize"
    :page-sizes="maxSize === 50 ? [10, 25, 50] : [10, 25, 50, 100]"
    :total="pageable.total"
    :size="globalStore?.assemblySize ?? 'default'"
    :layout="compact ? 'sizes, prev, slot, next' : 'total, sizes, prev, pager, next, jumper'"
    @size-change="handleSizeChange"
    @current-change="handleCurrentChange"
  >
    <span v-if="compact" class="compact-page">{{ pageable.pageNum }} / {{ Math.max(1, Math.ceil(pageable.total / pageable.pageSize)) }}</span>
  </el-pagination>
</template>

<script setup lang="ts" name="Pagination">
import { useGlobalStore } from "@/stores/modules/global";

const globalStore = useGlobalStore();

interface Pageable {
  pageNum: number;
  pageSize: number;
  total: number;
}

interface PaginationProps {
  compact?: boolean;
  maxSize?: number;
  pageable: Pageable;
  handleSizeChange: (size: number) => void;
  handleCurrentChange: (currentPage: number) => void;
}

defineProps<PaginationProps>();
</script>
