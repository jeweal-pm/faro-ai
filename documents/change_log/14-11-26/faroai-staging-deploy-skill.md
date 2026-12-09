# FaroAI staging deployment guidance in the infra skill

Expanded `.codex/skills/infra/SKILL.md` with a focused FaroAI staging deployment handoff and linked a new runbook reference at `.codex/skills/infra/references/faroai-staging-deployment.md`.

The reference captures the verified deployment path and identities (GitHub OIDC role versus EC2 instance profile), secret ownership, hosted domain checks, and the concrete failure patterns resolved during staging: OIDC trust, immutable ECR retries, S3 permission boundaries, SSM shell/tool prerequisites, optional host `.env`, Secrets Manager validation, unhealthy dependencies, worker-role provisioning, and SSM output truncation. It directs future work to inspect the current workflow/spec and use diagnostic-only mode before repeating a deployment.

The deployment incident report recorded a successful staging release and HTTP-to-HTTPS verification. No workflow, AWS resources, credentials, application source, or deployment configuration were changed in this skill update.

Validation: `quick_validate.py .codex/skills/infra` passed; `git diff --check` passed.
