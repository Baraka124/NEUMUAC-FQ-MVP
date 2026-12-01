import {expect,test} from '@playwright/test';

/* Visual geometry contracts for the real public gateway and dedicated sign-in
 * route. CI has no configured Supabase: never manufacture an authenticated
 * session or claim a login flow works without the actual backend.
 * Landing v3 (Dec 2026): sign-in is one dedicated page; the landing links to it.
 */
test('public entry remains a compact gateway at every breakpoint',async({page})=>{
 for(const width of [320,390,768,1024,1366]){
  await page.setViewportSize({width,height:900});
  await page.goto('/#/');
  await expect(page.getByRole('heading',{level:1,name:/Every CFTR variant/})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'Research tools'})).toBeVisible();
  await expect(page.getByRole('link',{name:/Explore public research/})).toHaveAttribute('href','#/workspace');
  await expect(page.getByTestId('entry-sign-in')).toHaveAttribute('href','#/sign-in');
  await expect(page.getByRole('link',{name:'sign in with neumDESK'})).toHaveAttribute('href','#/sign-in');
  await page.evaluate(()=>document.fonts.ready);
  const layout=await page.locator('.nfq-portal-intro h1').evaluate(el=>{
   const css=getComputedStyle(el),r=el.getBoundingClientRect();
   return {size:parseFloat(css.fontSize),lines:r.height/parseFloat(css.lineHeight)};
  });
  expect(layout.size).toBeLessThanOrEqual(62);
  if(width>=1024)expect(layout.lines).toBeLessThanOrEqual(2.5);
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
});
test('landing sign-in opens the dedicated page with neumDESK first and email second',async({page})=>{
 for(const width of [390,1366]){
  await page.setViewportSize({width,height:900});
  await page.goto('/#/');
  await page.getByTestId('entry-sign-in').click();
  await expect(page).toHaveURL(/#\/sign-in$/);
  const card=page.locator('.nfq-login-card');
  await expect(card.getByRole('heading',{name:'Research sign-in'})).toBeVisible();
  const desk=card.getByTestId('signin-desk');
  await expect(desk).toBeVisible();
  await expect(desk).toContainText('Continue with neumDESK');
  await expect(card.locator('.nfq-s3-desk p')).toContainText('neumDESK email matches a neumuacFQ research account');
  await expect(card.locator('.nfq-s3-or')).toHaveText('or with your email');
  // neumDESK is offered before the email form, in reading order as well as visually.
  const order=await card.evaluate(el=>{const d=el.querySelector('[data-testid="signin-desk"]')!,f=el.querySelector('.nfq-account-form')!;
   return !!(d.compareDocumentPosition(f)&Node.DOCUMENT_POSITION_FOLLOWING)&&d.getBoundingClientRect().top<f.getBoundingClientRect().top;});
  expect(order).toBe(true);
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
});
test('dedicated sign-in shares the clean research entrance without artificial illustration',async({page})=>{
 for(const width of [320,390,768,1366]){
  await page.setViewportSize({width,height:900});
  await page.goto('/#/sign-in');
  const card=page.locator('.nfq-login-card'),stage=page.locator('.nfq-signin-stage');
  await expect(card.getByRole('heading',{name:'Research sign-in'})).toBeVisible();
  await expect(page.locator('.nfq-signin-art')).toHaveCount(0);
  await expect(page.locator('.nfq-signin-masthead img')).toHaveCount(1);
  const logo=await page.locator('.nfq-signin-masthead img').boundingBox();
  expect(logo).not.toBeNull();
  // Original NeumuacFQ logo (Dec 2026): the horizontal lockup (1234×156) at its natural ratio; on phones
  // (≤420px) the mark alone, which is what holds at that size. Tall enough to read either way.
  expect(logo!.height).toBeGreaterThanOrEqual(28);
  const ratio=logo!.width/logo!.height;
  if(width<=420)expect(ratio).toBeLessThan(2.4);
  else expect(Math.abs(ratio-1234/156)).toBeLessThan(0.12);
  await expect(page.getByRole('link',{name:'Reset password'})).toHaveAttribute('href','#/recover');
  await expect(page.getByRole('link',{name:/Continue without signing in/})).toHaveAttribute('href','#/variants');
  const presentation=await card.evaluate(el=>{
   const s=getComputedStyle(el),r=el.getBoundingClientRect();
   return {bg:s.backgroundColor,shadow:s.boxShadow,width:r.width};
  });
  expect(presentation.bg).toBe('rgba(0, 0, 0, 0)');
  expect(presentation.shadow).toBe('none');
  if(width>=1024)expect(presentation.width).toBeLessThanOrEqual(360);
  const visual=await stage.evaluate(el=>getComputedStyle(el).backgroundImage);
  expect(visual).toBe('none');
  await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }
});
test('the account column says only what an account actually adds',async({page})=>{
 await page.setViewportSize({width:1366,height:900});
 await page.goto('/#/sign-in');
 const ctx=page.locator('.nfq-signin-context');
 await expect(ctx.getByRole('heading',{name:'What an account adds'})).toBeVisible();
 await expect(ctx.locator('.nfq-s3-adds li strong')).toHaveText(['Follow variants','Issue verifiable PDFs','Propose corrections']);
 await expect(ctx.getByRole('link',{name:/Explore public research/})).toHaveAttribute('href','#/workspace');
});
test('auth form optics stay consistent when the real service is absent in CI',async({page})=>{
 await page.setViewportSize({width:1366,height:900});
 await page.goto('/#/sign-in');
 const host=page.locator('.nfq-login-card');
 await expect(host.getByRole('status')).toContainText('Account sign-in is not configured');
 // Test-only static controls exercise the authored CSS; these are not
 // connected to an auth service and cannot submit credentials.
 const layout=await host.evaluate(el=>{
  const form=document.createElement('div');
  form.className='nfq-account-fields';
  form.setAttribute('aria-hidden','true');
  const input=document.createElement('input');input.type='email';
  const submit=document.createElement('button');submit.textContent='Sign in';
  submit.setAttribute('type','submit');submit.disabled=true;
  form.append(input,submit);el.append(form);
  const i=getComputedStyle(input),b=getComputedStyle(submit);
  const desk=el.querySelector('[data-testid="signin-desk"]')!.getBoundingClientRect();
  const result={inputHeight:input.getBoundingClientRect().height,inputBackground:i.backgroundColor,
   buttonWidth:submit.getBoundingClientRect().width,deskWidth:desk.width,
   buttonHeight:submit.getBoundingClientRect().height,buttonBackground:b.backgroundColor};
  form.remove();return result;
 });
 expect(layout.inputHeight).toBeLessThanOrEqual(48);
 expect(layout.inputBackground).toBe('rgb(255, 255, 255)');
 // Both ways in are the same full width.
 expect(Math.abs(layout.buttonWidth-layout.deskWidth)).toBeLessThanOrEqual(1);
 expect(layout.buttonHeight).toBeLessThanOrEqual(52);
 expect(layout.buttonBackground).not.toBe('rgba(0, 0, 0, 0)');
});
