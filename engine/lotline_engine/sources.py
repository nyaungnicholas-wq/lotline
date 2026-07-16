"""Seed source registry — every entry is a keyless, officially public endpoint
that lotline has already used successfully (see src/lib/providers/gov-live.ts
and gov-sources.ts). Adding a county = adding a SourceConfig here (or via
`cli add-source`); no new code unless it speaks a brand-new protocol.

Page sizes are deliberately small and polling is adaptive — these are public
services and we are polite guests.
"""

from __future__ import annotations

from .models import DocType, FieldMap, SourceConfig, SourceKind

# SoCal counties kept from the statewide CNPA public-notice portal.
_SOCAL_COUNTIES = "Los Angeles,Orange,Riverside,San Bernardino,Ventura"


def _cpn_field_map() -> FieldMap:
    """Field map for CNPA portal notices (see adapters/notice_html.py).

    All mapped fields are verbatim spans from the published legal notice;
    probate notices carry no street address, so those records honestly land
    as SUSPECT (stored, county-tagged, unlinked) rather than being guessed at.
    """
    return FieldMap(
        id_field="advert_id",
        apn="apn",
        address="street_address",
        zip="zip",
        county="county_location",
        state_literal="CA",
        published_at="post_date",
        amount="amount",
        summary="excerpt",
        keep=["subcategory", "newspaper", "refcode", "sale_date",
              "case_number", "detail_url"],
    )


