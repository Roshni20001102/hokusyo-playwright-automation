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
  
  const dropdown = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');
  await dropdown.waitFor({ state: 'visible', timeout: 5000 });
  
  console.log('Waiting for options to load (spinner to detach)...');
  await dropdown.locator('.ant-spin').waitFor({ state: 'detached', timeout: 15000 }).catch(e => console.log('Spin wait failed:', e.message));
  
  const options = dropdown.locator('.ant-select-item-option');
  const count = await options.count();
  console.log(`Options count: ${count}`);
  for (let i = 0; i < Math.min(count, 5); i++) {
    console.log(`Option ${i}: ${await options.nth(i).textContent()}`);
  }
  
  if (count > 0) {
    console.log('Clicking first option...');
    await options.first().click();
    await page.waitForTimeout(500);
    const selectedVal = await select.locator('.ant-select-selection-item').textContent().catch(() => '');
    console.log(`Selected value in box: "${selectedVal}"`);
  }
  
  await browser.close();
})();
