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

  // Take initial row state
  const firstRow = page.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)').first();
  console.log('Initial row HTML summary:', await firstRow.evaluate(el => el.className));

  // Click Delete button
  const delBtn = firstRow.locator('button:has-text("削除")');
  console.log('Clicking 削除 button...');
  await delBtn.click();
  await page.waitForTimeout(500);

  console.log('After clicking 削除, row class name:', await firstRow.evaluate(el => el.className));
  
  // Check if confirmation modal or alert popped up
  const modal = page.locator('.ant-modal, .ant-popover, .ant-message');
  console.log('Modals/Messages visible count:', await modal.count());
  if (await modal.count() > 0) {
    console.log('Modal/Message text:', await modal.first().textContent());
  }

  // Click cancel or close if popover/modal exists
  const cancelBtn = page.locator('.ant-popover-buttons button:has-text("キャンセル"), .ant-modal-footer button:has-text("キャンセル")');
  if (await cancelBtn.count() > 0) {
    console.log('Found Cancel button in confirmation overlay. Clicking cancel...');
    await cancelBtn.first().click();
    await page.waitForTimeout(500);
    console.log('After cancel, row class name:', await firstRow.evaluate(el => el.className));
  }

  await browser.close();
})();
