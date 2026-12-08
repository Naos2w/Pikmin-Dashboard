import {defineConfig} from 'vite';

// Never copy the local private public/data/snapshots.json to a cloud build.
export default defineConfig({
 publicDir:false,
 // Keep the stable React runtime in its own cacheable chunk. The auth gate
 // remains the existing cloud implementation; no authentication is bypassed.
 build:{outDir:'dist-cloud',emptyOutDir:true,rollupOptions:{output:{manualChunks:{'react-vendor':['react','react-dom/client']}}}},
 define:{__PIKMIN_CLOUD__:JSON.stringify(true)}
});
