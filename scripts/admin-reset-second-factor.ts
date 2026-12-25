import { closeControlPlaneSequelize, getControlPlaneSequelize } from '../src/server/db/controlPlaneSequelize';
import { emitUserSecondFactorResetHistory } from '../src/server/domain/record-events/userHistory';
import { findAuthUserByUsername } from '../src/server/domain/users/userRepository';
import { waitForBackgroundWork } from '../src/server/services/auth/authBackground';
import { notifyAccountChange } from '../src/server/services/auth/accountChangeNotice.service';
import { removeSecondFactor } from '../src/server/services/auth/totp.service';

const TAG = '[install:secondfactorreset]';

const USAGE = `Remove two-step sign-in from an account, for an administrator who lost the phone and the recovery codes.
The password stays. Run it on the server, where settings.json is.

Usage:
  Deployed server:      appendo-server.sh reset-second-factor <username>
  @appendo/platform:    appendo-platform reset-second-factor <username> [--settings <settings.json>]
  Platform source:      npm run install:secondfactorreset -- <username>
`;

const main = async (): Promise<void> => {
  const username = process.argv.slice(2).find((arg) => !arg.startsWith('-'));
  if (!username || process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(USAGE);
    process.exitCode = username ? 0 : 1;
    return;
  }
  try {
    await getControlPlaneSequelize().authenticate();
    const user = await findAuthUserByUsername(username);
    if (!user) {
      console.error(`${TAG} No user found with username "${username}".`);
      process.exitCode = 1;
      return;
    }
    if (!(await removeSecondFactor(user.id))) {
      console.log(`${TAG} Two-step sign-in was not on for "${username}" (id=${user.id}).`);
      return;
    }
    console.log(`${TAG} Two-step sign-in removed from "${username}" (id=${user.id}). The password is unchanged.`);
    await emitUserSecondFactorResetHistory(user.id);
    notifyAccountChange(user.id, 'second-factor-reset');
    await waitForBackgroundWork();
  } finally {
    await closeControlPlaneSequelize();
  }
};

main().catch((error: unknown) => {
  console.error(`${TAG} failed:`, error instanceof Error ? error.message : error);
  process.exit(1);
});
