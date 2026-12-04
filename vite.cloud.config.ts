import {defineConfig} from 'vite';

// Never copy the local private public/data/snapshots.json to a cloud build.
export default defineConfig({
 publicDir:false,
 build:{outDir:'dist-cloud',emptyOutDir:true},
 define:{__PIKMIN_CLOUD__:JSON.stringify(true)}
});
