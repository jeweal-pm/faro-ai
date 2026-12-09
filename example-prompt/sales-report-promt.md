# Sales Report Prompt Library (300 Prompts) — Bilingual TH / EN

## Part A — Thai guide (ภาษาไทย)

ชุด prompt สำหรับให้ AI เรียกใช้ MCP ค้นหาข้อมูลรายงานยอดขาย ครอบคลุม 11 เมนู + การวิเคราะห์ข้ามมิติ
ทุก prompt ใช้ตัวแปรใน `{วงเล็บปีกกา}` เพื่อให้แทนค่าได้ยืดหยุ่น หากผู้ใช้ไม่ระบุตัวแปร ให้ AI ใช้ค่า Default ด้านล่าง

---

### 1. ตัวแปร (Placeholders)

| ตัวแปร | ความหมาย | ตัวอย่างค่า | Default ถ้าไม่ระบุ |
|---|---|---|---|
| `{period}` | ช่วงเวลา | วันนี้, สัปดาห์นี้, เดือนนี้, Q3/2026, 2026-01-01 ถึง 2026-03-31, YTD | เดือนนี้ |
| `{compare_period}` | ช่วงเวลาเปรียบเทียบ | เดือนก่อน, ช่วงเดียวกันปีก่อน, Q2/2026 | ช่วงก่อนหน้าที่ยาวเท่ากัน |
| `{location}` | สาขา / ช่องทาง / คลัง | สาขาสยาม, สาขาเซ็นทรัลเวิลด์, Online, Showroom | ทุกสาขา |
| `{sku}` | รหัสสินค้า | RG-18K-0012, NK-PT-0450 | – |
| `{item}` | ชื่อสินค้า / รายการ | แหวนเพชรชู 1 กะรัต | – |
| `{metal}` | ประเภทโลหะ | ทอง 18K, ทอง 14K, ทองคำขาว, โรสโกลด์, แพลทินัม, เงิน 925 | ทุกประเภท |
| `{stone}` | ประเภทพลอย/อัญมณี | เพชร, ทับทิม, ไพลิน, มรกต, มุก, ไม่มีพลอย | ทุกประเภท |
| `{size}` | ไซซ์ | แหวนเบอร์ 52, สร้อย 18 นิ้ว, กำไล M | ทุกไซซ์ |
| `{collection}` | คอลเลกชัน | Bridal, Signature, Classic, Limited 2026 | ทุกคอลเลกชัน |
| `{style}` | ประเภท/สไตล์สินค้า | แหวน, สร้อยคอ, จี้, ต่างหู, กำไล, ข้อมือ, เข็มกลัด | ทุกสไตล์ |
| `{salesperson}` | พนักงานขาย | คุณสมชาย, รหัส S-015 | ทุกคน |
| `{aging_bucket}` | ช่วงอายุสต็อก | 0–30 วัน, 31–90 วัน, 91–180 วัน, 181–365 วัน, >365 วัน | ทุกช่วง |
| `{metric}` | ตัวชี้วัด | ยอดขาย (บาท), จำนวนชิ้น, กำไรขั้นต้น, %GP, ส่วนลด, ราคาเฉลี่ยต่อชิ้น, จำนวนบิล | ยอดขาย (บาท) |
| `{top_n}` | จำนวนอันดับ | 5, 10, 20 | 10 |
| `{threshold}` | เกณฑ์ตัวเลข | 100,000 บาท, 20%, 90 วัน | – |
| `{group_by}` | ระดับการจัดกลุ่มเวลา | รายวัน, รายสัปดาห์, รายเดือน, รายไตรมาส | รายเดือน |

### 2. แนวทางให้ AI แปลง Prompt → MCP Query

1. **ระบุเมนูหลัก** จากคำสำคัญ (สาขา→Location, รหัส→SKU, โลหะ→Metal, พลอย→Stone, ไซซ์→Size, คอลเลกชัน→Collection, ประเภท→Style, พนักงาน→Salesperson, ชื่อสินค้า→Item, อายุสต็อก/ค้างสต็อก→Stock Aging)
2. **ดึงตัวกรอง (filters)** จากตัวแปรทั้งหมดที่พบ ตัวแปรที่ไม่ได้ระบุให้ใช้ Default
3. **ระบุประเภทคำถาม**: สรุป (summary) / จัดอันดับ (ranking) / เปรียบเทียบ (compare) / แนวโน้ม (trend) / สัดส่วน (share) / หาความผิดปกติ (anomaly) / รายละเอียด (drill-down)
4. ถ้าคำถามมีหลายมิติ (เช่น สาขา × โลหะ) ให้เรียกเมนูที่ใกล้ที่สุดหรือเรียกหลายเมนูแล้วรวมผล
5. ตอบเป็นตัวเลขพร้อมหน่วย ระบุช่วงเวลาที่ใช้จริงเสมอ

---

## Part B — English guide

A prompt set for AI agents that query sales-report data via MCP. Covers 11 report menus plus cross-dimension analysis.
Every prompt uses `{curly-brace}` placeholders so values can be swapped freely. If a user omits a variable, the AI should apply the default below.

---

### 1. Placeholders

| Variable | Meaning | Example values | Default if omitted |
|---|---|---|---|
| `{period}` | Time range | today, this week, this month, Q3/2026, 2026-01-01 to 2026-03-31, YTD | this month |
| `{compare_period}` | Comparison range | last month, same period last year, Q2/2026 | previous period of equal length |
| `{location}` | Branch / channel / warehouse | Siam branch, CentralWorld branch, Online, Showroom | all locations |
| `{sku}` | SKU code | RG-18K-0012, NK-PT-0450 | – |
| `{item}` | Item name | 1-carat diamond solitaire ring | – |
| `{metal}` | Metal type | 18K gold, 14K gold, white gold, rose gold, platinum, 925 silver | all metals |
| `{stone}` | Stone / gem type | diamond, ruby, sapphire, emerald, pearl, no stone | all stones |
| `{size}` | Size | ring size 52, 18-inch necklace, bangle M | all sizes |
| `{collection}` | Collection | Bridal, Signature, Classic, Limited 2026 | all collections |
| `{style}` | Product style / category | ring, necklace, pendant, earrings, bangle, bracelet, brooch | all styles |
| `{salesperson}` | Salesperson | Somchai, ID S-015 | all salespeople |
| `{aging_bucket}` | Stock age bucket | 0–30 days, 31–90 days, 91–180 days, 181–365 days, >365 days | all buckets |
| `{metric}` | Measure | sales (THB), units, gross profit, GP%, discount, average price per unit, number of receipts | sales (THB) |
| `{top_n}` | Number of ranks | 5, 10, 20 | 10 |
| `{threshold}` | Numeric cutoff | 100,000 THB, 20%, 90 days | – |
| `{group_by}` | Time granularity | daily, weekly, monthly, quarterly | monthly |

### 2. Guidance for Turning a Prompt into an MCP Query

1. **Identify the primary menu** from keywords (branch → Location, code → SKU, metal → Metal, gem → Stone, size → Size, collection → Collection, category → Style, staff → Salesperson, product name → Item, stock age / slow stock → Stock Aging).
2. **Extract filters** from every variable found; apply defaults for any that are missing.
3. **Classify the question type**: summary / ranking / compare / trend / share / anomaly / drill-down.
4. For multi-dimension questions (e.g. location × metal), call the closest menu, or call several menus and combine the results.
5. Answer with numbers and units, and always state the actual time range used.

---

## Part C — Prompts (TH / EN)

## Part C2 — Short prompts for the 10 GIS report menus

These short forms ask for the default report view. If no date range is named, use the current month; do not invent metrics or comparisons that the selected GIS report does not return. The result must be based on the tenant's live GIS report data.

| Report menu | ภาษาไทย (สั้น) | English (short) |
|---|---|---|
| Sales by SKU | ยอดขายแยกตาม SKU เดือนนี้ | Sales by SKU this month |
| Sales by Metal | ยอดขายแยกตามโลหะเดือนนี้ | Sales by metal this month |
| Sales by Metal & Stone | ยอดขายแยกตามโลหะและอัญมณีเดือนนี้ | Sales by metal and stone this month |
| Sales by Stone | ยอดขายแยกตามอัญมณีเดือนนี้ | Sales by stone this month |
| Sales by Size | ยอดขายแยกตามไซซ์เดือนนี้ | Sales by size this month |
| Sales by Collection | ยอดขายแยกตามคอลเลกชันเดือนนี้ | Sales by collection this month |
| Sales by Style | ยอดขายแยกตามสไตล์เดือนนี้ | Sales by style this month |
| Sales by Salesperson | ยอดขายแยกตามพนักงานขายเดือนนี้ | Sales by salesperson this month |
| Sales by Item | ยอดขายแยกตามรายการสินค้าเดือนนี้ | Sales by item this month |
| Sales by Stock Aging | สรุปอายุสต็อก | Summarize stock aging |

