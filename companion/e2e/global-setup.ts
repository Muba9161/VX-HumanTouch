import { prepareDatabase } from '../sandbox/database';
import { startFakeHelper } from '../sandbox/fake-helper';
import { startMockForgejo } from '../sandbox/mock-forgejo';
import { E2E } from '../sandbox/settings';

/**
 * Before the browser tests: a fresh vorldx_companion_e2e database with sample
 * data, the stand-in Forgejo and the fake root helper. Returns the teardown.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  await prepareDatabase(E2E);
  const forgejo = await startMockForgejo(E2E);
  const helper = await startFakeHelper(E2E);
  return async () => {
    await new Promise((resolve) => forgejo.close(resolve));
    await new Promise((resolve) => helper.close(resolve));
  };
}
