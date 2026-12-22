import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const result = spawnSync(process.execPath, [path.join(root, 'node_modules/cordova/bin/cordova'), 'prepare', 'browser'], {
    cwd: root,
    // Cordova installs a plugin it does not know yet through npm. In production mode npm would take
    // that as the request to remove every development dependency, this build's own tools included.
    env: { ...process.env, NODE_ENV: 'production', npm_config_include: 'dev' },
    stdio: 'inherit',
    windowsHide: true
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