The same prompts can use another explicit period, for example `วันนี้`, `เดือนก่อน`, `2026-10-01 ถึง 2026-10-31`, `today`, `last month`, or `from 2026-10-01 to 2026-10-31`. To narrow a report, append a known filter, such as `ของ SKU ABC-123`, `เฉพาะทองคำขาว`, `for emerald`, `for collection Bridal`, or `for salesperson Jane`. A filter must be sent only when that report supports it; an unsupported filter should be reported clearly rather than silently ignored.

### 3. Sales by Location (001–025)

001. 🇹🇭 ยอดขายรวมของแต่ละสาขาใน {period} เป็นเท่าไหร่  
     🇬🇧 What were total sales for each location in {period}?
002. 🇹🇭 สาขาไหนขายดีที่สุด {top_n} อันดับแรกใน {period} โดยวัดจาก {metric}  
     🇬🇧 Which are the top {top_n} locations in {period} by {metric}?
003. 🇹🇭 สาขาไหนมียอดขายต่ำที่สุดใน {period}  
     🇬🇧 Which location had the lowest sales in {period}?
004. 🇹🇭 เปรียบเทียบยอดขายของ {location} ระหว่าง {period} กับ {compare_period}  
     🇬🇧 Compare sales at {location} between {period} and {compare_period}.
005. 🇹🇭 แสดงแนวโน้มยอดขายของ {location} แบบ{group_by}ใน {period}  
     🇬🇧 Show the {group_by} sales trend for {location} in {period}.
006. 🇹🇭 แต่ละสาขามีสัดส่วนยอดขายกี่เปอร์เซ็นต์ของยอดรวมทั้งบริษัทใน {period}  
     🇬🇧 What percentage of total company sales did each location contribute in {period}?
007. 🇹🇭 ยอดขายวันนี้ของ {location} ได้เท่าไหร่แล้ว  
     🇬🇧 How much has {location} sold so far today?
008. 🇹🇭 สาขาไหนเติบโตมากที่สุดเมื่อเทียบ {period} กับ {compare_period}  
     🇬🇧 Which location grew the most in {period} compared with {compare_period}?
009. 🇹🇭 สาขาไหนมียอดขายลดลงเกิน {threshold} เมื่อเทียบกับ {compare_period}  
     🇬🇧 Which locations saw sales drop by more than {threshold} versus {compare_period}?
010. 🇹🇭 ราคาเฉลี่ยต่อบิลของแต่ละสาขาใน {period}  
     🇬🇧 What was the average receipt value at each location in {period}?
011. 🇹🇭 จำนวนบิลและจำนวนชิ้นที่ขายได้ของ {location} ใน {period}  
     🇬🇧 How many receipts and units did {location} sell in {period}?
012. 🇹🇭 กำไรขั้นต้นและ %GP ของแต่ละสาขาใน {period}  
     🇬🇧 Show gross profit and GP% for each location in {period}.
013. 🇹🇭 สาขาไหนให้ส่วนลดเฉลี่ยสูงที่สุดใน {period}  
     🇬🇧 Which location gave the highest average discount in {period}?
014. 🇹🇭 เทียบยอดขาย Online กับหน้าร้านใน {period}  
     🇬🇧 Compare online sales with in-store sales in {period}.
015. 🇹🇭 ขอสรุป performance ของ {location} ใน {period} แบบสั้น ๆ  
     🇬🇧 Give me a short performance summary for {location} in {period}.
016. 🇹🇭 ยอดขายของ {location} ช่วงวันหยุดเทียบกับวันธรรมดาใน {period}  
     🇬🇧 Compare {location} sales on weekends/holidays versus weekdays in {period}.
017. 🇹🇭 สาขาไหนมียอดขายสูงกว่า {threshold} ใน {period}  
     🇬🇧 Which locations had sales above {threshold} in {period}?
018. 🇹🇭 จัดอันดับสาขาตาม {metric} ใน {period} จากมากไปน้อย  
     🇬🇧 Rank all locations by {metric} in {period}, highest to lowest.
019. 🇹🇭 ยอดขายสะสมตั้งแต่ต้นปี (YTD) ของทุกสาขา  
     🇬🇧 Show year-to-date (YTD) sales for every location.
020. 🇹🇭 วันไหนใน {period} ที่ {location} ขายได้มากที่สุด  
     🇬🇧 Which day in {period} did {location} sell the most?
021. 🇹🇭 ยอดขายของ {location} เทียบกับค่าเฉลี่ยของทุกสาขาใน {period}  
     🇬🇧 How do {location} sales compare with the all-location average in {period}?
022. 🇹🇭 สินค้า {style} ขายดีที่สาขาไหนมากที่สุดใน {period}  
     🇬🇧 Which location sold the most {style} in {period}?
023. 🇹🇭 สาขาไหนยังไม่มียอดขายเลยใน {period}  
     🇬🇧 Which locations have had no sales at all in {period}?
024. 🇹🇭 location sales {period} ขอเป็นตาราง เรียงตามยอดขาย  
     🇬🇧 location sales {period} as a table, sorted by sales
025. 🇹🇭 ขอ dashboard สรุปยอดขายทุกสาขา {period} พร้อม % เปลี่ยนแปลงจาก {compare_period}  
     🇬🇧 Build a dashboard summarizing sales for every location in {period}, with % change versus {compare_period}.

### 4. Sales by SKU (026–050)

026. 🇹🇭 SKU ไหนขายดีที่สุด {top_n} อันดับใน {period}  
     🇬🇧 What are the top {top_n} best-selling SKUs in {period}?
027. 🇹🇭 ยอดขายของ SKU {sku} ใน {period} เป็นเท่าไหร่  
     🇬🇧 What were sales for SKU {sku} in {period}?
028. 🇹🇭 SKU {sku} ขายได้กี่ชิ้นและที่สาขาไหนบ้างใน {period}  
     🇬🇧 How many units of SKU {sku} sold in {period}, and at which locations?
029. 🇹🇭 เปรียบเทียบยอดขาย SKU {sku} ระหว่าง {period} กับ {compare_period}  
     🇬🇧 Compare sales of SKU {sku} between {period} and {compare_period}.
030. 🇹🇭 แนวโน้มยอดขายของ SKU {sku} แบบ{group_by}  
     🇬🇧 Show the {group_by} sales trend for SKU {sku}.
031. 🇹🇭 SKU ไหนไม่มียอดขายเลยใน {period}  
     🇬🇧 Which SKUs had no sales at all in {period}?
032. 🇹🇭 SKU ไหนมี %GP สูงที่สุด {top_n} อันดับใน {period}  
     🇬🇧 What are the top {top_n} SKUs by GP% in {period}?
033. 🇹🇭 SKU ไหนมี %GP ต่ำกว่า {threshold} ใน {period}  
     🇬🇧 Which SKUs had GP% below {threshold} in {period}?
034. 🇹🇭 SKU ไหนถูกให้ส่วนลดบ่อยที่สุดใน {period}  
     🇬🇧 Which SKUs were discounted most often in {period}?
035. 🇹🇭 ราคาขายเฉลี่ยจริงของ SKU {sku} เทียบกับราคาป้ายใน {period}  
     🇬🇧 What was the actual average selling price of SKU {sku} versus its list price in {period}?
036. 🇹🇭 SKU ที่ยอดขายโตเร็วที่สุดเมื่อเทียบกับ {compare_period}  
     🇬🇧 Which SKUs grew fastest compared with {compare_period}?
037. 🇹🇭 SKU ที่ยอดขายตกมากที่สุดเมื่อเทียบกับ {compare_period}  
     🇬🇧 Which SKUs declined the most compared with {compare_period}?
038. 🇹🇭 top {top_n} SKU ของ {location} ใน {period}  
     🇬🇧 Top {top_n} SKUs at {location} in {period}.
