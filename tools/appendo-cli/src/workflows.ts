import type { ProductFile } from './products';

export type ReleasePart = 'db' | 'app';

export const workflowFileName = (part: ReleasePart) => `appendo-${part}.yml`;
export const releaseTag = (product: string, part: ReleasePart, version: string) => `${product}/${part}/v${version}`;

/**
 * The workflow that travels inside the Built tree. A tag `<product>/<part>/v*` starts it; it reaches the
 * server with the `<PREFIX>_*` secrets and runs the same appendo-server.sh the ssh path runs.
 * Workers on the server fetch the tagged tree themselves (GIT_REMOTE in appendo-server.env), so the
 * runner never carries the build.
 */
export function workflowYaml(product: ProductFile, part: ReleasePart): string {
  if (product.target.type !== 'git-push') throw new Error('workflowYaml needs a git-push product');
  const p = product.target.secretPrefix;
  const s = (name: string) => `\${{ secrets.${p}_${name} }}`;
  return `# Written by \`appendo release\` (issue #200). Do not edit here; edit tools/appendo-cli/src/workflows.ts.
name: ${product.id} ${part}
on:
  push:
    tags: ['${product.id}/${part}/v*']
concurrency:
  group: ${product.id}-${part}
  cancel-in-progress: false
permissions:
  contents: read
jobs:
  ${part}:
    runs-on: ubuntu-latest
    timeout-minutes: 60
    steps:
      - name: Run ${part} on the server
        env:
          HOST: ${s('HOST')}
          SSH_USER: ${s('SSH_USER')}
          SSH_PORT: ${s('SSH_PORT')}
          SSH_KEY: ${s('SSH_PRIVATE_KEY')}
          SSH_PASSWORD: ${s('SSH_PASSWORD')}
          ROOT: ${s('ROOT')}
          TAG: \${{ github.ref_name }}
          ACTOR: \${{ github.actor }}
          MSG: \${{ github.event.head_commit.message }}
        run: |
          set -euo pipefail
          ROOT="\${ROOT:-${product.server?.deployRoot ?? '/opt/' + product.id}}"
          # SSH drops empty argv; use a sentinel so \$4 is always set under \`set -u\`.
          EXTRA="-"
          case "\${MSG:-}" in *"[contract]"*) [ "${part}" = db ] && EXTRA="--contract";; esac
          case "\${MSG:-}" in *"[maintenance]"*) [ "${part}" = app ] && EXTRA="--maintenance";; esac
          mkdir -p ~/.ssh
          OPTS="-o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -p \${SSH_PORT:-22}"
          if [ -n "\${SSH_KEY:-}" ]; then
            printf '%s\\n' "\$SSH_KEY" > ~/.ssh/id_deploy && chmod 600 ~/.ssh/id_deploy
            RUN="ssh -i \$HOME/.ssh/id_deploy \$OPTS"
          else
            sudo apt-get install -y -qq sshpass >/dev/null
            export SSHPASS="\$SSH_PASSWORD"
            RUN="sshpass -e ssh \$OPTS"
          fi
          \$RUN "\$SSH_USER@\$HOST" bash -s -- "\$ROOT" "\$TAG" "\$ACTOR" "\$EXTRA" <<'REMOTE'
          set -euo pipefail
          ROOT="\$1"; TAG="\$2"; ACTOR="\$3"; EXTRA="\$4"
          [ "\$EXTRA" = "-" ] && EXTRA=""
          D="\$(bash "\$ROOT/server/appendo-server.sh" fetch-git "\$TAG")"
          install -m 755 "\$D/server/appendo-server.sh" "\$ROOT/server/appendo-server.sh"
          bash "\$ROOT/server/appendo-server.sh" ${part} "\$D" \$EXTRA --by "\$ACTOR" --via git
          REMOTE
`;
}
