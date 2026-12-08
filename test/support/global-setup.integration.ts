import {
  INTEGRATION_TEST_DB,
  dropTestDatabase,
  recreateTestDatabase,
} from './test-database.js';

export async function setup() {
  await recreateTestDatabase(INTEGRATION_TEST_DB);
}

export async function teardown() {
  await dropTestDatabase(INTEGRATION_TEST_DB);
}