039. 🇹🇭 top {top_n} SKU ในคอลเลกชัน {collection} ใน {period}  
     🇬🇧 Top {top_n} SKUs in the {collection} collection in {period}.
040. 🇹🇭 SKU ที่ทำยอดรวมกันได้ 80% ของยอดขายทั้งหมดใน {period} (Pareto)  
     🇬🇧 Which SKUs together make up 80% of total sales in {period} (Pareto)?
041. 🇹🇭 SKU {sku} ขายครั้งล่าสุดเมื่อไหร่ ที่สาขาไหน  
     🇬🇧 When was SKU {sku} last sold, and at which location?
042. 🇹🇭 SKU ไหนขายได้มากกว่า {threshold} ชิ้นใน {period}  
     🇬🇧 Which SKUs sold more than {threshold} units in {period}?
043. 🇹🇭 SKU ใหม่ที่เพิ่งออกใน {period} ขายได้เท่าไหร่บ้าง  
     🇬🇧 How are the new SKUs launched in {period} selling?
044. 🇹🇭 เทียบยอดขาย SKU {sku} กับ SKU อื่นในสไตล์ {style} เดียวกัน  
     🇬🇧 Compare SKU {sku} with other SKUs in the same {style} style.
045. 🇹🇭 รายชื่อ SKU ทั้งหมดที่ขายได้ใน {period} พร้อมจำนวนชิ้นและยอดเงิน  
     🇬🇧 List every SKU sold in {period} with units and sales value.
046. 🇹🇭 SKU ไหนขายได้ทุกสาขา และ SKU ไหนขายได้แค่สาขาเดียวใน {period}  
     🇬🇧 Which SKUs sold at every location, and which sold at only one location, in {period}?
047. 🇹🇭 ขอ SKU ที่เป็นทอง {metal} และขายดีที่สุด {top_n} อันดับ  
     🇬🇧 Show the top {top_n} best-selling SKUs made in {metal}.
048. 🇹🇭 sku ขายดีเดือนนี้มีอะไรบ้าง  
     🇬🇧 best selling skus this month?
049. 🇹🇭 SKU ที่มีราคาต่อชิ้นสูงที่สุดที่ขายออกไปใน {period}  
     🇬🇧 Which SKUs sold in {period} had the highest price per unit?
050. 🇹🇭 สรุปยอดขายระดับ SKU ของ {period} แยกตาม {metric}  
     🇬🇧 Summarize SKU-level sales for {period} by {metric}.

### 5. Sales by Metal (051–072)

051. 🇹🇭 ยอดขายแยกตามประเภทโลหะใน {period}  
     🇬🇧 Show sales by metal type in {period}.
052. 🇹🇭 โลหะ {metal} ขายได้เท่าไหร่ใน {period}  
     🇬🇧 How much did {metal} sell in {period}?
053. 🇹🇭 สัดส่วนยอดขายของแต่ละโลหะใน {period} คิดเป็นกี่เปอร์เซ็นต์  
     🇬🇧 What percentage of sales did each metal account for in {period}?
054. 🇹🇭 เปรียบเทียบยอดขายทอง 18K กับทอง 14K ใน {period}  
     🇬🇧 Compare 18K gold sales with 14K gold sales in {period}.
055. 🇹🇭 แนวโน้มยอดขาย {metal} แบบ{group_by}ใน {period}  
     🇬🇧 Show the {group_by} sales trend for {metal} in {period}.
056. 🇹🇭 โลหะประเภทไหนมี %GP สูงที่สุดใน {period}  
     🇬🇧 Which metal type had the highest GP% in {period}?
057. 🇹🇭 ยอดขาย {metal} เปลี่ยนไปกี่เปอร์เซ็นต์เทียบกับ {compare_period}  
     🇬🇧 By what percentage did {metal} sales change versus {compare_period}?
058. 🇹🇭 น้ำหนักโลหะรวมที่ขายออกไปของ {metal} ใน {period}  
     🇬🇧 What was the total metal weight of {metal} sold in {period}?
059. 🇹🇭 ยอดขาย {metal} แยกตามสาขาใน {period}  
     🇬🇧 Break down {metal} sales by location in {period}.
060. 🇹🇭 สาขาไหนขาย {metal} ได้มากที่สุดใน {period}  
     🇬🇧 Which location sold the most {metal} in {period}?
061. 🇹🇭 ราคาเฉลี่ยต่อชิ้นของสินค้าแต่ละโลหะใน {period}  
     🇬🇧 What was the average price per unit for each metal in {period}?
062. 🇹🇭 แพลทินัมกับทองคำขาว อะไรขายดีกว่ากันใน {period}  
     🇬🇧 Which sold better in {period}: platinum or white gold?
063. 🇹🇭 ยอดขายเงิน 925 เทียบกับทองทุกประเภทรวมกันใน {period}  
     🇬🇧 Compare 925 silver sales with all gold types combined in {period}.
064. 🇹🇭 โลหะ {metal} ขายดีในสไตล์ไหนมากที่สุดใน {period}  
     🇬🇧 Which style sells best in {metal} in {period}?
065. 🇹🇭 โลหะ {metal} ขายดีในคอลเลกชันไหนใน {period}  
     🇬🇧 Which collection sells best in {metal} in {period}?
066. 🇹🇭 top {top_n} SKU ของโลหะ {metal} ใน {period}  
     🇬🇧 Top {top_n} {metal} SKUs in {period}.
067. 🇹🇭 โลหะไหนมียอดขายลดลงเมื่อเทียบกับ {compare_period}  
     🇬🇧 Which metals declined in sales compared with {compare_period}?
068. 🇹🇭 ส่วนลดเฉลี่ยของสินค้าแต่ละโลหะใน {period}  
     🇬🇧 What was the average discount for each metal type in {period}?
069. 🇹🇭 ยอดขายโรสโกลด์ช่วง {period} เป็นอย่างไรบ้าง  
     🇬🇧 How did rose gold sell in {period}?
070. 🇹🇭 metal mix ของ {location} ใน {period}  
     🇬🇧 metal mix at {location} for {period}
071. 🇹🇭 ยอดขายแยกตามโลหะ YTD เทียบปีที่แล้ว  
     🇬🇧 Show YTD sales by metal compared with last year.
072. 🇹🇭 สรุปภาพรวมยอดขายตามโลหะ {period} พร้อม insight สำคัญ 3 ข้อ  
     🇬🇧 Summarize sales by metal for {period} with 3 key insights.

### 6. Sales by Metal & Stone (073–094)

073. 🇹🇭 ยอดขายแยกตามคู่โลหะและพลอยใน {period}  
     🇬🇧 Show sales by metal-and-stone combination in {period}.
074. 🇹🇭 คู่โลหะ+พลอยแบบไหนขายดีที่สุด {top_n} อันดับใน {period}  
     🇬🇧 What are the top {top_n} best-selling metal + stone combinations in {period}?
075. 🇹🇭 ยอดขายของ {metal} คู่กับ {stone} ใน {period}  
     🇬🇧 What were sales of {metal} paired with {stone} in {period}?
076. 🇹🇭 ทอง 18K ประดับเพชร ขายได้เท่าไหร่ใน {period}  
     🇬🇧 How much 18K gold with diamonds sold in {period}?
077. 🇹🇭 ทองคำขาวประดับพลอยแต่ละชนิด ขายได้เท่าไหร่ใน {period}  
     🇬🇧 How much did white gold sell with each stone type in {period}?
078. 🇹🇭 พลอย {stone} ขายดีกับโลหะประเภทไหนมากที่สุด  
     🇬🇧 Which metal does {stone} sell best with?
079. 🇹🇭 โลหะ {metal} นิยมจับคู่กับพลอยชนิดไหนมากที่สุดใน {period}  
     🇬🇧 Which stone is most often paired with {metal} in {period}?
080. 🇹🇭 เปรียบเทียบยอดขาย {metal}+{stone} ระหว่าง {period} กับ {compare_period}  
     🇬🇧 Compare {metal} + {stone} sales between {period} and {compare_period}.
081. 🇹🇭 คู่โลหะ+พลอยไหนมี %GP สูงที่สุดใน {period}  
     🇬🇧 Which metal + stone combination had the highest GP% in {period}?
082. 🇹🇭 คู่โลหะ+พลอยไหนไม่มียอดขายเลยใน {period}  
     🇬🇧 Which metal + stone combinations had no sales in {period}?
