# ข้อเสนอ discovery: ฝังภาพสินค้าเพื่อค้นหาด้วยภาพใน FaroAI

- วันที่: 2026-12-07
- สถานะ: `validate_first`; เตรียม pilot แบบมีเงื่อนไขตาม ADR-0070
- ขอบเขต: ผู้ใช้อนุมัติให้เริ่มงานที่ทำได้ แต่ยังไม่อนุมัติ paid model calls, production image indexing หรือ deploy จนกว่าจะผ่าน gate ด้าน source, provider, region, budget และ security

## 1. ข้อเสนอร่วมและเหตุผล

ทดลองกับ tenant เดียวก่อน โดยให้ tenant admin เริ่มงาน index ภาพสินค้าที่ซิงก์เข้ามาแล้วลง Qdrant และดูสถานะงานได้ จากนั้นผู้ใช้ค้นหาสินค้าจากภาพอ้างอิงในหน้า FaroAI ได้ โดยคงการค้นหาด้วยข้อความเดิมไว้

ยังไม่ควรเปิดทุก tenant เป็นค่าเริ่มต้น เพราะยังไม่มีข้อมูลจริงเรื่องจำนวนสินค้าที่มีภาพใช้ได้ ปริมาณค้นด้วยภาพ ความแม่นของผลค้นหา และความเต็มใจจ่าย ข้อเสนอจาก BD และ PO เห็นตรงกันที่ `validate_first` และให้ทดสอบกับ catalog ของ tenant เดียวก่อน ผู้ใช้เพิ่มข้อกำหนดให้แยก reindex credit จาก model-request credit และให้ platform admin จัดสรรเครดิตราย tenant ได้

## 2. กลุ่มผู้ใช้และผู้จ่ายเงิน

- ผู้ดูแล tenant: เริ่มและติดตามการทำ index ของ catalog ของ tenant ตัวเอง
- พนักงานร้านหรือผู้ซื้อที่ใช้ FaroAI: แนบภาพอ้างอิงเพื่อค้นหาสินค้าที่หน้าตาคล้ายกัน
- ผู้จ่ายเงินที่คาดไว้: tenant ร้านค้า/แบรนด์ที่ใช้ FaroAI; ยังไม่มีหลักฐาน willingness-to-pay

## 3. ปัญหาและหลักฐาน

**ข้อเท็จจริงจากระบบและเอกสารปัจจุบัน**

- [ADR-0033](../../adr/0033-tenant-scoped-semantic-product-search.md) และ [สเปก semantic product search](../../spec/semantic-product-search.md) ระบุว่า Qdrant เก็บเวกเตอร์จากข้อความรายละเอียดสินค้า ส่วนรูปอ้างอิงที่ผู้ใช้แนบจะถูกแปลงเป็นคำอธิบายชั่วคราวเพื่อค้น text vectors
- สเปกปัจจุบันห้าม worker ฝัง image URL หรือเก็บ image bytes ใน Qdrant และระบุว่า visual similarity ต้องใช้โมเดล/collection แยก
- หน้า tenant ปัจจุบันจัดการ MCP connections และ API credentials; หน้า platform admin มีรายการ embedding jobs แต่ยังไม่ใช่ self-service image indexing ต่อ tenant
- worker ปัจจุบันรับงาน `catalogue_products` สำหรับ product text vectors; ยังไม่มี image-vector job ในสเปกนี้
- GIS MCP ปัจจุบันตรวจ tenant/org จาก signed assertion และตรวจสิทธิ์ Product View ของ GIS actor แต่ `search_products` เป็น search tool ที่ต้องส่ง query, คืนสูงสุด 10 รายการ และไม่มี cursor pagination จึงดึง catalog ทั้งหมดเพื่อ reindex ไม่ได้
- `search_products` มี `product_id` และ `image_url` สำหรับรายการที่ค้นพบ แต่ underlying query จำกัด candidate สูงสุด 100 และมีเงื่อนไขสำหรับ search/display; ห้ามถือเป็นรายการสินค้าครบหรือใช้วนค้นเพื่อ export catalog

**สมมติฐานที่ต้องพิสูจน์**

- การค้นจากรูปรวมถึงสไตล์/องค์ประกอบที่ข้อความสินค้าไม่ได้บรรยายครบจะช่วยให้ผู้ใช้เจอสินค้าได้ง่ายขึ้น
- catalog มีภาพหลักที่เข้าถึงได้และสัมพันธ์กับ product/SKU อย่างถูกต้อง

