import { expect, test, type Locator, type Page } from '@playwright/test';
import { resetTestData, TEST_USER } from './helpers/test-data';

// 日本語は文字間で折り返せるため、折り返しの手がかりが無い英数字にする
const LONG_TITLE = 'abcdefghij'.repeat(15);

// 390px 幅でボタンと横に並べると、タイトルは約 150px、編集欄は 1 文字ほどの幅に潰れる
const MIN_CONTENT_WIDTH = 240;

const VIEWPORTS = [
  { name: 'スマートフォン幅 (390px)', width: 390, height: 844 },
  { name: 'デスクトップ幅 (1280px)', width: 1280, height: 900 },
] as const;

async function expectInViewport(page: Page, locator: Locator) {
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  const rect = await locator.boundingBox();
  expect(rect).not.toBeNull();
  expect(rect!.x).toBeGreaterThanOrEqual(0);
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(viewport!.width);
}

test.describe('ToDo の長いタイトルのレイアウト', () => {
  test.beforeEach(async ({ request }) => {
    await resetTestData(request, {
      users: [TEST_USER],
      personalLists: [
        {
          listId: 'list-default',
          userId: TEST_USER.userId,
          name: 'デフォルト個人リスト',
          isDefault: true,
        },
      ],
      todos: [
        {
          todoId: 'todo-long',
          listId: 'list-default',
          title: LONG_TITLE,
          isCompleted: false,
          createdBy: TEST_USER.userId,
        },
      ],
    });
  });

  for (const viewport of VIEWPORTS) {
    test(`${viewport.name}で長いタイトルでも編集・削除ボタンが画面内に収まる`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/lists?listId=list-default');

      const todoRow = page.getByRole('listitem').filter({ hasText: LONG_TITLE });
      await expect(todoRow).toBeVisible();

      await expectInViewport(page, todoRow.getByRole('button', { name: '編集' }));
      await expectInViewport(page, todoRow.getByRole('button', { name: '削除' }));

      // ページ全体が横に広がっていないこと
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(viewport.width);
    });

    test(`${viewport.name}で長いタイトルがボタンに幅を取られずに折り返す`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/lists?listId=list-default');

      const todoRow = page.getByRole('listitem').filter({ hasText: LONG_TITLE });
      await expect(todoRow).toBeVisible();

      const titleRect = await todoRow.getByText(LONG_TITLE).boundingBox();
      expect(titleRect).not.toBeNull();
      expect(titleRect!.width).toBeGreaterThanOrEqual(MIN_CONTENT_WIDTH);
    });

    test(`${viewport.name}で編集中もタイトルの入力欄が潰れず、ボタンが画面内に収まる`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/lists?listId=list-default');

      await page
        .getByRole('listitem')
        .filter({ hasText: LONG_TITLE })
        .getByRole('button', { name: '編集' })
        .click();

      // 編集中はタイトルが入力欄の値になり、行のテキストから消えるため、入力欄から行を辿る
      const input = page.getByLabel('タイトルを編集');
      const todoRow = page.getByRole('listitem').filter({ has: input });
      await expect(input).toBeVisible();

      const inputRect = await input.boundingBox();
      expect(inputRect).not.toBeNull();
      expect(inputRect!.width).toBeGreaterThanOrEqual(MIN_CONTENT_WIDTH);

      await expectInViewport(page, todoRow.getByRole('button', { name: 'キャンセル' }));
      await expectInViewport(page, todoRow.getByRole('button', { name: '保存' }));
      await expectInViewport(page, todoRow.getByRole('button', { name: '削除' }));

      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(viewport.width);
    });
  }
});
