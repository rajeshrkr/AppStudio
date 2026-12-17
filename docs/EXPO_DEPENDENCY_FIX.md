# Expo Dependency Alignment — Generator 0.12.1

## Root cause
The generated Expo SDK 58 app pinned `react` at `19.3.0` but omitted `react-dom`. npm resolved `react-dom@19.3.1` from transitive peer requirements; that version requires `react@^19.3.1`, causing EAS `npm ci --include=dev` to fail with ERESOLVE.

## Permanent generator change
`generator/src/constants.js` now explicitly pins `react-dom` to `19.3.0` alongside `react@19.3.0`. Generator version bumped from 0.12.0 to 0.12.1. The generated `package.json` automatically inherits both pins. A Jest regression test checks their alignment. No Studio SQL or application business logic changed.

## Verify before deployment
1. Run `cd generator && npm test -- --runTestsByPath tests/expoDependencyAlignment.test.js`.
2. Re-export Certificate Approval Demo from Studio after deploying the updated generator.
3. In the *new* generated application folder run `npm install` to create/update `package-lock.json`, followed by `npm ci --include=dev`.
4. Run `npx expo install --check` and resolve any additional SDK compatibility warnings before building.
5. Commit/retain the generated lockfile used by EAS and retry the Android build.

## Limitations
This is a targeted fix for the reported React/react-dom peer conflict. It has not been validated against the full dependency graph on EAS or on a real Android device. The generator currently emits no package-lock.json; reproducible lockfile generation and a full npm-ci export gate are recommended as a follow-up enhancement.
