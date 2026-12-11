from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import re
import time
import unicodedata
import uuid
from contextlib import closing
from typing import Any
from urllib.parse import unquote, urlparse

import httpx
from qdrant_client import models

from .app import connection, qdrant
from .routing import call_approved_mcp_tool
from .settings import settings

logger = logging.getLogger("faroai.product_image_indexing")
GATEWAY_URL = getattr(settings, "gateway_internal_url", "http://api:3000").rstrip("/")
GIS_IMAGE_HOST = "gis247.s3.amazonaws.com"
MAX_IMAGE_BYTES = 8 * 1024 * 1024
PAGE_SIZE = 50
MODEL_COLLECTION_PREFIX = "faroai_product_images_v1_"
WORKER_ID = str(uuid.uuid4())
_METADATA_SCALARS = (
    ("name", "Product"), ("item_name", "Item"), ("type", "Type"),
    ("collection", "Collection"), ("metal", "Metal"), ("color", "Color"),
    ("style", "Style"), ("size", "Size"),
)


def _safe_metadata_value(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    value = unicodedata.normalize("NFKC", value)
    value = re.sub(r"[\x00-\x1f\x7f]", " ", value)
    return re.sub(r"\s+", " ", value).strip()[:120]


def _catalog_embedding_text(metadata: Any) -> str:
    """Build a short, allowlisted text companion for a catalog image vector."""
    if not isinstance(metadata, dict):
        return ""
    parts: list[str] = []
    for key, label in _METADATA_SCALARS:
        value = _safe_metadata_value(metadata.get(key))
        if value:
            parts.append(f"{label}: {value}")

    stones = metadata.get("stones")
    if isinstance(stones, list):
        stone_parts = []
        for stone in stones[:8]:
            if not isinstance(stone, dict):
                continue
            values = [_safe_metadata_value(stone.get(key)) for key in ("name", "group", "shape", "cut", "setting")]
            values = [value for value in values if value]
            if values:
                stone_parts.append(" ".join(values))
        if stone_parts:
            parts.append("Stones: " + "; ".join(stone_parts))

    for key, label in (("tags", "Tags"), ("occasion", "Occasion"), ("lifestage", "Lifestage")):
        raw_values = metadata.get(key)
        if not isinstance(raw_values, list):
            continue
        values = []
        seen = set()
        for raw in raw_values[:10]:
            value = _safe_metadata_value(raw)
            folded = value.casefold()
            if value and folded not in seen:
                values.append(value)
                seen.add(folded)
        if values:
            parts.append(f"{label}: " + ", ".join(values))

    # Titan's text segment is small; keep all model inputs conservative even
    # though other approved embedding models accept longer text.
    text = " ".join(parts)
    text = " ".join(text.split()[:70])
    return text[:240].rstrip()


def _normalized_image_tag_terms(image_tags: Any) -> list[str]:
    """Build bounded case-insensitive exact-match terms for the indexed tags."""
    if not isinstance(image_tags, dict):
        return []
    terms: list[str] = []
    seen: set[str] = set()
    for values in image_tags.values():
        if not isinstance(values, list):
            continue
        for raw in values:
            if not isinstance(raw, str):
                continue
            normalized = unicodedata.normalize("NFKC", raw)
            normalized = re.sub(r"[\x00-\x1f\x7f-\x9f]", " ", normalized)
            normalized = re.sub(r"\s+", " ", normalized).strip().lower()[:64]
            if normalized and normalized not in seen:
                seen.add(normalized)
                terms.append(normalized)
    return terms


def _gateway_request(path: str, payload: dict[str, Any], timeout: float = 20) -> dict[str, Any]:
    if len(settings.internal_secret) < 32:
        raise ValueError("worker_internal_auth_unavailable")
    body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
    timestamp = str(int(time.time()))
    signature = hmac.new(settings.internal_secret.encode(), f"{timestamp}.{body}".encode(), hashlib.sha256).hexdigest()
    response = httpx.post(
        f"{GATEWAY_URL}{path}", content=body,
        headers={"content-type": "application/json", "x-faroai-timestamp": timestamp,
                 "x-faroai-signature": signature},
        timeout=timeout, follow_redirects=False, trust_env=False,
    )
    data = response.json() if response.headers.get("content-type", "").startswith("application/json") else {}
    if not response.is_success or not isinstance(data, dict) or data.get("success") is not True:
        code = data.get("error") if isinstance(data, dict) else None
        raise RuntimeError(code if code in {
            "image_job_unavailable", "image_embedding_provider_unavailable", "image_tag_provider_unavailable",
            "image_tag_generation_failed", "image_tag_response_invalid", "image_embedding_failed",
            "image_embedding_response_invalid", "image_pipeline_failed", "invalid_image",
        } else "gateway_image_operation_failed")
    return data.get("data") if isinstance(data.get("data"), dict) else {}


def _get_worker_context(tenant_id: str, job_id: str) -> dict[str, Any]:
    data = _gateway_request("/internal/v1/product-image-reindex/context", {"tenant_id": tenant_id, "job_id": job_id})
    if data.get("tenant_id") != tenant_id or not isinstance(data.get("job"), dict) or not isinstance(data.get("mcp_connection"), dict):
        raise ValueError("image_job_context_invalid")
    return data


def _image_collection(model_id: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", model_id).strip("_").lower()
    if not slug or len(slug) > 100:
        raise ValueError("invalid_image_embedding_model")
    return MODEL_COLLECTION_PREFIX + slug


def _ensure_image_collection(collection: str) -> None:
    if not qdrant.collection_exists(collection):
        try:
            qdrant.create_collection(collection_name=collection, vectors_config=models.VectorParams(
                size=1024, distance=models.Distance.COSINE,
            ))
        except Exception:
            if not qdrant.collection_exists(collection):
                raise
    qdrant.create_payload_index(collection_name=collection, field_name="tenant_id",
        field_schema=models.KeywordIndexParams(type=models.KeywordIndexType.KEYWORD, is_tenant=True))
    qdrant.create_payload_index(collection_name=collection, field_name="product_id", field_schema=models.PayloadSchemaType.KEYWORD)
    qdrant.create_payload_index(collection_name=collection, field_name="embedding_model", field_schema=models.PayloadSchemaType.KEYWORD)
    qdrant.create_payload_index(collection_name=collection, field_name="tag_model_id", field_schema=models.PayloadSchemaType.KEYWORD)


def _validated_image_path(value: Any) -> str | None:
    if not isinstance(value, str) or len(value) > 1000:
        return None
    try:
        url = urlparse(value)
        if url.scheme != "https" or url.hostname != GIS_IMAGE_HOST or url.port or url.username or url.password or url.query or url.fragment:
            return None
        raw_segments = url.path.split("/")
        segments = [unquote(item) for item in raw_segments if item]
        if len(segments) < 4 or segments[1:3] != ["products", "image"]:
            return None
        if any(part in {".", ".."} or re.search(r"[\\/\x00-\x1f\x7f]", part) for part in segments):
            return None
        if any("%" in item for item in segments):
            return None
        return "/" + "/".join(segments)
    except Exception:
        return None


def _fetch_image(path: str) -> tuple[str, bytes]:
    if not path.startswith("/") or _validated_image_path(f"https://{GIS_IMAGE_HOST}{path}") != path:
        raise ValueError("catalog_image_path_rejected")
    url = f"https://{GIS_IMAGE_HOST}{path}"
    with httpx.stream("GET", url, timeout=httpx.Timeout(15), follow_redirects=False, trust_env=False) as response:
        if response.status_code != 200:
            raise ValueError("catalog_image_fetch_failed")
        declared = response.headers.get("content-length")
        if declared and (not declared.isdigit() or int(declared) > MAX_IMAGE_BYTES):
            raise ValueError("catalog_image_too_large")
        chunks: list[bytes] = []
        total = 0
        for chunk in response.iter_bytes(64 * 1024):
            total += len(chunk)
            if total > MAX_IMAGE_BYTES:
                raise ValueError("catalog_image_too_large")
            chunks.append(chunk)
    data = b"".join(chunks)
    if data.startswith(b"\xff\xd8\xff"):
        media_type = "image/jpeg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        media_type = "image/png"
    elif len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        media_type = "image/webp"
    else:
        raise ValueError("catalog_image_type_rejected")
    return media_type, data


def _claim_image_job() -> dict[str, Any] | None:
    with closing(connection()) as conn, conn.cursor() as cur:
        cur.execute("BEGIN")
        cur.execute("""SELECT id,tenant_id,status,embedding_model,tag_model_id,next_cursor FROM tenant_product_image_reindex_jobs
            WHERE status IN ('preview_queued','previewing','queued','processing')
              AND (lease_until IS NULL OR lease_until < now() OR lease_owner=%s)
            ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1""", (WORKER_ID,))
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return None
        if row["status"] == "preview_queued":
            cur.execute("UPDATE tenant_product_image_reindex_jobs SET status='previewing',lease_owner=%s,lease_until=now()+interval '3 minutes',updated_at=now() WHERE id=%s", (WORKER_ID, row["id"]))
            row["status"] = "previewing"
        elif row["status"] == "queued":
            cur.execute("UPDATE tenant_product_image_reindex_jobs SET status='processing',lease_owner=%s,lease_until=now()+interval '3 minutes',updated_at=now() WHERE id=%s", (WORKER_ID, row["id"]))
            row["status"] = "processing"
        else:
            cur.execute("UPDATE tenant_product_image_reindex_jobs SET lease_owner=%s,lease_until=now()+interval '3 minutes',updated_at=now() WHERE id=%s", (WORKER_ID, row["id"]))
        conn.commit()
        row["tenant_id"] = str(row["tenant_id"])
        row["id"] = str(row["id"])
        return row


def _preview_page(job: dict[str, Any]) -> None:
    tenant_id, job_id = job["tenant_id"], job["id"]
    context = _get_worker_context(tenant_id, job_id)
    connection_data = context["mcp_connection"]
    after_id = job.get("next_cursor")
    arguments: dict[str, Any] = {"limit": PAGE_SIZE}
    if after_id:
        arguments["after_id"] = after_id
    result = call_approved_mcp_tool(tenant_id, connection_data, "list_catalog_product_images", arguments,
                                    {"list_catalog_product_images"})
    page = result.get("result") if result.get("success") else None
    products = page.get("products") if isinstance(page, dict) else None
    if not isinstance(products, list) or len(products) > PAGE_SIZE:
        raise ValueError("catalog_image_listing_failed")
    model_id = context["job"]["embedding_model"]
    tag_model_id = context["job"].get("tag_model_id")
    cursor = page.get("next_cursor")
    has_more = page.get("has_more") is True
    if has_more and (not isinstance(cursor, str) or not re.fullmatch(r"[a-fA-F0-9]{24}", cursor) or cursor == after_id):
        raise ValueError("catalog_image_cursor_invalid")
    scanned = len(products)
    eligible = current = missing = invalid = 0
    with closing(connection()) as conn, conn.cursor() as cur:
        cur.execute("BEGIN")
        for product in products:
            if not isinstance(product, dict):
                invalid += 1
                continue
            product_id = product.get("product_id")
            state = product.get("image_state")
            image_version = product.get("image_version")
            path = _validated_image_path(product.get("image_url"))
            if not isinstance(product_id, str) or not product_id or len(product_id) > 200:
                invalid += 1
                continue
            sku = product.get("sku") if isinstance(product.get("sku"), str) else ""
            sku = sku[:120]
            embedding_text = _catalog_embedding_text(product.get("catalog_metadata"))
            if state == "missing":
                missing += 1
                continue
            if state != "eligible" or not path or not isinstance(image_version, str) or not image_version or len(image_version) > 200:
                invalid += 1
                continue
            cur.execute("""SELECT image_version,tag_model_id,image_tags FROM tenant_product_image_indexes
                WHERE tenant_id=%s AND product_id=%s AND embedding_model=%s""", (tenant_id, product_id, model_id))
            existing = cur.fetchone()
            existing_tags = existing.get("image_tags") if existing and isinstance(existing.get("image_tags"), dict) else {}
            if (existing and existing["image_version"] == image_version and tag_model_id
                    and existing["tag_model_id"] == tag_model_id and existing_tags):
                current += 1
                cur.execute("""INSERT INTO tenant_product_image_reindex_items
                    (tenant_id,job_id,product_id,sku,image_version,image_path,embedding_text,image_tags,status)
                    VALUES(%s,%s,%s,%s,%s,%s,%s,%s::jsonb,'current') ON CONFLICT(tenant_id,job_id,product_id) DO NOTHING""",
                    (tenant_id, job_id, product_id, sku, image_version, path, embedding_text, json.dumps(existing_tags)))
                continue
            eligible += 1
            cur.execute("""INSERT INTO tenant_product_image_reindex_items
                (tenant_id,job_id,product_id,sku,image_version,image_path,embedding_text,image_tags,status)
                VALUES(%s,%s,%s,%s,%s,%s,%s,'{}'::jsonb,'eligible') ON CONFLICT(tenant_id,job_id,product_id)
                DO UPDATE SET sku=EXCLUDED.sku,image_version=EXCLUDED.image_version,image_path=EXCLUDED.image_path,
                    embedding_text=EXCLUDED.embedding_text,image_tags='{}'::jsonb,status='eligible',updated_at=now()""",
                (tenant_id, job_id, product_id, sku, image_version, path, embedding_text))
        cur.execute("""UPDATE tenant_product_image_reindex_jobs SET
            scanned_products=scanned_products+%s,eligible_images=eligible_images+%s,current_images=current_images+%s,
            missing_images=missing_images+%s,invalid_images=invalid_images+%s,next_cursor=%s,
            status=CASE WHEN %s THEN 'previewing' WHEN eligible_images+%s=0 THEN 'completed' ELSE 'ready' END,
            finished_at=CASE WHEN NOT %s THEN now() ELSE NULL END,updated_at=now()
            WHERE tenant_id=%s AND id=%s""",
            (scanned, eligible, current, missing, invalid, cursor if has_more else None,
             has_more, eligible, has_more, tenant_id, job_id))
        conn.commit()


def _release_reservation(tenant_id: str, job_id: str, item_id: str, error_code: str = "image_unavailable") -> bool:
    safe_error_codes = {"image_unavailable", "image_tag_provider_unavailable", "image_embedding_provider_unavailable"}
    safe_error = error_code if error_code in safe_error_codes else "image_unavailable"
    safe_reason = {
        "image_unavailable": "Catalog image could not be fetched or validated before provider dispatch",
        "image_tag_provider_unavailable": "Visual-tag provider was unavailable before dispatch",
        "image_embedding_provider_unavailable": "Image-embedding provider was unavailable before dispatch",
    }[safe_error]
    with closing(connection()) as conn, conn.cursor() as cur:
        cur.execute("BEGIN")
        cur.execute("""SELECT status,inference_attempts FROM tenant_product_image_reindex_items
            WHERE tenant_id=%s AND job_id=%s AND id=%s FOR UPDATE""", (tenant_id, job_id, item_id))
        item = cur.fetchone()
        if not item or item["status"] != "queued" or item["inference_attempts"] != 0:
            conn.rollback()
            return False
        cur.execute("""UPDATE tenant_product_image_reindex_items SET status='failed',error_code=%s,updated_at=now()
            WHERE tenant_id=%s AND job_id=%s AND id=%s""", (safe_error, tenant_id, job_id, item_id))
        cur.execute("""UPDATE tenant_reindex_credit_accounts SET available_credits=available_credits+1,
            reserved_credits=reserved_credits-1,updated_at=now() WHERE tenant_id=%s AND reserved_credits>0""", (tenant_id,))
        if cur.rowcount != 1:
            conn.rollback()
            raise ValueError("image_credit_reservation_missing")
        cur.execute("""UPDATE tenant_product_image_reindex_jobs SET reserved_credits=reserved_credits-1,
            failed_images=failed_images+1,updated_at=now() WHERE tenant_id=%s AND id=%s""", (tenant_id, job_id))
        cur.execute("""INSERT INTO tenant_reindex_credit_ledger
            (tenant_id,entry_type,available_delta,reserved_delta,reason,actor_email,correlation_id,idempotency_key)
            SELECT %s,'release',1,-1,%s,'product_image_worker',correlation_id,%s
            FROM tenant_product_image_reindex_jobs WHERE tenant_id=%s AND id=%s""",
            (tenant_id, safe_reason, f"product-image-reindex:{job_id}:item:{item_id}:release", tenant_id, job_id))
        conn.commit()
        return True


def _mark_dispatched_failure(tenant_id: str, job_id: str, item_id: str, error_code: str) -> None:
    safe_error_codes = {
        "image_tag_generation_failed", "image_tag_response_invalid", "image_embedding_failed",
        "image_embedding_response_invalid", "image_pipeline_failed", "image_index_write_failed",
    }
    safe_error = error_code if error_code in safe_error_codes else "image_pipeline_failed"
    with closing(connection()) as conn, conn.cursor() as cur:
        cur.execute("""UPDATE tenant_product_image_reindex_items SET status='failed',error_code=%s,updated_at=now()
            WHERE tenant_id=%s AND job_id=%s AND id=%s AND status='embedding' RETURNING id""", (safe_error, tenant_id, job_id, item_id))
        if cur.rowcount:
            cur.execute("UPDATE tenant_product_image_reindex_jobs SET failed_images=failed_images+1,updated_at=now() WHERE tenant_id=%s AND id=%s", (tenant_id, job_id))
        conn.commit()


def _recover_ambiguous_image(job: dict[str, Any]) -> bool:
    with closing(connection()) as conn, conn.cursor() as cur:
        cur.execute("""SELECT id,product_id,sku,image_version,image_tags FROM tenant_product_image_reindex_items
            WHERE tenant_id=%s AND job_id=%s AND status='embedding' ORDER BY updated_at LIMIT 1""",
            (job["tenant_id"], job["id"]))
        item = cur.fetchone()
    if not item:
        return False
    model_id = job["embedding_model"]
    collection = _image_collection(model_id)
    point_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"faroai-product-image:{job['tenant_id']}:{item['product_id']}:{model_id}"))
    found = []
    if qdrant.collection_exists(collection):
        found, _ = qdrant.scroll(collection_name=collection, scroll_filter=models.Filter(must=[
            models.FieldCondition(key="tenant_id", match=models.MatchValue(value=job["tenant_id"])),
            models.FieldCondition(key="product_id", match=models.MatchValue(value=item["product_id"])),
            models.FieldCondition(key="embedding_model", match=models.MatchValue(value=model_id)),
        ]), limit=1, with_payload=True, with_vectors=False)
    point = next((row for row in found if str(row.id) == point_id), None)
    with closing(connection()) as conn, conn.cursor() as cur:
        cur.execute("BEGIN")
        if point and (point.payload or {}).get("image_version") == item["image_version"] \
                and (point.payload or {}).get("tag_model_id") == job.get("tag_model_id"):
            image_tags = item.get("image_tags") or {}
            cur.execute("""INSERT INTO tenant_product_image_indexes
                (tenant_id,product_id,sku,image_version,embedding_model,tag_model_id,image_tags,image_tag_terms,
                 vector_collection,vector_point_id)
                VALUES(%s,%s,%s,%s,%s,%s,%s::jsonb,%s::text[],%s,%s::uuid)
                ON CONFLICT(tenant_id,product_id,embedding_model)
                DO UPDATE SET sku=EXCLUDED.sku,image_version=EXCLUDED.image_version,
                    tag_model_id=EXCLUDED.tag_model_id,image_tags=EXCLUDED.image_tags,
                    image_tag_terms=EXCLUDED.image_tag_terms,
                    vector_collection=EXCLUDED.vector_collection,vector_point_id=EXCLUDED.vector_point_id,indexed_at=now()""",
                (job["tenant_id"], item["product_id"], item["sku"], item["image_version"], model_id,
                 job.get("tag_model_id") or "", json.dumps(image_tags), _normalized_image_tag_terms(image_tags),
                 collection, point_id))
            cur.execute("UPDATE tenant_product_image_reindex_items SET status='completed',updated_at=now() WHERE tenant_id=%s AND job_id=%s AND id=%s",
                (job["tenant_id"], job["id"], item["id"]))
            cur.execute("UPDATE tenant_product_image_reindex_jobs SET completed_images=completed_images+1,updated_at=now() WHERE tenant_id=%s AND id=%s",
                (job["tenant_id"], job["id"]))
        else:
            cur.execute("""UPDATE tenant_product_image_reindex_items SET status='failed',error_code='embedding_outcome_unknown',updated_at=now()
                WHERE tenant_id=%s AND job_id=%s AND id=%s""", (job["tenant_id"], job["id"], item["id"]))
            cur.execute("UPDATE tenant_product_image_reindex_jobs SET failed_images=failed_images+1,updated_at=now() WHERE tenant_id=%s AND id=%s",
                (job["tenant_id"], job["id"]))
        conn.commit()
    return True


