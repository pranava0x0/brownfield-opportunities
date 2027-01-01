"""Year picking, picture checks and paint rules of scripts/build_photo_history.py. No network."""
import io
import json
from types import SimpleNamespace

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("PIL")
from PIL import Image  # noqa: E402

from scripts import build_photo_history as ph  # noqa: E402


def png(arr, mode="RGB"):
    out = io.BytesIO()
    Image.fromarray(arr.astype("uint8"), mode).save(out, "PNG")
    return out.getvalue()


def ground(w=80, h=50, seed=1):
    return np.random.default_rng(seed).integers(20, 220, (h, w, 3))


def test_middle_years_leave_out_the_ends_and_spread():
    assert ph.spread_years([2010, 2012, 2014, 2016, 2018, 2020, 2022], 2010, 2022, 3) == [2012, 2016, 2018]
    assert ph.spread_years([2010, 2011, 2022], 2010, 2022, 3) == [2011]
    assert ph.spread_years([], 2010, 2022, 3) == []


def test_a_scene_belongs_to_one_target_and_the_clearest_comes_first():
    items = [{"id": i, "date": f"{y}-07-01", "cloud": c} for i, y, c in (("a", 1985, 4.0), ("b", 1986, 0.2), ("c", 1989, 0.0), ("d", 1998, 0.0))]
    got = ph.pick_scenes(items, (1985, 1992), 3)
    assert {t: [i["id"] for i in near] for t, near in got.items()} == {1985: ["b", "a"], 1992: ["c"]}
    assert ph.pick_scenes([], (1985,), 3) == {}


def test_striped_landsat_7_scenes_are_left_out():
    assert ph.usable_landsat("LE07_L2SP_1", "2003-05-30")
    assert not ph.usable_landsat("LE07_L2SP_1", "2003-05-31")
    assert ph.usable_landsat("LT05_L2SP_1", "2010-07-01")


def test_blank_and_mostly_empty_answers_are_not_pictures():
    assert ph.picture(png(np.zeros((50, 80, 3)))) is None
    assert ph.picture(png(np.full((50, 80, 3), 255))) is None
    assert ph.picture(png(np.full((50, 80, 3), 130))) is None          # one flat gray
    part = ground()
    part[:, :12] = 0                                                   # 15% of the frame was not flown
    assert ph.picture(png(part)) is None
    part = ground()
    part[:, :4] = 0
    assert ph.picture(png(part)).size == (80, 50)


def test_an_error_page_is_a_failure_and_not_a_blank():
    with pytest.raises(RuntimeError):
        ph.picture(b"<ServiceException>no such layer</ServiceException>")


def test_a_gray_photograph_is_stored_gray():
    gray = np.repeat(ground()[..., :1], 3, axis=2)
    assert ph.picture(png(gray)).mode == "L"
    assert ph.picture(png(ground())).mode == "RGB"


def test_a_cloudy_scene_gives_way_to_a_clear_one_and_the_best_is_kept():
    clear, some, much = ground(), ground(seed=2), ground(seed=3)
    some[:5] = 255
    much[:20] = 255
    raw = {"clear": png(clear), "some": png(some), "much": png(much)}
    pick = lambda *ids: ph.clearest([{"id": i} for i in ids], lambda i: raw[i["id"]])[0]["id"]
    assert pick("much", "clear", "some") == "clear"
    assert pick("much", "some") == "some"
    assert ph.clearest([], lambda i: b"") is None


def test_ground_outside_a_sentinel_pass_is_empty_and_does_not_use_up_the_tries():
    cut = ground()
    cut[:, 40:] = 0                                                    # the pass ends in the middle of the frame
    assert ph.picture(png(cut), satellite=True, zero_is_empty=True) is None
    assert ph.picture(png(cut), satellite=True) is not None            # Landsat: dark water
    raw = {**{f"cut{n}": png(cut) for n in range(ph.SCENE_TRIES + 1)}, "whole": png(ground(seed=4))}
    got = ph.clearest([{"id": i} for i in raw], lambda i: raw[i["id"]], zero_is_empty=True)
    assert got is not None and got[0]["id"] == "whole"


