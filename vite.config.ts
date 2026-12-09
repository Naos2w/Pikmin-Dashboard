import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';

// Local Tailscale build must never include the unused managed-auth SDK.
export default defineConfig({
 resolve:{alias:[{find:/^\.\/cloud-auth$/,replacement:fileURLToPath(new URL('./src/local-auth.tsx',import.meta.url))}]},
 define:{__PIKMIN_CLOUD__:JSON.stringify(false)}
});
