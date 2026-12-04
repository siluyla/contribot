# Contribot

Contribot is a Discord bot that manages contributor access to private GitHub repositories. Members apply from Discord, maintainers review the request in a dedicated channel, and approval sends a GitHub invitation and assigns a Discord contributor role in one step.

It authenticates as a GitHub App, so one deployment can manage several private repositories, each with its own Discord server, review channel, contributor role and access level.

This version is built for private use inside SiLuyla Development. The data model keeps Discord servers, GitHub installations, accounts and repositories separate so that wider use is possible later, but public onboarding, billing and webhooks are not implemented.

## Features

- Registration panel built with Components V2, explaining why the code is private, the application requirements and the contributor rules
- Modal form for GitHub username, motivation and links
- GitHub profile preview with an explicit ownership confirmation before submission
- Reviewer channel with Accept and Reject buttons, rejection reasons and decision logging
- Automatic GitHub collaborator invitation with a permission level configured per repository
- Contributor role assigned on approval and removed when access is revoked
- Role is created automatically when a repository is added without one
- Reapply cooldown after a rejection
- One active request per Discord user and per GitHub account in each repository, enforced in the database
- Recovery of interrupted requests after a restart
- Contributors can leave on their own with `/leave`
- Automatic cleanup that needs no privileged intents: access is removed for members who left the server, and requests are freed when an invitation expired or was declined
- Administrator commands to post the panel, list contributors and remove access
- Database-driven repository registry managed with `/repository`, one GitHub App installation per account or organization
- Installation tokens are short lived, cached in memory only and refreshed before they expire
- Retries with backoff for transient GitHub failures, and an automatic retry for contributor roles that could not be assigned

## Commands

| Command                                  | Access         | Description                                                  |
| ---------------------------------------- | -------------- | ------------------------------------------------------------ |
| `/contribution [repository]`             | Everyone       | Open the registration flow                                   |
| `/panel [channel] [repository]`          | Administrators | Post the registration panel for a repository                 |
| `/contributors [repository]`             | Administrators | List approved contributors of a repository or of the server  |
| `/leave [repository]`                    | Contributors   | Give up your own access and contributor role                 |
| `/remove <github_username> [repository]` | Administrators | Remove repository access and the contributor role            |
| `/repository add`                        | Administrators | Start managing a repository                                  |
| `/repository list`                       | Administrators | List the repositories of this server                         |
| `/repository info`                       | Administrators | Show settings, installation state and request counts         |
| `/repository configure`                  | Administrators | Change the review channel, contributor role or permission    |
| `/repository enable`                     | Administrators | Accept requests again, after checking GitHub access          |
| `/repository disable`                    | Administrators | Stop accepting requests, contributors keep their access      |
| `/repository remove`                     | Administrators | Stop managing a repository that has no pending or active use |
| `/installation add`                      | Operators      | Register a GitHub App installation                           |
| `/installation list`                     | Operators      | List registered installations                                |
| `/installation refresh`                  | Operators      | Re-check installations and their repositories with GitHub    |
| `/installation remove`                   | Operators      | Forget an installation that has no repositories              |

The repository option autocompletes from the repositories of the current server and can be left out when the server has exactly one. Administrators are members with the Discord Administrator permission or the role set in `ADMIN_ROLE_ID`. Operators are the Discord users listed in `OWNER_USER_IDS`, or the administrators when that variable is empty.

## Flow

1. A member selects Register on a repository's panel and submits a GitHub username, motivation and optional links.
2. The bot verifies the account exists, is a personal account and is not linked to another member.
3. The member confirms the profile belongs to them.
4. The request is posted to that repository's review channel.
5. On Accept the bot invites the GitHub account to that repository, grants that repository's contributor role and sends a direct message.
6. On Reject the reviewer can include a reason that is sent to the applicant.

A member can hold one active request per repository. A GitHub account stays linked to a single Discord user across all repositories.

## How GitHub authentication works

Contribot signs a short-lived JWT with the GitHub App private key, exchanges it for an installation access token and uses that token for repository operations.

- Tokens are requested per installation, kept only in memory and never written to the database or the logs.
- A token is reused until five minutes before it expires, then replaced. Concurrent requests share one refresh, and a token GitHub rejects is dropped and replaced once.
- Every repository stores the installation it belongs to, so each operation uses the credentials of the right account.
- Rate limits are respected using GitHub's reset headers. Server errors and network failures are retried with backoff. Permission, validation and missing-repository errors are not retried.
- A suspended or uninstalled app is detected from GitHub's responses and by the periodic sync, and the affected repositories stop accepting actions until the installation is active again.

## Requirements

- Node.js 20.12 or newer
- A Discord application with a bot token
- A GitHub App installed on the account or organization that owns the private repositories

## Setup

```bash
git clone https://github.com/siluyla/contribot.git
cd contribot
npm install
cp .env.example .env
npm start
```

### Discord

- Invite the bot with the `bot` and `applications.commands` scopes.
- Grant it View Channel, Send Messages and Embed Links in each review channel, plus Manage Roles when role management is enabled.
- Place the bot role above every contributor role in the server role list.
- No privileged intents are required.

