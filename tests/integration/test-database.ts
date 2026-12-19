/**
 * The only database the integration tests may migrate and empty. Anything else (the
 * development database, or production by mistake) stops the tests before they touch it.
 */
export const TEST_DATABASE_NAME = "myhours_test";

export function assertTestDatabase(name: string) {
  if (name !== TEST_DATABASE_NAME) {
    throw new Error(
      `Refusing to use database "${name}": the integration tests run only against "${TEST_DATABASE_NAME}".`,
    );
  }
}

/** The database name in a postgresql:// connection string. */
export function databaseNameFromUrl(url: string) {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}
