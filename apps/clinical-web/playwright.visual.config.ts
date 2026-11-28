import {defineConfig,devices} from '@playwright/test';
/**
 * Visual regression for the style-foundation work: every main screen is rendered against a
 * deterministic stand-in for the data API and compared pixel by pixel with a baseline taken
 * from the previous commit. Baselines are machine-specific (fonts), so they are not committed:
 *   npm run test:visual -- --update-snapshots   (on the commit before a CSS change)
 *   npm run test:visual                          (after the change: must report 0 differences)
 * Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to use a system Chrome instead of a downloaded browser.
 */
const env={VITE_NFQ_READ_ONLY_ENABLED:'true',VITE_NFQ_READ_ACCESS_MODE:'anonymous',VITE_NFQ_VARIANT_SOURCE:'variants',
 VITE_NFQ_SUPABASE_URL:'https://visual-mock.supabase.co',VITE_NFQ_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_visualmock'};
const launch=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox']}:{};
export default defineConfig({
 testDir:'./visual',
 snapshotPathTemplate:'{testDir}/__baseline__/{projectName}/{arg}{ext}',
 reporter:'list',
 workers:1,
 expect:{toHaveScreenshot:{maxDiffPixels:0,animations:'disabled',caret:'hide'}},
 use:{baseURL:'http://127.0.0.1:4174',launchOptions:launch},
 projects:[
  {name:'desktop-light',use:{...devices['Desktop Chrome'],viewport:{width:1366,height:900}}},
  {name:'desktop-midnight',use:{...devices['Desktop Chrome'],viewport:{width:1366,height:900},storageState:{cookies:[],origins:[{origin:'http://127.0.0.1:4174',localStorage:[{name:'nfq-research-theme-v1',value:'midnight'}]}]}}},
  {name:'phone-light',use:{...devices['Desktop Chrome'],viewport:{width:390,height:844},isMobile:true,hasTouch:true}},
  {name:'phone-midnight',use:{...devices['Desktop Chrome'],viewport:{width:390,height:844},isMobile:true,hasTouch:true,storageState:{cookies:[],origins:[{origin:'http://127.0.0.1:4174',localStorage:[{name:'nfq-research-theme-v1',value:'midnight'}]}]}}}
 ],
 webServer:{
  command:'npx vite build --outDir .visual-dist --emptyOutDir && npx vite preview --outDir .visual-dist --host 127.0.0.1 --port 4174 --strictPort',
  url:'http://127.0.0.1:4174',env,reuseExistingServer:false,timeout:120_000
 }
});
