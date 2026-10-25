/**
 * Keep transitive packages on patched releases when upstream packages still
 * publish an exact vulnerable dependency range. The hooks are applied by
 * pnpm during install and are reflected in pnpm-lock.yaml.
 */
function readPackage(pkg) {
  if (pkg.name === "@aws-sdk/xml-builder") {
    pkg.dependencies = {
      ...pkg.dependencies,
      "fast-xml-parser": "5.11.1"
    };
  }

  if (pkg.name === "express") {
    pkg.dependencies = {
      ...pkg.dependencies,
      "path-to-regexp": "0.1.13"
    };
  }

  // ExcelJS still declares uuid 8.x. Its runtime only uses v4(), which is
  // compatible with the patched uuid 11.x release and avoids the vulnerable
  // v3/v5 buffer handling in the older package.
  if (pkg.name === "exceljs") {
    pkg.dependencies = {
      ...pkg.dependencies,
      uuid: "11.1.1"
    };
  }

  return pkg;
}

module.exports = {
  hooks: {
    readPackage
  }
};