083. 🇹🇭 ขอ matrix ยอดขาย โลหะ (แถว) × พลอย (คอลัมน์) ใน {period}  
     🇬🇧 Give me a sales matrix of metal (rows) × stone (columns) for {period}.
084. 🇹🇭 แนวโน้มยอดขาย {metal}+{stone} แบบ{group_by}  
     🇬🇧 Show the {group_by} sales trend for {metal} + {stone}.
085. 🇹🇭 คู่โลหะ+พลอยที่ขายดีที่สุดของ {location} ใน {period}  
     🇬🇧 Which metal + stone combination sold best at {location} in {period}?
086. 🇹🇭 สินค้าโลหะล้วน (ไม่มีพลอย) เทียบกับสินค้ามีพลอย ใน {period}  
     🇬🇧 Compare plain-metal items (no stone) with stone-set items in {period}.
087. 🇹🇭 ราคาเฉลี่ยต่อชิ้นของแต่ละคู่โลหะ+พลอยใน {period}  
     🇬🇧 What was the average price per unit for each metal + stone combination in {period}?
088. 🇹🇭 คู่โลหะ+พลอยไหนเติบโตเร็วที่สุดเทียบ {compare_period}  
     🇬🇧 Which metal + stone combination grew fastest versus {compare_period}?
089. 🇹🇭 top {top_n} SKU ที่เป็น {metal}+{stone} ใน {period}  
     🇬🇧 Top {top_n} {metal} + {stone} SKUs in {period}.
090. 🇹🇭 คู่โลหะ+พลอยที่ขายดีในคอลเลกชัน {collection}  
     🇬🇧 Which metal + stone combinations sell best in the {collection} collection?
091. 🇹🇭 คู่โลหะ+พลอยที่ขายดีในสไตล์ {style} ใน {period}  
     🇬🇧 Which metal + stone combinations sell best in the {style} style in {period}?
092. 🇹🇭 แพลทินัม+เพชร เทียบกับ ทอง 18K+เพชร ใน {period}  
     🇬🇧 Compare platinum + diamond with 18K gold + diamond in {period}.
093. 🇹🇭 metal & stone combination ไหนควรเพิ่มสต็อก ดูจากยอดขาย {period}  
     🇬🇧 Based on {period} sales, which metal & stone combinations should we restock more of?
094. 🇹🇭 สรุป metal & stone sales {period} เป็นตาราง เรียงตามยอดขาย  
     🇬🇧 metal & stone sales summary for {period} as a table, sorted by sales

### 7. Sales by Stone (095–116)

095. 🇹🇭 ยอดขายแยกตามชนิดพลอยใน {period}  
     🇬🇧 Show sales by stone type in {period}.
096. 🇹🇭 พลอย {stone} ขายได้เท่าไหร่ใน {period}  
     🇬🇧 How much did {stone} sell in {period}?
097. 🇹🇭 สัดส่วนยอดขายของแต่ละชนิดพลอยใน {period}  
     🇬🇧 What share of sales did each stone type account for in {period}?
098. 🇹🇭 เพชรขายได้กี่ชิ้นและรวมกี่กะรัตใน {period}  
     🇬🇧 How many diamond pieces and total carats sold in {period}?
099. 🇹🇭 แนวโน้มยอดขาย {stone} แบบ{group_by}  
     🇬🇧 Show the {group_by} sales trend for {stone}.
100. 🇹🇭 พลอยชนิดไหนเติบโตมากที่สุดเทียบกับ {compare_period}  
     🇬🇧 Which stone type grew the most versus {compare_period}?
101. 🇹🇭 พลอยชนิดไหนยอดขายลดลงเทียบกับ {compare_period}  
     🇬🇧 Which stone types declined versus {compare_period}?
102. 🇹🇭 พลอยชนิดไหนมี %GP สูงที่สุดใน {period}  
     🇬🇧 Which stone type had the highest GP% in {period}?
103. 🇹🇭 ยอดขาย {stone} แยกตามสาขาใน {period}  
     🇬🇧 Break down {stone} sales by location in {period}.
104. 🇹🇭 สาขาไหนขาย {stone} ได้ดีที่สุด  
     🇬🇧 Which location sells {stone} best?
105. 🇹🇭 ทับทิม ไพลิน มรกต ชนิดไหนขายดีที่สุดใน {period}  
     🇬🇧 Which sold best in {period}: ruby, sapphire or emerald?
106. 🇹🇭 ยอดขายพลอยสีรวมกันเทียบกับเพชรใน {period}  
     🇬🇧 Compare total colored-gemstone sales with diamond sales in {period}.
107. 🇹🇭 ราคาเฉลี่ยต่อชิ้นของสินค้าที่มี {stone} ใน {period}  
     🇬🇧 What was the average price per unit of items set with {stone} in {period}?
108. 🇹🇭 พลอย {stone} ขายดีในสไตล์ไหนมากที่สุด  
     🇬🇧 Which style sells best with {stone}?
109. 🇹🇭 top {top_n} SKU ที่มี {stone} ใน {period}  
     🇬🇧 Top {top_n} SKUs set with {stone} in {period}.
110. 🇹🇭 ยอดขายเพชรแยกตามขนาดกะรัต/เกรด (ถ้ามีข้อมูล) ใน {period}  
     🇬🇧 Break down diamond sales by carat size / grade (if data is available) in {period}.
111. 🇹🇭 พลอยชนิดไหนไม่มียอดขายเลยใน {period}  
     🇬🇧 Which stone types had no sales in {period}?
112. 🇹🇭 ส่วนลดเฉลี่ยของสินค้าแต่ละชนิดพลอยใน {period}  
     🇬🇧 What was the average discount for each stone type in {period}?
113. 🇹🇭 stone sales ของ {location} {period}  
     🇬🇧 stone sales at {location} for {period}
114. 🇹🇭 มุกขายได้เท่าไหร่ใน {period} เทียบกับปีที่แล้ว  
     🇬🇧 How much pearl jewelry sold in {period} compared with last year?
