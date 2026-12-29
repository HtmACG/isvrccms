import { onBeforeUnmount, onMounted, ref } from "vue";

/**
 * 窄屏判定（≤768px）。
 *
 * 多个组件共用同一个 ref 和同一个 resize 监听，避免每挂载一个组件就加一个 listener。
 * 之所以不复用 globalStore：那个 store 会持久化到 localStorage，
 * 把「当前是不是窄屏」写进去会污染用户桌面端的布局偏好。
 */
const BREAKPOINT = 768;
const isNarrow = ref(false);
let mounted = 0;

const sync = () => {
  isNarrow.value = window.innerWidth <= BREAKPOINT;
};

export function useNarrow() {
  onMounted(() => {
    mounted += 1;
    if (mounted === 1) window.addEventListener("resize", sync);
    sync();
  });
  onBeforeUnmount(() => {
    mounted -= 1;
    if (mounted === 0) window.removeEventListener("resize", sync);
  });
  return { isNarrow };
}

export { BREAKPOINT as NARROW_BREAKPOINT };