**ข้อมูลที่ยังไม่มี**: จำนวนภาพต่อ tenant, สัดส่วนภาพเสีย/ซ้ำ, ปริมาณค้นด้วยภาพ, คุณภาพที่ผู้ใช้ยอมรับ และผลต่อ conversion หรือเวลาค้นสินค้า

## 4. ฟีเจอร์ขั้นต่ำที่เสนอ

1. เพิ่มส่วน **Product image indexing** ใน tenant workspace โดย tenant admin เห็นข้อมูลของ tenant ตัวเองเท่านั้น; backend ใช้ GIS MCP connection ของ tenant นั้น ไม่ใช้ global/demo connection หรืออ่าน GIS database โดยตรง
2. ต้องมี read-only MCP tool เฉพาะสำหรับ cursor-paginated catalog image listing (ชื่อเสนอ `list_catalog_product_images`) ซึ่งคืน stable product/SKU, safe image reference และ image content/version marker; ตรวจ Product View และ tenant/org ทุกหน้า. ก่อนเริ่มให้ preview แสดงจำนวนภาพที่ใช้ได้/เดิมแล้ว/ขาด/ผิดรูปแบบ, model/region, ค่า reindex credit และประมาณการค่าใช้จ่าย
3. ให้ admin ยืนยันเริ่มงาน งานทำแบบ asynchronous และแสดงสถานะ queued/processing/completed/partial/failed พร้อมจำนวนสำเร็จ ข้าม และล้มเหลวและเหตุผล
4. มี retry งานที่ล้มเหลวโดยไม่คิดซ้ำกับภาพที่สำเร็จแล้ว และบอกวันเวลาที่ index ล่าสุด
5. หลัง index สำเร็จ ให้ FaroAI สร้างเวกเตอร์จากภาพที่ผู้ใช้แนบด้วย model/version เดียวกัน แล้วค้นใน image collection ของ Qdrant
6. คง text search เดิมไว้ และดึงชื่อ ราคา stock และข้อมูลแสดงผลปัจจุบันจาก PostgreSQL/GIS ตาม flow เดิม ไม่ใช้ Qdrant เป็นแหล่งข้อมูลจริง
7. รุ่นทดลองควรเริ่มจากภาพหลักหนึ่งภาพต่อสินค้าเพื่อจำกัดต้นทุนและความซับซ้อน; เก็บหลายมุม/หลายภาพต่อสินค้าไว้พิจารณาหลังเห็นผล pilot
8. ใช้ reindex-credit quota แยกจาก model-request credit: 1 เครดิตต่อภาพที่ส่งเข้า embedding inference ไม่ว่าจะเป็น local หรือ paid model และไม่นับตามจำนวน batch; reserve จำนวนภาพก่อน queue, คืนเครดิตเมื่อ failure เกิดก่อนเริ่ม inference, และตัดเครดิตทันทีที่ dispatch call แม้ timeout หรือได้เวกเตอร์ใช้ไม่ได้. Retry ที่ dispatch call ใหม่ใช้เครดิตเพิ่ม. แอดมิน platform จัดสรร/ปรับเครดิตได้พร้อมเหตุผลและ audit; credit ไม่ใช่ USD conversion. การ embed ภาพที่ผู้ใช้ส่งมาค้นหาอยู่นอก quota นี้และต้องมีนโยบายแยกก่อนเปิดใช้

## 5. ขอบเขตและสิ่งที่ยังไม่รวม

**รวม:** เริ่มงานด้วยตนเอง, tenant เดียวต่อ job, catalog ที่ซิงก์แล้ว, หนึ่งโมเดลและ collection version, progress/retry, ค้นด้วยภาพอ้างอิง, fallback เป็น text search

**ยังไม่รวม:** auto-index ทุกครั้งที่ catalog sync, ensemble/เลือกหลายโมเดลใน collection เดียว, เลือกสินค้าเป็นรายชิ้น, การย้ายเวกเตอร์ข้อความเดิม, แก้ไขรูปสินค้า, และข้ออ้างว่าผลลัพธ์เหมือนภาพแบบ pixel-perfect

## 6. เป้าหมายและตัวชี้วัด

เก็บ baseline ใน pilot ก่อนตั้งเป้าตัวเลข:

- image-search top-5 และ top-10 relevance จากชุดคำค้น/ภาพจิวเวลรี่ที่ผู้เชี่ยวชาญตรวจ
- no-result rate และสัดส่วนผลลัพธ์ที่ผู้ใช้เลือกเปิด
- p50/p95 latency ตั้งแต่แนบภาพจนได้ผล
- อัตราภาพสำเร็จ/ข้าม/ล้มเหลว และสาเหตุหลัก
- ค่าใช้จ่ายต่อภาพที่ index, ต่อ catalog และต่อ image-search request
- feedback ของผู้ใช้ว่าเจอสินค้าที่ตั้งใจหาได้หรือไม่

