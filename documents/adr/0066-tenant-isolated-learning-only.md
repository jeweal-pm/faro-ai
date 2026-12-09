# ADR-0066: Tenant-isolated learning only

- **Status:** Accepted
- **Date:** 2026-11-20
- **Deciders:** FaroAI product owner
- **Related:** [ADR-0003 tenant isolation](0003-use-tenant-id-for-design.md), [ADR-0012 consent-gated learning](0012-consented-model-improvement-and-training.md), [ADR-0023 tenant-scoped RAG learning](0023-tenant-scoped-rag-learning.md), [ADR-0056 secure business document intake](0056-secure-business-document-intake.md)

## Context

FaroAI's earlier learning design allowed a separately authorized shared-training path. The product owner has decided that tenant-originating information must not be used to improve a shared system or model across tenants. Tenant separation is a security boundary, not a preference that can be overridden by a second opt-in in the current product scope.

## Decision

FaroAI supports tenant-local learning only. No content or information derived from one tenant may be pooled, promoted, retrieved, exported, or used to train or tune a model for another tenant or for a shared cross-tenant model.

This prohibition applies to raw and transformed tenant data, including uploaded files, OCR text, extracted fields, corrections, document-layout examples, prompts, answers, feedback, approved knowledge, RAG chunks, embeddings, vector payloads, semantic-cache entries, retrieval traces, evaluation examples, dataset rows, fine-tuning examples, adapters, model weights, and other derived artifacts.

Within the owning tenant, separately authorized and consented tenant-local RAG, dataset export, and fine-tuning workflows may continue under ADR-0012 and ADR-0023. Tenant-local learning must preserve the immutable tenant ID, consent and authorization checks, review, retention, deletion, and export controls already specified there.

There is no shared-training opt-in or deployment flag that can override this decision. Shared-training APIs and controls must remain unavailable or fail closed until a new ADR explicitly changes this policy. Previously exported datasets or model artifacts cannot be assumed to have been removed by changing this ADR; they require a separate inventory and remediation decision.

Operational telemetry may be used to operate and secure FaroAI only when it does not contain tenant content or derived learning material. It must not be repurposed as a content-learning corpus.

## Consequences

- Tenants do not contribute their information to another tenant's search, answers, or model behavior.
- FaroAI gives up cross-tenant data-network effects and shared-model improvement from customer data for now.
- Tenant-local improvements remain possible and must stay tenant-scoped end to end.
- Existing shared-training settings, consent fields, routes, UI, exports, and stored artifacts need an implementation audit and must be disabled or made fail-closed to match this decision. This ADR alone does not prove that deployed code already enforces the prohibition.
- Any future proposal to reintroduce cross-tenant learning requires a new ADR, security/privacy review, and explicit product-owner approval; it cannot be enabled by environment configuration alone.

## Alternatives considered

- **Allow shared learning after separate tenant and customer consent:** rejected for the current product scope because opt-in does not remove the risk of cross-tenant disclosure or derived-data leakage.
- **Allow de-identified tenant data in the shared pool:** rejected because embeddings, corrections, examples, and model artifacts may still reveal or encode tenant-specific information.
- **Disable all learning:** rejected because a tenant may still authorize useful learning confined to its own isolated environment.

## Implementation

See [SPEC: Tenant-isolated learning](../spec/tenant-isolated-learning.md). This ADR supersedes the shared or central learning options in ADR-0012 and ADR-0023. Their tenant-local consent, review, RAG, and export requirements remain in force.
