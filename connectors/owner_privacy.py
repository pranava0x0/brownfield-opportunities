"""Which owner names may be published.

County tax rolls and the Army Corps' property records name private
individuals. Those records are public, but this project has no reason to
republish a person's name next to a contaminated property, so an owner name
ships only when it is recognizably an organization or a government.

The rule fails safe. A name with no marker in `ORG_NAME` is withheld, so an
unusual company name is lost and a person's name is not printed. Personal
trusts and estates carry a person's name and are withheld too. Add a marker
only when it cannot also be a surname ("Park", "Church", "Land" are left out
for that reason).
"""
from __future__ import annotations

import re
from typing import Optional

WITHHELD_OWNER = "Private owner (name withheld)"

ORG_NAME = re.compile(
    r"\b(LLC|L\.L\.C|LLLP|LLP|LP|L\.P|LTD|LIMITED|PLC|PLLC|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|COMPANIES"
    r"|ASSOCIATION|ASSN|ASSOC|ASSOCIATES|AUTHORITY|AUTH|HRA|CITY|TOWN|TOWNSHIP|TWP|VILLAGE|BOROUGH|COUNTY|CNTY|STATE"
    r"|COMMONWEALTH|UNITED STATES|USA|U\.S\.A|US|U\.S|GOVERNMENT|GOVT|FEDERAL|MUNICIPAL|MUNICIPALITY|DEPARTMENT|DEPT"
    r"|DISTRICT|DIST|COMMISSION|AGENCY|BOARD OF|BUREAU|UNIVERSITY|COLLEGE|SCHOOLS?|HOSPITAL|BANK|HOLDINGS?|PROPERTIES"
    r"|REALTY|REAL ESTATE|ENTERPRISES?|INVESTMENTS?|INVESTORS|DEVELOPMENT|DEVELOPERS|REDEVELOPMENT|HOUSING|FOUNDATION"
    r"|INDUSTRIES|INDUSTRIAL|MANUFACTURING|MFG|RAILROAD|RAILWAY|UTILIT(?:Y|IES)|ELECTRIC|ENERGY|PARTNERS|PARTNERSHIP"
    r"|SERVICES?|SYSTEMS|SOLUTIONS|TECHNOLOG(?:Y|IES)|CHEMICALS?|CONSTRUCTION|APARTMENTS|BAPTIST|METHODIST|CATHOLIC"
    r"|LUTHERAN|PRESBYTERIAN|EPISCOPAL|DIOCESE|MINISTRIES|CONGREGATION|TRIBE|TRIBAL|CONSERVANCY|COOPERATIVE|COOP"
    r"|PETROLEUM|REFINING|REFINERY|TERMINALS?|LOGISTICS|TRUCKING|RECYCLING|LANDFILL|YMCA|HABITAT FOR HUMANITY"
    r"|VENTURES?|CAPITAL|GROUP|FUND|SOCIETY|CLUB|CENTER|CENTRE|COMMUNITY|AIRPORT|PORT OF|RESERVATION|DNR|TIITF|TIIF"
    r"|NATIONAL|INTERNATIONAL|AMERICAN|AMERICA|MOTORS|STORAGE|TRANSPORTATION|EQUITIES|RESOURCES|PRODUCTS|SUPPLY"
    r"|RENTALS|LEASING|MANAGEMENT|MGMT)\b",
    re.IGNORECASE,
)

# A use of the land, which the Corps often writes where an owner's name would go.
LAND_USE = re.compile(
    r"^(?:(?:AGRICULTUR\w*|FARM\w*|PASTURE\w*|RANCH\w*|CROP\w*|TIMBER\w*|FOREST\w*|WOOD\w*|RESIDENTIAL|RESIDENCES?|HOMES?"
    r"|HOUSING|COMMERCIAL|INDUSTRIAL|RECREATION\w*|VACANT|UNDEVELOPED|DEVELOPED|OPEN|RURAL|URBAN|MIXED|VARIOUS|MULTIPLE"
    r"|MANY|SEVERAL|NUMEROUS|PRIVATE|PUBLIC|OWNERS?|OWNERSHIP|LAND\w*|PROPERT\w*|PARCELS?|LOTS?|AREAS?|USES?|USED"
    r"|SUBDIVI\w*|GOLF|COURSE|AIRFIELD|AIRPORT|AIRSTRIP|QUARRY|MINE\w*|GRAZING|ORCHARDS?|DAIRY|CATTLE|HUNTING|FISHING"
    r"|AND|OR|THE|OF|FOR|AS|IS|IN|BY|TO|A|AN|SOME|MOSTLY|PRIMARILY|CURRENTLY|NOW|UNKNOWN|INDIVIDUALS?|CITIZENS?)\b[\s,./&()-]*)+$",
    re.IGNORECASE,
)

# Corps owner tiers whose detail may name a person. Government tiers name an agency.
_PERSONAL_TIERS = ("Private", "Other")
_GOVERNMENT_TIERS = ("Federal", "State", "Local government", "Tribal")


def is_organization(name: str) -> bool:
    return bool(ORG_NAME.search(name))


def publishable_owner(name: Optional[str]) -> Optional[str]:
    """A parcel owner as it may ship: the name of an organization, or `WITHHELD_OWNER`."""
    if name is None or not name.strip():
        return None
    return name if name == WITHHELD_OWNER or is_organization(name) else WITHHELD_OWNER


def publishable_fuds_owner(label: Optional[str]) -> Optional[str]:
    """A cleaned Corps owner label ("Private — Detail / State — Agency") with personal details removed.

    The category always stays. A detail stays when it names an organization or describes a land use.
    """
    if label is None or not label.strip():
        return None
    out: list[str] = []
    for piece in (p.strip() for p in label.split(" / ")):
        tier, sep, detail = piece.partition(" — ")
        if tier in _GOVERNMENT_TIERS:
            kept = piece
        elif tier in _PERSONAL_TIERS:
            kept = piece if not sep or is_organization(detail) or LAND_USE.match(detail) else tier
        else:                                   # free text with no category
            kept = piece if is_organization(piece) or LAND_USE.match(piece) or piece.isupper() else "Other"
        if kept not in out:
            out.append(kept)
    return " / ".join(out)
