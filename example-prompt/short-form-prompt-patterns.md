# Short-form prompt patterns (300 test cases)

Prompts below are 2–5 whitespace-separated words. Entity names are examples; use supplier, product, or customer names present in the current tenant. These are read-only requests. Approvals and other writes are never shortcut actions.

| # | Prompt | Expected route / behavior |
|---:|---|---|
| 001 | `po list` | PO inquiry · read-only — recent purchase orders |
| 002 | `po status` | PO inquiry · read-only — purchase order status |
| 003 | `po details` | PO inquiry · read-only — purchase order details |
| 004 | `po totals` | PO inquiry · read-only — purchase order totals |
| 005 | `po lines` | PO inquiry · read-only — purchase order line items |
| 006 | `po summary` | PO inquiry · read-only — purchase order summary |
| 007 | `po numbers` | PO inquiry · read-only — purchase order numbers |
| 008 | `show po` | PO inquiry · read-only — recent purchase orders |
| 009 | `list po` | PO inquiry · read-only — recent purchase orders |
| 010 | `show recent po` | PO inquiry · read-only — purchase orders |
| 011 | `recent po` | PO inquiry · read-only — recent purchase orders |
| 012 | `latest po` | PO inquiry · read-only — latest purchase orders |
| 013 | `pending po` | PO inquiry · read-only — pending approval purchase orders |
| 014 | `po pending` | PO inquiry · read-only — pending approval purchase orders |
| 015 | `awaiting po` | PO inquiry · read-only — pending approval purchase orders |
| 016 | `unapproved po` | PO inquiry · read-only — pending approval purchase orders |
| 017 | `approved po` | PO inquiry · read-only — approved purchase orders |
| 018 | `po approved` | PO inquiry · read-only — approved purchase orders |
| 019 | `completed po` | PO inquiry · read-only — completed purchase orders |
| 020 | `po out stand` | PO Outstanding · approved POs with quantity remaining to receive |
| 021 | `Ham po` | PO inquiry · read-only — all POs for supplier |
| 022 | `Ham pending po` | PO inquiry · read-only — pending POs for supplier |
| 023 | `pending Ham po` | PO inquiry · read-only — pending POs for supplier |
| 024 | `Ham approved po` | PO inquiry · read-only — approved POs for supplier |
| 025 | `approved Ham po` | PO inquiry · read-only — approved POs for supplier |
| 026 | `Ham completed po` | PO inquiry · read-only — completed POs for supplier |
| 027 | `Born po` | PO inquiry · read-only — all POs for supplier |
| 028 | `Born pending po` | PO inquiry · read-only — pending POs for supplier |
| 029 | `pending Born po` | PO inquiry · read-only — pending POs for supplier |
| 030 | `Born approved po` | PO inquiry · read-only — approved POs for supplier |
| 031 | `approved Born po` | PO inquiry · read-only — approved POs for supplier |
| 032 | `Born completed po` | PO inquiry · read-only — completed POs for supplier |
| 033 | `Aurora Gemstone po` | PO inquiry · read-only — all POs for supplier |
| 034 | `Aurora Gemstone pending po` | PO inquiry · read-only — pending POs for supplier |
| 035 | `pending Aurora Gemstone po` | PO inquiry · read-only — pending POs for supplier |
| 036 | `Aurora Gemstone approved po` | PO inquiry · read-only — approved POs for supplier |
| 037 | `approved Aurora Gemstone po` | PO inquiry · read-only — approved POs for supplier |
| 038 | `Aurora Gemstone completed po` | PO inquiry · read-only — completed POs for supplier |
| 039 | `Heritage Gold Components po` | PO inquiry · read-only — all POs for supplier |
| 040 | `Heritage Gold Components pending po` | PO inquiry · read-only — pending POs for supplier |
| 041 | `pending Heritage Gold Components po` | PO inquiry · read-only — pending POs for supplier |
| 042 | `Heritage Gold Components approved po` | PO inquiry · read-only — approved POs for supplier |
| 043 | `approved Heritage Gold Components po` | PO inquiry · read-only — approved POs for supplier |
| 044 | `Heritage Gold Components completed po` | PO inquiry · read-only — completed POs for supplier |
| 045 | `Lanna Craft po` | PO inquiry · read-only — all POs for supplier |
| 046 | `Lanna Craft pending po` | PO inquiry · read-only — pending POs for supplier |
| 047 | `pending Lanna Craft po` | PO inquiry · read-only — pending POs for supplier |
| 048 | `Lanna Craft approved po` | PO inquiry · read-only — approved POs for supplier |
| 049 | `approved Lanna Craft po` | PO inquiry · read-only — approved POs for supplier |
| 050 | `Lanna Craft completed po` | PO inquiry · read-only — completed POs for supplier |
| 051 | `Siam Precious po` | PO inquiry · read-only — all POs for supplier |
| 052 | `Siam Precious pending po` | PO inquiry · read-only — pending POs for supplier |
| 053 | `pending Siam Precious po` | PO inquiry · read-only — pending POs for supplier |
| 054 | `Siam Precious approved po` | PO inquiry · read-only — approved POs for supplier |
| 055 | `approved Siam Precious po` | PO inquiry · read-only — approved POs for supplier |
| 056 | `Siam Precious completed po` | PO inquiry · read-only — completed POs for supplier |
| 057 | `Andaman Pearl po` | PO inquiry · read-only — all POs for supplier |
| 058 | `Andaman Pearl pending po` | PO inquiry · read-only — pending POs for supplier |
| 059 | `pending Andaman Pearl po` | PO inquiry · read-only — pending POs for supplier |
| 060 | `Andaman Pearl approved po` | PO inquiry · read-only — approved POs for supplier |
| 061 | `approved Andaman Pearl po` | PO inquiry · read-only — approved POs for supplier |
| 062 | `Andaman Pearl completed po` | PO inquiry · read-only — completed POs for supplier |
| 063 | `Bangkok Gem po` | PO inquiry · read-only — all POs for supplier |
| 064 | `Bangkok Gem pending po` | PO inquiry · read-only — pending POs for supplier |
| 065 | `pending Bangkok Gem po` | PO inquiry · read-only — pending POs for supplier |
| 066 | `Bangkok Gem approved po` | PO inquiry · read-only — approved POs for supplier |
| 067 | `approved Bangkok Gem po` | PO inquiry · read-only — approved POs for supplier |
| 068 | `Bangkok Gem completed po` | PO inquiry · read-only — completed POs for supplier |
| 069 | `Modern Heirloom po` | PO inquiry · read-only — all POs for supplier |
| 070 | `Modern Heirloom pending po` | PO inquiry · read-only — pending POs for supplier |
| 071 | `pending Modern Heirloom po` | PO inquiry · read-only — pending POs for supplier |
| 072 | `Modern Heirloom approved po` | PO inquiry · read-only — approved POs for supplier |
| 073 | `approved Modern Heirloom po` | PO inquiry · read-only — approved POs for supplier |
| 074 | `Modern Heirloom completed po` | PO inquiry · read-only — completed POs for supplier |
| 075 | `KT po` | PO inquiry · read-only — all POs for supplier |
| 076 | `KT pending po` | PO inquiry · read-only — pending POs for supplier |
| 077 | `pending KT po` | PO inquiry · read-only — pending POs for supplier |
| 078 | `KT approved po` | PO inquiry · read-only — approved POs for supplier |
| 079 | `approved KT po` | PO inquiry · read-only — approved POs for supplier |
| 080 | `KT completed po` | PO inquiry · read-only — completed POs for supplier |
| 081 | `Bouquet White Gold price` | Product price · verified catalog search — verified catalog price for Bouquet White Gold |
| 082 | `price of Bouquet White Gold` | Product price · verified catalog search — verified catalog price for Bouquet White Gold |
| 083 | `price for Bouquet White Gold` | Product price · verified catalog search — verified catalog price for Bouquet White Gold |
| 084 | `item Bouquet White Gold price` | Product price · verified catalog search — verified catalog price for Bouquet White Gold |
| 085 | `Aurora Halo Ring price` | Product price · verified catalog search — verified catalog price for Aurora Halo Ring |
| 086 | `price of Aurora Halo Ring` | Product price · verified catalog search — verified catalog price for Aurora Halo Ring |
| 087 | `price for Aurora Halo Ring` | Product price · verified catalog search — verified catalog price for Aurora Halo Ring |
| 088 | `item Aurora Halo Ring price` | Product price · verified catalog search — verified catalog price for Aurora Halo Ring |
| 089 | `Heritage Pearl Necklace price` | Product price · verified catalog search — verified catalog price for Heritage Pearl Necklace |
| 090 | `price of Heritage Pearl Necklace` | Product price · verified catalog search — verified catalog price for Heritage Pearl Necklace |
| 091 | `price for Heritage Pearl Necklace` | Product price · verified catalog search — verified catalog price for Heritage Pearl Necklace |
| 092 | `item Heritage Pearl Necklace price` | Product price · verified catalog search — verified catalog price for Heritage Pearl Necklace |
| 093 | `Ocean Light Chain price` | Product price · verified catalog search — verified catalog price for Ocean Light Chain |
| 094 | `price of Ocean Light Chain` | Product price · verified catalog search — verified catalog price for Ocean Light Chain |
| 095 | `price for Ocean Light Chain` | Product price · verified catalog search — verified catalog price for Ocean Light Chain |
| 096 | `item Ocean Light Chain price` | Product price · verified catalog search — verified catalog price for Ocean Light Chain |
| 097 | `Verdant Ruby Bracelet price` | Product price · verified catalog search — verified catalog price for Verdant Ruby Bracelet |
| 098 | `price of Verdant Ruby Bracelet` | Product price · verified catalog search — verified catalog price for Verdant Ruby Bracelet |
| 099 | `price for Verdant Ruby Bracelet` | Product price · verified catalog search — verified catalog price for Verdant Ruby Bracelet |
| 100 | `item Verdant Ruby Bracelet price` | Product price · verified catalog search — verified catalog price for Verdant Ruby Bracelet |
| 101 | `Starlit Topaz Bangle price` | Product price · verified catalog search — verified catalog price for Starlit Topaz Bangle |
| 102 | `price of Starlit Topaz Bangle` | Product price · verified catalog search — verified catalog price for Starlit Topaz Bangle |
| 103 | `price for Starlit Topaz Bangle` | Product price · verified catalog search — verified catalog price for Starlit Topaz Bangle |
| 104 | `item Starlit Topaz Bangle price` | Product price · verified catalog search — verified catalog price for Starlit Topaz Bangle |
| 105 | `Diamond Drop Earrings price` | Product price · verified catalog search — verified catalog price for Diamond Drop Earrings |
| 106 | `price of Diamond Drop Earrings` | Product price · verified catalog search — verified catalog price for Diamond Drop Earrings |
| 107 | `price for Diamond Drop Earrings` | Product price · verified catalog search — verified catalog price for Diamond Drop Earrings |
| 108 | `item Diamond Drop Earrings price` | Product price · verified catalog search — verified catalog price for Diamond Drop Earrings |
| 109 | `Emerald Pendant price` | Product price · verified catalog search — verified catalog price for Emerald Pendant |
| 110 | `price of Emerald Pendant` | Product price · verified catalog search — verified catalog price for Emerald Pendant |
| 111 | `price for Emerald Pendant` | Product price · verified catalog search — verified catalog price for Emerald Pendant |
| 112 | `item Emerald Pendant price` | Product price · verified catalog search — verified catalog price for Emerald Pendant |
| 113 | `Classic Gold Ring price` | Product price · verified catalog search — verified catalog price for Classic Gold Ring |
| 114 | `price of Classic Gold Ring` | Product price · verified catalog search — verified catalog price for Classic Gold Ring |
| 115 | `price for Classic Gold Ring` | Product price · verified catalog search — verified catalog price for Classic Gold Ring |
| 116 | `item Classic Gold Ring price` | Product price · verified catalog search — verified catalog price for Classic Gold Ring |
| 117 | `Pearl Stud Earrings price` | Product price · verified catalog search — verified catalog price for Pearl Stud Earrings |
| 118 | `price of Pearl Stud Earrings` | Product price · verified catalog search — verified catalog price for Pearl Stud Earrings |
| 119 | `price for Pearl Stud Earrings` | Product price · verified catalog search — verified catalog price for Pearl Stud Earrings |
| 120 | `item Pearl Stud Earrings price` | Product price · verified catalog search — verified catalog price for Pearl Stud Earrings |
| 121 | `Cleo Charm Ring price` | Product price · verified catalog search — verified catalog price for Cleo Charm Ring |
| 122 | `price of Cleo Charm Ring` | Product price · verified catalog search — verified catalog price for Cleo Charm Ring |
| 123 | `price for Cleo Charm Ring` | Product price · verified catalog search — verified catalog price for Cleo Charm Ring |
| 124 | `item Cleo Charm Ring price` | Product price · verified catalog search — verified catalog price for Cleo Charm Ring |
| 125 | `White Gold Bracelet price` | Product price · verified catalog search — verified catalog price for White Gold Bracelet |
| 126 | `price of White Gold Bracelet` | Product price · verified catalog search — verified catalog price for White Gold Bracelet |
| 127 | `price for White Gold Bracelet` | Product price · verified catalog search — verified catalog price for White Gold Bracelet |
| 128 | `item White Gold Bracelet price` | Product price · verified catalog search — verified catalog price for White Gold Bracelet |
| 129 | `Sapphire Necklace price` | Product price · verified catalog search — verified catalog price for Sapphire Necklace |
| 130 | `price of Sapphire Necklace` | Product price · verified catalog search — verified catalog price for Sapphire Necklace |
| 131 | `price for Sapphire Necklace` | Product price · verified catalog search — verified catalog price for Sapphire Necklace |
| 132 | `item Sapphire Necklace price` | Product price · verified catalog search — verified catalog price for Sapphire Necklace |
| 133 | `Rose Gold Pendant price` | Product price · verified catalog search — verified catalog price for Rose Gold Pendant |
| 134 | `price of Rose Gold Pendant` | Product price · verified catalog search — verified catalog price for Rose Gold Pendant |
| 135 | `price for Rose Gold Pendant` | Product price · verified catalog search — verified catalog price for Rose Gold Pendant |
| 136 | `item Rose Gold Pendant price` | Product price · verified catalog search — verified catalog price for Rose Gold Pendant |
| 137 | `Minimalist Diamond Ring price` | Product price · verified catalog search — verified catalog price for Minimalist Diamond Ring |
| 138 | `price of Minimalist Diamond Ring` | Product price · verified catalog search — verified catalog price for Minimalist Diamond Ring |
| 139 | `price for Minimalist Diamond Ring` | Product price · verified catalog search — verified catalog price for Minimalist Diamond Ring |
| 140 | `item Minimalist Diamond Ring price` | Product price · verified catalog search — verified catalog price for Minimalist Diamond Ring |
| 141 | `Jane Doe birthday` | Customer birthday · tenant-scoped read-only — birthday record for Jane Doe |
| 142 | `birthday Jane Doe` | Customer birthday · tenant-scoped read-only — birthday record for Jane Doe |
| 143 | `Alex Morgan birthday` | Customer birthday · tenant-scoped read-only — birthday record for Alex Morgan |
| 144 | `birthday Alex Morgan` | Customer birthday · tenant-scoped read-only — birthday record for Alex Morgan |
| 145 | `Born birthday` | Customer birthday · tenant-scoped read-only — birthday record for Born |
| 146 | `birthday Born` | Customer birthday · tenant-scoped read-only — birthday record for Born |
| 147 | `Mei Lin birthday` | Customer birthday · tenant-scoped read-only — birthday record for Mei Lin |
| 148 | `birthday Mei Lin` | Customer birthday · tenant-scoped read-only — birthday record for Mei Lin |
| 149 | `Asha Patel birthday` | Customer birthday · tenant-scoped read-only — birthday record for Asha Patel |
| 150 | `birthday Asha Patel` | Customer birthday · tenant-scoped read-only — birthday record for Asha Patel |
| 151 | `Somchai Kiet birthday` | Customer birthday · tenant-scoped read-only — birthday record for Somchai Kiet |
| 152 | `birthday Somchai Kiet` | Customer birthday · tenant-scoped read-only — birthday record for Somchai Kiet |
| 153 | `Nina Shah birthday` | Customer birthday · tenant-scoped read-only — birthday record for Nina Shah |
| 154 | `birthday Nina Shah` | Customer birthday · tenant-scoped read-only — birthday record for Nina Shah |
| 155 | `Anya Chen birthday` | Customer birthday · tenant-scoped read-only — birthday record for Anya Chen |
| 156 | `birthday Anya Chen` | Customer birthday · tenant-scoped read-only — birthday record for Anya Chen |
| 157 | `Liam Wong birthday` | Customer birthday · tenant-scoped read-only — birthday record for Liam Wong |
| 158 | `birthday Liam Wong` | Customer birthday · tenant-scoped read-only — birthday record for Liam Wong |
| 159 | `Maya Singh birthday` | Customer birthday · tenant-scoped read-only — birthday record for Maya Singh |
| 160 | `birthday Maya Singh` | Customer birthday · tenant-scoped read-only — birthday record for Maya Singh |
| 161 | `Arun Das birthday` | Customer birthday · tenant-scoped read-only — birthday record for Arun Das |
| 162 | `birthday Arun Das` | Customer birthday · tenant-scoped read-only — birthday record for Arun Das |
| 163 | `Mira Tan birthday` | Customer birthday · tenant-scoped read-only — birthday record for Mira Tan |
| 164 | `birthday Mira Tan` | Customer birthday · tenant-scoped read-only — birthday record for Mira Tan |
| 165 | `Kai Zhang birthday` | Customer birthday · tenant-scoped read-only — birthday record for Kai Zhang |
| 166 | `birthday Kai Zhang` | Customer birthday · tenant-scoped read-only — birthday record for Kai Zhang |
| 167 | `Pim Suda birthday` | Customer birthday · tenant-scoped read-only — birthday record for Pim Suda |
| 168 | `birthday Pim Suda` | Customer birthday · tenant-scoped read-only — birthday record for Pim Suda |
| 169 | `Noah Lee birthday` | Customer birthday · tenant-scoped read-only — birthday record for Noah Lee |
| 170 | `birthday Noah Lee` | Customer birthday · tenant-scoped read-only — birthday record for Noah Lee |
| 171 | `Sara Khan birthday` | Customer birthday · tenant-scoped read-only — birthday record for Sara Khan |
| 172 | `birthday Sara Khan` | Customer birthday · tenant-scoped read-only — birthday record for Sara Khan |
| 173 | `Ethan Lim birthday` | Customer birthday · tenant-scoped read-only — birthday record for Ethan Lim |
| 174 | `birthday Ethan Lim` | Customer birthday · tenant-scoped read-only — birthday record for Ethan Lim |
| 175 | `Rina Bose birthday` | Customer birthday · tenant-scoped read-only — birthday record for Rina Bose |
| 176 | `birthday Rina Bose` | Customer birthday · tenant-scoped read-only — birthday record for Rina Bose |
| 177 | `birthday January` | Customer birthday · tenant-scoped read-only — customers with birthdays in January |
| 178 | `born January` | Customer birthday · tenant-scoped read-only — customers born in January |
| 179 | `birthday February` | Customer birthday · tenant-scoped read-only — customers with birthdays in February |
| 180 | `born February` | Customer birthday · tenant-scoped read-only — customers born in February |
| 181 | `birthday March` | Customer birthday · tenant-scoped read-only — customers with birthdays in March |
| 182 | `born March` | Customer birthday · tenant-scoped read-only — customers born in March |
| 183 | `birthday April` | Customer birthday · tenant-scoped read-only — customers with birthdays in April |
| 184 | `born April` | Customer birthday · tenant-scoped read-only — customers born in April |
| 185 | `birthday May` | Customer birthday · tenant-scoped read-only — customers with birthdays in May |
| 186 | `born May` | Customer birthday · tenant-scoped read-only — customers born in May |
| 187 | `birthday June` | Customer birthday · tenant-scoped read-only — customers with birthdays in June |
| 188 | `born June` | Customer birthday · tenant-scoped read-only — customers born in June |
| 189 | `birthday July` | Customer birthday · tenant-scoped read-only — customers with birthdays in July |
| 190 | `born July` | Customer birthday · tenant-scoped read-only — customers born in July |
| 191 | `birthday August` | Customer birthday · tenant-scoped read-only — customers with birthdays in August |
| 192 | `born August` | Customer birthday · tenant-scoped read-only — customers born in August |
| 193 | `birthday September` | Customer birthday · tenant-scoped read-only — customers with birthdays in September |
| 194 | `born September` | Customer birthday · tenant-scoped read-only — customers born in September |
| 195 | `birthday October` | Customer birthday · tenant-scoped read-only — customers with birthdays in October |
| 196 | `born October` | Customer birthday · tenant-scoped read-only — customers born in October |
| 197 | `birthday November` | Customer birthday · tenant-scoped read-only — customers with birthdays in November |
| 198 | `born November` | Customer birthday · tenant-scoped read-only — customers born in November |
| 199 | `birthday December` | Customer birthday · tenant-scoped read-only — customers with birthdays in December |
| 200 | `born December` | Customer birthday · tenant-scoped read-only — customers born in December |
| 201 | `sales by sku` | Sales report · GIS report menu — sales_by_sku |
| 202 | `sku sales` | Sales report · GIS report menu — sales_by_sku |
| 203 | `sales sku` | Sales report · GIS report menu — sales_by_sku |
| 204 | `sku report` | Sales report · GIS report menu — sales_by_sku |
| 205 | `sales report sku` | Sales report · GIS report menu — sales_by_sku |
| 206 | `report sku sales` | Sales report · GIS report menu — sales_by_sku |
| 207 | `sku sales report` | Sales report · GIS report menu — sales_by_sku |
| 208 | `sales sku today` | Sales report · GIS report menu — sales_by_sku |
| 209 | `gis sku sales` | Sales report · GIS report menu — sales_by_sku |
| 210 | `show sku sales` | Sales report · GIS report menu — sales_by_sku |
| 211 | `sales by metal` | Sales report · GIS report menu — sales_by_metal |
| 212 | `metal sales` | Sales report · GIS report menu — sales_by_metal |
| 213 | `sales metal` | Sales report · GIS report menu — sales_by_metal |
| 214 | `metal report` | Sales report · GIS report menu — sales_by_metal |
| 215 | `sales report metal` | Sales report · GIS report menu — sales_by_metal |
| 216 | `report metal sales` | Sales report · GIS report menu — sales_by_metal |
| 217 | `metal sales report` | Sales report · GIS report menu — sales_by_metal |
| 218 | `sales metal today` | Sales report · GIS report menu — sales_by_metal |
| 219 | `gis metal sales` | Sales report · GIS report menu — sales_by_metal |
| 220 | `show metal sales` | Sales report · GIS report menu — sales_by_metal |
| 221 | `sales by metal and stone` | Sales report · GIS report menu — sales_by_metal_and_stone |
| 222 | `metal and stone sales` | Sales report · GIS report menu — sales_by_metal_and_stone |
| 223 | `sales metal and stone` | Sales report · GIS report menu — sales_by_metal_and_stone |
| 224 | `metal and stone report` | Sales report · GIS report menu — sales_by_metal_and_stone |
| 225 | `sales report metal and stone` | Sales report · GIS report menu — sales_by_metal_and_stone |
| 226 | `report metal and stone sales` | Sales report · GIS report menu — sales_by_metal_and_stone |
| 227 | `metal and stone sales report` | Sales report · GIS report menu — sales_by_metal_and_stone |
| 228 | `sales metal and stone today` | Sales report · GIS report menu — sales_by_metal_and_stone |
| 229 | `gis metal and stone sales` | Sales report · GIS report menu — sales_by_metal_and_stone |
| 230 | `show metal and stone sales` | Sales report · GIS report menu — sales_by_metal_and_stone |
| 231 | `sales by stone` | Sales report · GIS report menu — sales_by_stone |
| 232 | `stone sales` | Sales report · GIS report menu — sales_by_stone |
| 233 | `sales stone` | Sales report · GIS report menu — sales_by_stone |
| 234 | `stone report` | Sales report · GIS report menu — sales_by_stone |
| 235 | `sales report stone` | Sales report · GIS report menu — sales_by_stone |
| 236 | `report stone sales` | Sales report · GIS report menu — sales_by_stone |
| 237 | `stone sales report` | Sales report · GIS report menu — sales_by_stone |
| 238 | `sales stone today` | Sales report · GIS report menu — sales_by_stone |
| 239 | `gis stone sales` | Sales report · GIS report menu — sales_by_stone |
| 240 | `show stone sales` | Sales report · GIS report menu — sales_by_stone |
| 241 | `sales by size` | Sales report · GIS report menu — sales_by_size |
| 242 | `size sales` | Sales report · GIS report menu — sales_by_size |
| 243 | `sales size` | Sales report · GIS report menu — sales_by_size |
| 244 | `size report` | Sales report · GIS report menu — sales_by_size |
| 245 | `sales report size` | Sales report · GIS report menu — sales_by_size |
| 246 | `report size sales` | Sales report · GIS report menu — sales_by_size |
| 247 | `size sales report` | Sales report · GIS report menu — sales_by_size |
| 248 | `sales size today` | Sales report · GIS report menu — sales_by_size |
| 249 | `gis size sales` | Sales report · GIS report menu — sales_by_size |
| 250 | `show size sales` | Sales report · GIS report menu — sales_by_size |
| 251 | `sales by collection` | Sales report · GIS report menu — sales_by_collection |
| 252 | `collection sales` | Sales report · GIS report menu — sales_by_collection |
| 253 | `sales collection` | Sales report · GIS report menu — sales_by_collection |
| 254 | `collection report` | Sales report · GIS report menu — sales_by_collection |
| 255 | `sales report collection` | Sales report · GIS report menu — sales_by_collection |
| 256 | `report collection sales` | Sales report · GIS report menu — sales_by_collection |
| 257 | `collection sales report` | Sales report · GIS report menu — sales_by_collection |
| 258 | `sales collection today` | Sales report · GIS report menu — sales_by_collection |
| 259 | `gis collection sales` | Sales report · GIS report menu — sales_by_collection |
| 260 | `show collection sales` | Sales report · GIS report menu — sales_by_collection |
| 261 | `sales by style` | Sales report · GIS report menu — sales_by_style |
| 262 | `style sales` | Sales report · GIS report menu — sales_by_style |
| 263 | `sales style` | Sales report · GIS report menu — sales_by_style |
| 264 | `style report` | Sales report · GIS report menu — sales_by_style |
| 265 | `sales report style` | Sales report · GIS report menu — sales_by_style |
| 266 | `report style sales` | Sales report · GIS report menu — sales_by_style |
| 267 | `style sales report` | Sales report · GIS report menu — sales_by_style |
| 268 | `sales style today` | Sales report · GIS report menu — sales_by_style |
| 269 | `gis style sales` | Sales report · GIS report menu — sales_by_style |
| 270 | `show style sales` | Sales report · GIS report menu — sales_by_style |
| 271 | `sales by salesperson` | Sales report · GIS report menu — sales_by_salesperson |
| 272 | `salesperson sales` | Sales report · GIS report menu — sales_by_salesperson |
| 273 | `sales salesperson` | Sales report · GIS report menu — sales_by_salesperson |
| 274 | `salesperson report` | Sales report · GIS report menu — sales_by_salesperson |
| 275 | `sales report salesperson` | Sales report · GIS report menu — sales_by_salesperson |
| 276 | `report salesperson sales` | Sales report · GIS report menu — sales_by_salesperson |
| 277 | `salesperson sales report` | Sales report · GIS report menu — sales_by_salesperson |
| 278 | `sales salesperson today` | Sales report · GIS report menu — sales_by_salesperson |
| 279 | `gis salesperson sales` | Sales report · GIS report menu — sales_by_salesperson |
| 280 | `show salesperson sales` | Sales report · GIS report menu — sales_by_salesperson |
| 281 | `sales by item` | Sales report · GIS report menu — sales_by_item |
| 282 | `item sales` | Sales report · GIS report menu — sales_by_item |
| 283 | `sales item` | Sales report · GIS report menu — sales_by_item |
| 284 | `item report` | Sales report · GIS report menu — sales_by_item |
| 285 | `sales report item` | Sales report · GIS report menu — sales_by_item |
| 286 | `report item sales` | Sales report · GIS report menu — sales_by_item |
| 287 | `item sales report` | Sales report · GIS report menu — sales_by_item |
| 288 | `sales item today` | Sales report · GIS report menu — sales_by_item |
| 289 | `gis item sales` | Sales report · GIS report menu — sales_by_item |
| 290 | `show item sales` | Sales report · GIS report menu — sales_by_item |
| 291 | `sales by stock aging` | Sales report · GIS report menu — sales_by_stock_aging |
| 292 | `stock aging sales` | Sales report · GIS report menu — sales_by_stock_aging |
| 293 | `sales stock aging` | Sales report · GIS report menu — sales_by_stock_aging |
| 294 | `stock aging report` | Sales report · GIS report menu — sales_by_stock_aging |
| 295 | `sales report stock aging` | Sales report · GIS report menu — sales_by_stock_aging |
| 296 | `report stock aging sales` | Sales report · GIS report menu — sales_by_stock_aging |
| 297 | `stock aging sales report` | Sales report · GIS report menu — sales_by_stock_aging |
| 298 | `sales stock aging today` | Sales report · GIS report menu — sales_by_stock_aging |
| 299 | `gis stock aging sales` | Sales report · GIS report menu — sales_by_stock_aging |
| 300 | `show stock aging sales` | Sales report · GIS report menu — sales_by_stock_aging |

## One-token alias

The bare module prompt `po` is also accepted as a bounded recent-PO lookup. It has one whitespace-delimited word, so it is outside the requested 2–5-word catalog.

## Not shortcut-routed

- `approve po`: a write/approval request; short-form matching will not execute it.
- `po outstanding` / `po out stand`: use the dedicated read-only GIS tool for approved POs with quantity remaining to receive; never treat them as pending approval.
- `park`, `credit note`, `quotation`, and `PU outstanding`: no matching read-only MCP tool was found in the backend audit.
