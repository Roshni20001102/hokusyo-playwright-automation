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
  
  console.log('Clicking 新規部品追加...');
  await page.locator('button:has-text("新規部品追加")').click();
  await page.waitForTimeout(1000);

  const newRow = page.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)').first();
  const select = newRow.locator('.ant-select').nth(0);
  
  console.log('Clicking select...');
  await select.click({ force: true });
  await page.waitForTimeout(1000);
  
  const dropdownHTML = await page.evaluate(() => {
    const dropdown = document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');
    return dropdown ? dropdown.outerHTML : 'Dropdown not found';
  });
  
  console.log('Dropdown HTML:');
  console.log(dropdownHTML);
  
  await browser.close();
})();
