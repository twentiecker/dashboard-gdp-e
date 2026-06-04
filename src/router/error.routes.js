const errorRoutes = [
  {
    path: "/error",
    component: () => import("@/layouts/AuthLayout.vue"),
    children: [
      {
        path: "unauthorized",
        name: "Unauthorized",
        component: () => import("@/views/errors/UnauthorizedView.vue"),
      },
      {
        path: "/:pathMatch(.*)*",
        name: "NotFound",
        component: () => import("@/views/errors/NotFoundView.vue"),
      },
    ],
  },
];

export default errorRoutes;
