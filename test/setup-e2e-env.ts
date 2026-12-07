// Runs before every e2e file: point the app at a dedicated test database so
// e2e runs never touch dev data. Variables already set win over .env.
process.env.DB_NAME = process.env.E2E_DB_NAME ?? 'secondhand_market_test';