def _process_queued_image(job: dict[str, Any]) -> None:
    tenant_id, job_id = job["tenant_id"], job["id"]
    if _recover_ambiguous_image(job):
        return
    with closing(connection()) as conn, conn.cursor() as cur:
        cur.execute("""SELECT id,product_id,sku,image_version,image_path FROM tenant_product_image_reindex_items
            WHERE tenant_id=%s AND job_id=%s AND status='queued' ORDER BY created_at LIMIT 1""", (tenant_id, job_id))
        item = cur.fetchone()
    if not item:
        with closing(connection()) as conn, conn.cursor() as cur:
            cur.execute("""UPDATE tenant_product_image_reindex_jobs SET
                status=CASE WHEN failed_images>0 THEN 'partial' ELSE 'completed' END,finished_at=now(),updated_at=now()
                WHERE tenant_id=%s AND id=%s AND status IN ('queued','processing')""", (tenant_id, job_id))
            conn.commit()
        return
    item_id = str(item["id"])
    try:
        media_type, image = _fetch_image(item["image_path"])
    except Exception:
        _release_reservation(tenant_id, job_id, item_id)
        return
    try:
        response = _gateway_request("/internal/v1/product-image-reindex/embed", {
            "tenant_id": tenant_id, "job_id": job_id, "item_id": item_id,
            "media_type": media_type, "image_base64": base64.b64encode(image).decode("ascii"),
            "correlation_id": f"image-{job_id[:8]}-{item_id[:8]}",
        }, timeout=150)
        vector = response.get("vector")
        model_id = response.get("embedding_model")
        tag_model_id = response.get("tag_model_id")
        visual_tags = response.get("visual_tags")
        if (not isinstance(vector, list) or len(vector) != 1024 or not isinstance(model_id, str)
                or tag_model_id != job.get("tag_model_id") or not isinstance(visual_tags, dict)):
            raise ValueError("embedding_response_invalid")
        collection = _image_collection(model_id)
        _ensure_image_collection(collection)
        point_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"faroai-product-image:{tenant_id}:{item['product_id']}:{model_id}"))
        qdrant.upsert(collection_name=collection, wait=True, points=[models.PointStruct(
            id=point_id, vector=vector, payload={"tenant_id": tenant_id, "product_id": item["product_id"],
                "sku": item["sku"], "image_version": item["image_version"], "embedding_model": model_id,
                "tag_model_id": tag_model_id},
        )])
        with closing(connection()) as conn, conn.cursor() as cur:
            cur.execute("BEGIN")
            cur.execute("""INSERT INTO tenant_product_image_indexes
                (tenant_id,product_id,sku,image_version,embedding_model,tag_model_id,image_tags,image_tag_terms,
                 vector_collection,vector_point_id)
                VALUES(%s,%s,%s,%s,%s,%s,%s::jsonb,%s::text[],%s,%s::uuid)
                ON CONFLICT(tenant_id,product_id,embedding_model)
                DO UPDATE SET sku=EXCLUDED.sku,image_version=EXCLUDED.image_version,
                    tag_model_id=EXCLUDED.tag_model_id,image_tags=EXCLUDED.image_tags,
                    image_tag_terms=EXCLUDED.image_tag_terms,
                    vector_collection=EXCLUDED.vector_collection,vector_point_id=EXCLUDED.vector_point_id,indexed_at=now()""",
                (tenant_id, item["product_id"], item["sku"], item["image_version"], model_id, tag_model_id,
                 json.dumps(visual_tags), _normalized_image_tag_terms(visual_tags), collection, point_id))
            cur.execute("""UPDATE tenant_product_image_reindex_items SET image_tags=%s::jsonb,status='completed',updated_at=now()
                WHERE tenant_id=%s AND job_id=%s AND id=%s AND status='embedding'""",
                (json.dumps(visual_tags), tenant_id, job_id, item_id))
            if cur.rowcount:
                cur.execute("UPDATE tenant_product_image_reindex_jobs SET completed_images=completed_images+1,updated_at=now() WHERE tenant_id=%s AND id=%s", (tenant_id, job_id))
            conn.commit()
    except Exception as error:
        code = str(getattr(error, "args", [""])[0])
        if code in {"image_tag_provider_unavailable", "image_embedding_provider_unavailable"}:
            _release_reservation(tenant_id, job_id, item_id, code)
            return
        if code not in {
            "image_tag_generation_failed", "image_tag_response_invalid", "image_embedding_failed",
            "image_embedding_response_invalid", "image_pipeline_failed",
        }:
            code = "image_index_write_failed"
        _mark_dispatched_failure(tenant_id, job_id, item_id, code)


