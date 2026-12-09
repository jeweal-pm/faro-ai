# Product image embedding discovery — 07-12-26

- บันทึกข้อเสนอ discovery สำหรับ tenant-triggered product-image indexing into Qdrant และ image-based product search ใน FaroAI
- สรุป disposition จาก BD/PO เป็น `validate_first`: ทดลอง tenant เดียวก่อน เพราะยังไม่มี demand/catalog/query-volume baseline
- กำหนดแนวทาง MVP, cost preview/quota, async job/progress/retry, tenant isolation, image-source allowlist/SSRF, provider-region review และ evaluation metrics
- ย้ำว่า Qdrant container ที่มีอยู่ไม่มีค่าบริการต่อรูปโดยตรง แต่ใช้ทรัพยากรเครื่องเพิ่ม; model API มีค่า index และค่า embed ต่อ image-search request
- เอกสาร: [Product image embedding discovery](../../product/discovery/2026-12-07-product-image-embedding-qdrant.md)
- เปลี่ยนเฉพาะเอกสาร; ไม่มีการแก้โค้ด, เรียก model API, index ภาพ, หรือ deploy
