# Contribot

Contribot is a Discord bot that manages contributor access to a private GitHub repository. Members apply from Discord, maintainers review the request in a dedicated channel, and approval sends a GitHub invitation and assigns a Discord contributor role in one step.

## Features

- Registration panel built with Components V2, explaining why the code is private, the application requirements and the contributor rules
- Modal form for GitHub username, motivation and links
- GitHub profile preview with an explicit ownership confirmation before submission
- Reviewer channel with Accept and Reject buttons, rejection reasons and decision logging
- Automatic GitHub collaborator invitation with a configurable permission level
- Contributor role assigned on approval and removed when access is revoked
- Role is created automatically if it does not exist
- Reapply cooldown after a rejection
- One active request per Discord user and per GitHub account, enforced in the database
- Recovery of interrupted requests after a restart
- Contributors can leave on their own with `/leave`
- Automatic cleanup that needs no privileged intents: access is removed for members who left the server, and requests are freed when an invitation expired or was declined
- Administrator commands to post the panel, list contributors and remove access

## Commands

| Command                     | Access         | Description                                             |
| --------------------------- | -------------- | ------------------------------------------------------- |
| `/contribution`             | Everyone       | Open the registration flow                              |
| `/panel [channel]`          | Administrators | Post the registration panel                             |
| `/contributors`             | Administrators | List approved contributors                              |
| `/leave`                    | Contributors   | Give up your own repository access and contributor role |
| `/remove <github_username>` | Administrators | Remove repository access and the contributor role       |

Administrators are members with the Discord Administrator permission or the role set in `ADMIN_ROLE_ID`.

## Flow

1. A member selects Register and submits a GitHub username, motivation and optional links.
2. The bot verifies the account exists, is a personal account and is not linked to another member.
3. The member confirms the profile belongs to them.
4. The request is posted to the review channel.
5. On Accept the bot invites the GitHub account, grants the contributor role and sends a direct message.
6. On Reject the reviewer can include a reason that is sent to the applicant.

## Requirements

- Node.js 20.12 or newer
- A Discord application with a bot token
- A GitHub token that can manage collaborators on the target repository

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
- Grant it View Channel, Send Messages and Embed Links in the review channel, plus Manage Roles when role management is enabled.
- Place the bot role above the contributor role in the server role list.
- No privileged intents are required.

### GitHub

Use a fine-grained token with repository Administration read and write access, or a classic token with the `repo` scope. Invitations are sent to the applicant, who must accept them from email or the repository invitations page.

## Configuration

| Variable                  | Required | Default                | Description                                                    |
| ------------------------- | -------- | ---------------------- | -------------------------------------------------------------- |
| `DISCORD_TOKEN`           | Yes      |                        | Bot token                                                      |
| `GITHUB_TOKEN`            | Yes      |                        | GitHub token used to invite and remove collaborators           |
| `GITHUB_OWNER`            | Yes      |                        | Owner of the private repository                                |
| `GITHUB_REPO`             | Yes      |                        | Name of the private repository                                 |
| `REVIEW_CHANNEL_ID`       | Yes      |                        | Channel where requests are reviewed                            |
| `ADMIN_ROLE_ID`           | No       |                        | Role allowed to review besides Administrators                  |
| `GUILD_ID`                | No       |                        | Register commands for one server instantly instead of globally |
| `GITHUB_PERMISSION`       | No       | `push`                 | One of `pull`, `triage`, `push`, `maintain`, `admin`           |
| `DB_PATH`                 | No       | `data/contributors.db` | SQLite database location                                       |
| `REAPPLY_COOLDOWN_HOURS`  | No       | `24`                   | Wait time after a rejection, `0` disables it                   |
| `MANAGE_CONTRIBUTOR_ROLE` | No       | `true`                 | Assign and remove the contributor role                         |
| `CONTRIBUTOR_ROLE_ID`     | No       |                        | Existing role to use as the contributor role                   |
| `CONTRIBUTOR_ROLE_NAME`   | No       | `Contributor`          | Role looked up or created when no ID is set                    |

## Automatic cleanup

The bot never listens for member events, so no privileged intents are needed. Every `SYNC_INTERVAL_MINUTES` it checks each approved contributor through the normal APIs:

- If the member is no longer in the server, their repository access is removed and a notice is posted in the review channel.
- If the GitHub account is neither a collaborator nor holding a pending invitation, for example because the invitation expired or was declined, the request is marked removed, the role is taken away and the user is told they can apply again.

Removals therefore happen within one interval instead of instantly. Nothing is removed when GitHub cannot be reached or the token cannot read repository invitations. Set `GUILD_ID` so the bot always knows which server to check.

## Docker

```bash
docker build -t contribot .
docker run -d --name contribot --env-file .env -v contribot-data:/app/data contribot
```

## Project structure

```
index.js                     entry point
src/
  bot.js                     client, command registration, shutdown
  context.js                 dependency wiring
  router.js                  interaction dispatch and error handling
  constants.js               statuses, colors, limits, custom ids
  config/                    environment loading and validation
  database/                  SQLite connection, schema and request repository
  services/                  GitHub client, role service, access revocation, periodic sync, throttling, eligibility, review helpers
  handlers/commands/         slash command handlers and definitions
  handlers/components/       button and modal handlers
  ui/                        panel, embeds, buttons and modals
  utils/                     text, permissions, replies, logging, errors, time
test/                        unit tests
```

## Development

```bash
npm test
npm run format
npm run check
```

## Security

- Keep `.env` out of version control. Only `.env.example` is tracked.
- Rotate any token that was ever committed or shared.
- Use the lowest GitHub permission that fits your workflow.

## License

Apache License 2.0. See [LICENSE](LICENSE).
