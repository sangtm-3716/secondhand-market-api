import dataSource from '../data-source';
import { env } from '../config/env';

const POST_COUNT = 50_000;

/**
 * Bulk-inserts POST_COUNT posts in a single INSERT ... SELECT using generate_series.
 * Seller/category are picked at random from existing users/categories,
 * so at least one user and one category must exist before running.
 */
async function seedPosts() {
  await dataSource.initialize();
  try {
    await dataSource.query(
      `
      WITH sellers AS (SELECT array_agg(id) AS ids FROM users),
           cats    AS (SELECT array_agg(id) AS ids FROM categories)
      INSERT INTO posts (title, description, price, status, seller_id, category_id, created_at)
      SELECT
        'Seed post #' || g,
        'Description for seed post #' || g,
        (1 + floor(random() * $1))::bigint,
        (ARRAY['available','reserved','sold'])[1 + floor(random() * 3)::int]::posts_status_enum,
        s.ids[1 + floor(random() * cardinality(s.ids))::int],
        c.ids[1 + floor(random() * cardinality(c.ids))::int],
        now() - random() * interval '365 days'
      FROM generate_series(1, $2) AS g, sellers s, cats c
      `,
      [env.MAX_PRICE, POST_COUNT],
    );
    console.log(`Seeded ${POST_COUNT} posts`);
  } finally {
    await dataSource.destroy();
  }
}

void seedPosts();
