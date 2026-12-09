# FaroAI staging deployment: recovered failure patterns

Use this reference when troubleshooting FaroAI staging CI/CD or preparing the same hosted
runtime on a replacement EC2 instance. It records causes verified during the successful
staging rollout; it does not replace the current workflow, AWS policy, or CI/CD spec.

## Read these sources first

- Workflow: `.github/workflows/faroai-cicd.yml`
- Operator and IAM setup: `documents/spec/github-actions-cicd.md`
- Detailed resolved incident: `documents/infra/staging-deployment-incident-2026-11-14.html`
- Runtime deployment: `infra/deploy/ec2-compose-deploy.sh`
- First-time Ubuntu host setup: `infra/deploy/bootstrap-ubuntu-docker.sh`
- Restricted PostgreSQL worker-role setup: `infra/deploy/provision-staging-worker-roles.py`

Always check their current contents and Git status. The incident report is evidence for the
specific rollout ending at commit `9ef9283`; don't assume those exact host settings or
workflow inputs still apply after later code changes.

## Deployment path and identities

The authorized staging path is GitHub Actions on `dev` → GitHub OIDC role → immutable
commit-SHA images in private ECR and a checksummed release archive in private S3 → SSM
Run Command → EC2 instance profile → Compose startup and API readiness. It does not need
inbound SSH or static AWS access keys.

Keep the two AWS roles distinct:

- **GitHub deployment role:** OIDC trust restricted to the repository's protected staging
  environment; narrowly scoped image publish, release archive upload, and SSM command/result
  permissions.
- **EC2 instance profile:** SSM managed-node connectivity, ECR image pull, release-prefix
  download, and read access to the configured runtime secret. It is not the GitHub role.

GitHub environment variables hold non-secret identifiers such as account, region, role ARN,
registry, exact staging instance ID, release bucket, and runtime secret ARN. Application
credentials are in AWS Secrets Manager. The host `/opt/faroai/.env` is optional and holds
non-secret overrides; runtime credentials are loaded into the protected root-only Compose
secret overlay. Never upload a local `.env`, use it as an image build argument, or show
secret values in diagnostics.

## Failure patterns and verified corrections

| Observed failure | Cause and safe next check |
|---|---|
| `Not authorized to perform sts:AssumeRoleWithWebIdentity` | Check the GitHub OIDC provider, `aud=sts.amazonaws.com`, exact `sub` for `repo:jeweal-pm/faro-ai:environment:staging`, selected environment, `id-token: write`, and the exact role ARN/account. Do not broaden trust to `*`. |
| ECR push says an immutable SHA tag already exists | A retry is reusing a commit image. Keep ECR tag immutability enabled; grant the workflow narrowly scoped `ecr:BatchGetImage` and reuse the existing SHA-tagged image instead of overwriting it. |
| S3 release upload or EC2 `HeadObject`/download returns 403 | Identify which principal is failing. GitHub role needs `s3:PutObject` on the release prefix; EC2 instance profile needs `s3:GetObject` on that same prefix. Check bucket/region/key and exact ARN scope before changing policy; don't grant bucket-wide access by default. |
| SSM reports `[[` or `pipefail` unsupported | `AWS-RunShellScript` invokes `/bin/sh`. Keep the bootstrap POSIX shell compatible; invoke the checked-in deploy script explicitly with Bash only where the script requires it. |
| `aws: not found`, `unzip: not found`, or missing Docker/Compose | GitHub's temporary OIDC credentials do not install tools on EC2. Run the checked-in, Ubuntu-specific host bootstrap through SSM when authorized; ensure its dependencies and AWS CLI v2 are installed and use the instance profile. Do not add static AWS keys. |
| `Host environment file is unavailable` | Confirm the current deploy script treats `/opt/faroai/.env` as optional and creates an empty root-owned mode-0600 file when absent. Secret values must come from Secrets Manager; do not copy the developer's `.env` to EC2. |
| Secret fetch/schema validation fails | Verify the ARN, account/region, EC2 role's exact `secretsmanager:GetSecretValue` access, JSON `SecretString`, supported key names/types, and required values. Keep diagnostics to key names and fixed reason codes, never values. |
| API/AI service unhealthy after Compose startup | Use the existing diagnostic-only workflow against the failed SSM command. Check dependency health and readiness categories. A URL-encoded PostgreSQL password may need to be derived safely from the password value; never print a database URL. Validate required internal secrets, Backoffice login/encryption config, and restricted worker DB roles before rebuilding. |
| Artifact worker role setup fails or script is missing | Check the minimal Git archive explicitly includes the current provisioning script. Verify only the dedicated restricted PostgreSQL login/group expected by the deploy preflight; don't grant superuser or broad database ownership to the worker. |
| SSM output lacks the final error/stage | SSM output has a finite capture limit. Keep image pulls/startup quiet, emit fixed stage markers, and use the diagnostic-only workflow to classify the existing command. Do not print raw SSM stderr, container logs, or resolved Compose config. |

Do not blindly retry deployment after any of these. First classify the failure, fix the
appropriate principal/configuration or release artifact, and then run the manual staging
workflow from `dev`. A diagnostic-only dispatch must inspect an existing SSM command and
must not build, publish, or deploy.

## Hosted domain verification

The verified hosted setup uses the hosted Compose overlay and Caddy for
`faroai.gis247.net`; it proxies to Backoffice inside the Docker network. DNS points to the
EC2 public/Elastic IP. Public ingress uses TCP 80/443 and UDP 443; port 80 redirects to
HTTPS. Host port 3001 remains loopback-only. The local Compose setup does not load the
hosted overlay. After deployment, verify DNS, HTTP redirect, HTTPS readiness/certificate,
and the intended API health endpoint. The deployment incident recorded HTTP 308 and HTTPS
200 after the domain was configured.

## Outcome from the rollout

The final recorded staging run succeeded after fixing the release bundle to include the
worker-role provisioner, completing secret/schema and service-health checks, and adding the
hosted Caddy ingress. The incident report identifies the exact run and commit. This proves
that rollout, not that every future deploy or production environment is automatically safe;
re-check the current spec's production gates before expanding the target.