def process_one_product_image_task() -> None:
    job = _claim_image_job()
    if not job:
        return
    try:
        if job["status"] in ("previewing", "preview_queued"):
            _preview_page(job)
        elif job["status"] in ("processing", "queued"):
            _process_queued_image(job)
    except Exception as error:
        code = str(getattr(error, "args", [""])[0])
        safe_codes = {"catalog_image_listing_failed", "catalog_image_cursor_invalid", "image_job_context_invalid",
            "gateway_image_operation_failed", "image_credit_reservation_missing", "invalid_image_embedding_model"}
        logger.warning(json.dumps({"event": "product_image_task_failed", "tenant_id": job["tenant_id"],
            "job_id": job["id"], "error_code": code if code in safe_codes else "image_task_failed"}))
        with closing(connection()) as conn, conn.cursor() as cur:
            cur.execute("""UPDATE tenant_product_image_reindex_jobs SET status='failed',error_code='image_task_failed',
                finished_at=now(),updated_at=now() WHERE tenant_id=%s AND id=%s
                AND status IN ('previewing','queued','processing')""", (job["tenant_id"], job["id"]))
            conn.commit()
    finally:
        with closing(connection()) as conn, conn.cursor() as cur:
            cur.execute("UPDATE tenant_product_image_reindex_jobs SET lease_owner=NULL,lease_until=NULL WHERE tenant_id=%s AND id=%s AND lease_owner=%s",
                (job["tenant_id"], job["id"], WORKER_ID))
            conn.commit()
