// Run after npm run build with Playwright and its browsers installed.
// Uses local build output and synthetic responses. No live account or orders.
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';

const products = [{
  id: 'phone1', name: 'Test phone', brand: 'Apple', images: ['/logo.jpg', '/logo.jpg?v=2'],
  colors: ['Blue'], stock: 5, discount_price: 999, price: 1100, status: 'available',
  category: 'used',
  ram: '8', storage: '256GB', variant: '256Gb', processor: 'A16 Bionic', battery_health: 97,
  condition_grade: 'A', original_charger_available: true, current_warranty_status: 'expired',
  specifications: {}, features: [],
}];

async function check(browser, width, height) {
  const engine = browser.browserType().name();
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: width <= 1024,
    isMobile: engine !== 'firefox' && width <= 1024,
    reducedMotion: width === 390 ? 'no-preference' : 'reduce',
  });
  const errors = [];
  let failBanners = width === 390;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== 'store.test') return route.abort();
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/coupons/quote') {
        return route.fulfill({json:{success:true,data:{code:'PREVIEW10',subtotal:999,discount:100,freeShipping:false}}});
      }
      if (url.pathname === '/api/banners') {
        if (failBanners) return route.fulfill({ status: 503, json: { success: false } });
        const data = [{ id: 'banner', title: 'Store arrivals', image_url: '/logo.jpg', active: true, priority: 1 }];
        return route.fulfill({ json: { success: true, data } });
      }
      const data = url.pathname === '/api/products' ? products :
        url.pathname === '/api/settings' ? { store_name: 'Sri Sai Mobiles', store_address: 'Jagtial' } : [];
      return route.fulfill({ json: { success: true, data } });
    }
    return route.fulfill({ path: 'dist' + (url.pathname === '/' ? '/index.html' : url.pathname) });
  });
  if (width === 320) {
    await page.addInitScript(() => Object.defineProperty(AbortSignal, 'timeout', { value: undefined }));
  }
  await page.goto('https://store.test/');
  await page.locator('.sticky-nav').waitFor();
  if (failBanners) {
    await page.getByText('Couldn’t refresh banners', { exact: false }).waitFor();
    failBanners = false;
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await page.locator('.store-sync-notice').waitFor({ state: 'hidden' });
  }
  await page.locator('.hero-carousel-container img').evaluate(image => image.decode());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const logo = page.locator('.store-brand:visible');
  await logo.locator('img').evaluate(image => image.decode());
  assert.ok(await logo.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  assert.ok(await logo.locator('.store-mark').evaluate(el => el.offsetWidth >= 44));
  if (width <= 1024) await page.locator('.mobile-header-menu-btn').click();
  const nav = page.locator('.store-nav:visible');
  await nav.waitFor();
  assert.equal(await nav.locator('.store-section > button').count(), 7);
  await nav.getByRole('button', { name: 'Mobiles Store' }).click();
  await nav.getByRole('link', { name: 'Apple', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await nav.locator('.store-links').waitFor({ state: 'hidden' });
  if (width <= 1024) {
    const drawer = page.locator('.mobile-drawer-content');
    await drawer.waitFor();
    assert.equal(await drawer.evaluate(el => el.offsetHeight), height);
    await page.locator('[aria-label="Close navigation menu"]').click();
    await page.locator('.mobile-header-search').click();
    await page.locator('[aria-label="Close search overlay"]').click();
  }
  if (width <= 768) {
    for (const index of [0, 1]) {
      await page.locator('button.mobile-toolbar-btn').nth(index).click();
      await page.locator('.mobile-drawer-overlay').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.mobile-drawer-overlay').waitFor({ state: 'hidden' });
    }
  }
  await page.locator('[title="Add to Cart"]').first().click();
  await page.locator('.cart-updated:visible').first().waitFor();
  await page.locator('[aria-label="Shopping cart"]:visible').first().click();
  await page.locator('.cart-drawer-body').waitFor();
  await page.getByLabel('Coupon code').fill('PREVIEW10');
  await page.getByRole('button',{name:'Apply',exact:true}).click();
  await page.getByText('Coupon Discount').waitFor();
  await page.getByRole('button',{name:'Remove',exact:true}).click();
  await page.locator('[aria-label="Close cart"]').click();
  const card = page.locator('.catalog-results-col .product-card-container').first();
  assert.doesNotMatch(await card.innerText(), /\bRAM\b|\bROM\b|A16|Battery Health|Warranty|Charger Included|Variant:/i);
  await card.locator('.home-product-link').click();
  await page.getByRole('heading', { name: 'Technical Specifications' }).waitFor();
  const details = await page.locator('main').innerText();
  for (const value of ['8GB RAM', '256GB Storage', 'A16 Bionic', '97%', 'A Grade', 'Warranty Expired', 'Original Charger: Yes']) {
    assert.ok(details.includes(value), 'Missing product information: ' + value);
  }
  if (width <= 768) {
    await page.locator('.product-actions').waitFor();
    await page.locator('.gallery-dots button').nth(1).click();
    await page.waitForFunction(() => {
      const gallery = document.querySelector('.phone-gallery');
      const photo = gallery.querySelectorAll('img')[1];
      return photo.naturalWidth && Math.abs(gallery.scrollLeft - gallery.clientWidth) < 2;
    });
    assert.ok(await page.locator('.product-actions button').evaluateAll(buttons =>
      buttons.every(button => button.getBoundingClientRect().right <= innerWidth)));
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log(engine, width, height, 'passed');
}

for (const engine of [webkit, chromium, firefox]) {
  if (process.argv[2] && process.argv[2] !== engine.name()) continue;
  const browser = await engine.launch();
  try {
    for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [844, 390], [1024, 768], [1280, 900]]) {
      await check(browser, width, height);
    }
  } finally {
    await browser.close();
  }
}
