'use strict';

/**
 * Creates a Studio login (interim authentication, see docs/PROJECT_STATUS.md D-01).
 * Usage: npm run user:create -- --user developer --name "Developer" --role Developer
 * The password is read from the STUDIO_USER_PASSWORD environment variable or prompted.
 */
const readline = require('readline');
const { executeProcedureSingle, param } = require('../src/shared/db/procedureClient');
const { closePool } = require('../src/shared/db/pool');
const { hashPassword } = require('../src/features/auth/authService');

const MIN_PASSWORD_LENGTH = 8;

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

function prompt(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    }),
  );
}

async function main() {
  const userName = arg('user', 'developer');
  const displayName = arg('name', 'Developer');
  const role = arg('role', 'Developer');
  const password = process.env.STUDIO_USER_PASSWORD || (await prompt(`Password for ${userName}: `));

  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  const row = await executeProcedureSingle('MobileCode_User_Createsp', [
    param.nvarchar('UserName', userName, 100),
    param.nvarchar('DisplayName', displayName, 150),
    param.nvarchar('PasswordHash', await hashPassword(password), 255),
    param.nvarchar('RoleName', role, 50),
    param.nvarchar('CreatedBy', 'setup-script', 100),
  ]);
  console.log(`Created user ${row.UserName} (UserID ${row.UserID}, role ${row.RoleName}).`);
}

main()
  .catch((err) => {
    console.error(`Could not create user: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => closePool());