def test_the_archive_frame_is_the_ground_of_the_photograph():
    lat, lon, side = 41.6, -71.4, 2000.0
    west, south, east, north = ph.frame_bbox(lat, lon, side)
    x0, y0, x1, y1 = ph.mercator_box(lat, lon, side, ph.CHIP_W, ph.CHIP_H)
    to_lat = lambda y: np.degrees(2 * np.arctan(np.exp(y / 6378137.0)) - np.pi / 2)
    assert x0 / 6378137.0 * 180 / np.pi == pytest.approx(west)
    assert abs(to_lat(y0) - south) * 111_000 < 0.02 * side and abs(to_lat(y1) - north) * 111_000 < 0.02 * side
    assert (x1 - x0) / (y1 - y0) == pytest.approx(ph.CHIP_W / ph.CHIP_H)


def test_a_failed_request_leaves_the_site_open_and_a_blank_one_closes_it(monkeypatch, tmp_path):
    monkeypatch.setattr(ph, "IMG", tmp_path)
    arc = {"key": "x1", "year": 1938, "label": "1938", "kind": "image", "url": "https://example.org/a"}
    site = {"id": "A 1", "lat": 40.0, "lon": -80.0}
    b = ph.Build({"sites": {}}, {})
    monkeypatch.setattr(ph, "fetch", lambda *a: (_ for _ in ()).throw(RuntimeError("HTTP 503")))
    b.archive(arc, site, 900)
    assert b.count["failed"] == 1 and not b.asked
    monkeypatch.setattr(ph, "fetch", lambda *a: png(np.zeros((50, 80, 3))))
    b.archive(arc, site, 900)
    assert b.asked == {"A 1": ["x1"]} and b.manifest["sites"] == {}
    b.asked.clear()
    monkeypatch.setattr(ph, "fetch", lambda *a: png(ground()))
    b.archive(arc, site, 900)
    b.archive(arc, site, 900)
    assert b.manifest["sites"]["A 1"]["near"] == [{"y": 1938, "l": "1938", "s": "x1"}]
    assert (tmp_path / "h" / "A_1.1938.avif").exists()


def test_a_host_error_is_not_cached(monkeypatch, tmp_path):
    monkeypatch.setattr(ph, "CACHE", tmp_path)
    monkeypatch.setattr(ph, "GAP_S", 0)
    GOOD = png(ground())
    codes = [404, 200]
    monkeypatch.setattr(ph._session, "request", lambda *a, **k: SimpleNamespace(status_code=codes.pop(0), content=GOOD))
    with pytest.raises(RuntimeError):
        ph.fetch("https://example.org/a")
    assert ph.fetch("https://example.org/a") == GOOD
    assert ph.fetch("https://example.org/a") == GOOD                    # from disk: no code is left to give


def test_an_error_sent_with_status_200_is_not_cached(monkeypatch, tmp_path):
    monkeypatch.setattr(ph, "CACHE", tmp_path)
    monkeypatch.setattr(ph, "GAP_S", 0)
    busy, good, gone = b'{"error":{"code":500,"message":"busy"}}', png(ground()), b'{"error":{"code":404,"message":"no service"}}'
    answers = [busy, good, busy, b"<html>", b'{"a":1}', gone]
    monkeypatch.setattr(ph._session, "request", lambda *a, **k: SimpleNamespace(status_code=200, content=answers.pop(0)))
    with pytest.raises(RuntimeError):
        ph.fetch("https://example.org/p")
    assert ph.fetch("https://example.org/p") == good
    for _ in range(2):
        with pytest.raises(RuntimeError):
            ph.fetch_json("https://example.org/j")
    assert ph.fetch_json("https://example.org/j") == {"a": 1}
    for _ in range(2):                                                  # a service that does not exist is asked once
        with pytest.raises(RuntimeError):
            ph.fetch_json("https://example.org/k")
    assert not answers


