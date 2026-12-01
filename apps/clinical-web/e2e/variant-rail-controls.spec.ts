import {expect,test} from '@playwright/test';

/* Variant search controls with the signed-in fourth control (My session) and the Saved panel open.
 * CI cannot sign in, so the session control is added to the DOM exactly as the template renders it
 * (same classes); the layout under test is the real stylesheet. */
test('signed-in search controls form a 2×2 grid and never overlap the saved panel at any width',async({page})=>{
 for(const route of ['/#/variants']){
  await page.setViewportSize({width:1200,height:900});
  await page.goto(route);
  const row=page.locator('.record-rail .discovery-utility-row');
  await expect(row).toBeVisible();
  await row.evaluate(el=>{
   const batch=el.querySelector('.nfq-batch-toggle')!;
   const s=document.createElement('button');s.type='button';s.className='nfq-saved-trigger nfq-session-toggle';
   s.innerHTML='My session<span> · 3</span>';batch.after(s);
  });
  await page.getByTestId('saved-variants-toggle').click();
  await expect(page.getByTestId('saved-variants-panel')).toBeVisible();
  for(let width=320;width<=1920;width+=40){
   await page.setViewportSize({width,height:900});
   const g=await row.evaluate(el=>{
    const box=(s:string)=>el.querySelector(s)!.getBoundingClientRect();
    const kids=[...el.children].map(k=>k.getBoundingClientRect()).filter(r=>r.height>0);
    const panel=document.querySelector('#saved-variants-panel')!.getBoundingClientRect();
    return {kidsBottom:Math.max(...kids.map(k=>k.bottom)),rowBottom:el.getBoundingClientRect().bottom,panelTop:panel.top,
     batch:box('.nfq-batch-toggle'),session:box('.nfq-session-toggle'),filters:box('.variant-filter-anchor')};
   });
   expect(g.kidsBottom,`controls inside their row at ${width}px`).toBeLessThanOrEqual(g.rowBottom+1);
   expect(g.panelTop,`saved panel below the controls at ${width}px`).toBeGreaterThanOrEqual(g.kidsBottom);
   // 2×2: Batch lookup and My session share the second row, each half width.
   expect(Math.abs(g.batch.top-g.session.top),`batch and session on one row at ${width}px`).toBeLessThanOrEqual(1);
   expect(g.batch.top,`second row at ${width}px`).toBeGreaterThan(g.filters.top);
   expect(Math.abs(g.batch.width-g.session.width)).toBeLessThanOrEqual(1);
  }
 }
});
