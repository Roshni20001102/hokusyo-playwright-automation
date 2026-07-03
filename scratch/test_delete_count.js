const { chromium } = require('@playwright/test');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  const devLoginEmail = process.env.DEV_LOGIN_EMAIL || 'admin@hokusyo.site';
  const devLoginUrl = 'https://dev.hokusyo.site/admin/login';

  console.log('Logging in...');
  await page.goto(devLoginUrl);
  await page.locator('input[type="email"]').fill(devLoginEmail);
  await page.locator('button[type="submit"]').click();

  const magicLinkLocator = page.locator('a[href*="/admin/login/callback"]');
  await magicLinkLocator.waitFor({ state: 'visible', timeout: 15000 });
  const magicLink = await magicLinkLocator.getAttribute('href');
  await page.goto(magicLink);
  await page.waitForURL(url => url.pathname === '/admin' || url.pathname === '/admin/', { timeout: 30000 });
  
  console.log('Navigating to parts-names...');
  await page.goto('https://dev.hokusyo.site/admin/parts-names');
  await page.waitForTimeout(2000);

  const rowsBefore = await page.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)').count();
  console.log('Rows count before click 削除:', rowsBefore);

  const firstRow = page.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)').first();
  const delBtn = firstRow.locator('button:has-text("削除")');
  console.log('Clicking 削除 button...');
  await delBtn.click();
  await page.waitForTimeout(500);

  const rowsAfter = await page.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)').count();
  console.log('Rows count after click 削除:', rowsAfter);
  
  await browser.close();
})();