def test_every_listed_picture_is_in_the_folder_and_names_a_source():
    listed = json.loads(ph.MANIFEST.read_text())
    want = set()
    for sid, e in listed["sites"].items():
        for series, folder in (("near", "h"), ("sat", "t")):
            for s in e.get(series, []):
                assert s["s"] in listed["sources"], (sid, s)
                want.add(f"{folder}/{ph.safe_id(sid)}.{s['y']}.avif")
    have = {f"{d}/{p.name}" for d in ("h", "t") for p in (ph.IMG / d).glob("*.avif")}
    assert want == have
    for s in listed["sources"].values():
        assert s["url"].startswith("https://") and s["credit"]


def test_every_page_of_a_scene_search_is_read(monkeypatch):
    """The newest scenes come first, so a search that stopped at one page lost the 1980s."""
    def scene(date):
        return {"id": f"LT05_{date}", "properties": {"datetime": f"{date}T00:00:00Z", "eo:cloud_cover": 1}}
    asked = []
    def answer(url, params=None, body=None, check=None):
        asked.append(body)
        if body.get("token"):
            return {"features": [scene("1985-07-01")], "links": [{"rel": "root"}]}
        return {"features": [scene("2020-07-01")], "links": [{"rel": "next", "body": {**body, "token": "next:1"}}]}
    monkeypatch.setattr(ph, "fetch_json", answer)
    assert [s["date"] for s in ph.scenes("landsat-c2-l2", 40.0, -80.0, "1984-01-01", "2022-12-31")] == ["2020-07-01", "1985-07-01"]
    assert len(asked) == 2


@pytest.mark.parametrize("body", [None, {}, {"token": "repeat"}])
def test_bad_scene_pagination_fails_the_search(monkeypatch, body):
    asked = []

    def answer(url, params=None, body=None, check=None):
        asked.append(body)
        assert len(asked) <= 2, "a repeated page must not be fetched again"
        return {"features": [], "links": [link]}

    link = {"rel": "next"}
    if body is not None:
        link["body"] = body
    monkeypatch.setattr(ph, "fetch_json", answer)
    with pytest.raises(RuntimeError, match="scene search"):
        ph.scenes("landsat-c2-l2", 40.0, -80.0, "1984-01-01", "2022-12-31")


def test_a_new_run_drops_the_scene_it_no_longer_picks(monkeypatch, tmp_path):
    monkeypatch.setattr(ph, "IMG", tmp_path)
    monkeypatch.setattr(ph, "MANIFEST", tmp_path / "history.json")
    monkeypatch.setattr(ph, "ASKED", tmp_path / "asked.json")
    b = ph.Build({"sites": {}}, {})
    img = Image.fromarray(ground().astype("uint8"))
    for sid, year in (("A 1", 1985), ("A 1", 1995), ("B", 1985)):
        b.add(sid, "sat", {"y": year, "s": "landsat"}, img)
    b.save([])
    retired = tmp_path / "t" / "A_1.1995.avif"
    b.keep_satellite_years("A 1", {1985})
    b.keep_satellite_years("C", set())
    assert retired.exists()
    assert len(json.loads(ph.MANIFEST.read_text())["sites"]["A 1"]["sat"]) == 2

    def fail_write(*_):
        raise OSError("disk full")

    with monkeypatch.context() as stopped:
        stopped.setattr(ph, "write_manifest", fail_write)
        with pytest.raises(OSError, match="disk full"):
            b.save([])
    assert retired.exists()

    b.save([])
    assert not retired.exists()
    assert json.loads(ph.MANIFEST.read_text())["sites"]["A 1"]["sat"] == [{"y": 1985, "s": "landsat"}]
    assert (tmp_path / "t" / "B.1985.avif").exists()


