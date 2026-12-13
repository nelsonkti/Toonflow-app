import { createRouter, createWebHashHistory } from "vue-router";
import { useHelloStore } from "@/stores/hello";
import { useWorkspaceStore } from "@/stores/workspace";
import { publicWeb } from "@/stores/multiTenant";
import { creativeLoginRequired } from "@/stores/sottoCatalog";
import { getSottoSession } from "@/lib/sottoBilling";
import { adminRoute } from "@/pages/multiTenant/router";
const accountPage = () => import("@/pages/account/index.vue");
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: "/",
      redirect: () => publicWeb.value ? "/home" : "/hello",
    },
    {
      path: "/hello",
      beforeEnter: async (_to, from) => publicWeb.value || (!from.matched.length && (creativeLoginRequired.value || getSottoSession()))
        || await useHelloStore().load() ? { path: "/home", replace: true } : true,
      component: () => import("@/pages/hello/index.vue"),
    },
    {
      path: "/home",
      component: () => import("@/pages/home/index.vue"),
      children: [{
        path: "/account",
        meta: { homeSection: "account" },
        children: [
          { path: "", redirect: "/account/overview" },
          { path: "overview", name: "accountOverview", component: accountPage, props: { section: "overview" } },
          { path: "wallet", name: "accountWallet", component: accountPage, props: { section: "wallet" } },
          { path: "addon", name: "accountAddon", component: accountPage, props: { section: "addon" } },
          { path: "orders", name: "accountOrders", component: accountPage, props: { section: "orders" } },
          { path: "usage", name: "accountUsage", component: accountPage, props: { section: "usage" } },
        ],
      }],
    },
    {
      path: "/canvas",
      redirect: "/workspace",
    },
    {
      path: "/workspace",
      beforeEnter: () => publicWeb.value && !useWorkspaceStore().project ? { path: "/home", replace: true } : true,
      component: () => import("@/pages/workspace/index.vue"),
    },
    adminRoute,
  ],
});
export default router;
