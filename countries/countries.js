(function () {
  "use strict";

  var WORLD_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json";
  var STORAGE_KEY = "countriesVisited.v1";
  var PLANNED_STORAGE_KEY = "countriesPlanned.v1";
  var KRISTJAN_IDS = new Set([
    "233", // Estonia
    "428", // Latvia
    "246", // Finland
    "752", // Sweden
    "643", // Russia
    "804", // Ukraine
    "051", // Armenia
    "300", // Greece
    "203", // Czechia
    "276", // Germany
    "380", // Italy
    "442"  // Luxembourg
  ]);
  var MAP_WIDTH = 960;
  var MAP_HEIGHT = 500;
  var RUSSIA_ID = "643";
  var UKRAINE_ID = "804";
  var CRIMEA_POINT = [34.1, 44.95];
  var CYPRUS_ID = "196";
  var NORTHERN_CYPRUS_NAME = "N. Cyprus";

  var DEFAULT_MINE_HINT = "Click a country once for visited, twice for planned, and a third time to clear.";
  var DEFAULT_KRISTJAN_HINT = "Hover a country to see its name.";

  var tabMine = document.getElementById("tabMine");
  var tabKristjan = document.getElementById("tabKristjan");
  var panelMine = document.getElementById("panelMine");
  var panelKristjan = document.getElementById("panelKristjan");
  var tabs = [tabMine, tabKristjan];

  var statusMessage = document.getElementById("statusMessage");
  var errorMessage = document.getElementById("errorMessage");
  var errorText = document.getElementById("errorText");
  var retryButton = document.getElementById("retryButton");

  var mineCount = document.getElementById("mineCount");
  var mineMapEl = document.getElementById("mineMap");
  var mineHover = document.getElementById("mineHover");
  var mineList = document.getElementById("mineList");
  var countrySearch = document.getElementById("countrySearch");
  var visitedOnly = document.getElementById("visitedOnly");
  var clearButton = document.getElementById("clearButton");

  var kristjanCount = document.getElementById("kristjanCount");
  var kristjanMapEl = document.getElementById("kristjanMap");
  var kristjanHover = document.getElementById("kristjanHover");
  var kristjanList = document.getElementById("kristjanList");

  var tooltip = document.getElementById("mapTooltip");

  var countries = [];
  var visitedMine = loadKeys(STORAGE_KEY);
  var plannedMine = loadKeys(PLANNED_STORAGE_KEY);
  var mapControllers = {};

  function featureKey(feature) {
    if (feature.id !== undefined && feature.id !== null && String(feature.id) !== "") {
      return String(feature.id);
    }
    return "name:" + feature.properties.name;
  }

  function loadKeys(storageKey) {
    try {
      var raw = window.localStorage.getItem(storageKey);
      if (!raw) {
        return new Set();
      }
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return new Set();
      }
      return new Set(parsed.map(String));
    } catch (err) {
      return new Set();
    }
  }

  function saveMine() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(visitedMine)));
      window.localStorage.setItem(PLANNED_STORAGE_KEY, JSON.stringify(Array.from(plannedMine)));
    } catch (err) {
      // Ignore storage write errors in restricted browsing contexts.
    }
  }

  function formatSummary(count, total, planned) {
    var noun = count === 1 ? "country" : "countries";
    var pct = total > 0 ? Math.round((count / total) * 100) : 0;
    var text = count + " " + noun + ", " + pct + "% of the world";
    return planned ? text + ", " + planned + " planned" : text;
  }

  function activateTab(selectedTab) {
    tabs.forEach(function (tab) {
      var isSelected = tab === selectedTab;
      tab.setAttribute("aria-selected", isSelected ? "true" : "false");
      tab.setAttribute("tabindex", isSelected ? "0" : "-1");
      var panelId = tab.getAttribute("aria-controls");
      var panel = document.getElementById(panelId);
      if (panel) {
        panel.hidden = !isSelected;
      }
    });
    hideTooltip();
  }

  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () {
      activateTab(tab);
    });

    tab.addEventListener("keydown", function (event) {
      var nextIndex = null;
      if (event.key === "ArrowRight") {
        nextIndex = (index + 1) % tabs.length;
      } else if (event.key === "ArrowLeft") {
        nextIndex = (index - 1 + tabs.length) % tabs.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = tabs.length - 1;
      }
      if (nextIndex !== null) {
        event.preventDefault();
        tabs[nextIndex].focus();
        activateTab(tabs[nextIndex]);
      }
    });
  });

  function showTooltip(text, event) {
    tooltip.textContent = text;
    tooltip.hidden = false;
    positionTooltip(event);
  }

  function positionTooltip(event) {
    var offset = 12;
    var left = event.clientX + offset;
    var top = event.clientY + offset;
    var rect = tooltip.getBoundingClientRect();
    if (left + rect.width > window.innerWidth - 8) {
      left = Math.max(8, event.clientX - rect.width - offset);
    }
    if (top + rect.height > window.innerHeight - 8) {
      top = Math.max(8, event.clientY - rect.height - offset);
    }
    tooltip.style.left = left + "px";
    tooltip.style.top = top + "px";
  }

  function hideTooltip() {
    tooltip.hidden = true;
  }

  function buildMap(options) {
    var container = options.container;
    var interactive = options.interactive;
    var visitedSet = options.visitedSet;
    var plannedSet = options.plannedSet || new Set();
    var hoverEl = options.hoverEl;
    var defaultHint = options.defaultHint;
    var onToggle = options.onToggle;

    function stateLabel(key) {
      if (visitedSet.has(key)) {
        return " (visited)";
      }
      return plannedSet.has(key) ? " (planned)" : "";
    }

    function pressedState(key) {
      if (visitedSet.has(key)) {
        return "true";
      }
      return plannedSet.has(key) ? "mixed" : "false";
    }

    container.textContent = "";
    container.classList.toggle("mapInteractive", interactive);
    container.classList.toggle("mapReadonly", !interactive);

    var svg = d3.select(container)
      .append("svg")
      .attr("viewBox", "0 0 " + MAP_WIDTH + " " + MAP_HEIGHT)
      .attr("role", interactive ? "group" : "img")
      .attr("aria-label", container.getAttribute("data-map-label") || "World map");

    var layer = svg.append("g");

    var projection = d3.geoNaturalEarth1()
      .fitExtent(
        [[12, 12], [MAP_WIDTH - 12, MAP_HEIGHT - 12]],
        { type: "Sphere" }
      );
    var path = d3.geoPath(projection);

    layer.append("path")
      .datum({ type: "Sphere" })
      .attr("class", "mapSphere")
      .attr("d", path);

    var paths = layer.selectAll("path.countryPath")
      .data(countries, function (d) { return d.key; })
      .enter()
      .append("path")
      .attr("class", "countryPath")
      .classed("visited", function (d) { return visitedSet.has(d.key); })
      .classed("planned", function (d) { return plannedSet.has(d.key); })
      .attr("d", function (d) { return path(d.feature); })
      .attr("data-key", function (d) { return d.key; })
      .on("mouseenter", function (event, d) {
        hoverEl.textContent = d.name + stateLabel(d.key);
        showTooltip(d.name, event);
      })
      .on("mousemove", function (event) {
        positionTooltip(event);
      })
      .on("mouseleave", function () {
        hoverEl.textContent = defaultHint;
        hideTooltip();
      });

    if (interactive) {
      paths
        .attr("tabindex", "0")
        .attr("role", "button")
        .attr("aria-label", function (d) { return d.name; })
        .attr("aria-pressed", function (d) { return pressedState(d.key); })
        .on("click", function (event, d) {
          if (event.defaultPrevented) {
            return;
          }
          onToggle(d.key);
          hoverEl.textContent = d.name + stateLabel(d.key);
        })
        .on("keydown", function (event, d) {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onToggle(d.key);
            hoverEl.textContent = d.name + stateLabel(d.key);
          }
        })
        .on("focus", function (event, d) {
          hoverEl.textContent = d.name + stateLabel(d.key);
        })
        .on("blur", function () {
          hoverEl.textContent = defaultHint;
        });
    }

    var zoom = d3.zoom()
      .scaleExtent([1, 8])
      .translateExtent([[0, 0], [MAP_WIDTH, MAP_HEIGHT]])
      .on("zoom", function (event) {
        layer.attr("transform", event.transform);
      });

    svg.call(zoom);

    return {
      updateVisited: function () {
        paths
          .classed("visited", function (d) { return visitedSet.has(d.key); })
          .classed("planned", function (d) { return plannedSet.has(d.key); });
        if (interactive) {
          paths.attr("aria-pressed", function (d) { return pressedState(d.key); });
        }
      },
      highlight: function (key) {
        paths.classed("highlighted", function (d) { return d.key === key; });
      },
      zoomIn: function () {
        svg.transition().duration(200).call(zoom.scaleBy, 1.5);
      },
      zoomOut: function () {
        svg.transition().duration(200).call(zoom.scaleBy, 1 / 1.5);
      },
      resetZoom: function () {
        svg.transition().duration(200).call(zoom.transform, d3.zoomIdentity);
      }
    };
  }

  function updateMineSummary() {
    mineCount.textContent = formatSummary(visitedMine.size, countries.length, plannedMine.size);
    clearButton.disabled = visitedMine.size === 0 && plannedMine.size === 0;
  }

  function cycleCountry(key) {
    if (visitedMine.has(key)) {
      visitedMine.delete(key);
      plannedMine.add(key);
    } else if (plannedMine.has(key)) {
      plannedMine.delete(key);
    } else {
      visitedMine.add(key);
    }
    saveMine();
    if (mapControllers.mine) {
      mapControllers.mine.updateVisited();
    }
    updateMineSummary();
    syncMineListItem(key);
    if (visitedOnly.checked) {
      renderMineList();
    }
  }

  function syncMineListItem(key) {
    var checkbox = mineList.querySelector('input[data-key="' + cssEscape(key) + '"]');
    if (!checkbox) {
      return;
    }
    var label = checkbox.parentElement;
    if (label) {
      applyListState(label, checkbox, key);
    }
  }

  function applyListState(label, checkbox, key) {
    var isVisited = visitedMine.has(key);
    var isPlanned = plannedMine.has(key);
    checkbox.checked = isVisited;
    checkbox.indeterminate = isPlanned;
    label.classList.toggle("visitedLabel", isVisited);
    label.classList.toggle("plannedLabel", isPlanned);
  }

  function cssEscape(value) {
    return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  }

  function renderMineList() {
    var query = countrySearch.value.trim().toLowerCase();
    var onlyVisited = visitedOnly.checked;
    var fragment = document.createDocumentFragment();
    var shown = 0;

    countries.forEach(function (country) {
      var isVisited = visitedMine.has(country.key);
      if (onlyVisited && !isVisited) {
        return;
      }
      if (query && country.nameLower.indexOf(query) === -1) {
        return;
      }
      shown += 1;

      var li = document.createElement("li");
      var label = document.createElement("label");

      var input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("data-key", country.key);
      applyListState(label, input, country.key);
      input.addEventListener("change", function () {
        cycleCountry(country.key);
      });

      label.addEventListener("mouseenter", function () {
        if (mapControllers.mine) {
          mapControllers.mine.highlight(country.key);
        }
      });
      label.addEventListener("mouseleave", function () {
        if (mapControllers.mine) {
          mapControllers.mine.highlight(null);
        }
      });

      label.appendChild(input);
      label.appendChild(document.createTextNode(country.name));
      li.appendChild(label);
      fragment.appendChild(li);
    });

    mineList.textContent = "";
    if (shown === 0) {
      var empty = document.createElement("li");
      empty.className = "emptyNote";
      empty.textContent = onlyVisited && visitedMine.size === 0
        ? "No countries marked as visited yet."
        : "No matching countries.";
      mineList.appendChild(empty);
      return;
    }
    mineList.appendChild(fragment);
  }

  function renderKristjanList() {
    kristjanList.textContent = "";
    var visitedList = countries.filter(function (c) {
      return KRISTJAN_IDS.has(c.key);
    });

    kristjanCount.textContent = formatSummary(visitedList.length, countries.length, 0);

    visitedList.forEach(function (country) {
      var li = document.createElement("li");
      li.textContent = country.name;
      li.addEventListener("mouseenter", function () {
        if (mapControllers.kristjan) {
          mapControllers.kristjan.highlight(country.key);
        }
      });
      li.addEventListener("mouseleave", function () {
        if (mapControllers.kristjan) {
          mapControllers.kristjan.highlight(null);
        }
      });
      kristjanList.appendChild(li);
    });
  }

  countrySearch.addEventListener("input", renderMineList);
  visitedOnly.addEventListener("change", renderMineList);

  clearButton.addEventListener("click", function () {
    if (visitedMine.size === 0 && plannedMine.size === 0) {
      return;
    }
    if (!window.confirm("Clear all visited and planned countries?")) {
      return;
    }
    visitedMine.clear();
    plannedMine.clear();
    saveMine();
    if (mapControllers.mine) {
      mapControllers.mine.updateVisited();
    }
    updateMineSummary();
    renderMineList();
  });

  document.querySelectorAll("[data-zoom]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var mapKey = btn.getAttribute("data-map");
      var action = btn.getAttribute("data-zoom");
      var ctrl = mapControllers[mapKey];
      if (!ctrl) {
        return;
      }
      if (action === "in") {
        ctrl.zoomIn();
      } else if (action === "out") {
        ctrl.zoomOut();
      } else if (action === "reset") {
        ctrl.resetZoom();
      }
    });
  });

  function showError(message) {
    statusMessage.hidden = true;
    errorText.textContent = message;
    errorMessage.hidden = false;
  }

  function pruneUnknownSavedKeys() {
    var validKeys = new Set(countries.map(function (c) { return c.key; }));
    var changed = false;
    [visitedMine, plannedMine].forEach(function (set) {
      Array.from(set).forEach(function (key) {
        if (!validKeys.has(key)) {
          set.delete(key);
          changed = true;
        }
      });
    });
    if (changed) {
      saveMine();
    }
  }

  function assignCrimeaToUkraine(topology) {
    var geometries = topology.objects.countries.geometries;
    var russia = geometries.find(function (g) { return String(g.id) === RUSSIA_ID; });
    var ukraine = geometries.find(function (g) { return String(g.id) === UKRAINE_ID; });
    if (!russia || !ukraine || russia.type !== "MultiPolygon") {
      return;
    }
    var index = russia.arcs.findIndex(function (polygon) {
      var feature = window.topojson.feature(topology, { type: "Polygon", arcs: polygon });
      return d3.geoContains(feature, CRIMEA_POINT);
    });
    if (index === -1) {
      return;
    }
    var crimea = { type: "Polygon", arcs: russia.arcs[index] };
    russia.arcs.splice(index, 1);
    var merged = window.topojson.mergeArcs(topology, [ukraine, crimea]);
    ukraine.type = merged.type;
    ukraine.arcs = merged.arcs;
  }

  function mergeNorthernCyprusIntoCyprus(topology) {
    var geometries = topology.objects.countries.geometries;
    var cyprus = geometries.find(function (g) { return String(g.id) === CYPRUS_ID; });
    var index = geometries.findIndex(function (g) {
      return g.properties && g.properties.name === NORTHERN_CYPRUS_NAME;
    });
    if (!cyprus || index === -1) {
      return;
    }
    var merged = window.topojson.mergeArcs(topology, [cyprus, geometries[index]]);
    cyprus.type = merged.type;
    cyprus.arcs = merged.arcs;
    geometries.splice(index, 1);
  }

  function loadMapData() {
    errorMessage.hidden = true;
    statusMessage.hidden = false;
    statusMessage.textContent = "Loading world map...";

    if (typeof window.d3 === "undefined" || typeof window.topojson === "undefined") {
      showError("Could not load map libraries from the CDN. Check your internet connection and try again.");
      return;
    }

    fetch(WORLD_URL)
      .then(function (response) {
        if (!response.ok) {
          throw new Error("HTTP " + response.status);
        }
        return response.json();
      })
      .then(function (topology) {
        if (!topology || !topology.objects || !topology.objects.countries) {
          throw new Error("Unexpected map data format");
        }
        assignCrimeaToUkraine(topology);
        mergeNorthernCyprusIntoCyprus(topology);
        var geo = window.topojson.feature(topology, topology.objects.countries);
        countries = geo.features
          .map(function (feature) {
            var name = feature.properties && feature.properties.name
              ? String(feature.properties.name)
              : "Unknown";
            return {
              key: featureKey(feature),
              name: name,
              nameLower: name.toLowerCase(),
              feature: feature
            };
          })
          .sort(function (a, b) {
            return a.name.localeCompare(b.name);
          });

        pruneUnknownSavedKeys();

        mapControllers.mine = buildMap({
          container: mineMapEl,
          interactive: true,
          visitedSet: visitedMine,
          plannedSet: plannedMine,
          hoverEl: mineHover,
          defaultHint: DEFAULT_MINE_HINT,
          onToggle: cycleCountry
        });

        mapControllers.kristjan = buildMap({
          container: kristjanMapEl,
          interactive: false,
          visitedSet: KRISTJAN_IDS,
          hoverEl: kristjanHover,
          defaultHint: DEFAULT_KRISTJAN_HINT,
          onToggle: null
        });

        updateMineSummary();
        renderMineList();
        renderKristjanList();
        statusMessage.hidden = true;
      })
      .catch(function (err) {
        showError("Could not load the world map data (" + err.message + "). Check your connection and try again.");
      });
  }

  retryButton.addEventListener("click", function () {
    if (typeof window.d3 === "undefined" || typeof window.topojson === "undefined") {
      window.location.reload();
      return;
    }
    loadMapData();
  });

  loadMapData();
})();
