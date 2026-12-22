/** 層の依存方向。層の説明は README と docs/design.md を参照。 */
const layer = (name, allowed) => ({
  name: `${name}-depends-only-on-${allowed.join("-") || "nothing"}`,
  severity: "error",
  from: { path: `^app/${name}/`, pathNot: "\\.test\\.tsx?$" },
  to: { path: "^app/", pathNot: `^app/(${[name, ...allowed].join("|")})/` },
});

module.exports = {
  forbidden: [
    layer("domain", []),
    layer("storage", ["domain"]),
    layer("services", ["domain", "storage"]),
    layer("web", ["domain", "services"]),
    layer("ui", ["domain"]),
    layer("monitoring", []),
    layer("routes", ["domain", "services", "web", "ui"]),
    {
      name: "domain-is-pure",
      comment: "domain はブラウザでも動く純粋な TypeScript に保つ",
      severity: "error",
      from: { path: "^app/domain/", pathNot: "\\.test\\.ts$" },
      to: { dependencyTypes: ["core", "npm", "npm-dev"] },
    },
    {
      name: "sqlite-only-in-storage",
      severity: "error",
      from: { path: "^app/", pathNot: "^app/storage/" },
      to: { path: "sqlite$" },
    },
    {
      name: "no-production-import-of-tests",
      severity: "error",
      from: { pathNot: "\\.test\\.tsx?$" },
      to: { path: "\\.test\\.tsx?$" },
    },
    { name: "no-circular", severity: "error", from: {}, to: { circular: true } },
    { name: "no-unresolvable", severity: "error", from: {}, to: { couldNotResolve: true } },
  ],
  options: {
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    doNotFollow: { path: "node_modules" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "module", "node", "types", "default"],
    },
    exclude: { path: "\\+types/" },
  },
};
