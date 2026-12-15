import argparse
import json
import re
from pathlib import Path
from typing import Any

from shapely.geometry import mapping, shape
from shapely.ops import unary_union

INCLUDED_NON_EUROPE_ALPHA3 = {"CYP"}
REGION_GROUPING_CODES = {"ESP", "FRA", "GBR", "ITA", "LVA", "MKD", "MLT"}
LOWER_LEVEL_TYPES = {
    "city",
    "commune|municipality",
    "municipality",
    "republican city",
}
PARENT_OVERRIDES = {
    "Aland": ("FIN", "246"),
    "Kosovo": ("KOS", "name:Kosovo"),
}


def round_coordinates(value: Any) -> Any:
    if isinstance(value, (list, tuple)):
        if value and isinstance(value[0], (int, float)):
            return [round(coordinate, 4) for coordinate in value]
        return [round_coordinates(item) for item in value]
    return value


def build_regions(
    admin1_path: Path,
    countries_path: Path,
    output_path: Path,
    simplify_tolerance: float,
) -> None:
    admin1 = json.loads(admin1_path.read_text(encoding="utf-8"))
    country_data = json.loads(countries_path.read_text(encoding="utf-8"))
    numeric_by_alpha3 = {
        country["ADM0_A3"]: country["ISO_N3"]
        for feature in country_data["features"]
        if (country := feature["properties"]).get("ISO_N3") not in (None, "-99")
    }
    numeric_by_alpha3.update({"FRA": "250", "NOR": "578"})
    european_codes = {
        country["ADM0_A3"]
        for feature in country_data["features"]
        if (country := feature["properties"]).get("CONTINENT") == "Europe"
    } | INCLUDED_NON_EUROPE_ALPHA3

    regions = {}
    for source_feature in admin1["features"]:
        source_properties = source_feature["properties"]
        source_parent_code = source_properties.get("adm0_a3")
        if source_parent_code not in european_codes:
            continue
        longitude = source_properties.get("longitude")
        latitude = source_properties.get("latitude")
        if longitude is None or latitude is None:
            continue
        if not (-32 <= longitude <= 65 and 34 <= latitude <= 82):
            continue

        source_parent_name = source_properties["admin"]
        parent_code, parent_key = PARENT_OVERRIDES.get(
            source_parent_name,
            (
                source_parent_code,
                numeric_by_alpha3.get(source_parent_code, "name:" + source_parent_name),
            ),
        )
        source_type = str(source_properties.get("type_en") or source_properties.get("type") or "")
        normalized_type = source_type.casefold()
        if normalized_type in LOWER_LEVEL_TYPES and (
            source_parent_code not in REGION_GROUPING_CODES or not source_properties.get("region")
        ):
            continue
        region_code = source_properties.get("iso_3166_2")
        fallback_code = source_properties.get("m1_code") or source_properties["name"]
        group_name = source_properties.get("region")
        if source_parent_code in REGION_GROUPING_CODES and group_name:
            group_slug = re.sub(r"[^a-z0-9]+", "-", group_name.casefold()).strip("-")
            region_key = parent_code + ":region:" + group_slug
            feature_id = parent_code + "-region-" + group_slug
            display_name = group_name
            region_code = feature_id
            output_type = "Region"
        else:
            region_key = parent_code + ":" + (region_code or fallback_code)
            feature_id = region_code or source_properties.get("m1_code") or fallback_code
            display_name = source_properties.get("name_en") or source_properties["name"]
            output_type = source_type
        region = regions.setdefault(
            region_key,
            {
                "id": feature_id,
                "name": display_name,
                "parentCode": parent_code,
                "parentKey": parent_key,
                "regionCode": region_code,
                "type": output_type,
                "geometries": [],
            },
        )
        region["geometries"].append(shape(source_feature["geometry"]))

    features = []
    for region in regions.values():
        geometry = unary_union(region["geometries"])
        geometry = geometry.simplify(simplify_tolerance, preserve_topology=True)
        if not geometry.is_valid:
            geometry = geometry.buffer(0)
        geometry_data = mapping(geometry)
        geometry_data["coordinates"] = round_coordinates(geometry_data["coordinates"])
        features.append(
            {
                "type": "Feature",
                "id": region["id"],
                "properties": {
                    "name": region["name"],
                    "parentCode": region["parentCode"],
                    "parentKey": region["parentKey"],
                    "regionCode": region["regionCode"],
                    "type": region["type"],
                },
                "geometry": geometry_data,
            }
        )

    output = {
        "type": "FeatureCollection",
        "name": "Natural Earth Admin 1 regions in Europe",
        "features": features,
    }
    output_path.write_text(
        json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print("Regions:", len(features))
    print("Parent countries:", len({feature["properties"]["parentCode"] for feature in features}))
    print("Bytes:", output_path.stat().st_size)
    print("Tolerance:", simplify_tolerance)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("admin1", type=Path)
    parser.add_argument("countries", type=Path)
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).with_name("regions.geojson"),
    )
    parser.add_argument("--simplify-tolerance", type=float, default=0.02)
    arguments = parser.parse_args()
    build_regions(
        arguments.admin1,
        arguments.countries,
        arguments.output,
        arguments.simplify_tolerance,
    )


if __name__ == "__main__":
    main()
