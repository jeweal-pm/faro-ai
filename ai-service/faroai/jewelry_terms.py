"""Shared shopping vocabulary for routing short catalog searches.

This is a domain vocabulary, not a list of products or a substitute for GIS.
GIS remains the source of truth for whether a matching item exists.
"""

import re


# Gem names follow GIA's Gem Encyclopedia. Keep categories together so a new
# gem does not require edits in multiple routing gates.
GEMS = (
    "alexandrite", "amber", "amethyst", "ametrine", "aquamarine", "citrine",
    "diamond", "emerald", "garnet", "iolite", "jade", "kunzite",
    "lapis lazuli", "moonstone", "morganite", "opal", "pearl", "peridot",
    "rose quartz", "ruby", "sapphire", "spinel", "sunstone", "tanzanite",
    "topaz", "tourmaline", "turquoise", "zircon",
)

JEWELRY_FORMS = (
    "ring", "rings", "necklace", "necklaces", "earring", "earrings",
    "pendant", "pendants", "bracelet", "bracelets", "bangle", "bangles",
    "chain", "chains", "brooch", "brooches", "anklet", "anklets",
    "charm", "charms", "jewelry", "jewellery", "wedding band",
)

MATERIALS = (
    "gold", "silver", "platinum", "palladium", "white gold", "yellow gold",
    "rose gold", "sterling silver", "18k", "14k", "22k",
)

THAI_TERMS = (
    "แหวน", "สร้อย", "ต่างหู", "จี้", "กำไล", "เครื่องประดับ",
    "เพชร", "ทับทิม", "ไพลิน", "มรกต", "ไข่มุก", "ทอง", "เงิน", "แพลทินัม",
)

ENGLISH_TERMS = GEMS + JEWELRY_FORMS + MATERIALS + ("engagement",)
PRODUCT_TERM_PATTERN = re.compile(
    r"\b(?:" + "|".join(re.escape(term) for term in sorted(ENGLISH_TERMS, key=len, reverse=True))
    + r")\b|(?:" + "|".join(re.escape(term) for term in THAI_TERMS) + r")",
    re.IGNORECASE,
)
