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
  if (!magicLink) throw new Error('No magic link');
  await page.goto(magicLink);
  await page.waitForURL(/.*\/admin(\/?$|\?.*$)/, { timeout: 15000 });
  console.log('Login successful.');

  console.log('Navigating to parts-names...');
  await page.goto('https://dev.hokusyo.site/admin/parts-names');
  await page.waitForTimeout(3000);
  
  // Save screenshot
  const screenshotPath = path.resolve(__dirname, 'parts_names_loaded.png');
  await page.screenshot({ path: screenshotPath, fullPage: true });
  console.log(`Screenshot saved to: ${screenshotPath}`);

  // Extract page content info
  const info = await page.evaluate(() => {
    const title = document.title;
    const headerText = document.querySelector('h1, h2, h3, [class*="header"], [class*="title"]')?.textContent || '';
    const breadcrumb = document.querySelector('[class*="breadcrumb"]')?.textContent || '';
    const buttons = Array.from(document.querySelectorAll('button')).map(b => (b.textContent || '').trim());
    const tableHeaders = Array.from(document.querySelectorAll('table th')).map(th => (th.textContent || '').trim());
    const tableRowsCount = document.querySelectorAll('tbody tr').length;
    const inputs = Array.from(document.querySelectorAll('input')).map(i => ({
      placeholder: i.getAttribute('placeholder') || '',
      type: i.getAttribute('type') || '',
      className: i.className || ''
    }));

    return { title, headerText, breadcrumb, buttons, tableHeaders, tableRowsCount, inputs };
  });

  console.log('Page Inspection Info:', JSON.stringify(info, null, 2));

  await browser.close();
})();
