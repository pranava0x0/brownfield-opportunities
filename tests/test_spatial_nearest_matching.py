"""SegmentIndex.nearest_matching agrees with a brute-force scan over the
segments that satisfy the predicate."""
import math
import random

from connectors.infra_proximity import line_threshold_fields
from connectors.spatial import SEARCH_RADIUS_MI, SegmentIndex


def _index(seed: int):
    rng = random.Random(seed)
    idx = SegmentIndex()
    lines = []
    for _ in range(300):
        lat, lon = rng.uniform(30, 45), rng.uniform(-100, -80)
        path = [[lon, lat], [lon + rng.uniform(-0.3, 0.3), lat + rng.uniform(-0.3, 0.3)]]
        kv = rng.choice([None, 34.5, 69, 115, 138, 230, 345, 500])
        idx.add_polyline(path, attr={"kv": kv})
        lines.append((path, kv))
    return idx, lines


def _segment_mi(lat, lon, a, b):
    """Point-to-segment distance in the index's own plane (110,540 m per degree of
    latitude, 111,320 * cos(lat) per degree of longitude), written out here so the
    check does not call the code it checks."""
    kx = 111_320 * math.cos(math.radians(lat))
    ax, ay, bx, by = (a[0] - lon) * kx, (a[1] - lat) * 110_540, (b[0] - lon) * kx, (b[1] - lat) * 110_540
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
    return math.hypot(ax + t * dx, ay + t * dy) / 1609.344


def _brute(lines, lat, lon, test):
    return min(_segment_mi(lat, lon, *path) for path, kv in lines if test(kv))


def test_nearest_matching_matches_brute_force():
    idx, lines = _index(7)
    rng = random.Random(1)
    beyond = 0
    for _ in range(400):
        lat, lon = rng.uniform(31, 44), rng.uniform(-99, -81)
        hit = idx.nearest_matching(lat, lon, lambda a: a["kv"] is not None and a["kv"] >= 230)
        want = _brute(lines, lat, lon, lambda kv: kv is not None and kv >= 230)
        if want > SEARCH_RADIUS_MI:   # the index reports nothing past its 100-mile radius
            assert hit is None
            beyond += 1
            continue
        assert hit is not None and abs(hit[0] - want) < 1e-6 * max(1.0, want)
        assert hit[1]["kv"] >= 230
    assert 0 < beyond < 200   # both branches ran


def test_threshold_distance_is_never_nearer_than_the_nearest_line():
    idx, _ = _index(3)
    lat, lon = 37.5, -90.0
    nearest = idx.nearest_with_attr(lat, lon)[0]
    fields = line_threshold_fields(idx, lat, lon)
    assert fields["transmission_69kv_mi"] <= fields["transmission_115kv_mi"] <= fields["transmission_230kv_mi"]
    assert all(v >= round(nearest, 1) for v in fields.values())


def test_low_voltage_nearest_line_does_not_hide_a_qualifying_one():
    idx = SegmentIndex()
    idx.add_polyline([[-90.0, 40.01], [-89.9, 40.01]], attr={"kv": 69})   # ~0.7 mi
    idx.add_polyline([[-90.0, 40.04], [-89.9, 40.04]], attr={"kv": 345})  # ~2.8 mi
    fields = line_threshold_fields(idx, 40.0, -89.95)
    assert fields["transmission_69kv_mi"] < 1 and 2 < fields["transmission_230kv_mi"] < 3
    assert "transmission_unknown_kv_mi" not in fields
