import {
  E2E_TEST_DB,
  dropTestDatabase,
  recreateTestDatabase,
} from './test-database.js';

export async function setup() {
  await recreateTestDatabase(E2E_TEST_DB);
}

export async function teardown() {
  await dropTestDatabase(E2E_TEST_DB);
}