### Create the GitHub App

1. Open the settings of the owning account or organization, then Developer settings, GitHub Apps, New GitHub App.
2. Give it a name and any homepage URL. Turn Webhook off, Contribot does not receive webhooks.
3. Set the repository permissions below and leave everything else at No access.
4. Under Where can this GitHub App be installed, choose Only on this account.
5. Create the app, note the App ID, and generate a private key. GitHub downloads a `.pem` file.
6. Put the App ID in `GITHUB_APP_ID` and the key in `GITHUB_APP_PRIVATE_KEY` or `GITHUB_APP_PRIVATE_KEY_PATH`.

| Permission     | Access     | Why                                                                      |
| -------------- | ---------- | ------------------------------------------------------------------------ |
| Metadata       | Read-only  | Mandatory for every app, lets the bot read repository information        |
| Administration | Read/write | Invite, list and remove repository collaborators and pending invitations |

No Contents, Issues or Pull requests permission is requested because no feature uses them. The bot reads public profile data from the public users API and needs no account permissions.

### Install the app and select repositories

1. Open the app's public page, choose Install, and pick the account or organization.
2. Choose Only select repositories and select the private repositories Contribot should manage. Repositories that are not selected cannot be added.
3. After installing, the URL ends with the installation ID, for example `/settings/installations/12345678`. That number is the installation ID.
4. If the app permissions change later, the account owner has to approve the update on GitHub before it takes effect.

### Configure repositories in Contribot

```text
/installation add installation_id:12345678
/repository add repository:lula review_channel:#lula-requests
/repository add repository:contribot review_channel:#contribot-requests role:@Contribot Contributor permission:push
/panel repository:siluyla/lula
```

`/repository add` checks that the installation can see the repository, that the review channel is a text channel the bot can post in, and that the role exists and is below the bot role. When no role is given, one named after the repository is created. A repository is configured once and belongs to the server where it was added. Settings can be changed later with `/repository configure`, and a new permission level only applies to future approvals.

## Configuration

| Variable                      | Required | Default                | Description                                                                           |
| ----------------------------- | -------- | ---------------------- | ------------------------------------------------------------------------------------- |
| `DISCORD_TOKEN`               | Yes      |                        | Bot token                                                                             |
| `GITHUB_APP_ID`               | Yes      |                        | GitHub App ID                                                                         |
| `GITHUB_APP_PRIVATE_KEY`      | Yes\*    |                        | PEM private key, with real or escaped `\n` newlines, or base64 encoded                |
| `GITHUB_APP_PRIVATE_KEY_PATH` | Yes\*    |                        | Path to the PEM file, used when the key variable is empty                             |
| `GITHUB_APP_SLUG`             | No       |                        | App slug, only used to show the installation link in `/installation list`             |
| `GITHUB_DEFAULT_PERMISSION`   | No       | `push`                 | Permission for new repositories, one of `pull`, `triage`, `push`, `maintain`, `admin` |
| `ADMIN_ROLE_ID`               | No       |                        | Role allowed to review and manage besides Administrators                              |
| `OWNER_USER_IDS`              | No       |                        | Comma separated Discord user IDs allowed to manage installations                      |
| `GUILD_ID`                    | No       |                        | Restrict the bot to one server and register commands there instantly                  |
| `DB_PATH`                     | No       | `data/contributors.db` | SQLite database location                                                              |
| `REAPPLY_COOLDOWN_HOURS`      | No       | `24`                   | Wait time after a rejection per repository, `0` disables it                           |
| `SYNC_INTERVAL_MINUTES`       | No       | `60`                   | Interval of the automatic cleanup, `0` disables it                                    |
| `MANAGE_CONTRIBUTOR_ROLE`     | No       | `true`                 | Assign and remove contributor roles                                                   |
| `CONTRIBUTOR_ROLE_NAME`       | No       | `Contributor`          | Suffix for roles created by `/repository add`                                         |
| `GITHUB_OWNER`, `GITHUB_REPO` | No       |                        | Only used to recognize the repository of requests from before the upgrade             |

\* One of the two key variables is required. `GITHUB_TOKEN`, `REVIEW_CHANNEL_ID`, `CONTRIBUTOR_ROLE_ID` and `GITHUB_PERMISSION` from earlier versions are no longer needed, `GITHUB_PERMISSION` is still read as a fallback for `GITHUB_DEFAULT_PERMISSION`. Installations and repositories live in the database, not in the environment.

## Upgrading from the single-repository version

The database is migrated in place on startup, nothing is deleted or recreated. The migration is versioned with `PRAGMA user_version`, runs in a transaction, and a copy of the previous file is written next to it as `contributors.db.v0-to-v2.bak` before anything changes.