def test_a_failed_replacement_keeps_the_existing_photo(monkeypatch, tmp_path):
    monkeypatch.setattr(ph, "IMG", tmp_path)
    b = ph.Build({"sites": {}}, {})
    b.add("A", "sat", {"y": 1985}, Image.fromarray(ground().astype("uint8")))
    original = tmp_path / "t" / "A.1985.avif"
    contents = original.read_bytes()

    def fail_save(path, *_args, **_kwargs):
        path.write_bytes(b"partial image")
        raise OSError("disk full")

    with pytest.raises(OSError, match="disk full"):
        b.add("A", "sat", {"y": 1985, "new": True}, SimpleNamespace(save=fail_save))
    assert original.read_bytes() == contents
    assert list(original.parent.iterdir()) == [original]
    assert b.manifest["sites"]["A"]["sat"] == [{"y": 1985}]


def test_an_illinois_extent_is_read_in_its_own_coordinates(monkeypatch, caplog):
    utm, wrong = {"xmin": 261825, "spatialReference": {"wkid": 26916}}, {"xmin": 5, "spatialReference": {"wkid": 3857}}
    services = {"IL_Clinton_1938": utm, "IL_Lost_1939": wrong}
    def answer(url, params=None, body=None):
        if url == ph.ISGS:
            return {"services": [{"name": f"Imagery/{n}", "type": "ImageServer"} for n in services]}
        if url == ph.PROJECT:
            assert params["outSR"] == 4326
            inside = json.loads(params["inSR"]) == {"wkid": 26916}
            return {"geometries": [{"xmin": -89.7, "ymin": 38.4, "xmax": -89.1, "ymax": 38.8} if inside else {"xmin": 2.4, "ymin": 38.4, "xmax": 3, "ymax": 38.8}]}
        return {"fullExtent": {"ymin": 0, "xmax": 1, "ymax": 1, **services[url.split("/")[-2]]}}
    monkeypatch.setattr(ph, "fetch_json", answer)
    [clinton] = ph.illinois_counties()
    assert clinton["key"] == "il_clinton_1938" and clinton["box"] == (-89.7, 38.4, -89.1, 38.8)
    assert "IL_Lost_1939 left out" in caplog.text


def test_an_empty_scene_search_is_an_error_and_is_not_stored(monkeypatch, tmp_path):
    monkeypatch.setattr(ph, "CACHE", tmp_path)
    monkeypatch.setattr(ph, "_throttled", lambda *a, **k: type("R", (), {"status_code": 200, "content": b'{"type": "FeatureCollection", "features": []}'})())
    with pytest.raises(RuntimeError, match="empty"):
        ph.scenes("landsat-c2-l2", 40.0, -80.0, "1984-01-01", "2022-12-31")
    assert list(tmp_path.iterdir()) == []


@pytest.mark.parametrize("lost", ["landsat", "sentinel"])
def test_a_run_that_picks_nothing_keeps_the_stored_pictures(monkeypatch, tmp_path, lost):
    monkeypatch.setattr(ph, "IMG", tmp_path)
    img = Image.fromarray(ground().astype("uint8"))
    b = ph.Build({"sites": {}}, {})
    for y, key in ((1985, "landsat"), (1995, "landsat"), (2026, "sentinel")):
        b.add("A", "sat", {"y": y, "s": key}, img)
    found = {"landsat-c2-l2": [{"id": "L", "date": "1985-07-01", "cloud": 0}], "sentinel-2-l2a": [{"id": "S", "date": f"{ph.datetime.now().year}-07-01", "cloud": 0}]}
    monkeypatch.setattr(ph, "scenes", lambda c, *a: [] if lost in c else found[c])
    monkeypatch.setattr(ph, "clearest", lambda near, *a, **k: (near[0], img))
    b.satellite({"id": "A", "lat": 40.0, "lon": -80.0}, 900)
    assert {1985, 1995, 2026} <= {s["y"] for s in b.manifest["sites"]["A"]["sat"]}
    assert len(list((tmp_path / "t").iterdir())) >= 3
    assert b.count["failed"] == 1 and not b.checked("A", "sat"), "the site is asked again next time"