ยังไม่มี baseline พอจะกล่าวอ้างผลด้านยอดขายหรือ conversion

## 7. ค่าใช้จ่ายและสมมติฐาน

Qdrant รันเป็น container ที่มีอยู่แล้ว จึงไม่มีค่าบริการต่อรูปจาก Qdrant ในรูปแบบ hosted vector service แต่เวกเตอร์และ index เพิ่มการใช้ disk/RAM/CPU ของเครื่องเดิม ค่า model API เป็นค่าแยกสำหรับสร้างเวกเตอร์ และค่า image-query เกิดทุกครั้งที่ผู้ใช้ค้นด้วยภาพ

ราคา API ที่ตรวจวันที่ 2026-12-07; เป็นค่าประมาณ USD ก่อนภาษี/ค่าเครือข่ายและอาจเปลี่ยน:

| ตัวเลือก | ราคา image embedding ที่พบ | ข้อสังเกต |
| --- | ---: | --- |
| Voyage `voyage-multimodal-3.5` | ฟรี 150B pixels แรกต่อบัญชี; หลังจากนั้น $0.60 ต่อ 1B pixels. รูป 512×512 ประมาณ $0.000157/รูป | ราคาขึ้นกับความละเอียด; ช่วงขั้นต่ำ $0.00003/รูป แต่ไม่ใช่ราคาทั่วไปของภาพสินค้าขนาดใหญ่. [ราคา](https://docs.voyageai.com/docs/pricing) |
| Amazon Titan Multimodal Embeddings G1 (`amazon.titan-embed-image-v1`) | ราคา/region ต้องยืนยันก่อนใช้จริง | AWS ระบุว่า model ยัง Active แต่ไม่มี Titan multimodal inference ใน `ap-southeast-7`; จึงไม่แนะนำกับ deployment region ปัจจุบัน เว้นแต่ย้าย region และอนุมัติ data residency. [AWS model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-titan-multimodal-embeddings-g1.html), [regional availability](https://docs.aws.amazon.com/bedrock/latest/userguide/models-region-compatibility.html) |
| Google `multimodalembedding@001` | $0.0001/รูป | รองรับ text/image embeddings; ต้องยืนยัน project, region, terms และ data handling. [ราคา Google Cloud](https://cloud.google.com/model-garden/pricing), [model API](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/embeddings/get-multimodal-embeddings) |

ค่า index ครั้งแรก, ค่า index รูปที่เปลี่ยน, และค่า embed ภาพค้นหาต้องแสดงแยกกัน ปริมาณงานฟรีของ provider อาจเป็นโควตาต่อบัญชีและไม่ควรใช้แทน tenant budget cap โดยไม่มีการวัด/คุมยอดใช้

### การตั้งค่า model ใน platform admin

เพิ่ม select ใน **Admin → Runtime settings** ให้เลือกได้หนึ่ง model จาก allowlist
Voyage `voyage-multimodal-3.5`, Google `multimodalembedding@001` และ AWS
`amazon.titan-embed-image-v1`; Voyage เป็นตัวเลือกเริ่ม pilot ที่แนะนำ ส่วน
Google เป็นทางเลือก และ AWS ถูกแสดงไว้เพื่อเทียบแต่ไม่พร้อมใช้กับ region ไทย
ปัจจุบัน การบันทึก select เป็นเพียง global preference และ audit event ไม่ได้
เปิด provider, ส่งภาพ หรือเริ่ม reindex. Jev ไม่เลือก embedding model ต่อ request.
เมื่อเริ่มมีเวกเตอร์แล้ว การเปลี่ยน model ต้องสร้าง collection version ใหม่และ
reindex โดยห้ามผสมเวกเตอร์ต่าง model/dimension ใน collection เดียว.

## 8. เกณฑ์รับงานและการประเมิน

- Product image และภาพค้นหาต้องใช้ embedding space, model version และ dimension ที่เข้ากัน; เวกเตอร์คนละโมเดลห้ามปน collection เดียวกัน
- หากต้องการให้ prompt ข้อความค้นพบ image vectors ด้วย ให้ยืนยันว่าโมเดลรองรับ text-to-image ใน vector space เดียวกัน แล้วประเมินแยกจาก image-to-image
- Qdrant collection ต้องแยก/versioned จาก product text collection และทุก read/write/delete ต้องบังคับ `tenant_id`
- Job เป็น idempotent, retry/resume ได้ และ tenant หนึ่งอ่านสถานะ/ผลของ tenant อื่นไม่ได้
- ค้นหาแล้วแสดงเฉพาะสินค้าจาก tenant/catalog ที่ยืนยันไว้; price/stock/current product facts hydrate จาก PostgreSQL/GIS
- ภาพที่หาไม่ได้/อ่านไม่ได้/ไม่รองรับ type ต้องแสดง skipped/failed reason ไม่ทำให้ทั้ง batch ล้มโดยไม่บอกผลบางส่วน
- ชุดประเมินต้องครอบคลุมประเภทจิวเวลรี่ โลหะ/สีทอง อัญมณี รูปหลายมุม ฉากหลังต่างกัน รูปไม่มีสินค้า และคำค้นไทย/อังกฤษ

## 9. ความเสี่ยงและ dependency

- **ที่มาภาพ:** MCP ปัจจุบันยังไม่มี bulk listing; ต้องเพิ่ม operation แบบ read-only, cursor-paginated พร้อม stable product/image ID และ version marker. ต้องกำหนด authenticated image retrieval หรือ approved host/source allowlist และ SSRF-safe fetch; ห้ามใช้ `search_products` วน export, อ่านฐานข้อมูล GIS โดยตรง หรือ fetch URL ที่ผู้ใช้ควบคุม
- **Data handling:** catalog images จะถูกส่งให้ผู้ให้บริการสร้าง embedding ต้องทบทวน terms, retention, region/data residency และให้ tenant เปิดใช้โดยชัดเจน
- **ความสดใหม่:** ต้องระบุว่า image version/hash เปลี่ยนแล้วจะลบ/แทน vector เก่าอย่างไร; pilot ต้องมีทางเริ่มงาน update/reindex อย่างชัดเจน
- **ต้นทุน/abuse:** มี preview count + estimate, tenant quota/budget cap, rate limit, batch limit และ audit event สำหรับ admin ที่เริ่มงาน
- **Reindex credit:** ต้องแยกยอด available/reserved/consumed, ป้องกัน concurrent overspend, ทำ idempotent ledger และนับ call retry ที่ dispatch ใหม่เป็น inference รอบใหม่
- **ความเข้ากันได้:** ต้องทดสอบผลจริงของ embedding model กับเครื่องประดับ ไม่เลือกจากราคาต่อรูปอย่างเดียว
- **ระบบค้นเดิม:** image-vector search เป็น collection และ flow เพิ่มใหม่; ห้ามกระทบ text search ที่กำลังใช้งาน

## 10. งานถัดไปและเจ้าของ

- Product/BD: เลือก tenant pilot และตกลงชุด catalog/ภาพทดสอบ รวมทั้งวิธีให้ผู้ใช้ประเมินผล
- GIS MCP engineering: เพิ่มและทบทวน read-only paginated catalog-image listing กับ authenticated image retrieval; enforce tenant organization และ Product View ทุกหน้า
- FaroAI engineering/AI: เชื่อม reindex worker กับ MCP connection ของ tenant ที่เรียกงาน, ตรวจ tool approval/tenant context, safe image retrieval, model availability, shared vector space, estimate และ Qdrant disk/RAM เพิ่ม
- Security/Infra: อนุมัติ provider/region และ egress/data-handling ก่อนส่งภาพสินค้าออกนอกระบบ
- Sponsor: อนุมัติงบ pilot หากมีค่าใช้จ่ายจริง

ทำได้ก่อนโดยไม่เรียก model คือ migration และ UI/API สำหรับ platform admin จัดสรร reindex credit พร้อม ledger และ selector เลือก model ส่วน worker, reserve/settlement, MCP bulk source, safe image retrieval และ image search ยังคงปิดไว้จนกว่าจะผ่าน gate ตาม [ADR-0070](../../adr/0070-product-image-reindex-credit-accounting.md) และ [SPEC](../../spec/product-image-search.md)

## 11. ผลทบทวน BD และ PO

- BD: แนะนำ pilot tenant เดียว เนื่องจากหลักฐานความต้องการและ willingness-to-pay ยังไม่มี; ให้แยกต้นทุน indexing/query/reindex และวัดผลก่อนขยาย
- PO: แนะนำ tenant-scoped Product image indexing, estimate/confirmation, background progress/retry และคง text search; เริ่มจาก catalog ที่ sync แล้วและหนึ่งโมเดล/collection version
- ทบทวนข้ามบทบาท: เห็นตรงกันที่ `validate_first`. เพิ่ม go/no-go เรื่องค่าใช้จ่ายต่อ query, quota, เหตุผลของภาพที่ถูกข้าม, allowlist/SSRF, vendor/region review, และ job visibility เฉพาะ tenant เจ้าของ
