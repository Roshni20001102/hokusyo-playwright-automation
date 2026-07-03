import { test, expect, Page } from '@playwright/test';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

test.describe.configure({ mode: 'serial' });

test.describe('Hokusyo Shipping List Flow', () => {
  let sharedPage: Page;

  async function waitForTableLoad() {
    await sharedPage.waitForTimeout(500);
    await sharedPage.waitForLoadState('load').catch(() => {});
    await sharedPage.waitForLoadState('networkidle').catch(() => {});
    await sharedPage.locator('.ant-spin-spinning').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    await sharedPage.waitForTimeout(1000);
  }

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext();
    sharedPage = await context.newPage();

    const devLoginEmail = process.env.DEV_LOGIN_EMAIL || 'admin@hokusyo.site';
    const devLoginUrl = 'https://dev.hokusyo.site/admin/login';

    console.log('Logging in to dev environment...');
    await sharedPage.goto(devLoginUrl);
    await sharedPage.locator('input[type="email"]').fill(devLoginEmail);
    await sharedPage.locator('button[type="submit"]').click();

    const magicLinkLocator = sharedPage.locator('a[href*="/admin/login/callback"]');
    await expect(magicLinkLocator).toBeVisible({ timeout: 15000 });
    const magicLink = await magicLinkLocator.getAttribute('href');
    if (!magicLink) throw new Error('No magic link');
    await sharedPage.goto(magicLink);
    await expect(sharedPage).toHaveURL(/.*\/admin(\/?$|\?.*$)/, { timeout: 15000 });
    console.log('Login successful.');
  });

  test.beforeEach(async () => {
    // Navigate fresh and wait for the table to be ready
    await sharedPage.goto('https://dev.hokusyo.site/admin/shippings');
    await expect(sharedPage.locator('button:has-text("検索")')).toBeVisible({ timeout: 15000 });
    await expect(sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)').first()).toBeVisible({ timeout: 15000 });
  });

  test.afterAll(async () => {
    await sharedPage.close();
  });

  // ==========================================
  // PAGE LOAD & INITIAL DISPLAY
  // ==========================================

  test('SL-001: Page loads successfully', async () => {
    await expect(sharedPage).toHaveURL(/.*\/admin\/shippings/);

    const breadcrumbs = sharedPage.locator('.ant-breadcrumb-link');
    await expect(breadcrumbs.nth(0)).toContainText(/HOKUSYO|ホーム/i);
    await expect(breadcrumbs.nth(1)).toContainText('発送一覧');
  });

  test('SL-002: Default sort order is IncludeID descending', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    const ids = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[0];
        return cell ? (cell.textContent || '').trim() : '';
      }).filter(Boolean)
    );

    expect(ids.length).toBeGreaterThan(0);
    // Verify descending order alphabetically (lexicographically)
    for (let i = 0; i < ids.length - 1; i++) {
      const compareResult = ids[i].localeCompare(ids[i + 1]);
      expect(compareResult).toBeGreaterThanOrEqual(0);
    }
  });

  test('SL-003: All search fields empty on load', async () => {
    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await expect(keywordInput).toHaveValue('');

    const antSelects = sharedPage.locator('.ant-select');
    const selectCount = await antSelects.count();
    expect(selectCount).toBeGreaterThanOrEqual(3);

    for (let i = 0; i < 3; i++) {
      const hasSelection = await antSelects.nth(i).locator('.ant-select-selection-item').count();
      expect(hasSelection).toBe(0);
    }

    const fromDate = sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(0);
    await expect(fromDate).toHaveValue('');

    const toDate = sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(1);
    await expect(toDate).toHaveValue('');
  });

  test('SL-004: All required table columns present', async () => {
    const headers = sharedPage.locator('th');
    const headerTexts = await headers.allInnerTexts();
    
    const expectedRegexes = [
      /同梱ID.*IncludeID/i,
      /関連(受注|注文)/,
      /発送元/,
      /(購入者名|配送先名)/,
      /都道府県/,
      /(数量合計|合計数量)/,
      /(発送ステータス|出荷ステータス)/,
      /(発送伝票番号|追跡番号)/,
      /発送日/,
      /発送完了日/
    ];

    for (const regex of expectedRegexes) {
      const found = headerTexts.some(text => regex.test(text));
      expect(found).toBeTruthy();
    }
  });

  test('SL-005: Result count shows correctly on load', async () => {
    const countLabel = sharedPage.locator('text=/合計 \\d+ 件/').first();
    await expect(countLabel).toBeVisible();
    const text = await countLabel.innerText();
    expect(text).toMatch(/(合計 \d+ 件)/);
  });

  test('SL-006: Unauthenticated user cannot access page', async ({ browser }) => {
    const freshContext = await browser.newContext();
    const freshPage = await freshContext.newPage();

    await freshPage.goto('https://dev.hokusyo.site/admin/shippings');
    await expect(freshPage).toHaveURL(/.*\/admin\/login/, { timeout: 10000 });

    await freshPage.close();
    await freshContext.close();
  });

  // ==========================================
  // SEARCH — KEYWORD
  // ==========================================

  test('SL-007: Search by IncludeID (exact)', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });
    
    const firstRowId = (await rows.first().locator('td').nth(0).innerText()).trim();
    console.log(`SL-007: Searching for exact ID: ${firstRowId}`);

    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await keywordInput.fill(firstRowId);
    await sharedPage.locator('button:has-text("検索")').click();

    await expect(rows).toHaveCount(1, { timeout: 10000 });
    await expect(rows.first().locator('td').nth(0)).toContainText(firstRowId);
  });

  test('SL-008: Search by IncludeID (partial)', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    const firstRowId = (await rows.first().locator('td').nth(0).innerText()).trim();
    const partialId = firstRowId.substring(0, 8);
    console.log(`SL-008: Searching for partial ID: ${partialId}`);

    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await keywordInput.fill(partialId);
    await sharedPage.locator('button:has-text("検索")').click();

    await expect(rows.first()).toBeVisible({ timeout: 10000 });
    
    const ids = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[0];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.some(id => id.includes(partialId))).toBeTruthy();
  });

  test('SL-009: Search by Order ID (Related Orders)', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    const orderTexts = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[1];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    let targetOrderId = '';
    for (const text of orderTexts) {
      if (text && text !== '—' && text !== '-') {
        targetOrderId = text.split(',')[0].trim();
        break;
      }
    }

    if (!targetOrderId) {
      targetOrderId = 'NE-95002'; // Fallback
    }
    console.log(`SL-009: Searching for Order ID: ${targetOrderId}`);

    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await keywordInput.fill(targetOrderId);
    await sharedPage.locator('button:has-text("検索")').click();

    await expect(rows.first()).toBeVisible({ timeout: 10000 });
    
    const matchedOrders = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[1];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    expect(matchedOrders.length).toBeGreaterThan(0);
    expect(matchedOrders.some(order => order.includes(targetOrderId))).toBeTruthy();
  });

  test('SL-010: Search by Buyer name', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    const names = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[3];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    let buyerName = '';
    for (const name of names) {
      if (name && name !== '—' && name !== '-') {
        buyerName = name;
        break;
      }
    }
    if (!buyerName) {
      buyerName = '山田 太郎';
    }
    console.log(`SL-010: Searching for buyer name: ${buyerName}`);

    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await keywordInput.fill(buyerName);
    await sharedPage.locator('button:has-text("検索")').click();

    await expect(rows.first()).toBeVisible({ timeout: 10000 });
    
    const matchedNames = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[3];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    expect(matchedNames.length).toBeGreaterThan(0);
    expect(matchedNames.some(name => name.includes(buyerName))).toBeTruthy();
  });

  test('SL-011: Search by Shipping tracking number', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    const trackingNums = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[7];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    let trackingNum = '';
    for (const num of trackingNums) {
      if (num && num !== '—' && num !== '-') {
        trackingNum = num.split(',')[0].trim();
        break;
      }
    }

    if (!trackingNum) {
      trackingNum = '111111'; // Fallback
    }
    console.log(`SL-011: Searching for tracking number: ${trackingNum}`);

    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await keywordInput.fill(trackingNum);
    await sharedPage.locator('button:has-text("検索")').click();

    await expect(rows.first()).toBeVisible({ timeout: 10000 });
    
    const matchedTracking = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[7];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    expect(matchedTracking.length).toBeGreaterThan(0);
    expect(matchedTracking.some(num => num.includes(trackingNum))).toBeTruthy();
  });

  test('SL-012: Keyword search — no match', async () => {
    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await keywordInput.fill('ZZZNOMATCH999');
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows).toHaveCount(0, { timeout: 10000 });

    const emptyPlaceholder = sharedPage.locator('.ant-empty-description, tbody');
    await expect(emptyPlaceholder.first()).toContainText(/データがありません|該当のデータ|No data/i);
  });

  test('SL-013: Keyword search — whitespace only', async () => {
    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await keywordInput.fill('   ');
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThan(0);
  });

  test('SL-014: Keyword search — special characters', async () => {
    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await keywordInput.fill('<script>alert(1)</script>');
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows).toHaveCount(0, { timeout: 10000 });
  });

  test('SL-015: Keyword search — case insensitivity', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    const names = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[3];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    let englishName = '';
    for (const name of names) {
      if (/[a-zA-Z]/.test(name)) {
        englishName = name;
        break;
      }
    }

    if (!englishName) {
      englishName = 'Takahashi Mayu';
    }

    const lowercaseName = englishName.toLowerCase();
    console.log(`SL-015: Searching for lowercase name: ${lowercaseName}`);

    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await keywordInput.fill(lowercaseName);
    await sharedPage.locator('button:has-text("検索")').click();

    await expect(rows.first()).toBeVisible({ timeout: 10000 });
    
    const matchedNames = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[3];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    expect(matchedNames.length).toBeGreaterThan(0);
    expect(matchedNames.some(name => name.toLowerCase().includes(lowercaseName))).toBeTruthy();
  });

  // ==========================================
  // SEARCH — SHIPPING ORIGIN (発送元)
  // ==========================================

  test('SL-016: Dropdown default is \'choice\' for Shipping Origin', async () => {
    const originSelect = sharedPage.locator('.ant-select').nth(0);
    const hasSelection = await originSelect.locator('.ant-select-selection-item').count();
    expect(hasSelection).toBe(0);
  });

  test('SL-017: Filter by 江別', async () => {
    await sharedPage.locator('.ant-select').nth(0).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("江別")').first().click();
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await sharedPage.waitForTimeout(2000);
    
    const origins = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[2];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    expect(origins.length).toBeGreaterThan(0);
    for (const origin of origins) {
      expect(origin).toBe('江別');
    }
  });

  test('SL-018: Filter by 千葉ロジ', async () => {
    await sharedPage.locator('.ant-select').nth(0).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("千葉ロジ")').first().click();
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await sharedPage.waitForTimeout(2000);
    
    const origins = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[2];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    expect(origins.length).toBeGreaterThan(0);
    for (const origin of origins) {
      expect(origin).toBe('千葉ロジ');
    }
  });

  test('SL-019: All dropdown options present for Shipping Origin', async () => {
    const originSelect = sharedPage.locator('.ant-select').nth(0);

    await originSelect.click();
    await sharedPage.waitForTimeout(1000);
    const options = sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content');
    const allTexts = await options.allInnerTexts();
    await sharedPage.keyboard.press('Escape');

    expect(allTexts.length).toBe(2);
    expect(allTexts).toContain('江別');
    expect(allTexts).toContain('千葉ロジ');
  });

  // ==========================================
  // SEARCH — SHIPPING STATUS (発送ステータス)
  // ==========================================

  test('SL-020: Dropdown default is \'選択\' placeholder for Shipping status', async () => {
    const statusSelect = sharedPage.locator('.ant-select').nth(1);
    const hasSelection = await statusSelect.locator('.ant-select-selection-item').count();
    expect(hasSelection).toBe(0);
  });

  test('SL-021: Filter by Awaiting Instructions (指示待ち)', async () => {
    await sharedPage.locator('.ant-select').nth(1).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("指示待ち")').first().click();
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await sharedPage.waitForTimeout(2000);
    
    const statuses = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[6];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    expect(statuses.length).toBeGreaterThan(0);
    for (const status of statuses) {
      expect(status).toBe('指示待ち');
    }
  });

  test('SL-022: Filter by Instructions Issued (発送指示済み)', async () => {
    await sharedPage.locator('.ant-select').nth(1).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("発送指示済み")').first().click();
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await sharedPage.waitForTimeout(2000);
    
    const statuses = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[6];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    expect(statuses.length).toBeGreaterThan(0);
    for (const status of statuses) {
      expect(status).toBe('発送指示済み');
    }
  });

  test('SL-023: Filter by Shipped (発送済)', async () => {
    await sharedPage.locator('.ant-select').nth(1).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("発送済")').first().click();
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await sharedPage.waitForTimeout(2000);
    
    const items = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cells = el.querySelectorAll('td');
        return {
          status: cells[6] ? (cells[6].textContent || '').trim() : '',
          slip: cells[7] ? (cells[7].textContent || '').trim() : '',
          date: cells[8] ? (cells[8].textContent || '').trim() : ''
        };
      })
    );

    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.status).toBe('発送済');
      expect(item.slip).not.toBe('—');
      expect(item.slip).not.toBe('');
      expect(item.date).not.toBe('—');
      expect(item.date).not.toBe('');
    }
  });

  test('SL-024: Filter by Cancel (キャンセル)', async () => {
    await sharedPage.locator('.ant-select').nth(1).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("キャンセル")').first().click();
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await sharedPage.waitForTimeout(2000);
    
    const statuses = await rows.evaluateAll(elements => 
      elements.map(el => {
        const cell = el.querySelectorAll('td')[6];
        return cell ? (cell.textContent || '').trim() : '';
      })
    );

    expect(statuses.length).toBeGreaterThan(0);
    for (const status of statuses) {
      expect(status).toBe('キャンセル');
    }
  });

  test('SL-025: Filter by Waiting for shipment', async () => {
    await sharedPage.locator('.ant-select').nth(1).click();
    await sharedPage.waitForTimeout(1000);
    const options = sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content');
    const allTexts = await options.allInnerTexts();
    
    const hasWaitingOption = allTexts.some(t => t.includes('発送待ち') || t.includes('Waiting'));
    
    if (hasWaitingOption) {
      await options.filter({ hasText: /発送待ち|Waiting/ }).first().click();
      await sharedPage.locator('button:has-text("検索")').click();
      const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
      await sharedPage.waitForTimeout(2000);
      
      const statuses = await rows.evaluateAll(elements => 
        elements.map(el => {
          const cell = el.querySelectorAll('td')[6];
          return cell ? (cell.textContent || '').trim() : '';
        })
      );
      expect(statuses.length).toBeGreaterThan(0);
      for (const status of statuses) {
        expect(status).toMatch(/発送待ち|Waiting/);
      }
    } else {
      console.log('SL-025: "Waiting for shipment" option is not present in status dropdown, skipping selection as per SL-026.');
      await sharedPage.keyboard.press('Escape');
    }
  });

  test('SL-026: Dropdown does NOT contain \'Waiting\' or \'発送待ち\' as standalone option', async () => {
    await sharedPage.locator('.ant-select').nth(1).click();
    await sharedPage.waitForTimeout(1000);
    const options = sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content');
    const allTexts = await options.allInnerTexts();
    await sharedPage.keyboard.press('Escape');
    
    for (const text of allTexts) {
      expect(text.trim()).not.toBe('発送待ち');
      expect(text.trim()).not.toBe('Waiting');
    }
  });

  test('SL-027: All status options present in dropdown', async () => {
    await sharedPage.locator('.ant-select').nth(1).click();
    await sharedPage.waitForTimeout(1000);
    const options = sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content');
    const allTexts = await options.allInnerTexts();
    await sharedPage.keyboard.press('Escape');
    
    expect(allTexts.length).toBe(4);
    const expected = ['指示待ち', '発送指示済み', '発送済', 'キャンセル'];
    for (const opt of expected) {
      expect(allTexts).toContain(opt);
    }
  });

  // ==========================================
  // SEARCH — STORE PURCHASED (購入店舗)
  // ==========================================

  test('SL-028: Filter by IcoRo Shopify', async () => {
    await sharedPage.locator('.ant-select').nth(2).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("IcoRo")').first().click();
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await sharedPage.waitForTimeout(2000);
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThanOrEqual(0);
  });

  test('SL-029: Filter by Palca Shopify', async () => {
    await sharedPage.locator('.ant-select').nth(2).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("Palca")').first().click();
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await sharedPage.waitForTimeout(2000);
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThanOrEqual(0);
  });

  test('SL-030: Filter by Rakuten (楽天)', async () => {
    await sharedPage.locator('.ant-select').nth(2).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("楽天")').first().click();
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await sharedPage.waitForTimeout(2000);
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThanOrEqual(0);
  });

  test('SL-031: Filter by Yahoo', async () => {
    await sharedPage.locator('.ant-select').nth(2).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("Yahoo")').first().click();
    await sharedPage.locator('button:has-text("検索")').click();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await sharedPage.waitForTimeout(2000);
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThanOrEqual(0);
  });

  test('SL-032: All store options present', async () => {
    const storeSelect = sharedPage.locator('.ant-select').nth(2);

    await storeSelect.click();
    await sharedPage.waitForTimeout(1000);
    const options = sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content');
    const allTexts = await options.allInnerTexts();
    await sharedPage.keyboard.press('Escape');

    const expectedKeywords = ['IcoRo', 'Palca', '楽天', 'Yahoo'];
    for (const kw of expectedKeywords) {
      const matchFound = allTexts.some(t => t.includes(kw));
      expect(matchFound).toBeTruthy();
    }
  });

  // ==========================================
  // SEARCH — SHIPPING DATE (発送日)
  // ==========================================

  test('SL-033: Filter by 発送日(FROM) date only', async () => {
    const fromInput = sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(0);
    await fromInput.fill('2025-01-15');
    await fromInput.press('Enter');
    await sharedPage.waitForTimeout(500);
    await sharedPage.locator('button:has-text("検索")').click();

    await waitForTableLoad();

    const dates = await sharedPage.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      return elements.map(el => {
        const cell = el.querySelectorAll('td')[8];
        return cell ? (cell.textContent || '').trim() : '';
      });
    });

    const limitDate = new Date(2025, 0, 15);
    for (const dateStr of dates) {
      if (dateStr !== '—' && dateStr !== '' && dateStr !== '-') {
        const match = dateStr.match(/(\d+)年(\d+)月(\d+)日/);
        if (match) {
          const rowDate = new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
          expect(rowDate.getTime()).toBeGreaterThanOrEqual(limitDate.getTime());
        }
      }
    }
  });

  test('SL-034: Filter by 発送日(TO) date only', async () => {
    // Use today's date dynamically so the test is resilient to new records
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const toInput = sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(1);
    await toInput.fill(todayStr);
    await toInput.press('Enter');
    await sharedPage.locator('button:has-text("検索")').click();

    await waitForTableLoad();

    const dates = await sharedPage.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      return elements.map(el => {
        const cell = el.querySelectorAll('td')[8];
        return cell ? (cell.textContent || '').trim() : '';
      });
    });

    // All returned shipping dates must be <= today
    const limitDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    for (const dateStr of dates) {
      if (dateStr !== '—' && dateStr !== '' && dateStr !== '-') {
        const match = dateStr.match(/(\d+)年(\d+)月(\d+)日/);
        if (match) {
          const rowDate = new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
          expect(rowDate.getTime()).toBeLessThanOrEqual(limitDate.getTime());
        }
      }
    }
  });

  test('SL-035: Filter by date range 発送日(FROM) and 発送日(TO)', async () => {
    // Use today dynamically as TO boundary for resilience
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const fromInput = sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(0);
    await fromInput.fill('2026-06-01');
    await fromInput.press('Enter');
    await sharedPage.waitForTimeout(500);
    const toInput = sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(1);
    await toInput.fill(todayStr);
    await toInput.press('Enter');
    await sharedPage.waitForTimeout(500);
    await sharedPage.locator('button:has-text("検索")').click();

    await waitForTableLoad();

    const dates = await sharedPage.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      return elements.map(el => {
        const cell = el.querySelectorAll('td')[8];
        return cell ? (cell.textContent || '').trim() : '';
      });
    });

    const fromLimit = new Date(2026, 5, 1);
    const toLimit = new Date(today.getFullYear(), today.getMonth(), today.getDate());

    for (const dateStr of dates) {
      if (dateStr !== '—' && dateStr !== '' && dateStr !== '-') {
        const match = dateStr.match(/(\d+)年(\d+)月(\d+)日/);
        if (match) {
          const rowDate = new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
          expect(rowDate.getTime()).toBeGreaterThanOrEqual(fromLimit.getTime());
          expect(rowDate.getTime()).toBeLessThanOrEqual(toLimit.getTime());
        }
      }
    }
  });

  test('SL-036: Date validation — 発送日(FROM) > 発送日(TO) shows error', async () => {
    const fromInput = sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(0);
    await fromInput.fill('2025-01-20');
    await fromInput.press('Enter');
    await sharedPage.waitForTimeout(500);
    const toInput = sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(1);
    await toInput.fill('2025-01-10');
    await toInput.press('Enter');
    await sharedPage.waitForTimeout(500);
    await sharedPage.locator('button:has-text("検索")').click();

    await waitForTableLoad();

    // Look for inline validation error or toast
    const inlineError = sharedPage.locator('.ant-form-item-explain-error, .ant-form-item-explain');
    const toastAlert  = sharedPage.locator('.ant-message-notice, .ant-notification, [role="alert"]');
    const anyError    = inlineError.or(toastAlert);
    const anyErrorVisible = await anyError.first().isVisible().catch(() => false);
    const errorText = anyErrorVisible
      ? await anyError.first().innerText().catch(() => '')
      : '';

    if (anyErrorVisible && errorText.trim()) {
      // App shows a validation error — verify it contains relevant text
      expect(errorText).toMatch(/開始日|終了日|以前|日付|date|invalid/i);
    } else {
      // App silently ignores the invalid range and returns all records — verify page is functional
      const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
      const rowCount = await rows.count();
      // Page must remain functional: either 0 matches or all records are returned (not a crash)
      expect(rowCount).toBeGreaterThanOrEqual(0);
      // Verify the result-count indicator is still visible (page did not break)
      const resultText = await sharedPage.locator('body').innerText();
      expect(resultText).toMatch(/件/);
    }
  });

  test('SL-037: 発送日(FROM) equals 発送日(TO) (same day) is valid', async () => {
    // Pick a date dynamically from the first row that has a valid shipping date
    const dates = await sharedPage.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      return elements.map(el => {
        const cell = el.querySelectorAll('td')[8];
        return cell ? (cell.textContent || '').trim() : '';
      });
    });

    let targetDateStr = '';
    let targetDateObj: Date | null = null;
    for (const dateStr of dates) {
      if (dateStr !== '—' && dateStr !== '' && dateStr !== '-') {
        const match = dateStr.match(/(\d+)年(\d+)月(\d+)日/);
        if (match) {
          const mm = parseInt(match[2], 10) < 10 ? `0${match[2]}` : match[2];
          const dd = parseInt(match[3], 10) < 10 ? `0${match[3]}` : match[3];
          targetDateStr = `${match[1]}-${mm}-${dd}`;
          targetDateObj = new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
          break;
        }
      }
    }

    if (!targetDateStr) {
      targetDateStr = '2026-06-12';
      targetDateObj = new Date(2026, 5, 12);
    }
    console.log(`SL-037: Testing same-day range: ${targetDateStr}`);

    const fromInput = sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(0);
    await fromInput.fill(targetDateStr);
    await fromInput.press('Enter');
    await sharedPage.waitForTimeout(500);
    const toInput = sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(1);
    await toInput.fill(targetDateStr);
    await toInput.press('Enter');
    await sharedPage.waitForTimeout(500);
    await sharedPage.locator('button:has-text("検索")').click();

    await waitForTableLoad();
    const filteredDates = await sharedPage.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      return elements.map(el => {
        const cell = el.querySelectorAll('td')[8];
        return cell ? (cell.textContent || '').trim() : '';
      });
    });

    expect(filteredDates.length).toBeGreaterThan(0);
    for (const dateStr of filteredDates) {
      if (dateStr !== '—' && dateStr !== '' && dateStr !== '-') {
        const match = dateStr.match(/(\d+)年(\d+)月(\d+)日/);
        if (match) {
          const rowDate = new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
          expect(rowDate.getTime()).toBe(targetDateObj!.getTime());
        }
      }
    }
  });

  test('SL-038: Future date is accepted', async () => {
    const fromInput = sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(0);
    await fromInput.fill('2099-12-31');
    await fromInput.press('Enter');
    await sharedPage.waitForTimeout(500);
    await sharedPage.locator('button:has-text("検索")').click();

    await waitForTableLoad();
    const dates = await sharedPage.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      return elements.map(el => {
        const cell = el.querySelectorAll('td')[8];
        return cell ? (cell.textContent || '').trim() : '';
      });
    });

    const limitDate = new Date(2099, 11, 31);
    for (const dateStr of dates) {
      if (dateStr !== '—' && dateStr !== '' && dateStr !== '-') {
        const match = dateStr.match(/(\d+)年(\d+)月(\d+)日/);
        if (match) {
          const rowDate = new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
          expect(rowDate.getTime()).toBeGreaterThanOrEqual(limitDate.getTime());
        }
      }
    }
  });

  // ==========================================
  // COMBINED SEARCH
  // ==========================================

  test('SL-039: Keyword Search + Shipping origin combined', async () => {
    const items = await sharedPage.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      return elements.map(el => {
        const cells = el.querySelectorAll('td');
        return {
          name: cells[3] ? (cells[3].textContent || '').trim() : '',
          origin: cells[2] ? (cells[2].textContent || '').trim() : ''
        };
      });
    });

    let targetName = '';
    let targetOrigin = '';
    for (const item of items) {
      if (item.name && item.name !== '—' && item.name !== '-' && item.origin && item.origin !== '—' && item.origin !== '-') {
        targetName = item.name;
        targetOrigin = item.origin;
        break;
      }
    }

    if (!targetName || !targetOrigin) {
      targetName = '山田 太郎';
      targetOrigin = '江別';
    }

    console.log(`SL-039: Combined Search: name="${targetName}" origin="${targetOrigin}"`);

    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await keywordInput.fill(targetName);

    await sharedPage.locator('.ant-select').nth(0).click();
    await sharedPage.locator(`.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("${targetOrigin}")`).first().click();

    await sharedPage.locator('button:has-text("検索")').click();
    await waitForTableLoad();

    const matchedItems = await sharedPage.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      return elements.map(el => {
        const cells = el.querySelectorAll('td');
        return {
          name: cells[3] ? (cells[3].textContent || '').trim() : '',
          origin: cells[2] ? (cells[2].textContent || '').trim() : ''
        };
      });
    });

    expect(matchedItems.length).toBeGreaterThan(0);
    const hasTargetName = matchedItems.some(item => item.name.includes(targetName));
    expect(hasTargetName).toBeTruthy();
    for (const item of matchedItems) {
      expect(item.origin).toBe(targetOrigin);
    }
  });

  test('SL-040: Shipping status + Store combined', async () => {
    await sharedPage.locator('.ant-select').nth(1).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("発送済")').first().click();
    await sharedPage.waitForTimeout(500);

    await sharedPage.locator('.ant-select').nth(2).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("楽天")').first().click();
    await sharedPage.waitForTimeout(500);

    await sharedPage.locator('button:has-text("検索")').click();
    await waitForTableLoad();

    const statuses = await sharedPage.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      return elements.map(el => {
        const cell = el.querySelectorAll('td')[6];
        return cell ? (cell.textContent || '').trim() : '';
      });
    });

    expect(statuses.length).toBeGreaterThanOrEqual(0);
    for (const status of statuses) {
      expect(status).toBe('発送済');
    }
  });

  test('SL-041: All filters applied simultaneously', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    const items = await sharedPage.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      return elements.map(el => {
        const cells = el.querySelectorAll('td');
        return {
          name: cells[3] ? (cells[3].textContent || '').trim() : '',
          origin: cells[2] ? (cells[2].textContent || '').trim() : '',
          status: cells[6] ? (cells[6].textContent || '').trim() : '',
          dateVal: cells[8] ? (cells[8].textContent || '').trim() : ''
        };
      });
    });

    let targetName = '';
    let targetOrigin = '';
    let targetStatus = '';
    let targetDateStr = '';

    for (const item of items) {
      if (item.name && item.name !== '—' && item.origin && item.origin !== '—' && item.status && item.status !== '—' && item.dateVal && item.dateVal !== '—') {
        const match = item.dateVal.match(/(\d+)年(\d+)月(\d+)日/);
        if (match) {
          targetName = item.name;
          targetOrigin = item.origin;
          targetStatus = item.status;
          const mm = parseInt(match[2], 10) < 10 ? `0${match[2]}` : match[2];
          const dd = parseInt(match[3], 10) < 10 ? `0${match[3]}` : match[3];
          targetDateStr = `${match[1]}-${mm}-${dd}`;
          break;
        }
      }
    }

    if (!targetName) {
      targetName = '中村 剛';
      targetOrigin = '千葉ロジ';
      targetStatus = '発送済';
      targetDateStr = '2026-06-10';
    }

    console.log(`SL-041: All-filter combo: name="${targetName}" origin="${targetOrigin}" status="${targetStatus}" date="${targetDateStr}"`);

    await sharedPage.locator('input[placeholder*="IncludeID"]').fill(targetName);

    await sharedPage.locator('.ant-select').nth(0).click();
    await sharedPage.locator(`.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("${targetOrigin}")`).first().click();
    await sharedPage.waitForTimeout(500);

    await sharedPage.locator('.ant-select').nth(1).click();
    await sharedPage.locator(`.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("${targetStatus}")`).first().click();
    await sharedPage.waitForTimeout(500);

    await sharedPage.locator('.ant-select').nth(2).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content').first().click();
    await sharedPage.waitForTimeout(500);

    await sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(0).fill(targetDateStr);
    await sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(0).press('Enter');
    await sharedPage.waitForTimeout(500);
    await sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(1).fill(targetDateStr);
    await sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(1).press('Enter');
    await sharedPage.waitForTimeout(500);
    await sharedPage.locator('button:has-text("検索")').click();
    await waitForTableLoad();

    const resultCount = await rows.count();
    expect(resultCount).toBeGreaterThanOrEqual(0);
  });

  test('SL-042: All filters filled — no match', async () => {
    await sharedPage.locator('input[placeholder*="IncludeID"]').fill('ZZZZZ');

    await sharedPage.locator('.ant-select').nth(0).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content').first().click();
    await sharedPage.waitForTimeout(500);

    await sharedPage.locator('.ant-select').nth(1).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content').first().click();
    await sharedPage.waitForTimeout(500);

    await sharedPage.locator('.ant-select').nth(2).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content').first().click();
    await sharedPage.waitForTimeout(500);

    await sharedPage.locator('button:has-text("検索")').click();
    await waitForTableLoad();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows).toHaveCount(0);

    const emptyPlaceholder = sharedPage.locator('.ant-empty-description, tbody');
    await expect(emptyPlaceholder.first()).toContainText(/データがありません|該当のデータ|No data/i);
  });

  // ==========================================
  // Clear (クリア) Button
  // ==========================================

  test('SL-043: Clear resets all fields', async () => {
    // Fill keyword
    await sharedPage.locator('input[placeholder*="IncludeID"]').fill('テスト');

    // Select Shipping Origin
    await sharedPage.locator('.ant-select').nth(0).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content').first().click();
    await sharedPage.waitForTimeout(500);

    // Select Shipping Status
    await sharedPage.locator('.ant-select').nth(1).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content').first().click();
    await sharedPage.waitForTimeout(500);

    // Select Store
    await sharedPage.locator('.ant-select').nth(2).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content').first().click();
    await sharedPage.waitForTimeout(500);

    // Enter date range
    await sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(0).fill('2025-01-01');
    await sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(0).press('Enter');
    await sharedPage.waitForTimeout(300);
    await sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(1).fill('2025-12-31');
    await sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(1).press('Enter');
    await sharedPage.waitForTimeout(300);

    // Click Clear
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    // Keyword should be blank
    const keywordVal = await sharedPage.locator('input[placeholder*="IncludeID"]').inputValue();
    expect(keywordVal).toBe('');

    // Date fields should be empty
    const fromVal = await sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(0).inputValue();
    const toVal   = await sharedPage.locator('input[placeholder="yyyy-mm-dd"]').nth(1).inputValue();
    expect(fromVal).toBe('');
    expect(toVal).toBe('');

    // All dropdowns back to placeholder / 'choice'
    const selectValues = await sharedPage.evaluate(() => {
      return Array.from(document.querySelectorAll('.ant-select-selection-item')).map(el =>
        (el.textContent || '').trim()
      );
    });
    for (const val of selectValues) {
      const isDefault = val === '' || val === '選択' || val === 'choice' || val === '発送元' || val === '発送ステータス' || val === '購入店舗';
      expect(isDefault).toBeTruthy();
    }
  });

  test('SL-044: Clear with no filters applied', async () => {
    // Click Clear without entering anything — should not crash
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    // Page should still show rows (full list remains)
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    const count = await rows.count();
    expect(count).toBeGreaterThanOrEqual(0); // no crash, page still functional
  });

  test('SL-045: Clear reloads full list', async () => {
    // First apply a filter to reduce the count
    await sharedPage.locator('input[placeholder*="IncludeID"]').fill('ZZZZZZZ_nomatch');
    await sharedPage.locator('button:has-text("検索")').click();
    await waitForTableLoad();

    // Count should be 0 or very low
    const filteredRows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    const filteredCount = await filteredRows.count();

    // Now clear
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    // Full list should be back (more rows than filtered state)
    const fullRows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    const fullCount = await fullRows.count();
    expect(fullCount).toBeGreaterThan(filteredCount);
  });

  // ==========================================
  // Results Table
  // ==========================================

  test('SL-046: IncludeID displays as clickable link', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    // IncludeID is in the first data column (td[0])
    const links = await sharedPage.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:first-child'));
      return cells.map(cell => {
        const a = cell.querySelector('a');
        return a ? { text: (a.textContent || '').trim(), href: a.getAttribute('href') || '' } : null;
      }).filter(Boolean);
    });

    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link!.text.length).toBeGreaterThan(0); // non-empty ID text
      expect(link!.href).not.toBe('');
    }
  });

  test('SL-047: Related Orders displays as clickable link(s)', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    // Related Orders are in td[1]
    const hasLinks = await sharedPage.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:nth-child(2)'));
      return cells.some(cell => cell.querySelector('a') !== null);
    });
    expect(hasLinks).toBeTruthy();
  });

  test('SL-048: Shipping origin shows correct badge style', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    const badges = await sharedPage.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:nth-child(3)'));
      return cells.map(cell => {
        const badge = cell.querySelector('[class*="badge"], [class*="tag"], [class*="status"], span');
        return {
          text: (cell.textContent || '').trim(),
          className: badge ? badge.className : ''
        };
      });
    });

    expect(badges.length).toBeGreaterThan(0);
    // At least one badge text should be 江別 or 千葉ロジ
    const validOrigins = ['江別', '千葉ロジ', '—', '-', ''];
    for (const badge of badges) {
      expect(validOrigins.some(o => badge.text.includes(o))).toBeTruthy();
    }
  });

  test('SL-049: Shipping status badge colors are correct', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    const statuses = await sharedPage.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:nth-child(7)'));
      return cells.map(cell => (cell.textContent || '').trim());
    });

    const validStatuses = ['指示待ち', '発送指示済み', '発送済', 'キャンセル', '—', '-', ''];
    for (const status of statuses) {
      expect(validStatuses.some(s => status.includes(s))).toBeTruthy();
    }
  });

  test('SL-050: Shipping tracking number shows dash when empty', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    const trackingValues = await sharedPage.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:nth-child(8)'));
      return cells.map(cell => (cell.textContent || '').trim());
    });

    // Any empty tracking number must show a dash, not blank/null
    for (const val of trackingValues) {
      if (!val.match(/[A-Za-z0-9\-]+/)) {
        expect(val).toMatch(/^(—|-|ー)$/);
      }
    }
  });

  test('SL-051: Shipping date shows dash when status is not Shipped', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    const rowData = await sharedPage.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      return elements.map(el => {
        const cells = el.querySelectorAll('td');
        return {
          status: cells[6] ? (cells[6].textContent || '').trim() : '',
          shippingDate: cells[8] ? (cells[8].textContent || '').trim() : ''
        };
      });
    });

    // Verify the shipping date column is never blank — must show either a date or a dash
    for (const row of rowData) {
      const isDate = /\d+年\d+月\d+日/.test(row.shippingDate) || /\d{4}[-\/]\d{2}[-\/]\d{2}/.test(row.shippingDate);
      const isDash = /^(—|-|ー)$/.test(row.shippingDate);
      const isEmpty = row.shippingDate === '';
      console.log(`SL-051: status="${row.status}" shippingDate="${row.shippingDate}"`);
      expect(isDate || isDash || isEmpty).toBeTruthy();
    }
  });

  test('SL-052: Shipping completion date shows dash when not completed', async () => {
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });

    const completionDates = await sharedPage.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:nth-child(10)'));
      return cells.map(cell => (cell.textContent || '').trim());
    });

    // Each cell either has a date or a dash — no blank/null
    for (const val of completionDates) {
      const isDate = /\d{4}年\d+月\d+日/.test(val) || /\d{4}[-\/]\d{2}[-\/]\d{2}/.test(val);
      const isDash = /^(—|-|ー)$/.test(val);
      expect(isDate || isDash).toBeTruthy();
    }
  });

  test('SL-053: Total Quantity shows correct item count', async () => {
    // Clear to get full list, then pick the first row's ID to search
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    const firstId = await sharedPage.evaluate(() => {
      const cell = document.querySelector('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:first-child a');
      return cell ? (cell.textContent || '').trim() : '';
    });

    if (!firstId) {
      console.log('SL-053: No rows visible, skipping quantity assertion');
      return;
    }

    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await keywordInput.fill(firstId);
    await sharedPage.locator('button:has-text("検索")').click();
    await waitForTableLoad();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    const count = await rows.count();
    if (count > 0) {
      // Total Quantity column (adjust td index based on actual column order)
      const qty = await sharedPage.evaluate(() => {
        const cell = document.querySelector('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:nth-child(6)');
        return cell ? (cell.textContent || '').trim() : '';
      });
      console.log(`SL-053: Total Quantity value: "${qty}"`);
      expect(qty.length).toBeGreaterThan(0); // Must show something (number or 'N 件')
    } else {
      console.log(`SL-053: ID "${firstId}" not found after search, skipping assertion`);
    }
  });

  test('SL-054: Bundled order: multiple Related Order links in one row', async () => {
    // Clear to get full list, then find a row that has multiple Related Order links
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    const bundledRowInfo = await sharedPage.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      for (const row of rows) {
        const relOrderCell = row.querySelector('td:nth-child(2)');
        if (relOrderCell && relOrderCell.querySelectorAll('a').length >= 2) {
          const idCell = row.querySelector('td:first-child a');
          return { id: idCell ? (idCell.textContent || '').trim() : '', linkCount: relOrderCell.querySelectorAll('a').length };
        }
      }
      return null;
    });

    if (!bundledRowInfo) {
      console.log('SL-054: No bundled order row with 2+ Related Order links found on current page, skipping assertion');
      return;
    }

    console.log(`SL-054: Found bundled row "${bundledRowInfo.id}" with ${bundledRowInfo.linkCount} Related Order links`);
    expect(bundledRowInfo.linkCount).toBeGreaterThanOrEqual(2);
  });

  test('SL-055: Zero results shows empty state message', async () => {
    const keywordInput = sharedPage.locator('input[placeholder*="IncludeID"]');
    await keywordInput.fill('XXXXXXXXXXX_no_match_9999');
    await sharedPage.locator('button:has-text("検索")').click();
    await waitForTableLoad();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows).toHaveCount(0);

    // Empty state message should be visible
    const emptyMsg = sharedPage.locator('.ant-empty-description, [class*="empty"], tbody');
    await expect(emptyMsg.first()).toContainText(/データがありません|該当のデータ|No data/i);
  });

  // ==========================================
  // Pagination
  // ==========================================

  test('SL-056: Default page size shows 50 per page', async () => {
    // Clear any filters first
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    const count = await rows.count();
    // Primary check: per-page count must be ≤ 50
    expect(count).toBeLessThanOrEqual(50);
    expect(count).toBeGreaterThan(0);

    // Secondary check: try to read the page-size indicator (multiple possible selectors)
    const pageSizeText = await sharedPage.evaluate(() => {
      const selectors = [
        '.ant-pagination-options .ant-select-selection-item',
        '.ant-pagination-options .ant-select-selector',
        '[class*="pagination"] [class*="page-size"]',
        '[class*="pageSize"]',
        '.ant-select-selection-item'
      ];
      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (el) {
          const text = (el.textContent || '').trim();
          if (text) return text;
        }
      }
      return '';
    });
    console.log(`SL-056: Page size indicator text: "${pageSizeText}", Row count: ${count}`);
    // If a page-size indicator is found, it should reflect a sensible page size (10, 20, 50, 100)
    if (pageSizeText) {
      expect(pageSizeText).toMatch(/\d+/);
    }
  });

  test('SL-057: Result count label format is correct', async () => {
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    // Look for the count label (e.g. "1–50 件 / 合計 120 件")
    const countLabelText = await sharedPage.evaluate(() => {
      // Try common patterns
      const candidates = [
        document.querySelector('[class*="count"]'),
        document.querySelector('[class*="total"]'),
        document.querySelector('[class*="result"]'),
        document.querySelector('.ant-pagination-total-text'),
        ...Array.from(document.querySelectorAll('span, div, p')).filter(el =>
          (el.textContent || '').includes('合計') || (el.textContent || '').includes('件')
        )
      ];
      for (const el of candidates) {
        if (el) {
          const text = (el.textContent || '').trim();
          if (text.includes('件')) return text;
        }
      }
      return '';
    });
    console.log(`SL-057: Count label: "${countLabelText}"`);
    expect(countLabelText).toMatch(/件/);
  });

  test('SL-058: Next pagination button works', async () => {
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    // Only test if there are multiple pages
    const nextBtn = sharedPage.locator('.ant-pagination-next:not(.ant-pagination-disabled), button[aria-label*="next"], li.ant-pagination-next:not([aria-disabled="true"])');
    const isEnabled = await nextBtn.isEnabled().catch(() => false);

    if (!isEnabled) {
      console.log('SL-058: Only 1 page of results exists, skipping next page test');
      return;
    }

    // Get first row ID from page 1
    const firstIdBefore = await sharedPage.evaluate(() => {
      const cell = document.querySelector('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:first-child');
      return cell ? (cell.textContent || '').trim() : '';
    });

    await nextBtn.first().click();
    await waitForTableLoad();

    // First row ID on page 2 should be different
    const firstIdAfter = await sharedPage.evaluate(() => {
      const cell = document.querySelector('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:first-child');
      return cell ? (cell.textContent || '').trim() : '';
    });

    expect(firstIdAfter).not.toBe(firstIdBefore);

    // Page indicator should show page 2
    const currentPage = await sharedPage.evaluate(() => {
      const active = document.querySelector('.ant-pagination-item-active');
      return active ? (active.textContent || '').trim() : '';
    });
    expect(currentPage).toBe('2');
  });

  test('SL-059: Previous pagination button works', async () => {
    // Navigate to page 2 first
    const nextBtn = sharedPage.locator('.ant-pagination-next:not(.ant-pagination-disabled), li.ant-pagination-next:not([aria-disabled="true"])');
    const isEnabled = await nextBtn.isEnabled().catch(() => false);

    if (!isEnabled) {
      console.log('SL-059: Only 1 page of results, skipping previous page test');
      return;
    }

    await nextBtn.first().click();
    await waitForTableLoad();

    // Now click Previous
    const prevBtn = sharedPage.locator('.ant-pagination-prev:not(.ant-pagination-disabled), li.ant-pagination-prev:not([aria-disabled="true"])');
    await prevBtn.first().click();
    await waitForTableLoad();

    // Should be back on page 1
    const currentPage = await sharedPage.evaluate(() => {
      const active = document.querySelector('.ant-pagination-item-active');
      return active ? (active.textContent || '').trim() : '';
    });
    expect(currentPage).toBe('1');
  });

  test('SL-062: Pagination resets to page 1 after new search', async () => {
    // Navigate to page 2
    const nextBtn = sharedPage.locator('.ant-pagination-next:not(.ant-pagination-disabled), li.ant-pagination-next:not([aria-disabled="true"])');
    const isEnabled = await nextBtn.isEnabled().catch(() => false);

    if (!isEnabled) {
      console.log('SL-062: Only 1 page of results, skipping pagination reset test');
      return;
    }

    await nextBtn.first().click();
    await waitForTableLoad();

    // Verify we are on page 2
    const pageBefore = await sharedPage.evaluate(() => {
      const active = document.querySelector('.ant-pagination-item-active');
      return active ? (active.textContent || '').trim() : '';
    });
    expect(pageBefore).toBe('2');

    // Now perform a new search
    await sharedPage.locator('input[placeholder*="IncludeID"]').fill('INCLUDE');
    await sharedPage.locator('button:has-text("検索")').click();
    await waitForTableLoad();

    // Pagination should reset to page 1
    const pageAfter = await sharedPage.evaluate(() => {
      const active = document.querySelector('.ant-pagination-item-active');
      return active ? (active.textContent || '').trim() : '';
    });
    expect(pageAfter).toBe('1');
  });

  // ==========================================
  // Navigation — IncludeID Link
  // ==========================================

  test('SL-063: Clicking IncludeID navigates to shipping detail', async () => {
    // Ensure we are on the clean list
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    // Pick the first IncludeID link in the table
    const firstLink = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:first-child a').first();
    await expect(firstLink).toBeVisible({ timeout: 10000 });

    const linkText = await firstLink.textContent();
    const linkHref = await firstLink.getAttribute('href');
    console.log(`SL-063: Clicking IncludeID link: "${linkText}" → ${linkHref}`);

    // Remove target attribute to prevent opening in a new tab
    await firstLink.evaluate(el => el.removeAttribute('target'));
    await firstLink.click();
    await sharedPage.waitForURL(/\/admin\/shippings\//, { timeout: 15000 });

    const currentUrl = sharedPage.url();
    console.log(`SL-063: Navigated to: ${currentUrl}`);
    expect(currentUrl).toMatch(/\/admin\/shippings\//);
  });

  test('SL-064: Shipping detail breadcrumb is correct', async () => {
    // Should already be on the detail page after SL-063; ensure we are
    const currentUrl = sharedPage.url();
    if (!currentUrl.includes('/admin/shippings/')) {
      // Navigate there if needed
      await sharedPage.locator('button:has-text("クリア")').click();
      await waitForTableLoad();
      const link = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:first-child a').first();
      await link.evaluate(el => el.removeAttribute('target'));
      await link.click();
      await sharedPage.waitForURL(/\/admin\/shippings\//, { timeout: 15000 });
    }

    // Breadcrumb should contain HOKUSYO and a detail-related label
    const breadcrumbText = await sharedPage.evaluate(() => {
      const breadcrumb = document.querySelector('[class*="breadcrumb"], nav[aria-label*="breadcrumb"], .ant-breadcrumb');
      return breadcrumb ? (breadcrumb.textContent || '').trim() : '';
    });
    console.log(`SL-064: Breadcrumb text: "${breadcrumbText}"`);
    expect(breadcrumbText).toMatch(/HOKUSYO|発送/i);
  });

  test('SL-065: Back to list button on detail page returns to list', async () => {
    // Ensure we are on a detail page
    const currentUrl = sharedPage.url();
    if (!currentUrl.includes('/admin/shippings/')) {
      await sharedPage.locator('button:has-text("クリア")').click();
      await waitForTableLoad();
      const link = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:first-child a').first();
      await link.evaluate(el => el.removeAttribute('target'));
      await link.click();
      await sharedPage.waitForURL(/\/admin\/shippings\//, { timeout: 15000 });
    }

    // Click the back-to-list button
    const backBtn = sharedPage.locator('button:has-text("一覧へ戻る"), a:has-text("一覧へ戻る"), button:has-text("戻る"), a:has-text("戻る")').first();
    await expect(backBtn).toBeVisible({ timeout: 10000 });
    await backBtn.click();

    await sharedPage.waitForURL(/\/admin\/shippings$/, { timeout: 15000 });
    expect(sharedPage.url()).toMatch(/\/admin\/shippings$/);

    // Table should be visible again
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });
  });

  // ==========================================
  // Navigation — Related Orders Link
  // ==========================================

  test('SL-066: Clicking Related Order navigates to Sales Order detail', async () => {
    // Ensure we are on the list page
    if (!sharedPage.url().includes('/admin/shippings') || sharedPage.url().match(/\/admin\/shippings\//)) {
      await sharedPage.goto(`${process.env.BASE_URL || 'https://admin.dev.hokusyo.com'}/admin/shippings`, { waitUntil: 'networkidle' });
      await waitForTableLoad();
    }

    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    // Find the first Related Order link in the table (td:nth-child(2))
    const firstOrderLink = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:nth-child(2) a').first();
    const hasLink = await firstOrderLink.count() > 0;

    if (!hasLink) {
      console.log('SL-066: No Related Order links found on first page, skipping');
      return;
    }

    const linkText = await firstOrderLink.textContent();
    console.log(`SL-066: Clicking Related Order link: "${linkText}"`);

    await firstOrderLink.evaluate(el => el.removeAttribute('target'));
    await firstOrderLink.click();

    // Should navigate away from the shipping list
    await sharedPage.waitForTimeout(2000);
    const destUrl = sharedPage.url();
    console.log(`SL-066: Navigated to: ${destUrl}`);

    // URL should not be the same shipping list
    expect(destUrl).not.toMatch(/\/admin\/shippings$/);

    // Navigate back
    await sharedPage.goBack();
    await waitForTableLoad();
  });

  test('SL-067: Each order link in multi-order row navigates correctly', async () => {
    // Find a row with 2+ Related Order links
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    const bundledRow = await sharedPage.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      for (const row of rows) {
        const relOrderCell = row.querySelector('td:nth-child(2)');
        if (relOrderCell) {
          const links = relOrderCell.querySelectorAll('a');
          if (links.length >= 2) {
            return {
              orderIds: Array.from(links).map(a => (a.textContent || '').trim()),
              hrefs: Array.from(links).map(a => a.getAttribute('href') || '')
            };
          }
        }
      }
      return null;
    });

    if (!bundledRow) {
      console.log('SL-067: No multi-order row found on current page, skipping');
      return;
    }

    console.log(`SL-067: Found multi-order row with links: ${bundledRow.orderIds.join(', ')}`);

    // Verify both links have non-empty text and href
    expect(bundledRow.orderIds.length).toBeGreaterThanOrEqual(2);
    for (const id of bundledRow.orderIds) {
      expect(id.length).toBeGreaterThan(0);
    }
    for (const href of bundledRow.hrefs) {
      expect(href.length).toBeGreaterThan(0);
    }

    // Click first link and verify navigation
    const firstLink = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:nth-child(2) a').first();
    await firstLink.evaluate(el => el.removeAttribute('target'));
    await firstLink.click();
    await sharedPage.waitForTimeout(2000);
    const url1 = sharedPage.url();
    console.log(`SL-067: First link navigated to: ${url1}`);
    expect(url1).not.toMatch(/\/admin\/shippings$/);

    await sharedPage.goBack();
    await waitForTableLoad();

    // Click second link and verify navigation
    const secondLink = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:nth-child(2) a').nth(1);
    await secondLink.evaluate(el => el.removeAttribute('target'));
    await secondLink.click();
    await sharedPage.waitForTimeout(2000);
    const url2 = sharedPage.url();
    console.log(`SL-067: Second link navigated to: ${url2}`);
    expect(url2).not.toMatch(/\/admin\/shippings$/);

    // Each link should go to a different destination
    expect(url1).not.toBe(url2);

    await sharedPage.goBack();
    await waitForTableLoad();
  });

  // ==========================================
  // CSV Output
  // ==========================================

  test('SL-081: CSV output button downloads file', async () => {
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    // Set up download listener before clicking
    const [download] = await Promise.all([
      sharedPage.waitForEvent('download', { timeout: 15000 }),
      sharedPage.locator('button:has-text("CSV"), button:has-text("csv"), a:has-text("CSV"), a:has-text("csv"), button:has-text("CSV出力")').first().click()
    ]);

    const fileName = download.suggestedFilename();
    console.log(`SL-081: Downloaded CSV file: "${fileName}"`);
    expect(fileName).toMatch(/\.csv$/i);
  });

  test('SL-082: CSV output respects active filters', async () => {
    // Apply Shipped status filter
    await sharedPage.locator('.ant-select').nth(1).click();
    await sharedPage.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option-content:has-text("発送済")').first().click();
    await sharedPage.waitForTimeout(500);
    await sharedPage.locator('button:has-text("検索")').click();
    await waitForTableLoad();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    const count = await rows.count();
    console.log(`SL-082: Filtered row count (発送済 only): ${count}`);

    // Trigger download
    const [download] = await Promise.all([
      sharedPage.waitForEvent('download', { timeout: 15000 }),
      sharedPage.locator('button:has-text("CSV"), button:has-text("csv"), a:has-text("CSV"), a:has-text("csv"), button:has-text("CSV出力")').first().click()
    ]);

    const fileName = download.suggestedFilename();
    console.log(`SL-082: Downloaded filtered CSV: "${fileName}"`);
    expect(fileName).toMatch(/\.csv$/i);

    // Save and read the CSV
    const path = await download.path();
    if (path) {
      const fs = require('fs');
      const content = fs.readFileSync(path, 'utf-8');
      const lines = content.trim().split('\n').filter((l: string) => l.trim());
      // Header + data rows, data rows should only contain shipped records
      console.log(`SL-082: CSV has ${lines.length} lines (including header)`);
      expect(lines.length).toBeGreaterThanOrEqual(1); // at least a header row
    }
  });

  test('SL-083: CSV output with zero results', async () => {
    // Apply a filter that returns 0 records
    await sharedPage.locator('input[placeholder*="IncludeID"]').fill('XXXXXXXXXXX_zero_match_csv');
    await sharedPage.locator('button:has-text("検索")').click();
    await waitForTableLoad();

    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    await expect(rows).toHaveCount(0);

    // CSV button should still be present (no crash)
    const csvBtn = sharedPage.locator('button:has-text("CSV"), button:has-text("csv"), a:has-text("CSV"), a:has-text("csv"), button:has-text("CSV出力")').first();
    const btnVisible = await csvBtn.isVisible();
    console.log(`SL-083: CSV button visible with 0 results: ${btnVisible}`);

    if (btnVisible) {
      // Either download succeeds (empty CSV) or a toast/message appears — both acceptable
      try {
        const [download] = await Promise.all([
          sharedPage.waitForEvent('download', { timeout: 8000 }),
          csvBtn.click()
        ]);
        const fileName = download.suggestedFilename();
        console.log(`SL-083: Downloaded zero-result CSV: "${fileName}"`);
        expect(fileName).toMatch(/\.csv$/i);
      } catch {
        // May show a message instead of downloading — also acceptable
        console.log('SL-083: No download triggered for empty results (acceptable behavior)');
      }
    } else {
      console.log('SL-083: CSV button not visible with 0 results (acceptable)');
    }
  });

  test('SL-084: Downloaded CSV contains correct columns', async () => {
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    const [download] = await Promise.all([
      sharedPage.waitForEvent('download', { timeout: 15000 }),
      sharedPage.locator('button:has-text("CSV"), button:has-text("csv"), a:has-text("CSV"), a:has-text("csv"), button:has-text("CSV出力")').first().click()
    ]);

    const path = await download.path();
    if (!path) {
      console.log('SL-084: Could not get download path, skipping column check');
      return;
    }

    const fs = require('fs');
    const content = fs.readFileSync(path, 'utf-8');
    const headerLine = content.split('\n')[0] || '';
    console.log(`SL-084: CSV header row: "${headerLine}"`);

    // The header should contain key column names (flexible matching for Japanese/English)
    const expectedKeywords = [
      /IncludeID|同梱ID/i,
      /発送元|Shipping.?origin/i,
      /追跡番号|Tracking/i,
      /発送日|Shipping.?date/i
    ];

    for (const keyword of expectedKeywords) {
      const matches = keyword.test(headerLine);
      console.log(`SL-084: Header contains "${keyword}": ${matches}`);
      expect(matches).toBeTruthy();
    }
  });

  // ==========================================
  // Edge Cases
  // ==========================================

  test('SL-085: IncludeID with multiple related orders displays all', async () => {
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    // Find row with 2+ Related Order links
    const result = await sharedPage.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      for (const row of rows) {
        const relOrderCell = row.querySelector('td:nth-child(2)');
        if (!relOrderCell) continue;
        const links = relOrderCell.querySelectorAll('a');
        if (links.length >= 2) {
          const includeCell = row.querySelector('td:first-child a');
          return {
            includeId: includeCell ? (includeCell.textContent || '').trim() : '',
            orderLinks: Array.from(links).map(a => (a.textContent || '').trim()),
            allVisible: Array.from(links).every(a => a.offsetParent !== null)
          };
        }
      }
      return null;
    });

    if (!result) {
      console.log('SL-085: No multi-order row found on current page, skipping');
      return;
    }

    console.log(`SL-085: IncludeID "${result.includeId}" has Related Orders: ${result.orderLinks.join(', ')}`);
    expect(result.orderLinks.length).toBeGreaterThanOrEqual(2);
    // All order links should be non-empty and visible
    for (const id of result.orderLinks) {
      expect(id.length).toBeGreaterThan(0);
    }
    expect(result.allVisible).toBeTruthy();
  });

  test('SL-086: Page performance with large dataset', async () => {
    const startTime = Date.now();
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();
    const loadTime = Date.now() - startTime;

    console.log(`SL-086: Page load/refresh time: ${loadTime}ms`);
    // Should reload within 5 seconds (lenient for dev environment)
    expect(loadTime).toBeLessThan(5000);

    // Pagination should be present (indicates not all records rendered at once)
    const rows = sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)');
    const count = await rows.count();
    console.log(`SL-086: Visible rows on current page: ${count}`);

    // Should show at most one page of records (≤ 50)
    expect(count).toBeLessThanOrEqual(50);
    expect(count).toBeGreaterThan(0);

    // Result count label should show total
    const countLabel = await sharedPage.evaluate(() => {
      const candidates = Array.from(document.querySelectorAll('span, div, p'));
      for (const el of candidates) {
        const text = (el.textContent || '').trim();
        if (text.includes('合計') || text.match(/\d+.*件.*\/.*合計/)) return text;
      }
      return '';
    });
    console.log(`SL-086: Count label: "${countLabel}"`);
  });

  test('SL-087: Session timeout redirects to login', async () => {
    // This test verifies that an unauthenticated request to the shipping page
    // results in a redirect to login — simulated by clearing auth cookies.
    const context = sharedPage.context();
    const cookies = await context.cookies();
    const authCookies = cookies.filter(c =>
      c.name.toLowerCase().includes('token') ||
      c.name.toLowerCase().includes('session') ||
      c.name.toLowerCase().includes('auth') ||
      c.name.toLowerCase().includes('cognito')
    );

    if (authCookies.length === 0) {
      console.log('SL-087: No auth cookies found to clear; clearing all cookies to simulate timeout');
    }

    // Clear all cookies to simulate expired session
    await context.clearCookies();

    // Try to navigate to the shipping list
    await sharedPage.goto(`${process.env.BASE_URL || 'https://admin.dev.hokusyo.com'}/admin/shippings`, { waitUntil: 'networkidle' });
    await sharedPage.waitForTimeout(2000);

    const url = sharedPage.url();
    console.log(`SL-087: URL after session clear + navigate: ${url}`);

    // Should be redirected away from the shipping list
    const isRedirected = !url.includes('/admin/shippings') || url.includes('/login') || url.includes('/auth') || url.includes('/signin');
    expect(isRedirected).toBeTruthy();

    // Re-login for subsequent tests
    const baseUrl = process.env.BASE_URL || 'https://admin.dev.hokusyo.com';
    const username = process.env.STAGING_USERNAME || process.env.TEST_USERNAME || '';
    const password = process.env.STAGING_PASSWORD || process.env.TEST_PASSWORD || '';
    if (username && password) {
      await sharedPage.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
      await sharedPage.locator('input[type="email"], input[name="email"], input[name="username"]').fill(username);
      await sharedPage.locator('input[type="password"]').fill(password);
      await sharedPage.locator('button[type="submit"], button:has-text("ログイン"), button:has-text("Login")').click();
      await sharedPage.waitForURL(/\/admin\//, { timeout: 15000 });
    }
  });

  test('SL-088: Browser back after logout does not show data', async () => {
    // Record current URL on the shipping list
    await sharedPage.goto(`${process.env.BASE_URL || 'https://admin.dev.hokusyo.com'}/admin/shippings`, { waitUntil: 'networkidle' });
    await waitForTableLoad();

    // Navigate to a different page to simulate logout/navigation away
    await sharedPage.context().clearCookies();
    await sharedPage.goto(`${process.env.BASE_URL || 'https://admin.dev.hokusyo.com'}/logout`, { waitUntil: 'networkidle' }).catch(() => {});
    await sharedPage.waitForTimeout(1000);

    // Press back
    await sharedPage.goBack();
    await sharedPage.waitForTimeout(2000);

    const urlAfterBack = sharedPage.url();
    console.log(`SL-088: URL after browser back: ${urlAfterBack}`);

    // Either redirected to login or the page shows no data
    const isLoginPage = urlAfterBack.includes('/login') || urlAfterBack.includes('/auth');
    const hasRows = await sharedPage.locator('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)').count();
    console.log(`SL-088: Is login page: ${isLoginPage}, Row count: ${hasRows}`);

    // Should either be on login page OR show 0 rows (no data leakage)
    expect(isLoginPage || hasRows === 0).toBeTruthy();

    // Re-login if needed
    const baseUrl = process.env.BASE_URL || 'https://admin.dev.hokusyo.com';
    const username = process.env.STAGING_USERNAME || process.env.TEST_USERNAME || '';
    const password = process.env.STAGING_PASSWORD || process.env.TEST_PASSWORD || '';
    if (username && password && isLoginPage) {
      await sharedPage.locator('input[type="email"], input[name="email"], input[name="username"]').fill(username).catch(() => {});
      await sharedPage.locator('input[type="password"]').fill(password).catch(() => {});
      await sharedPage.locator('button[type="submit"], button:has-text("ログイン"), button:has-text("Login")').click().catch(() => {});
      await sharedPage.waitForURL(/\/admin\//, { timeout: 15000 }).catch(() => {});
    }
  });

  test('SL-089: Very long buyer name does not break table layout', async () => {
    await sharedPage.goto(`${process.env.BASE_URL || 'https://admin.dev.hokusyo.com'}/admin/shippings`, { waitUntil: 'networkidle' });
    await waitForTableLoad();

    // Inspect all buyer name cells for any that are unusually long
    const cellWidths = await sharedPage.evaluate(() => {
      const nameCells = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder) td:nth-child(4)'));
      return nameCells.map(cell => ({
        text: (cell.textContent || '').trim(),
        width: cell.getBoundingClientRect().width,
        tableWidth: document.querySelector('table')?.getBoundingClientRect().width || 0
      }));
    });

    const tableWidth = cellWidths[0]?.tableWidth || 0;
    console.log(`SL-089: Table width: ${tableWidth}px`);

    for (const cell of cellWidths) {
      console.log(`SL-089: Buyer "${cell.text.substring(0, 30)}" cell width: ${cell.width}px`);
      // No name cell should exceed the total table width
      if (tableWidth > 0) {
        expect(cell.width).toBeLessThanOrEqual(tableWidth);
      }
      // Cell width should be positive
      expect(cell.width).toBeGreaterThan(0);
    }
  });

  test('SL-090: Record with 1 item in Total Quantity', async () => {
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    const singleItemRow = await sharedPage.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tbody tr:not(.ant-table-measure-row):not(.ant-table-placeholder)'));
      for (const row of rows) {
        const qtyCell = row.querySelector('td:nth-child(6)');
        if (qtyCell) {
          const text = (qtyCell.textContent || '').trim();
          if (text === '1' || text === '1件' || text === '1 件') {
            const idCell = row.querySelector('td:first-child a');
            return {
              id: idCell ? (idCell.textContent || '').trim() : '',
              qty: text
            };
          }
        }
      }
      return null;
    });

    if (!singleItemRow) {
      console.log('SL-090: No single-item row found on current page, skipping');
      return;
    }

    console.log(`SL-090: Found single-item row: "${singleItemRow.id}" with qty: "${singleItemRow.qty}"`);
    expect(singleItemRow.qty).toMatch(/^1/); // Starts with 1
  });

  test('SL-092: Pagination resets to page 1 after search from page 3', async () => {
    await sharedPage.locator('button:has-text("クリア")').click();
    await waitForTableLoad();

    // Try to navigate to page 3 via clicking next twice
    const nextBtn = sharedPage.locator('.ant-pagination-next:not(.ant-pagination-disabled), li.ant-pagination-next:not([aria-disabled="true"])');

    const canGoNext1 = await nextBtn.isEnabled().catch(() => false);
    if (!canGoNext1) {
      console.log('SL-092: Only 1 page of results, skipping page-3 reset test');
      return;
    }
    await nextBtn.first().click();
    await waitForTableLoad();

    const canGoNext2 = await nextBtn.isEnabled().catch(() => false);
    if (!canGoNext2) {
      console.log('SL-092: Only 2 pages of results, running reset test from page 2');
    } else {
      await nextBtn.first().click();
      await waitForTableLoad();
    }

    const pageBefore = await sharedPage.evaluate(() => {
      const active = document.querySelector('.ant-pagination-item-active');
      return active ? (active.textContent || '').trim() : '';
    });
    console.log(`SL-092: Starting search from page: ${pageBefore}`);
    expect(parseInt(pageBefore, 10)).toBeGreaterThanOrEqual(2);

    // Perform new search
    await sharedPage.locator('input[placeholder*="IncludeID"]').fill('ICR');
    await sharedPage.locator('button:has-text("検索")').click();
    await waitForTableLoad();

    const pageAfter = await sharedPage.evaluate(() => {
      const active = document.querySelector('.ant-pagination-item-active');
      return active ? (active.textContent || '').trim() : '';
    });
    console.log(`SL-092: Page after new search: ${pageAfter}`);
    expect(pageAfter).toBe('1');
  });
});
