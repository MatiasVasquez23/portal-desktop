const path = require('path');
const { execFileSync } = require('child_process');
// En Mac firma "ad hoc" la app para que arranque también en chips Apple (sin cuenta de desarrollador).
exports.default = async ctx => {
  if (ctx.electronPlatformName !== 'darwin') return;
  const app = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.app');
  execFileSync('codesign', ['--force', '--deep', '-s', '-', app], { stdio: 'inherit' });
};
