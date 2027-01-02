import { expect, test } from '@playwright/test';

test('shows a working autocomplete once after going back to a page cached by Turbo', async ({ page }) => {
    await page.goto('/test-autocomplete/turbo-morph?frame=1');
    await expect(page.locator('.ts-wrapper')).toHaveCount(1);
    await page.evaluate(() => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<a href="/test-autocomplete/turbo-morph/frame" data-turbo-frame="results" data-turbo-action="advance">Next</a>'
        );
        document.addEventListener('turbo:load', () => {
            document.documentElement.dataset.loadedUrl = location.href;
        });
    });

    // Turbo caches the page at the start of this navigation, while the controllers are connected
    await page.getByRole('link', { name: 'Next' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-loaded-url', /\/frame$/);
    await page.goBack();
    await expect(page.locator('html')).toHaveAttribute('data-loaded-url', /frame=1$/);

    await expect(page.locator('.ts-wrapper')).toHaveCount(1);
    await expect(page.locator('.ts-control input')).toHaveAttribute('tabindex', '0');
    await page.locator('.ts-control').click();
    await page.locator('.ts-dropdown .option[data-value="movie_2"]').click();
    await expect(page.locator('#movie')).toHaveValue('movie_2');
});
