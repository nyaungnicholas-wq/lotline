from lotline_engine.models import NormalizedAddress
from lotline_engine.normalize import (
    make_address,
    normalize_address_line,
    normalize_apn,
    normalize_zip,
    property_key,
)


def test_suffix_and_directional_abbreviation():
    assert normalize_address_line("5910 North Virginia Avenue") == "5910 N VIRGINIA AVE"
    assert normalize_address_line("2000  w   belmont ave") == "2000 W BELMONT AVE"
    assert normalize_address_line("123 Main Street") == "123 MAIN ST"


def test_same_address_from_two_sources_converges():
    a = normalize_address_line("101 SOUTH STATE STREET")
    b = normalize_address_line("101 S State St")
    assert a == b == "101 S STATE ST"


def test_empty_and_none_are_none():
    assert normalize_address_line(None) is None
    assert normalize_address_line("   ") is None


def test_zip_extraction():
    assert normalize_zip("60614-3305") == "60614"
    assert normalize_zip("Chicago IL 60614") == "60614"
    assert normalize_zip("no zip here") is None


def test_apn_normalization():
    assert normalize_apn("32-21-321-009-0000") == "3221321009" + "0000"
    assert normalize_apn(" 123 45 678 ") == "12345678"
    assert normalize_apn(None) is None


def test_property_key_prefers_apn():
    addr = make_address("123 Main St", "Chicago", "IL", "60614")
    assert property_key("123450000", addr, "Cook", "IL") == "apn:COOK:123450000"
    assert property_key(None, addr, "Cook", "IL") == "addr:123 MAIN ST|CHICAGO|IL|60614"
    assert property_key(None, NormalizedAddress(), "Cook", "IL") is None
