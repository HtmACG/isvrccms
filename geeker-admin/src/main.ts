import { createApp } from "vue";

// iconfont css
import "@/assets/iconfont/iconfont.scss";
// font css
import "@/assets/fonts/font.scss";
// element css
import "element-plus/dist/index.css";
// element dark css
import "element-plus/theme-chalk/dark/css-vars.css";
// custom styles
import "@/styles/index.scss";
// svg icons
import "virtual:svg-icons-register";

// element icons
import * as Icons from "@element-plus/icons-vue";
// 侧边栏统一镂空线性图标（Lucide，纯描边风格）
import {
  AppWindow,
  Award,
  BadgeCheck,
  BarChart3,
  Bell,
  ClipboardCheck,
  FileCheck,
  FileText,
  Flag,
  Globe,
  Home,
  IdCard,
  Image,
  Images,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  Link,
  Megaphone,
  MessageCircle,
  MessageSquare,
  MessagesSquare,
  Newspaper,
  ScrollText,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  User,
  Users
} from "lucide-vue-next";
// element plus
import ElementPlus from "element-plus";

// custom directives
import directives from "@/directives/index";
// vue i18n
import I18n from "@/languages/index";
// vue Router
import router from "@/routers";
// pinia store
import pinia from "@/stores";
// errorHandler
import errorHandler from "@/utils/errorHandler";

import App from "./App.vue";

const app = createApp(App);

app.config.errorHandler = errorHandler;

// register the element Icons component
Object.keys(Icons).forEach(key => {
  app.component(key, Icons[key as keyof typeof Icons]);
});

// 注册 Lucide 线性图标（同名覆盖 Element 图标，保证侧边栏/页签/面包屑统一镂空线性风格）
const lineIcons = {
  AppWindow,
  Award,
  BadgeCheck,
  BarChart3,
  Bell,
  ClipboardCheck,
  FileCheck,
  FileText,
  Flag,
  Globe,
  Home,
  IdCard,
  Image,
  Images,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  Link,
  Megaphone,
  MessageCircle,
  MessageSquare,
  MessagesSquare,
  Newspaper,
  ScrollText,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  User,
  Users
};
Object.entries(lineIcons).forEach(([name, comp]) => app.component(name, comp));

app.use(ElementPlus).use(directives).use(pinia).use(router).use(I18n).mount("#app");
