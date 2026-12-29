import { RouteRecordRaw } from "vue-router";

import { HOME_URL } from "@/config";

/**
 * staticRouter (静态路由)
 * 登录统一走前台 /login?next=/admin#...，后台不再保留独立登录路由
 */
export const staticRouter: RouteRecordRaw[] = [
  {
    path: "/",
    redirect: HOME_URL
  },
  {
    path: "/layout",
    name: "layout",
    component: () => import("@/layouts/index.vue"),
    // component: () => import("@/layouts/indexAsync.vue"),
    redirect: HOME_URL,
    children: []
  },
  {
    // 后台二步验证拦截页（不套后台布局）：全局开启「进入后台二步验证」或本人已绑定身份验证器时，未通过校验先进此页
    path: "/two-factor",
    name: "twoFactor",
    component: () => import("@/views/auth/twoFactor/index.vue"),
    meta: {
      title: "二步验证"
    }
  }
];

/**
 * errorRouter (错误页面路由)
 */
export const errorRouter = [
  {
    path: "/403",
    name: "403",
    component: () => import("@/components/ErrorMessage/403.vue"),
    meta: {
      title: "403页面"
    }
  },
  {
    path: "/404",
    name: "404",
    component: () => import("@/components/ErrorMessage/404.vue"),
    meta: {
      title: "404页面"
    }
  },
  {
    path: "/500",
    name: "500",
    component: () => import("@/components/ErrorMessage/500.vue"),
    meta: {
      title: "500页面"
    }
  },
  // Resolve refresh page, route warnings
  {
    path: "/:pathMatch(.*)*",
    component: () => import("@/components/ErrorMessage/404.vue")
  }
];
