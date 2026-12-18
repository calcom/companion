# Rolling out an OTA update

Follow these steps to ship a JavaScript-only fix to installed apps, raise it to
everyone, or take it back. What an OTA update is, and which fixes qualify, is in
[ota-updates.md](./ota-updates.md).

Everything runs through one GitHub Actions workflow, **OTA update**:

**https://github.com/calcom/companion/actions/workflows/ota-update.yml**

It has three actions:

| Action | What it does | Inputs it uses |
|--------|--------------|----------------|
| `publish` | Checks the code, then sends it to a share of users (default 10%). | **Use workflow from**, **platform**, **message**, **rollout_percentage** |
| `set-rollout` | Changes the share of users who get a published update, for example 10% → 100%. | **group_id**, **rollout_percentage** |
| `revert-rollout` | Takes a rollout back: everyone gets the update they had before. | **group_id** |

The **group ID** identifies one published update, both platforms together.
`publish` prints it; the other two actions need it.

## 1. Put the fix on a branch made from the release tag

Each store release has a tag, `mobile-v<version>`, on the commit it was built
from. The fix has to start from that tag, not from `main`: `main` usually has
native changes the installed app doesn't have.

1. Merge the fix into `main` through a normal PR.
2. Make a branch from the tag of the version users have, and add the fix:

   ```sh
   git fetch origin --tags
   git switch -c ota/<version>-<short-name> mobile-v<version>
   git cherry-pick <commit of the fix on main>
   git push -u origin ota/<version>-<short-name>
   ```

## 2. Publish to 10% of users

1. Open https://github.com/calcom/companion/actions/workflows/ota-update.yml.
2. Click **Run workflow** (top right of the run list).
3. Fill in the form:
   - **Use workflow from:** your `ota/<version>-<short-name>` branch
   - **action:** `publish`
   - **platform:** `all`
   - **message:** what it fixes, for example "Fix joining Cal Video from a booking"
   - **rollout_percentage:** `10`
4. Click the green **Run workflow** button.
5. Open the run when it appears in the list. It takes a few minutes: it installs,
   typechecks, tests, checks that the installed apps can run this code, then
   publishes.
6. When it's green, open the run's **Summary**. Copy the **Update group** ID.
   The **on expo.dev** link next to it opens the update's page.

If the run stops at **Check that store builds can run this update**, the fix
touches native code. It can't go over the air: ship it as a store release.

## 3. Watch it for a few hours

Phones download the update the next time the app opens or comes back to the
foreground, and run it after **Restart** in the banner or the next full restart.
1 in 10 installs gets it. Testers can't choose to be in that 10%.

Check three things:

1. **The fix works.** If your own phone got it, check the fix there. Otherwise
   rely on the next two checks, or test the code first as in
   [ota-updates.md](./ota-updates.md#troubleshooting) ("Testing an update
   without touching production").
2. **Crash rate.** On the update's expo.dev page, compare the crash rate with
   the update before it. From a terminal:

   ```sh
   cd apps/mobile
   npx eas-cli@latest update:insights <group ID>
   ```

   The app has no other crash reporter, so this is the only crash data.
3. **Reports.** Watch Slack, support and the incident thread for new problems
   that started after the publish.

Then decide:

| What you see | Next step |
|--------------|-----------|
| The fix works, the crash rate isn't higher than before, no new reports after a few hours or a few hundred launches | Step 4: raise it to 100% |
| The crash rate goes up, the fix doesn't work, or a new bug shows up | Step 5: take it back, right away |
| Too few launches to tell | Wait, or raise it to 50% first to collect data faster |

If in doubt, take it back. Those users only return to the previous update.

## 4. Raise it to everyone

1. Open https://github.com/calcom/companion/actions/workflows/ota-update.yml
   and click **Run workflow**.
2. Fill in the form:
   - **Use workflow from:** `main`
   - **action:** `set-rollout`
   - **group_id:** the ID from step 2
   - **rollout_percentage:** `100`
3. Click **Run workflow**. The run's summary says
   "Rollout of `<group ID>` set to 100%".

## 5. Take it back

**While it's below 100%:**

1. Open https://github.com/calcom/companion/actions/workflows/ota-update.yml
   and click **Run workflow**.
2. Fill in the form:
   - **Use workflow from:** `main`
   - **action:** `revert-rollout`
   - **group_id:** the ID from step 2
3. Click **Run workflow**. Everyone who got the update gets the previous one
   again, with the same **Update ready** banner.

**After it reached 100%:** `revert-rollout` no longer applies. Revert the fix on
the `ota/<version>-<short-name>` branch (`git revert <commit>`), push, and
publish again from step 2. Phones always run the newest update for their
version.

## From a terminal

The same three actions with the GitHub CLI:

```sh
# publish to 10%
gh workflow run ota-update.yml --ref ota/<version>-<short-name> \
  -f action=publish -f platform=all -f rollout_percentage=10 \
  -f message="Fix joining Cal Video from a booking"

# raise to 100%
gh workflow run ota-update.yml -f action=set-rollout -f group_id=<group ID> -f rollout_percentage=100

# take it back
gh workflow run ota-update.yml -f action=revert-rollout -f group_id=<group ID>
```
