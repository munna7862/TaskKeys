# TaskKeys pilot: rollback

TaskKeys only adds files to your repository and runs in your test job, so removing it is one revert. It changes nothing in your app.

## To stop the check today

Mark the TaskKeys test as skipped or remove it from the CI job. Nothing else depends on it.

## To remove it completely

1. Revert the pull request that added TaskKeys, or delete these yourself:
   - your journey file(s) and the TaskKeys test file;
   - the copied `vendor/taskkeys/` folder (or wherever you put `src/` and `contracts/journey.schema.json`);
   - the CI step or workflow you added for it.
2. Remove the dev dependencies, unless something else uses them:

   ```sh
   npm uninstall ajv ajv-formats
   ```

3. Run your normal test suite to confirm it's green without TaskKeys.

## Afterwards

- TaskKeys itself uploads nothing and keeps nothing between runs. Two things may remain under your own policies: the redacted reports printed into your CI logs (kept for your CI's log retention period), and any records the test submissions created in your test app. Clean up both as your test-data rules require.
- If you kept counts in a private copy of the pilot worksheet, delete it on the date you agreed at the start.
- Write the short close-out note from [`PILOT.md`](../../PILOT.md): what you expected, what happened, what it cost, and whether to continue, change, contribute upstream or stop.
