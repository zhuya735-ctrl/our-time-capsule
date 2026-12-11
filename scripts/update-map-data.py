"""Regenerate the bundled atlas from the matching Natural Earth GeoJSON files."""

import argparse
import json
from pathlib import Path


LAYER_FILES = {
    "cities": "ne_10m_populated_places",
    "land": "ne_50m_land",
    "countries": "ne_50m_admin_0_countries",
    "borders": "ne_50m_admin_0_boundary_lines_land",
    "regions": "ne_10m_admin_1_states_provinces",
    "region_borders": "ne_10m_admin_1_states_provinces_lines",
}
SOURCE = Path(__file__).resolve().parents[1] / "src"
SCALE = 100


def features(directory, layer):
    with (directory / (LAYER_FILES[layer] + ".geojson")).open(encoding="utf-8") as file:
        return json.load(file)["features"]


def encoded(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def write_json(name, data):
    (SOURCE / name).write_text(encoded(data) + "\n", encoding="utf-8", newline="\n")


def distance_squared(point, first, last):
    dx, dy = last[0] - first[0], last[1] - first[1]
    px, py = point[0] - first[0], point[1] - first[1]
    span = dx * dx + dy * dy
    along = min(1, max(0, (px * dx + py * dy) / span)) if span else 0
    return (px - along * dx) ** 2 + (py - along * dy) ** 2


def simplify(points, tolerance):
    first, last = points[0], points[-1]
    if len(points) <= 2:
        return points
    distance, index = max(
        (distance_squared(point, first, last), i)
        for i, point in enumerate(points[1:-1], start=1)
    )
    if distance <= tolerance ** 2:
        return [first, last]
    return simplify(points[:index + 1], tolerance)[:-1] + simplify(points[index:], tolerance)


def polygons(geometry):
    coordinates = geometry["coordinates"]
    return [coordinates] if geometry["type"] == "Polygon" else coordinates


def lines(geometry):
    coordinates = geometry["coordinates"]
    return [coordinates] if geometry["type"] == "LineString" else coordinates


def ring_area(ring):
    return abs(sum(x * v - u * y for (x, y), (u, v) in zip(ring, ring[1:]))) / 2


def build_topology(directory):
    arcs = []

    def add_arc(points, closed=False):
        quantized = []
        for x, y in simplify(points, 0.035):
            point = [round(x * SCALE), round(y * SCALE)]
            if not quantized or quantized[-1] != point:
                quantized.append(point)
        if len(quantized) < (4 if closed else 2):
            return None
        arc = [quantized[0]]
        arc.extend([x - u, y - v] for (u, v), (x, y) in zip(quantized, quantized[1:]))
        arcs.append(arc)
        return [len(arcs) - 1]

    land = []
    for feature in features(directory, "land"):
        for polygon in polygons(feature["geometry"]):
            exterior = add_arc(polygon[0], closed=True)
            if exterior:
                holes = [arc for ring in polygon[1:] if (arc := add_arc(ring, closed=True))]
                land.append([exterior, *holes])

    def encode_lines(layer, maximum_zoom):
        return [
            arc for feature in features(directory, layer)
            if feature["geometry"] and feature["properties"]["MIN_ZOOM"] <= maximum_zoom
            for line in lines(feature["geometry"]) if (arc := add_arc(line))
        ]

    countries = encode_lines("borders", 6)
    provinces = encode_lines("region_borders", 6)
    return {
        "type": "Topology",
        "transform": {"scale": [1 / SCALE, 1 / SCALE], "translate": [0, 0]},
        "objects": {
            "land": {"type": "MultiPolygon", "arcs": land},
            "countries": {"type": "MultiLineString", "arcs": countries},
            "provinces": {"type": "MultiLineString", "arcs": provinces},
        },
        "arcs": arcs,
    }


def label_rows(directory, layer, x_key, y_key, iso_key, name_key, minimum_area):
    rows = []
    for feature in features(directory, layer):
        p = feature["properties"]
        x, y, name = p.get(x_key), p.get(y_key), p.get(name_key) or p.get("name")
        if x is None or y is None or not name or not feature["geometry"]:
            continue
        area = sum(ring_area(polygon[0]) for polygon in polygons(feature["geometry"]))
        if area >= minimum_area:
            rows.append([round(area, 2), round(x, 2), round(y, 2), name, p.get(iso_key) or ""])
    return sorted(rows, key=lambda row: row[0], reverse=True)


def update_cities(directory):
    cities, ranking = [], []
    for feature in features(directory, "cities"):
        p = feature["properties"]
        identifier = str(p["NE_ID"])
        english = p["NAME_EN"] or p["NAME"]
        chinese = p["NAME_ZH"] or english
        cities.append([identifier, chinese, english, p["ISO_A2"], round(p["LATITUDE"], 2), round(p["LONGITUDE"], 2)])
        ranking.append((p["SCALERANK"], -p["POP_MAX"], identifier))
    (SOURCE / "cities.js").write_text(
        "const capsuleCities = [\n" + ",\n".join(map(encoded, cities)) + "\n];\n",
        encoding="utf-8",
        newline="\n",
    )
    write_json("city-order.json", [identifier for _, _, identifier in sorted(ranking)])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("geojson_directory", type=Path)
    directory = parser.parse_args().geojson_directory
    update_cities(directory)
    write_json("boundaries.json", build_topology(directory))
    write_json("map-labels.json", {
        "countries": label_rows(directory, "countries", "LABEL_X", "LABEL_Y", "ISO_A2", "NAME", 0.01),
        "regions": label_rows(directory, "regions", "longitude", "latitude", "iso_a2", "name_zh", 0.1),
    })


if __name__ == "__main__":
    main()
