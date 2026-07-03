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
  
  // Wait for table
  await page.waitForTimeout(2000);
  
  console.log('Clicking 新規部品追加...');
  await page.locator('button:has-text("新規部品追加")').click();
  await page.waitForTimeout(1000);
  
  const firstRowHTML = await page.evaluate(() => {
    const row = document.querySelector('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    return row ? row.outerHTML : 'Row not found';
  });
  
  console.log('First Row HTML:');
  console.log(firstRowHTML);
  
  await browser.close();
})();
