"""Seed source registry — every entry is a keyless, officially public endpoint
that lotline has already used successfully (see src/lib/providers/gov-live.ts
and gov-sources.ts). Adding a county = adding a SourceConfig here (or via
`cli add-source`); no new code unless it speaks a brand-new protocol.

Page sizes are deliberately small and polling is adaptive — these are public
services and we are polite guests.
"""

from __future__ import annotations

from .models import DocType, FieldMap, SourceConfig, SourceKind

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