115. 🇹🇭 พลอยชนิดไหนขายดีช่วงเทศกาล (เช่น วาเลนไทน์, ปีใหม่) ใน {period}  
     🇬🇧 Which stones sold best during festive seasons (e.g. Valentine's Day, New Year) in {period}?
116. 🇹🇭 สรุปยอดขายตามชนิดพลอย {period} พร้อมข้อเสนอแนะ  
     🇬🇧 Summarize sales by stone type for {period} with recommendations.

### 8. Sales by Size (117–138)

117. 🇹🇭 ยอดขายแยกตามไซซ์ใน {period}  
     🇬🇧 Show sales by size in {period}.
118. 🇹🇭 ไซซ์ไหนขายดีที่สุด {top_n} อันดับใน {period}  
     🇬🇧 What are the top {top_n} best-selling sizes in {period}?
119. 🇹🇭 แหวนเบอร์ไหนขายดีที่สุดใน {period}  
     🇬🇧 Which ring size sold best in {period}?
120. 🇹🇭 ยอดขายไซซ์ {size} ใน {period} เป็นเท่าไหร่  
     🇬🇧 What were sales for size {size} in {period}?
121. 🇹🇭 การกระจายตัวของไซซ์แหวนที่ขายได้ใน {period} (distribution)  
     🇬🇧 Show the size distribution of rings sold in {period}.
122. 🇹🇭 ความยาวสร้อยแบบไหนขายดีที่สุดใน {period}  
     🇬🇧 Which necklace length sold best in {period}?
123. 🇹🇭 ไซซ์ไหนขายดีในสไตล์ {style} ใน {period}  
     🇬🇧 Which sizes sell best in the {style} style in {period}?
124. 🇹🇭 ไซซ์ยอดนิยมของ {location} ต่างจากสาขาอื่นไหม  
     🇬🇧 Do the popular sizes at {location} differ from other locations?
125. 🇹🇭 เปรียบเทียบยอดขายไซซ์ {size} ระหว่าง {period} กับ {compare_period}  
     🇬🇧 Compare size {size} sales between {period} and {compare_period}.
126. 🇹🇭 ไซซ์ไหนไม่มียอดขายเลยใน {period}  
     🇬🇧 Which sizes had no sales in {period}?
127. 🇹🇭 ไซซ์ไหนที่ขายดีแต่สต็อกเหลือน้อย  
     🇬🇧 Which sizes sell well but are running low on stock?
128. 🇹🇭 ไซซ์แหวนยอดนิยมของคอลเลกชัน {collection}  
     🇬🇧 What are the most popular ring sizes in the {collection} collection?
129. 🇹🇭 ไซซ์ที่ขายดีของแหวนแต่งงาน/แหวนหมั้นใน {period}  
     🇬🇧 Which sizes sell best for wedding/engagement rings in {period}?
130. 🇹🇭 แนวโน้มยอดขายไซซ์ {size} แบบ{group_by}  
     🇬🇧 Show the {group_by} sales trend for size {size}.
131. 🇹🇭 ไซซ์ยอดนิยมของสินค้า {metal} ใน {period}  
     🇬🇧 Which sizes are most popular for {metal} items in {period}?
132. 🇹🇭 SKU {sku} ขายไซซ์ไหนได้มากที่สุด  
     🇬🇧 Which size of SKU {sku} sells the most?
133. 🇹🇭 สัดส่วนยอดขายของไซซ์เล็ก กลาง ใหญ่ ใน {period}  
     🇬🇧 What share of sales came from small, medium and large sizes in {period}?
134. 🇹🇭 ไซซ์ไหนมีการขอแก้ไซซ์/เปลี่ยนไซซ์บ่อย (ถ้ามีข้อมูล)  
     🇬🇧 Which sizes are most often resized/exchanged (if data is available)?
135. 🇹🇭 ยอดขายกำไลแยกตามไซซ์ S/M/L ใน {period}  
     🇬🇧 Break down bangle sales by size S/M/L in {period}.
136. 🇹🇭 size sales {period} ขอเป็นกราฟแท่ง  
     🇬🇧 size sales {period} as a bar chart
137. 🇹🇭 ควรสั่งผลิตไซซ์ไหนเพิ่ม ดูจากยอดขาย {period}  
     🇬🇧 Based on {period} sales, which sizes should we produce more of?
138. 🇹🇭 สรุปยอดขายตามไซซ์ {period} แยกตามสไตล์สินค้า  
     🇬🇧 Summarize sales by size for {period}, broken down by product style.

### 9. Sales by Collection (139–163)

139. 🇹🇭 ยอดขายแยกตามคอลเลกชันใน {period}  
     🇬🇧 Show sales by collection in {period}.
140. 🇹🇭 คอลเลกชันไหนขายดีที่สุด {top_n} อันดับใน {period}  
     🇬🇧 What are the top {top_n} best-selling collections in {period}?
141. 🇹🇭 คอลเลกชัน {collection} ขายได้เท่าไหร่ใน {period}  
     🇬🇧 How much did the {collection} collection sell in {period}?
142. 🇹🇭 สัดส่วนยอดขายของแต่ละคอลเลกชันใน {period}  
     🇬🇧 What share of sales did each collection account for in {period}?
143. 🇹🇭 เปรียบเทียบยอดขายคอลเลกชัน {collection} ระหว่าง {period} กับ {compare_period}  
     🇬🇧 Compare {collection} sales between {period} and {compare_period}.
144. 🇹🇭 แนวโน้มยอดขายคอลเลกชัน {collection} แบบ{group_by}  
     🇬🇧 Show the {group_by} sales trend for the {collection} collection.
145. 🇹🇭 คอลเลกชันใหม่ล่าสุดทำยอดได้เท่าไหร่ตั้งแต่เปิดตัว  
     🇬🇧 How much has the newest collection sold since launch?
146. 🇹🇭 คอลเลกชันไหนมี %GP สูงที่สุดใน {period}  
     🇬🇧 Which collection had the highest GP% in {period}?
147. 🇹🇭 คอลเลกชันไหนยอดขายลดลงเทียบกับ {compare_period}  
     🇬🇧 Which collections declined versus {compare_period}?
148. 🇹🇭 คอลเลกชัน {collection} ขายดีที่สาขาไหน  
     🇬🇧 At which locations does the {collection} collection sell best?
149. 🇹🇭 top {top_n} SKU ในคอลเลกชัน {collection} ใน {period}  
     🇬🇧 Top {top_n} SKUs in the {collection} collection in {period}.
150. 🇹🇭 คอลเลกชัน {collection} ขายดีในสไตล์ไหนมากที่สุด  
     🇬🇧 Which style sells best within the {collection} collection?
151. 🇹🇭 คอลเลกชัน {collection} ใช้โลหะและพลอยอะไรที่ขายดีที่สุด  
     🇬🇧 Which metals and stones sell best within the {collection} collection?
152. 🇹🇭 ราคาเฉลี่ยต่อชิ้นของแต่ละคอลเลกชันใน {period}  
     🇬🇧 What was the average price per unit for each collection in {period}?
153. 🇹🇭 คอลเลกชันไหนถูกให้ส่วนลดมากที่สุดใน {period}  
     🇬🇧 Which collection was discounted the most in {period}?
154. 🇹🇭 ยอดขายคอลเลกชัน Bridal เทียบกับคอลเลกชันอื่นรวมกัน  
     🇬🇧 Compare Bridal collection sales with all other collections combined.
155. 🇹🇭 คอลเลกชัน Limited ขายหมดไปกี่เปอร์เซ็นต์ของจำนวนที่ผลิต  
     🇬🇧 What percentage of the produced quantity of the Limited collection has sold through?
156. 🇹🇭 พนักงานคนไหนขายคอลเลกชัน {collection} ได้มากที่สุด  
     🇬🇧 Which salesperson sold the most of the {collection} collection?
157. 🇹🇭 คอลเลกชันไหนขายได้น้อยกว่า {threshold} ใน {period}  
     🇬🇧 Which collections sold less than {threshold} in {period}?
158. 🇹🇭 ยอดขายคอลเลกชัน {collection} สัปดาห์แรกหลังเปิดตัว เทียบกับคอลเลกชันก่อนหน้า  
     🇬🇧 Compare first-week sales of {collection} after launch with the previous collection's first week.
159. 🇹🇭 collection performance {period} vs {compare_period}  
     🇬🇧 collection performance {period} vs {compare_period}
160. 🇹🇭 คอลเลกชันไหนมีสต็อกค้างนานที่สุด  
     🇬🇧 Which collection has the longest-aged stock?
161. 🇹🇭 ยอดขายคอลเลกชัน {collection} แยกตามไซซ์  
     🇬🇧 Break down {collection} sales by size.
162. 🇹🇭 คอลเลกชันไหนควรยกเลิกหรือทำโปรโมชัน ดูจากยอดขายและสต็อก  
     🇬🇧 Based on sales and stock, which collections should be discontinued or promoted?
163. 🇹🇭 สรุปผลงานทุกคอลเลกชัน {period} พร้อมจุดเด่นและจุดที่ต้องปรับ  
     🇬🇧 Summarize every collection's performance in {period}, with strengths and areas to improve.

### 10. Sales by Style (164–185)

164. 🇹🇭 ยอดขายแยกตามสไตล์/ประเภทสินค้าใน {period}  
     🇬🇧 Show sales by style / product category in {period}.
165. 🇹🇭 สไตล์ไหนขายดีที่สุดใน {period} (แหวน สร้อย ต่างหู กำไล จี้)  
     🇬🇧 Which style sold best in {period} (rings, necklaces, earrings, bangles, pendants)?
166. 🇹🇭 สไตล์ {style} ขายได้เท่าไหร่ใน {period}  
     🇬🇧 How much did {style} sell in {period}?
167. 🇹🇭 สัดส่วนยอดขายของแต่ละสไตล์ใน {period}  
     🇬🇧 What share of sales did each style account for in {period}?
168. 🇹🇭 เปรียบเทียบยอดขาย {style} ระหว่าง {period} กับ {compare_period}  
     🇬🇧 Compare {style} sales between {period} and {compare_period}.
169. 🇹🇭 แนวโน้มยอดขาย {style} แบบ{group_by}  
     🇬🇧 Show the {group_by} sales trend for {style}.
170. 🇹🇭 สไตล์ไหนมี %GP สูงที่สุดใน {period}  
     🇬🇧 Which style had the highest GP% in {period}?
171. 🇹🇭 สไตล์ไหนเติบโตเร็วที่สุดเทียบ {compare_period}  
     🇬🇧 Which style grew fastest versus {compare_period}?
172. 🇹🇭 สไตล์ {style} ขายดีที่สาขาไหน  
     🇬🇧 At which locations does {style} sell best?
173. 🇹🇭 ราคาเฉลี่ยต่อชิ้นของแต่ละสไตล์ใน {period}  
     🇬🇧 What was the average price per unit for each style in {period}?
174. 🇹🇭 top {top_n} SKU ในสไตล์ {style} ใน {period}  
     🇬🇧 Top {top_n} SKUs in the {style} style in {period}.
175. 🇹🇭 สไตล์ {style} ขายดีกับโลหะประเภทไหน  
     🇬🇧 Which metal does {style} sell best in?
176. 🇹🇭 สไตล์ {style} ขายดีกับพลอยชนิดไหน  
     🇬🇧 Which stone does {style} sell best with?
177. 🇹🇭 แหวนกับต่างหู อะไรขายดีกว่ากันใน {period}  
     🇬🇧 Which sold better in {period}: rings or earrings?
178. 🇹🇭 สไตล์ไหนมีส่วนลดเฉลี่ยสูงที่สุด  
     🇬🇧 Which style had the highest average discount?
179. 🇹🇭 สไตล์ไหนยอดขายลดลงต่อเนื่อง 3 เดือน  
     🇬🇧 Which styles have declined for 3 consecutive months?
180. 🇹🇭 style mix ของ {location} ใน {period}  
     🇬🇧 style mix at {location} for {period}
181. 🇹🇭 พนักงานคนไหนขาย {style} ได้มากที่สุด  
     🇬🇧 Which salesperson sold the most {style}?
182. 🇹🇭 สไตล์ {style} ในคอลเลกชัน {collection} ขายได้เท่าไหร่  
     🇬🇧 How much {style} from the {collection} collection sold?
183. 🇹🇭 ยอดขายจี้ (pendant) แยกตามโลหะใน {period}  
     🇬🇧 Break down pendant sales by metal in {period}.
184. 🇹🇭 style ไหนขายดีช่วงเทศกาล ใน {period}  
     🇬🇧 which styles sold best during festive seasons in {period}?
185. 🇹🇭 สรุปยอดขายตามสไตล์ {period} พร้อม insight  
     🇬🇧 Summarize sales by style for {period} with insights.

### 11. Sales by Salesperson (186–212)

186. 🇹🇭 ยอดขายของพนักงานแต่ละคนใน {period}  
     🇬🇧 Show sales for each salesperson in {period}.
187. 🇹🇭 พนักงานขายดีที่สุด {top_n} อันดับใน {period}  
     🇬🇧 Who are the top {top_n} salespeople in {period}?
188. 🇹🇭 ยอดขายของ {salesperson} ใน {period}  
     🇬🇧 What were {salesperson}'s sales in {period}?
189. 🇹🇭 {salesperson} ทำยอดได้กี่เปอร์เซ็นต์ของเป้าใน {period}  
     🇬🇧 What percentage of target did {salesperson} achieve in {period}?
190. 🇹🇭 พนักงานคนไหนยังไม่ถึงเป้าใน {period}  
     🇬🇧 Which salespeople have not yet hit target in {period}?
191. 🇹🇭 เปรียบเทียบยอดขาย {salesperson} ระหว่าง {period} กับ {compare_period}  
     🇬🇧 Compare {salesperson}'s sales between {period} and {compare_period}.
192. 🇹🇭 แนวโน้มยอดขายของ {salesperson} แบบ{group_by}  
     🇬🇧 Show {salesperson}'s {group_by} sales trend.
193. 🇹🇭 จำนวนบิลและราคาเฉลี่ยต่อบิลของพนักงานแต่ละคนใน {period}  
     🇬🇧 Show receipt count and average receipt value per salesperson in {period}.
194. 🇹🇭 พนักงานคนไหนมีราคาเฉลี่ยต่อบิลสูงที่สุด  
     🇬🇧 Which salesperson has the highest average receipt value?
195. 🇹🇭 พนักงานคนไหนให้ส่วนลดเฉลี่ยสูงที่สุดใน {period}  
     🇬🇧 Which salesperson gave the highest average discount in {period}?
196. 🇹🇭 พนักงานคนไหนทำ %GP ได้ดีที่สุดใน {period}  
     🇬🇧 Which salesperson achieved the best GP% in {period}?
197. 🇹🇭 จัดอันดับพนักงานใน {location} ตาม {metric}  
     🇬🇧 Rank salespeople at {location} by {metric}.
198. 🇹🇭 พนักงานคนไหนเติบโตมากที่สุดเทียบ {compare_period}  
     🇬🇧 Which salesperson grew the most versus {compare_period}?
199. 🇹🇭 {salesperson} ขายสินค้าสไตล์ไหนได้ดีที่สุด  
     🇬🇧 Which style does {salesperson} sell best?
200. 🇹🇭 {salesperson} ขายคอลเลกชันไหนได้มากที่สุด  
     🇬🇧 Which collection does {salesperson} sell the most of?
201. 🇹🇭 top {top_n} SKU ที่ {salesperson} ขายได้ใน {period}  
     🇬🇧 Top {top_n} SKUs sold by {salesperson} in {period}.
202. 🇹🇭 พนักงานคนไหนขายสินค้าราคาเกิน {threshold} ได้มากที่สุด  
     🇬🇧 Which salesperson sold the most items priced above {threshold}?
203. 🇹🇭 พนักงานคนไหนไม่มียอดขายเลยใน {period}  
     🇬🇧 Which salespeople had no sales at all in {period}?
204. 🇹🇭 ยอดขายพนักงานแยกตามสาขาและเรียงลำดับในแต่ละสาขา  
     🇬🇧 Show salesperson sales by location, ranked within each location.
205. 🇹🇭 คำนวณค่าคอมมิชชันโดยประมาณของพนักงานแต่ละคนใน {period} (อัตรา {threshold})  
     🇬🇧 Estimate commission for each salesperson in {period} (rate {threshold}).
206. 🇹🇭 {salesperson} ขายสินค้าที่ค้างสต็อกนาน (>{threshold} วัน) ได้กี่ชิ้น  
     🇬🇧 How many aged-stock items (>{threshold} days) did {salesperson} sell?
207. 🇹🇭 พนักงานคนไหนขายสินค้าในคอลเลกชันใหม่ได้มากที่สุด  
     🇬🇧 Which salesperson sold the most items from the new collection?
208. 🇹🇭 salesperson ranking {period} ขอเป็นตาราง  
     🇬🇧 salesperson ranking {period} as a table
209. 🇹🇭 วันไหนที่ {salesperson} ขายได้มากที่สุดใน {period}  
     🇬🇧 Which day in {period} did {salesperson} sell the most?
210. 🇹🇭 ยอดขายเฉลี่ยต่อพนักงานของแต่ละสาขาใน {period}  
     🇬🇧 What was the average sales per salesperson at each location in {period}?
211. 🇹🇭 พนักงานใหม่ (เริ่มงานใน {period}) ทำยอดได้เท่าไหร่บ้าง  
     🇬🇧 How are new salespeople (started in {period}) performing?
212. 🇹🇭 สรุปผลงานพนักงานขายทั้งหมด {period} พร้อมคนที่ควรชมเชยและคนที่ต้องช่วยเหลือ  
     🇬🇧 Summarize all salespeople's performance in {period}, highlighting who deserves recognition and who needs support.

### 12. Sales by Item (213–237)

213. 🇹🇭 ยอดขายแยกตามรายการสินค้าใน {period}  
     🇬🇧 Show sales by item in {period}.
214. 🇹🇭 สินค้าที่ขายดีที่สุด {top_n} รายการใน {period}  
     🇬🇧 What are the top {top_n} best-selling items in {period}?
215. 🇹🇭 ยอดขายของ {item} ใน {period}  
     🇬🇧 What were sales of {item} in {period}?
216. 🇹🇭 {item} ขายได้กี่ชิ้นและที่สาขาไหนบ้าง  
     🇬🇧 How many units of {item} sold, and at which locations?
217. 🇹🇭 ค้นหาสินค้าที่ชื่อมีคำว่า "{item}" และยอดขายใน {period}  
     🇬🇧 Search for items whose name contains "{item}" and show their sales in {period}.
218. 🇹🇭 เปรียบเทียบยอดขาย {item} ระหว่าง {period} กับ {compare_period}  
     🇬🇧 Compare {item} sales between {period} and {compare_period}.
219. 🇹🇭 แนวโน้มยอดขาย {item} แบบ{group_by}  
     🇬🇧 Show the {group_by} sales trend for {item}.
220. 🇹🇭 สินค้ารายการไหนไม่มียอดขายเลยใน {period}  
     🇬🇧 Which items had no sales at all in {period}?
221. 🇹🇭 สินค้าที่มีกำไรสูงสุด {top_n} รายการใน {period}  
     🇬🇧 What are the top {top_n} most profitable items in {period}?
222. 🇹🇭 สินค้าที่ขายได้มูลค่าสูงสุดต่อชิ้นใน {period}  
     🇬🇧 Which items sold at the highest value per unit in {period}?
223. 🇹🇭 รายการสินค้าที่ขายได้ในบิลเดียวกับ {item} บ่อยที่สุด (ซื้อคู่กัน)  
     🇬🇧 Which items are most often bought on the same receipt as {item} (frequently bought together)?
224. 🇹🇭 สินค้ารายการไหนถูกคืน/เปลี่ยนบ่อย (ถ้ามีข้อมูล)  
     🇬🇧 Which items are returned/exchanged most often (if data is available)?
225. 🇹🇭 ราคาขายจริงของ {item} แต่ละบิลใน {period}  
     🇬🇧 Show the actual selling price of {item} on each receipt in {period}.
226. 🇹🇭 รายละเอียดการขาย {item}: วันที่, สาขา, พนักงาน, ราคา, ส่วนลด  
     🇬🇧 Show {item} sales details: date, location, salesperson, price, discount.
227. 🇹🇭 top {top_n} สินค้าของ {location} ใน {period}  
     🇬🇧 Top {top_n} items at {location} in {period}.
228. 🇹🇭 สินค้าขายดีในกลุ่มราคา {threshold} ใน {period}  
     🇬🇧 Best-selling items in the {threshold} price range in {period}.
229. 🇹🇭 สินค้ารายการไหนยอดขายตกมากที่สุดเทียบ {compare_period}  
     🇬🇧 Which items declined the most versus {compare_period}?
230. 🇹🇭 สินค้ารายการไหนเป็น best seller ต่อเนื่องทุกเดือนใน {period}  
     🇬🇧 Which items were best sellers every month throughout {period}?
231. 🇹🇭 ยอดขาย {item} แยกตามไซซ์และโลหะ  
     🇬🇧 Break down {item} sales by size and metal.
232. 🇹🇭 item sales {period} ทั้งหมด export เป็นตาราง  
     🇬🇧 export all item sales for {period} as a table
233. 🇹🇭 สินค้าที่ขายได้เพียง 1 ชิ้นใน {period}  
     🇬🇧 Which items sold only one unit in {period}?
234. 🇹🇭 สินค้าใหม่ที่เข้ามาใน {period} ขายได้รายการไหนบ้าง  
     🇬🇧 Which new items received in {period} have sold?
235. 🇹🇭 ขอดูประวัติการขายทั้งหมดของ {item}  
     🇬🇧 Show the full sales history of {item}.
236. 🇹🇭 สินค้ารายการไหนควร reorder ด่วน (ขายดี + สต็อกต่ำ)  
     🇬🇧 Which items need urgent reorder (strong sales + low stock)?
237. 🇹🇭 สรุปสินค้าดาวรุ่งและสินค้าที่ควรระบาย ใน {period}  
     🇬🇧 Summarize rising-star items and items to clear out in {period}.

### 13. Sales by Stock Aging (238–265)

238. 🇹🇭 สรุปมูลค่าสต็อกแยกตามช่วงอายุ {aging_bucket}  
     🇬🇧 Summarize stock value by age bucket {aging_bucket}.
239. 🇹🇭 สินค้าที่ค้างสต็อกเกิน {threshold} วันมีกี่ชิ้น มูลค่าเท่าไหร่  
     🇬🇧 How many items have been in stock longer than {threshold} days, and what are they worth?
240. 🇹🇭 สินค้าที่ขายได้ใน {period} มีอายุสต็อกเฉลี่ยกี่วันก่อนขายออก  
     🇬🇧 For items sold in {period}, how many days on average were they in stock before selling?
241. 🇹🇭 ยอดขายแยกตามช่วงอายุสต็อกของสินค้าที่ขายได้ใน {period}  
     🇬🇧 Break down sales by stock age bucket for items sold in {period}.
242. 🇹🇭 สินค้าในช่วงอายุ {aging_bucket} ขายออกไปได้เท่าไหร่ใน {period}  
     🇬🇧 How much stock in the {aging_bucket} bucket sold in {period}?
243. 🇹🇭 top {top_n} สินค้าที่ค้างสต็อกนานที่สุด  
     🇬🇧 Top {top_n} items that have been in stock the longest.
244. 🇹🇭 สินค้าค้างสต็อกเกิน 1 ปีอยู่สาขาไหนบ้าง  
     🇬🇧 At which locations is stock older than 1 year held?
245. 🇹🇭 มูลค่าสต็อกค้างนานแยกตามสาขาใน {location}  
     🇬🇧 Show aged-stock value by location for {location}.
246. 🇹🇭 สต็อกค้างนานแยกตามโลหะ {metal}  
     🇬🇧 Break down aged stock by metal {metal}.
247. 🇹🇭 สต็อกค้างนานแยกตามชนิดพลอย {stone}  
     🇬🇧 Break down aged stock by stone type {stone}.
248. 🇹🇭 สต็อกค้างนานแยกตามคอลเลกชัน  
     🇬🇧 Break down aged stock by collection.
249. 🇹🇭 สต็อกค้างนานแยกตามสไตล์ {style}  
     🇬🇧 Break down aged stock by style {style}.
250. 🇹🇭 สต็อกค้างนานแยกตามไซซ์ ไซซ์ไหนค้างเยอะที่สุด  
     🇬🇧 Break down aged stock by size — which sizes are most overstocked?
251. 🇹🇭 อัตราการขายออก (sell-through) ของแต่ละช่วงอายุสต็อกใน {period}  
     🇬🇧 What is the sell-through rate for each stock age bucket in {period}?
252. 🇹🇭 สินค้าอายุเกิน {threshold} วันที่ขายได้ใน {period} ได้ส่วนลดเฉลี่ยเท่าไหร่  
     🇬🇧 What was the average discount on items older than {threshold} days that sold in {period}?
253. 🇹🇭 สินค้าเก่าที่ยังขายได้ดี (อายุ > 180 วันแต่ยังมียอดขาย)  
     🇬🇧 Which old items still sell well (older than 180 days but still selling)?
254. 🇹🇭 วันเฉลี่ยในการขายออก (days to sell) แยกตามสไตล์  
     🇬🇧 Show average days to sell by style.
255. 🇹🇭 วันเฉลี่ยในการขายออกแยกตามคอลเลกชัน  
     🇬🇧 Show average days to sell by collection.
256. 🇹🇭 SKU {sku} อยู่ในสต็อกมาแล้วกี่วัน และอยู่ที่สาขาไหน  
     🇬🇧 How many days has SKU {sku} been in stock, and at which location?
257. 🇹🇭 เปรียบเทียบสัดส่วนสต็อกค้างนานระหว่าง {period} กับ {compare_period}  
     🇬🇧 Compare the share of aged stock between {period} and {compare_period}.
258. 🇹🇭 สินค้าที่กำลังจะเข้าช่วงอายุเกิน 180 วันในเดือนหน้า  
     🇬🇧 Which items will move into the >180-day bucket next month?
259. 🇹🇭 สินค้าค้างสต็อกนานที่ควรโอนย้ายไปสาขาที่ขายดีกว่า  
     🇬🇧 Which aged items should be transferred to better-selling locations?
260. 🇹🇭 สินค้าค้างสต็อกนานที่ควรทำโปรโมชันหรือหลอมใหม่ (ดูจากมูลค่าโลหะ)  
     🇬🇧 Which aged items should be promoted or melted down (based on metal value)?
261. 🇹🇭 พนักงานคนไหนช่วยระบายสต็อกเก่าได้มากที่สุดใน {period}  
     🇬🇧 Which salesperson cleared the most old stock in {period}?
262. 🇹🇭 stock aging report {location} ขอเป็นตาราง bucket × มูลค่า × จำนวนชิ้น  
     🇬🇧 stock aging report for {location} as a table: bucket × value × units
263. 🇹🇭 แนวโน้มมูลค่าสต็อกค้างนานแบบ{group_by}  
     🇬🇧 Show the {group_by} trend of aged-stock value.
264. 🇹🇭 สต็อกค้างนานคิดเป็นกี่เปอร์เซ็นต์ของมูลค่าสต็อกทั้งหมด  
     🇬🇧 What percentage of total stock value is aged stock?
265. 🇹🇭 สรุปสถานการณ์สต็อกค้างนาน พร้อมแผนระบาย 3 ข้อ  
     🇬🇧 Summarize the aged-stock situation with a 3-point clearance plan.

### 14. Cross-Dimension & Executive Insights (266–300)

266. 🇹🇭 ขอ executive summary ยอดขาย {period}: รวม, เทียบ {compare_period}, top สาขา, top สไตล์, top พนักงาน  
     🇬🇧 Give me an executive summary of sales for {period}: total, change vs {compare_period}, top location, top style, top salesperson.
267. 🇹🇭 ยอดขาย {style} ที่เป็น {metal} ประดับ {stone} ของ {location} ใน {period}  
     🇬🇧 Sales of {style} in {metal} set with {stone} at {location} in {period}.
268. 🇹🇭 ในสาขา {location} สินค้าโลหะและพลอยแบบไหนขายดีที่สุด  
     🇬🇧 At {location}, which metal and stone combinations sell best?
269. 🇹🇭 matrix ยอดขาย สาขา × สไตล์ ใน {period}  
     🇬🇧 Sales matrix of location × style for {period}.
270. 🇹🇭 matrix ยอดขาย สาขา × คอลเลกชัน ใน {period}  
     🇬🇧 Sales matrix of location × collection for {period}.
271. 🇹🇭 matrix ยอดขาย พนักงาน × สไตล์ ใน {period}  
     🇬🇧 Sales matrix of salesperson × style for {period}.
272. 🇹🇭 ไซซ์ยอดนิยมของแต่ละสาขา (สาขา × ไซซ์)  
     🇬🇧 Most popular sizes at each location (location × size).
273. 🇹🇭 คอลเลกชัน {collection} ในแต่ละสาขา ขายดีแค่ไหน และค้างสต็อกเท่าไหร่  
     🇬🇧 How well does the {collection} collection sell at each location, and how much stock is left there?
274. 🇹🇭 สินค้าที่ขายดีในสาขาหนึ่ง แต่ค้างสต็อกในอีกสาขาหนึ่ง  
     🇬🇧 Which items sell well at one location but sit in stock at another?
275. 🇹🇭 สไตล์ไหน + โลหะไหน ที่ควรเพิ่มการผลิตในไตรมาสหน้า  
     🇬🇧 Which style + metal combinations should we produce more of next quarter?
276. 🇹🇭 หาความผิดปกติของยอดขายใน {period} (สาขา/SKU/พนักงานที่ยอดเปลี่ยนแปลงผิดปกติ)  
     🇬🇧 Find sales anomalies in {period} (locations / SKUs / salespeople with unusual changes).
277. 🇹🇭 ยอดขาย {period} ลดลงเพราะอะไร วิเคราะห์ตามสาขา สไตล์ โลหะ และพนักงาน  
     🇬🇧 Why did sales drop in {period}? Analyze by location, style, metal and salesperson.
278. 🇹🇭 ยอดขาย {period} เพิ่มขึ้นจากปัจจัยไหนมากที่สุด  
     🇬🇧 Which factor drove the most sales growth in {period}?
279. 🇹🇭 ปัจจัยไหนส่งผลต่อ %GP มากที่สุดใน {period}: ส่วนลด, สินค้า mix หรือ สาขา  
     🇬🇧 Which factor affected GP% the most in {period}: discounts, product mix or location?
280. 🇹🇭 เทียบ performance ของ {location} กับ {location} ในทุกมิติ  
     🇬🇧 Compare the performance of {location} against {location} across all dimensions.
281. 🇹🇭 ลูกค้าซื้อแหวนไซซ์อะไร โลหะอะไร พลอยอะไร มากที่สุดใน {period}  
     🇬🇧 Which ring size, metal and stone did customers buy most in {period}?
282. 🇹🇭 ยอดขายสินค้าราคาสูง (เกิน {threshold}) แยกตามสาขาและพนักงาน  
     🇬🇧 Break down high-value sales (above {threshold}) by location and salesperson.
283. 🇹🇭 สินค้าที่ขายดีแต่ %GP ต่ำ ควรปรับราคาหรือไม่  
     🇬🇧 Which items sell well but have low GP% — should we adjust prices?
284. 🇹🇭 สินค้าที่ %GP สูงแต่ขายช้า ควรผลักดันอย่างไร  
     🇬🇧 Which items have high GP% but sell slowly — how should we push them?
285. 🇹🇭 top {top_n} รายการ (SKU) ที่ควร reorder พร้อมเหตุผลจากยอดขายและอายุสต็อก  
     🇬🇧 Top {top_n} SKUs to reorder, with reasons based on sales and stock age.
286. 🇹🇭 พยากรณ์ยอดขายเดือนหน้าจากแนวโน้ม {period}  
     🇬🇧 Forecast next month's sales from the {period} trend.
287. 🇹🇭 ยอดขายเดือนนี้เทียบกับเป้า แยกตามสาขาและพนักงาน  
     🇬🇧 Compare this month's sales with target by location and salesperson.
288. 🇹🇭 เทียบยอดขายช่วงเทศกาลปีนี้กับปีที่แล้ว แยกตามสไตล์และคอลเลกชัน  
     🇬🇧 Compare festive-season sales this year with last year, by style and collection.
289. 🇹🇭 สาขาไหนมีสต็อกค้างนานสูงแต่ยอดขายต่ำ  
     🇬🇧 Which locations have high aged stock but low sales?
290. 🇹🇭 พนักงานคนไหนขายได้หลากหลายสไตล์และคอลเลกชันที่สุด  
     🇬🇧 Which salesperson sells the widest variety of styles and collections?
291. 🇹🇭 ขอรายงานประจำสัปดาห์: ยอดขาย, top 5 SKU, top 3 พนักงาน, สต็อกค้างนาน  
     🇬🇧 Weekly report: sales, top 5 SKUs, top 3 salespeople, aged stock.
292. 🇹🇭 ขอรายงานประจำเดือน: ยอดขายทุกมิติ พร้อม % เปลี่ยนแปลงและ insight  
     🇬🇧 Monthly report: sales across every dimension with % change and insights.
293. 🇹🇭 ภาพรวม product mix (สไตล์ × โลหะ × พลอย) ของ {period}  
     🇬🇧 Product mix overview (style × metal × stone) for {period}.
294. 🇹🇭 วิเคราะห์ว่าคอลเลกชันใหม่ดึงยอดขายจากคอลเลกชันเดิมหรือไม่ (cannibalization)  
     🇬🇧 Analyze whether the new collection is cannibalizing sales from existing collections.
295. 🇹🇭 ส่วนลดที่ให้ไปใน {period} รวมเท่าไหร่ แยกตามสาขา พนักงาน และคอลเลกชัน  
     🇬🇧 How much discount was given in {period}, broken down by location, salesperson and collection?
296. 🇹🇭 ถ้าต้องการเพิ่มยอดขาย 10% ในเดือนหน้า ควรโฟกัสที่สาขา สไตล์ หรือคอลเลกชันไหน  
     🇬🇧 If we want 10% more sales next month, which location, style or collection should we focus on?
297. 🇹🇭 หาสินค้า slow-moving ทั้งหมด (ยอดขายต่ำ + อายุสต็อกสูง) แยกตามสาขา  
     🇬🇧 Find all slow-moving items (low sales + high stock age) by location.
298. 🇹🇭 เปรียบเทียบยอดขาย YTD กับปีที่แล้วในทุกเมนู (สาขา, โลหะ, พลอย, สไตล์, คอลเลกชัน)  
     🇬🇧 Compare YTD sales with last year across every menu (location, metal, stone, style, collection).
299. 🇹🇭 ตอบสั้น ๆ: เดือนนี้ขายได้เท่าไหร่ ดีขึ้นหรือแย่ลง เพราะอะไร  
     🇬🇧 Quick answer: how much did we sell this month, is it better or worse, and why?
300. 🇹🇭 ขอ 5 insight สำคัญที่ผู้บริหารควรรู้จากยอดขายและสต็อก {period} พร้อมข้อเสนอแนะ  
     🇬🇧 Give me 5 key insights executives should know from sales and stock in {period}, with recommendations.