1. Create the GitHub App, install it and keep the old `GITHUB_OWNER` and `GITHUB_REPO` in `.env` for the first start.
2. Start the bot. Existing requests keep their history and are marked as not yet linked to a repository, and a warning is logged.
3. Run `/installation add` and then `/repository add` for the original repository. Requests are linked automatically when the repository matches `GITHUB_OWNER/GITHUB_REPO`. Use `adopt_legacy:true` if the old variables were already removed or the repository was renamed.
4. Post a new panel with `/panel`. Old panels keep working while the server has a single repository, and ask for a new panel otherwise.

Until a repository is added, unlinked requests are kept but cannot be approved, synced or used by `/leave`. Pending requests that were already waiting for review can be accepted once their repository is linked. Rolling back means restoring the `.bak` file and the previous release.

## Automatic cleanup

The bot never listens for member events, so no privileged intents are needed. Every `SYNC_INTERVAL_MINUTES` it first refreshes every installation, then checks each approved contributor of every enabled repository through the normal APIs:

- Installations are re-read from GitHub. Suspended and uninstalled apps are recorded, repositories that left the installation are marked inaccessible, and renamed repositories are updated by their GitHub ID.
- If the member is no longer in the server, access is removed and a notice is posted in the repository's review channel.
- If the GitHub account is neither a collaborator nor holding a pending invitation, for example because the invitation expired or was declined, the request is marked removed, the role is taken away and the user is told they can apply again.
- If an approval succeeded on GitHub but the Discord role could not be assigned, the role is retried on every run.

Removals therefore happen within one interval instead of instantly. Nothing is removed when GitHub cannot be reached, the repository is inaccessible or the installation is suspended or removed.

## Failure handling

Approval claims the request in the database first, so two reviewers pressing Accept at the same time produce a single invitation. If GitHub rejects the invitation the request returns to pending and can be accepted again. If the invitation succeeded but the role assignment failed, the request stays approved and is flagged so the next sync completes the role. A crash during approval leaves the request in processing, and it is returned to pending on the next start. Inviting an existing collaborator or re-inviting a pending invitee is safe.

## Troubleshooting

| Symptom                                         | Likely cause and fix                                                                                        |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `GITHUB_APP_PRIVATE_KEY is not a valid PEM`     | The key was truncated or lost its newlines. Use the downloaded `.pem` with the path variable                |
| Authentication errors from GitHub               | Wrong `GITHUB_APP_ID`, a revoked key, or a server clock that is off by more than a few minutes              |
| `/installation add` says permission is missing  | The app lacks Administration read and write, or the owner has not approved a permission update              |
| Installation not found                          | Wrong ID, the app is not installed, or the ID belongs to a different app                                    |
| Repository Not Accessible                       | The repository is not in the installation's selected repositories, or the name is wrong                     |
| Repository Unavailable                          | The repository was removed from the installation or deleted. Fix it on GitHub, then `/installation refresh` |
| Installation Suspended or Removed               | The owner suspended or uninstalled the app. Restore it and run `/installation refresh`                      |
| GitHub invitation fails with a permission error | Administration write access is missing for that repository, or an organization policy blocks collaborators  |
| Role not assigned                               | The bot role must be above the contributor role and have Manage Roles. The sync retries automatically       |
| Requests from before the upgrade are not usable | Run `/repository add` for their repository, with `adopt_legacy:true` if it was not detected                 |

## Docker

```bash
docker build -t contribot .
docker run -d --name contribot --env-file .env -v contribot-data:/app/data contribot
```

Mount the private key as a file and set `GITHUB_APP_PRIVATE_KEY_PATH` instead of putting it in an environment file when the host supports secrets.

## Project structure

```
index.js                     entry point
src/
  bot.js                     client, command registration, shutdown
  context.js                 dependency wiring
  router.js                  interaction dispatch and error handling
  constants.js               statuses, colors, limits, custom ids
  config/                    environment loading and validation
  database/                  SQLite connection, versioned migrations, request repository and repository registry
  github/                    App JWT signing, installation token cache, HTTP with retries and error classification
  services/                  GitHub client, installations, repositories, approval, scope checks, roles, access revocation, periodic sync, throttling, eligibility, review helpers
  handlers/commands/         slash command handlers and definitions, including /repository and /installation
  handlers/autocomplete.js   repository and installation autocomplete
  handlers/components/       button and modal handlers
  ui/                        panel, embeds, buttons and modals
  utils/                     text, permissions, replies, logging, errors, time
test/                        unit tests, with a fake GitHub API and Discord objects in test/support
```

## Development

```bash
npm test
npm run format
npm run check
```

## Security

- Keep `.env` and the private key out of version control. Only `.env.example` is tracked.
- Rotate the GitHub App private key if it was ever committed or shared, and delete the old key on GitHub.
- The private key and installation tokens are never logged, stored in the database or shown in Discord messages. Errors are redacted before they are logged.
- Every repository belongs to one server. Buttons, modals and commands are checked against that server, so another server cannot act on it.
- Repository names are always validated against what the installation can see instead of being trusted from user input.
- Use the lowest repository permission that fits your workflow. Existing access is not changed when it is lowered.
- Set `OWNER_USER_IDS` and `GUILD_ID` for a private deployment so only the intended server and people can register installations.

## License

Apache License 2.0. See [LICENSE](LICENSE).
