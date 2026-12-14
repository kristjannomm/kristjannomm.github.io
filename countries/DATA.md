# Geographic Data

`regions.geojson` is generated from Natural Earth 1:10m Admin 1 and 1:50m Admin 0 GeoJSON. Natural Earth data is public domain; attribution is appreciated. Sources:

- https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_10m_admin_1_states_provinces.geojson
- https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_50m_admin_0_countries.geojson

The region catalog includes features whose parent is classified as Europe by Natural Earth, plus Cyprus, and whose representative point is within longitude -32 to 65 and latitude 34 to 82. This includes European regions and excludes overseas territories. Municipalities, republican cities, and city-level subdivisions are removed outside countries that are dissolved to a broader region. France, Italy, Spain, Latvia, Malta, North Macedonia, and the UK are dissolved by Natural Earth's `region` field; all UK administrative levels are combined into 16 consistent regions. This leaves five Latvian regions instead of 119 municipality/city features. All geometries are simplified with Shapely's topology-preserving simplification at 0.02 degrees and coordinates are rounded to four decimal places. Parent codes use Natural Earth's `ADM0_A3`; parent map keys use the corresponding world-atlas numeric country ID. Kosovo, Åland, France, and Norway use explicit crosswalk exceptions because their Natural Earth codes differ from the map's numeric identifiers.

The city catalog is a curated set of major international destinations with manually maintained coordinates and parent country codes. Cities are point locations; selecting Hong Kong derives China as its parent country.

To regenerate regions, install the data-only dependency, download the source files, and run:

```sh
python3 -m pip install -r countries/requirements-data.txt
python3 countries/build_regions.py /path/to/ne_10m_admin_1_states_provinces.geojson /path/to/ne_50m_admin_0_countries.geojson
```
