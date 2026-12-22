import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';

// Local Tailscale build must never include the unused managed-auth SDK.
export default defineConfig({
 resolve:{alias:[{find:/^\.\/cloud-auth$/,replacement:fileURLToPath(new URL('./src/local-auth.tsx',import.meta.url))}]},
 // Match cloud chunking so expanding queue logic does not invalidate the cached React runtime.
 build:{rollupOptions:{output:{manualChunks:{'react-vendor':['react','react-dom/client']}}}},
 define:{__PIKMIN_CLOUD__:JSON.stringify(false)}
});