DEFAULT_SOURCES: list[SourceConfig] = [
    SourceConfig(
        id="chicago_building_permits",
        name="Chicago Building Permits (City of Chicago Data Portal)",
        kind=SourceKind.SOCRATA,
        url="https://data.cityofchicago.org/resource/ydr8-5enu.json",
        doc_type=DocType.BUILDING_PERMIT,
        county="Cook",
        state="IL",
        updated_field="issue_date",
        page_size=50,
        min_poll_s=900,
        max_poll_s=86_400,
        field_map=FieldMap(
            id_field="id",
            address_template="{street_number} {street_direction} {street_name}",
            city_literal="CHICAGO",
            state_literal="IL",
            published_at="issue_date",
            amount="total_fee",
            summary="work_description",
            keep=["permit_", "permit_type", "work_type", "permit_status", "total_fee"],
        ),
    ),
    SourceConfig(
        id="chicago_building_violations",
        name="Chicago Building Violations (City of Chicago Data Portal)",
        kind=SourceKind.SOCRATA,
        url="https://data.cityofchicago.org/resource/22u3-xenr.json",
        doc_type=DocType.CODE_VIOLATION,
        county="Cook",
        state="IL",
        updated_field="violation_last_modified_date",
        page_size=50,
        min_poll_s=900,
        max_poll_s=86_400,
        field_map=FieldMap(
            id_field="id",
            address="address",
            city_literal="CHICAGO",
            state_literal="IL",
            published_at="violation_date",
            summary="violation_description",
            keep=["violation_code", "violation_status", "inspection_status",
                  "inspection_category", "department_bureau"],
        ),
    ),
    SourceConfig(
        id="cook_assessed_values",
        name="Cook County Assessor — Assessed Values",
        kind=SourceKind.SOCRATA,
        url="https://datacatalog.cookcountyil.gov/resource/uzyt-m557.json",
        doc_type=DocType.ASSESSMENT,
        county="Cook",
        state="IL",
        updated_field=None,  # no timestamp on this dataset — bounded head page + hash dedupe
        order_field="row_id",
        page_size=25,
        min_poll_s=21_600,
        max_poll_s=604_800,
        field_map=FieldMap(
            id_field="row_id",
            apn="pin",
            state_literal="IL",
            amount="certified_tot",
            keep=["year", "class", "township_name", "mailed_tot", "certified_tot"],
        ),
    ),
    SourceConfig(
        id="la_building_permits",
        name="LA City Building Permits Issued (LADBS, 2020–present)",
        kind=SourceKind.SOCRATA,
        url="https://data.lacity.org/resource/pi9x-tg5x.json",
        doc_type=DocType.BUILDING_PERMIT,
        county="Los Angeles",
        state="CA",
        updated_field="issue_date",
        page_size=50,
        min_poll_s=900,
        max_poll_s=86_400,
        field_map=FieldMap(
            id_field="permit_nbr",
            apn="apn",
            address="primary_address",
            city_literal="LOS ANGELES",
            state_literal="CA",
            zip="zip_code",
            published_at="issue_date",
            amount="valuation",
            summary="work_desc",
            keep=["permit_type", "permit_sub_type", "status_desc", "use_desc", "valuation", "cpa"],
        ),
    ),
    SourceConfig(
        id="la_code_enforcement",
        name="LA City Code Enforcement — Open Cases (LADBS)",
        kind=SourceKind.SOCRATA,
        url="https://data.lacity.org/resource/u82d-eh7z.json",
        doc_type=DocType.CODE_VIOLATION,
        county="Los Angeles",
        state="CA",
        updated_field="adddttm",
        page_size=50,
        min_poll_s=900,
        max_poll_s=86_400,
        field_map=FieldMap(
            id_field="apno",
            address_template="{stno} {predir} {stname} {suffix}",
            city_literal="LOS ANGELES",
            state_literal="CA",
            zip="zip",
            published_at="adddttm",
            summary="aptype",
            keep=["aptype", "stat", "apc", "prclid"],
        ),
    ),
    # -- LA / SoCal distress sources (foreclosure, tax delinquency, probate) ----
    # No county open-data feed exists for any of these (Socrata/ArcGIS catalogs
    # checked 2026-07-16); the sources below are the official/statutory public
    # channels. The LASD sheriff-sale app (civil.lasd.org) is a Blazor-over-
    # websocket UI with no pollable HTTP surface, and LA Superior Court's case
    # portal is terms-walled against automation — both deliberately NOT wired;
    # the published legal notices cover those signals lawfully.
    SourceConfig(
        id="la_ttc_tax_auctions",
        name="LA County Treasurer & Tax Collector — Tax-Defaulted Property Auction Lists",
        kind=SourceKind.PDF,
        url="https://ttc.lacounty.gov/schedule-of-upcoming-auctions/",
        doc_type=DocType.TAX_DELINQUENCY,
        county="Los Angeles",
        state="CA",
        page_size=500,  # rows come from an already-downloaded PDF — no extra load
        min_poll_s=21_600,
        max_poll_s=604_800,
        extra_params={
            # auction property lists / sold-parcel lists / excess-proceeds
            # listings uploaded from 2024 on (older sales are decayed to zero
            # by the distress scorer anyway)
            "link_pattern": r"(?i)wp-content/uploads/20(?:2[4-9]|[3-9]\d)/\d{2}/"
                            r"[^\"']*(?:EP-Listing|Property-List|Sold-Parcel)[^\"']*\.pdf",
            # rows print as APN (4-3-3) fused to the auction item number:
            # "4106-018-0161585 $20,000.00 $7,356.13"
            "row_pattern": r"(?P<apn>\d{4}-\d{3}-\d{3})(?P<item>\d+)\s+"
                           r"\$(?P<price>[\d,]+\.\d{2})\s+\$(?P<excess>[\d,]+\.\d{2})",
            "max_docs": 1,
        },
        field_map=FieldMap(
            id_field="apn",
            apn="apn",
            state_literal="CA",
            published_at="doc_date",
            amount="price",
            summary="doc_title",
            keep=["item", "excess", "doc_url", "doc_title"],
        ),
    ),
    SourceConfig(
        id="cpn_trustee_sales_socal",
        name="CNPA Public Notices — Notices of Trustee's Sale (SoCal counties)",
        kind=SourceKind.HTML,
        url="https://www.capublicnotice.com/category/legals/notice-of-trustee-sale",
        doc_type=DocType.NOTICE_OF_TRUSTEE_SALE,
        county=None,  # statewide portal; county comes from each notice
        state="CA",
        page_size=25,
        min_poll_s=3_600,
        max_poll_s=86_400,
        extra_params={
            "locations": _SOCAL_COUNTIES,
            "detail_max": 3,
            "crawl_delay_s": 20,
            "require_text": r"(?i)trustee'?s?\s+sale",
        },
        field_map=_cpn_field_map(),
    ),
    SourceConfig(
        id="cpn_sheriff_sales_socal",
        name="CNPA Public Notices — Sheriff's Sales (SoCal counties)",
        kind=SourceKind.HTML,
        url="https://www.capublicnotice.com/category/legals/"
            "public-sales-and-auctions-notice-of-sheriff-s-sale",
        doc_type=DocType.FORECLOSURE,
        county=None,
        state="CA",
        page_size=25,
        min_poll_s=3_600,
        max_poll_s=86_400,
        extra_params={
            "locations": _SOCAL_COUNTIES,
            "detail_max": 3,
            "crawl_delay_s": 20,
            # keep only genuine sheriff real-property sales — the category also
            # carries storage-unit and abandoned-personal-property auctions
            "require_text": r"(?i)sheriff'?s\s+sale|writ\s+of\s+(?:sale|execution)",
        },
        field_map=_cpn_field_map(),
    ),
    SourceConfig(
        id="cpn_probate_notices_socal",
        name="CNPA Public Notices — Probate / Notice to Creditors (SoCal counties)",
        kind=SourceKind.HTML,
        url="https://www.capublicnotice.com/category/legals/notice-to-creditors",
        doc_type=DocType.PROBATE,
        county=None,
        state="CA",
        page_size=25,
        min_poll_s=7_200,
        max_poll_s=86_400,
        extra_params={
            "locations": _SOCAL_COUNTIES,
            "detail_max": 3,
            "crawl_delay_s": 20,
            # the category also carries misfiled name-change petitions; keep
            # only real decedent-estate notices
            "require_text": r"(?i)petition\s+to\s+administer|administer\s+the\s+estate"
                            r"|estate\s+of\s+the\s+decedent|notice\s+to\s+creditors\s+of\s+(?!bulk)",
        },
        field_map=_cpn_field_map(),
    ),
    SourceConfig(
        id="maricopa_parcels",
        name="Maricopa County Assessor — Parcels (ArcGIS)",
        kind=SourceKind.ARCGIS,
        url="https://gis.mcassessor.maricopa.gov/arcgis/rest/services/MaricopaDynamicQueryService/MapServer/3/query",
        doc_type=DocType.PARCEL,
        county="Maricopa",
        state="AZ",
        updated_field=None,
        page_size=25,
        min_poll_s=21_600,
        max_poll_s=604_800,
        field_map=FieldMap(
            id_field="APN",
            apn="APN",
            address="PHYSICAL_ADDRESS",
            city="PHYSICAL_CITY",
            state_literal="AZ",
            zip="PHYSICAL_ZIP",
            owner="OWNER_NAME",
            published_at="DEED_DATE",
            amount="FCV_CUR",
            keep=["SALE_DATE", "SALE_PRICE", "DEED_NUMBER", "CONST_YEAR",
                  "LIVING_SPACE", "MAIL_ADDRESS", "TAX_YR_CUR", "LPV_CUR"],
        ),
    ),
    SourceConfig(
        id="miamidade_parcels",
        name="Miami-Dade County — Property Parcels (ArcGIS)",
        kind=SourceKind.ARCGIS,
        url="https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/PaGISView_gdb/FeatureServer/0/query",
        doc_type=DocType.PARCEL,
        county="Miami-Dade",
        state="FL",
        updated_field=None,
        page_size=25,
        min_poll_s=21_600,
        max_poll_s=604_800,
        field_map=FieldMap(
            id_field="FOLIO",
            apn="FOLIO",
            address="TRUE_SITE_ADDR",
            city="TRUE_SITE_CITY",
            state_literal="FL",
            zip="TRUE_SITE_ZIP_CODE",
            keep=["TRUE_MAILING_ADDR1", "TTRRSS"],
        ),
    ),
]
