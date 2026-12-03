import test from 'node:test';
import assert from 'node:assert/strict';
import {extractProductStats} from '../scripts/lib/tiktok-shop.mjs';
import {productQualityIssues} from '../scripts/lib/products.mjs';

test('extractProductStats parses rating, reviewCount and soldCount from TikTok Shop text', () => {
  const sample = `
[LIVE ĐỘC QUYỀN] COMBO Máy Uốn Duỗi Tóc
Sold by PGC-99
4.5
70
2.1K sold
Free shipping
Customer reviews
4.5
·
70 global reviews
`;
  const stats = extractProductStats(sample, [], []);
  assert.equal(stats.rating, 4.5);
  assert.equal(stats.reviewCount, 70);
  assert.equal(stats.soldCount, 2100);
});

test('extractProductStats parses Vietnamese labels and JSON-LD', () => {
  const stats = extractProductStats('3,2k đã bán · 18 đánh giá', [{aggregateRating: {ratingValue: '4.8', reviewCount: '18'}}], []);
  assert.equal(stats.rating, 4.8);
  assert.equal(stats.reviewCount, 18);
  assert.equal(stats.soldCount, 3200);
});

test('productQualityIssues rejects low rating or zero reviews with low sales, warns on low volume', () => {
  const badRating = productQualityIssues({slug: 'sp-te', status: 'fetched', rating: 3.9, reviewCount: 25, soldCount: 100});
  assert.ok(badRating.errors.length > 0);

  const zeroReviews = productQualityIssues({slug: 'sp-moi', status: 'fetched', rating: null, reviewCount: 0, soldCount: 5});
  assert.ok(zeroReviews.errors.length > 0);

  const lowVolume = productQualityIssues({slug: 'sp-it', status: 'researched', rating: 4.7, reviewCount: 6, soldCount: 30});
  assert.equal(lowVolume.errors.length, 0);
  assert.equal(lowVolume.warnings.length, 2);

  const good = productQualityIssues({slug: 'sp-ngon', status: 'researched', rating: 4.8, reviewCount: 120, soldCount: 1500});
  assert.equal(good.errors.length, 0);
  assert.equal(good.warnings.length, 0);
});
