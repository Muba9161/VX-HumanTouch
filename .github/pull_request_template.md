## What and why

<!-- What does this change, and why is it needed? One or two sentences. -->

Closes #

## How it was tested

<!-- The steps you followed and what you checked. Add screenshots for UI changes (phone and desktop, light and dark theme). -->

## Checklist

- [ ] PR title is a Conventional Commit, e.g. `feat(companion): add connect code expiry banner`
- [ ] Branch name follows the rules, e.g. `feature/123-connect-wizard`
- [ ] Targets `develop` (`main` only for a hotfix)
- [ ] `npm run lint`, `npm run typecheck` and `npm test` pass locally
- [ ] Changed files are formatted with Prettier
- [ ] Shell scripts changed? `bash -n` and `shellcheck` pass, and they stay idempotent
- [ ] Tested locally, including loading, empty and error states for UI changes
- [ ] UI works at 375 px and 412 px wide with no sideways scrolling and 44 px tap targets
- [ ] No secrets, `.env` values, tokens or keys committed
- [ ] No unnecessary files (build output, logs, debug code, temporary files, `local-docs/`)
- [ ] Database migrations are backward-compatible, or there are none
- [ ] Documentation updated where behaviour changed
- [ ] Breaking change: marked with `!` in the title and explained below

<!-- See docs/CONTRIBUTING.md for the full rules. -->
