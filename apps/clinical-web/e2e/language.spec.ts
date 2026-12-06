import {test,expect} from '@playwright/test';

// NFQ-039 · Spanish/English interface. A Spanish browser opens in Spanish (CHUAC/SERGAS),
// the header switch changes language, and the choice survives a reload.
test.describe('interface language',()=>{
 test.use({locale:'es-ES'});
 test('a Spanish browser opens in Spanish and the choice persists',async({page,isMobile})=>{
  test.skip(isMobile,'the desktop header switch is hidden on phones; phones switch from the menu');
  await page.goto('/#/variants');
  await expect(page.locator('html')).toHaveAttribute('lang','es');
  const nav=page.getByRole('navigation',{name:'Workspaces'});
  await expect(nav.getByRole('link',{name:'Variantes'})).toBeVisible();
  await expect(nav.getByRole('link',{name:'Respuesta de moduladores'})).toBeVisible();
  await page.getByTestId('nfq-language-switch').click();
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  await expect(nav.getByRole('link',{name:'Variants',exact:true})).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  await expect(nav.getByRole('link',{name:'Modulator answer',exact:true})).toBeVisible();
 });
 test('phones switch language from the workspace menu',async({page,isMobile})=>{
  test.skip(!isMobile,'phone menu only');
  await page.goto('/#/variants');
  await page.getByRole('button',{name:'Espacios',exact:true}).click();
  await page.getByRole('button',{name:'English',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('lang','en');
 });
});
