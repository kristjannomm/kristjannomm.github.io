(function () {
  "use strict";

  var WORLD_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json";
  var REGIONS_URL = "regions.geojson";
  var CITIES_URL = "cities.json";
  var STORAGE_KEY = "countriesVisited.v1";
  var PLANNED_STORAGE_KEY = "countriesPlanned.v1";
  var DESTINATION_VISITED_KEY = "destinationsVisited.v1";
  var DESTINATION_PLANNED_KEY = "destinationsPlanned.v1";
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

  var MINE_HINT_KEY = "countries.mineHint";
  var KRISTJAN_HINT_KEY = "countries.kristjanHint";
  var DESTINATIONS_HINT_KEY = "countries.destinationHint";

  var tabMine = document.getElementById("tabMine");
  var tabKristjan = document.getElementById("tabKristjan");
  var tabDestinations = document.getElementById("tabDestinations");
  var tabs = [tabMine, tabKristjan, tabDestinations];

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
  var destinationCount = document.getElementById("destinationCount");
  var destinationsMapEl = document.getElementById("destinationsMap");
  var destinationsHover = document.getElementById("destinationsHover");
  var destinationSearch = document.getElementById("destinationSearch");
  var destinationType = document.getElementById("destinationType");
  var destinationsList = document.getElementById("destinationsList");
  var clearDestinationsButton = document.getElementById("clearDestinationsButton");

  var tooltip = document.getElementById("mapTooltip");

  var countries = [];
  var destinations = [];
  var visitedMine = loadKeys(STORAGE_KEY);
  var plannedMine = loadKeys(PLANNED_STORAGE_KEY);
  var destinationVisited = loadKeys(DESTINATION_VISITED_KEY);
  var destinationPlanned = loadKeys(DESTINATION_PLANNED_KEY);
  var derivedVisited = new Set();
  var derivedPlanned = new Set();
  var mapControllers = {};
  var currentErrorKey = null;
  var currentErrorParams = null;

  function t(key, params) {
    return window.siteI18n ? window.siteI18n.t(key, params) : key;
  }

  function activeLocale() {
    return window.siteI18n ? window.siteI18n.getLocale() : "en";
  }

  function countryDisplayName(country) {
    if (/^\d+$/.test(country.key) && typeof Intl.DisplayNames === "function") {
      try {
        var localized = new Intl.DisplayNames([activeLocale()], { type: "region" }).of(country.key);
        if (localized && localized !== country.key) {
          return localized;
        }
      } catch {
        // Fall back to the source name for unsupported region codes.
      }
    }
    return country.rawName;
  }

  function refreshCountryNames() {
    countries.forEach(function (country) {
      country.name = countryDisplayName(country);
      country.nameLower = country.name.toLocaleLowerCase(activeLocale());
    });
  }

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
    } catch {
      return new Set();
    }
  }

  function saveMine() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(visitedMine)));
      window.localStorage.setItem(PLANNED_STORAGE_KEY, JSON.stringify(Array.from(plannedMine)));
    } catch {
      // Ignore storage write errors in restricted browsing contexts.
    }
  }

  function formatSummary(count, total, planned) {
    var noun = count === 1 ? t("countries.countryOne") : t("countries.countryMany");
    var pct = total > 0 ? Math.round((count / total) * 100) : 0;
    var text = t("countries.countryCount", { count: count, noun: noun, percent: pct });
    return planned ? text + t("countries.plannedCount", { count: planned }) : text;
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
    var derivedVisitedSet = options.derivedVisitedSet || new Set();
    var derivedPlannedSet = options.derivedPlannedSet || new Set();
    var hoverEl = options.hoverEl;
    var defaultHint = options.defaultHint;
    var onToggle = options.onToggle;

    function stateLabel(key) {
      if (visitedSet.has(key) || derivedVisitedSet.has(key)) {
        return " (" + t("countries.visited") + ")";
      }
      return plannedSet.has(key) || derivedPlannedSet.has(key)
        ? " (" + t("countries.planned") + ")"
        : "";
    }

    function pressedState(key) {
      if (visitedSet.has(key)) {
        return "true";
      }
      return plannedSet.has(key) || derivedVisitedSet.has(key) || derivedPlannedSet.has(key)
        ? "mixed"
        : "false";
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
      .classed("visited", function (d) {
        return visitedSet.has(d.key) || derivedVisitedSet.has(d.key);
      })
      .classed("planned", function (d) {
        return !visitedSet.has(d.key) && !derivedVisitedSet.has(d.key) &&
          (plannedSet.has(d.key) || derivedPlannedSet.has(d.key));
      })
      .classed("derivedVisited", function (d) {
        return !visitedSet.has(d.key) && derivedVisitedSet.has(d.key);
      })
      .classed("derivedPlanned", function (d) {
        return !visitedSet.has(d.key) && !plannedSet.has(d.key) &&
          !derivedVisitedSet.has(d.key) && derivedPlannedSet.has(d.key);
      })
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
        hoverEl.textContent = t(defaultHint);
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
          hoverEl.textContent = t(defaultHint);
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
          .classed("visited", function (d) {
            return visitedSet.has(d.key) || derivedVisitedSet.has(d.key);
          })
          .classed("planned", function (d) {
            return !visitedSet.has(d.key) && !derivedVisitedSet.has(d.key) &&
              (plannedSet.has(d.key) || derivedPlannedSet.has(d.key));
          })
          .classed("derivedVisited", function (d) {
            return !visitedSet.has(d.key) && derivedVisitedSet.has(d.key);
          })
          .classed("derivedPlanned", function (d) {
            return !visitedSet.has(d.key) && !plannedSet.has(d.key) &&
              !derivedVisitedSet.has(d.key) && derivedPlannedSet.has(d.key);
          });
        if (interactive) {
          paths.attr("aria-pressed", function (d) { return pressedState(d.key); });
        }
      },
      updateLabels: function () {
        paths
          .attr("aria-label", function (d) { return d.name + stateLabel(d.key); })
          .on("mouseenter", function (event, d) {
            hoverEl.textContent = d.name + stateLabel(d.key);
            showTooltip(d.name, event);
          });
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

  function updateDerivedCountryStates() {
    derivedVisited.clear();
    derivedPlanned.clear();
    destinations.forEach(function (destination) {
      if (destinationVisited.has(destination.key)) {
        derivedVisited.add(destination.parentKey);
      } else if (destinationPlanned.has(destination.key)) {
        derivedPlanned.add(destination.parentKey);
      }
    });
    derivedVisited.forEach(function (key) {
      derivedPlanned.delete(key);
    });
  }

  function saveDestinations() {
    try {
      window.localStorage.setItem(DESTINATION_VISITED_KEY, JSON.stringify(Array.from(destinationVisited)));
      window.localStorage.setItem(DESTINATION_PLANNED_KEY, JSON.stringify(Array.from(destinationPlanned)));
    } catch {
      // Ignore storage write errors in restricted browsing contexts.
    }
  }

  function updateDestinationSummary() {
    destinationCount.textContent = t("countries.destinationCount", {
      visited: destinationVisited.size,
      planned: destinationPlanned.size
    });
    clearDestinationsButton.disabled = destinationVisited.size === 0 && destinationPlanned.size === 0;
  }

  function applyDestinationListState(label, input, key) {
    var isVisited = destinationVisited.has(key);
    var isPlanned = destinationPlanned.has(key);
    input.checked = isVisited;
    input.indeterminate = isPlanned;
    label.classList.toggle("visitedLabel", isVisited);
    label.classList.toggle("plannedLabel", isPlanned);
  }

  function renderDestinationList() {
    var query = destinationSearch.value.trim().toLocaleLowerCase(activeLocale());
    var typeFilter = destinationType.value;
    var fragment = document.createDocumentFragment();
    var shown = 0;

    destinations.forEach(function (destination) {
      if (typeFilter !== "all" && destination.kind !== typeFilter) {
        return;
      }
      var labelText = destinationLabel(destination);
      if (query && labelText.toLocaleLowerCase(activeLocale()).indexOf(query) === -1) {
        return;
      }
      shown += 1;

      var li = document.createElement("li");
      var label = document.createElement("label");
      var input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("data-key", destination.key);
      input.setAttribute("aria-label", t("countries.markLocation", { name: labelText }));
      applyDestinationListState(label, input, destination.key);
      input.addEventListener("change", function () {
        cycleDestination(destination.key);
      });
      label.addEventListener("mouseenter", function () {
        if (mapControllers.destinations) {
          mapControllers.destinations.highlight(destination.key);
        }
      });
      label.addEventListener("mouseleave", function () {
        if (mapControllers.destinations) {
          mapControllers.destinations.highlight(null);
        }
      });

      var kind = document.createElement("span");
      kind.className = "locationKind";
      kind.textContent = t(destination.kind === "region" ? "countries.regions" : "countries.cities");
      label.appendChild(input);
      label.appendChild(document.createTextNode(labelText + " "));
      label.appendChild(kind);
      li.appendChild(label);
      fragment.appendChild(li);
    });

    destinationsList.textContent = "";
    if (shown === 0) {
      var empty = document.createElement("li");
      empty.className = "emptyNote";
      empty.textContent = t("countries.noDestinations");
      destinationsList.appendChild(empty);
      return;
    }
    destinationsList.appendChild(fragment);
  }

  function cycleDestination(key) {
    if (destinationVisited.has(key)) {
      destinationVisited.delete(key);
      destinationPlanned.add(key);
    } else if (destinationPlanned.has(key)) {
      destinationPlanned.delete(key);
    } else {
      destinationVisited.add(key);
    }
    saveDestinations();
    updateDerivedCountryStates();
    if (mapControllers.mine) {
      mapControllers.mine.updateVisited();
    }
    if (mapControllers.destinations) {
      mapControllers.destinations.updateVisited();
    }
    updateMineSummary();
    updateDestinationSummary();
    renderDestinationList();
  }

  function countryNameForKey(key) {
    var country = countries.find(function (item) { return item.key === key; });
    return country ? country.name : "";
  }

  function destinationLabel(destination) {
    var countryName = countryNameForKey(destination.parentKey);
    return destination.name + (countryName ? " (" + countryName + ")" : "");
  }

  function destinationStateLabel(key) {
    if (destinationVisited.has(key)) {
      return " (" + t("countries.visited") + ")";
    }
    return destinationPlanned.has(key) ? " (" + t("countries.planned") + ")" : "";
  }

  function parentState(key) {
    if (visitedMine.has(key) || derivedVisited.has(key)) {
      return "visited";
    }
    return plannedMine.has(key) || derivedPlanned.has(key) ? "planned" : "";
  }

  function buildDestinationsMap() {
    destinationsMapEl.textContent = "";
    destinationsMapEl.classList.add("mapInteractive");
    destinationsMapEl.classList.remove("mapReadonly");
    var countryKeysWithRegions = new Set(destinations
      .filter(function (destination) { return destination.kind === "region"; })
      .map(function (destination) { return destination.parentKey; }));

    var svg = d3.select(destinationsMapEl)
      .append("svg")
      .attr("viewBox", "0 0 " + MAP_WIDTH + " " + MAP_HEIGHT)
      .attr("role", "group")
      .attr("aria-label", destinationsMapEl.getAttribute("data-map-label"));
    var layer = svg.append("g");
    var projection = d3.geoNaturalEarth1()
      .fitExtent([[12, 12], [MAP_WIDTH - 12, MAP_HEIGHT - 12]], { type: "Sphere" });
    var path = d3.geoPath(projection);

    layer.append("path")
      .datum({ type: "Sphere" })
      .attr("class", "mapSphere")
      .attr("d", path);

    var countryPaths = layer.selectAll("path.destinationCountry")
      .data(countries, function (d) { return d.key; })
      .enter()
      .append("path")
      .attr("class", "countryPath destinationCountry")
      .classed("countrySelectable", function (d) { return !countryKeysWithRegions.has(d.key); })
      .attr("data-key", function (d) { return d.key; })
      .attr("d", function (d) { return path(d.feature); })
      .on("mouseenter", function (event, d) {
        destinationsHover.textContent = d.name + stateLabelForCountry(d.key);
        showTooltip(d.name, event);
      })
      .on("mousemove", positionTooltip)
      .on("mouseleave", function () {
        destinationsHover.textContent = t(DESTINATIONS_HINT_KEY);
        hideTooltip();
      });

    var selectableCountryPaths = countryPaths
      .filter(function (d) { return !countryKeysWithRegions.has(d.key); })
      .attr("tabindex", "0")
      .attr("role", "button")
      .attr("aria-label", function (d) { return d.name + stateLabelForCountry(d.key); })
      .attr("aria-pressed", function (d) {
        return parentState(d.key) === "visited" ? "true" : parentState(d.key) === "planned" ? "mixed" : "false";
      })
      .on("focus", function (event, d) {
        destinationsHover.textContent = d.name + stateLabelForCountry(d.key);
      })
      .on("blur", function () {
        destinationsHover.textContent = t(DESTINATIONS_HINT_KEY);
      })
      .on("click", function (event, d) {
        if (!event.defaultPrevented) {
          cycleCountry(d.key);
        }
      })
      .on("keydown", function (event, d) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          cycleCountry(d.key);
        }
      });

    var regionPaths = layer.selectAll("path.destinationRegion")
      .data(destinations.filter(function (d) { return d.kind === "region"; }), function (d) { return d.key; })
      .enter()
      .append("path")
      .attr("class", "destinationRegion")
      .attr("data-key", function (d) { return d.key; })
      .attr("d", function (d) { return path(d.feature); });

    var cityMarkers = layer.selectAll("circle.destinationCity")
      .data(destinations.filter(function (d) { return d.kind === "city"; }), function (d) { return d.key; })
      .enter()
      .append("circle")
      .attr("class", "destinationCity")
      .attr("data-key", function (d) { return d.key; })
      .attr("cx", function (d) { return projection(d.coordinates)[0]; })
      .attr("cy", function (d) { return projection(d.coordinates)[1]; })
      .attr("r", 1);

    function stateLabelForCountry(key) {
      if (parentState(key) === "visited") {
        return " (" + t("countries.visited") + ")";
      }
      return parentState(key) === "planned" ? " (" + t("countries.planned") + ")" : "";
    }

    function bindDestinationEvents(selection) {
      selection
        .attr("tabindex", "0")
        .attr("role", "button")
        .attr("aria-label", function (d) { return destinationLabel(d) + destinationStateLabel(d.key); })
        .attr("aria-pressed", function (d) {
          return destinationVisited.has(d.key) ? "true" : destinationPlanned.has(d.key) ? "mixed" : "false";
        })
        .on("mouseenter", function (event, d) {
          destinationsHover.textContent = destinationLabel(d) + destinationStateLabel(d.key);
          showTooltip(destinationLabel(d), event);
        })
        .on("mousemove", positionTooltip)
        .on("mouseleave", function () {
          destinationsHover.textContent = t(DESTINATIONS_HINT_KEY);
          hideTooltip();
        })
        .on("focus", function (event, d) {
          destinationsHover.textContent = destinationLabel(d) + destinationStateLabel(d.key);
        })
        .on("blur", function () {
          destinationsHover.textContent = t(DESTINATIONS_HINT_KEY);
        })
        .on("click", function (event, d) {
          if (!event.defaultPrevented) {
            cycleDestination(d.key);
          }
        })
        .on("keydown", function (event, d) {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            cycleDestination(d.key);
          }
        });
    }

    bindDestinationEvents(regionPaths);
    bindDestinationEvents(cityMarkers);

    var zoom = d3.zoom()
      .scaleExtent([1, 10])
      .translateExtent([[0, 0], [MAP_WIDTH, MAP_HEIGHT]])
      .on("zoom", function (event) {
        layer.attr("transform", event.transform);
      });
    svg.call(zoom);

    var controller = {
      updateVisited: function () {
        countryPaths
          .classed("visited", function (d) { return parentState(d.key) === "visited"; })
          .classed("planned", function (d) { return parentState(d.key) === "planned"; });
        selectableCountryPaths
          .attr("aria-pressed", function (d) {
            return parentState(d.key) === "visited" ? "true" : parentState(d.key) === "planned" ? "mixed" : "false";
          })
          .attr("aria-label", function (d) { return d.name + stateLabelForCountry(d.key); });
        regionPaths
          .classed("parentVisited", function (d) { return parentState(d.parentKey) === "visited"; })
          .classed("parentPlanned", function (d) { return parentState(d.parentKey) === "planned"; })
          .classed("visited", function (d) {
            return destinationVisited.has(d.key) || parentState(d.parentKey) === "visited";
          })
          .classed("planned", function (d) {
            return !destinationVisited.has(d.key) && parentState(d.parentKey) !== "visited" &&
              (destinationPlanned.has(d.key) || parentState(d.parentKey) === "planned");
          })
          .classed("selectedVisited", function (d) { return destinationVisited.has(d.key); })
          .classed("selectedPlanned", function (d) { return destinationPlanned.has(d.key); });
        cityMarkers
          .classed("visited", function (d) { return destinationVisited.has(d.key); })
          .classed("planned", function (d) { return destinationPlanned.has(d.key); });
        [regionPaths, cityMarkers].forEach(function (selection) {
          selection
            .attr("aria-pressed", function (d) {
              return destinationVisited.has(d.key) ? "true" : destinationPlanned.has(d.key) ? "mixed" : "false";
            })
            .attr("aria-label", function (d) {
              return destinationLabel(d) + destinationStateLabel(d.key);
            });
        });
      },
      updateLabels: function () {
        selectableCountryPaths.attr("aria-label", function (d) {
          return d.name + stateLabelForCountry(d.key);
        });
        [regionPaths, cityMarkers].forEach(function (selection) {
          selection.attr("aria-label", function (d) {
            return destinationLabel(d) + destinationStateLabel(d.key);
          });
        });
      },
      highlight: function (key) {
        regionPaths.classed("highlighted", function (d) { return d.key === key; });
        cityMarkers.classed("highlighted", function (d) { return d.key === key; });
      },
      zoomIn: function () { svg.transition().duration(200).call(zoom.scaleBy, 1.5); },
      zoomOut: function () { svg.transition().duration(200).call(zoom.scaleBy, 1 / 1.5); },
      resetZoom: function () { svg.transition().duration(200).call(zoom.transform, d3.zoomIdentity); }
    };
    controller.updateVisited();
    return controller;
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
    if (mapControllers.destinations) {
      mapControllers.destinations.updateVisited();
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
    var query = countrySearch.value.trim().toLocaleLowerCase(activeLocale());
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
        ? t("countries.noVisited")
        : t("countries.noMatches");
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

  function pruneDestinationKeys() {
    var validKeys = new Set(destinations.map(function (item) { return item.key; }));
    var changed = false;
    [destinationVisited, destinationPlanned].forEach(function (set) {
      Array.from(set).forEach(function (key) {
        if (!validKeys.has(key)) {
          set.delete(key);
          changed = true;
        }
      });
    });
    destinationVisited.forEach(function (key) {
      if (destinationPlanned.delete(key)) {
        changed = true;
      }
    });
    if (changed) {
      saveDestinations();
    }
  }

  countrySearch.addEventListener("input", renderMineList);
  visitedOnly.addEventListener("change", renderMineList);
  destinationSearch.addEventListener("input", renderDestinationList);
  destinationType.addEventListener("change", renderDestinationList);

  clearButton.addEventListener("click", function () {
    if (visitedMine.size === 0 && plannedMine.size === 0) {
      return;
    }
    if (!window.confirm(t("countries.clearConfirm"))) {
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

  clearDestinationsButton.addEventListener("click", function () {
    if (destinationVisited.size === 0 && destinationPlanned.size === 0) {
      return;
    }
    if (!window.confirm(t("countries.clearDestinationsConfirm"))) {
      return;
    }
    destinationVisited.clear();
    destinationPlanned.clear();
    saveDestinations();
    updateDerivedCountryStates();
    if (mapControllers.mine) {
      mapControllers.mine.updateVisited();
    }
    if (mapControllers.destinations) {
      mapControllers.destinations.updateVisited();
    }
    updateDestinationSummary();
    renderDestinationList();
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
    currentErrorKey = message.key;
    currentErrorParams = message.params || null;
    errorText.textContent = t(currentErrorKey, currentErrorParams);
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
    statusMessage.textContent = t("countries.loading");
    currentErrorKey = null;
    currentErrorParams = null;

    if (typeof window.d3 === "undefined" || typeof window.topojson === "undefined") {
      showError({ key: "countries.mapLibraryError" });
      return;
    }

    function fetchJson(url) {
      return fetch(url).then(function (response) {
        if (!response.ok) {
          throw new Error("HTTP " + response.status);
        }
        return response.json();
      });
    }

    Promise.all([fetchJson(WORLD_URL), fetchJson(REGIONS_URL), fetchJson(CITIES_URL)])
      .then(function (data) {
        var topology = data[0];
        var regionCollection = data[1];
        var cityCollection = data[2];
        if (!topology || !topology.objects || !topology.objects.countries) {
          throw new Error("Unexpected map data format");
        }
        if (!regionCollection || !Array.isArray(regionCollection.features) ||
            !cityCollection || !Array.isArray(cityCollection.features)) {
          throw new Error("Unexpected destination data format");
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
              rawName: name,
              name: name,
              nameLower: name.toLowerCase(),
              feature: feature
            };
          })
          .sort(function (a, b) {
            return a.name.localeCompare(b.name);
          });

        refreshCountryNames();
        countries.sort(function (a, b) {
          return a.name.localeCompare(b.name, activeLocale());
        });
        destinations = regionCollection.features.map(function (feature) {
          var properties = feature.properties || {};
          return {
            key: "region:" + String(feature.id),
            name: String(properties.name || "Unknown"),
            parentCode: String(properties.parentCode || ""),
            parentKey: String(properties.parentKey || ""),
            kind: "region",
            feature: feature
          };
        }).concat(cityCollection.features.map(function (feature) {
          var properties = feature.properties || {};
          return {
            key: String(feature.id),
            name: String(properties.name || "Unknown"),
            parentCode: String(properties.parentCode || ""),
            parentKey: String(properties.parentKey || ""),
            kind: "city",
            coordinates: feature.geometry.coordinates
          };
        })).sort(function (a, b) {
          return a.name.localeCompare(b.name, activeLocale());
        });

        pruneUnknownSavedKeys();
        pruneDestinationKeys();
        updateDerivedCountryStates();

        mapControllers.mine = buildMap({
          container: mineMapEl,
          interactive: true,
          visitedSet: visitedMine,
          plannedSet: plannedMine,
          derivedVisitedSet: derivedVisited,
          derivedPlannedSet: derivedPlanned,
          hoverEl: mineHover,
          defaultHint: MINE_HINT_KEY,
          onToggle: cycleCountry
        });

        mapControllers.kristjan = buildMap({
          container: kristjanMapEl,
          interactive: false,
          visitedSet: KRISTJAN_IDS,
          hoverEl: kristjanHover,
          defaultHint: KRISTJAN_HINT_KEY,
          onToggle: null
        });
        mapControllers.destinations = buildDestinationsMap();

        updateMineSummary();
        updateDestinationSummary();
        renderMineList();
        renderKristjanList();
        renderDestinationList();
        statusMessage.hidden = true;
      })
      .catch(function (err) {
        showError({ key: "countries.mapLoadFailed", params: { message: err.message } });
      });
  }

  document.addEventListener("site-language-change", function () {
    refreshCountryNames();
    countries.sort(function (a, b) {
      return a.name.localeCompare(b.name, activeLocale());
    });
    if (mapControllers.mine) {
      mapControllers.mine.updateLabels();
      mapControllers.mine.updateVisited();
    }
    if (mapControllers.kristjan) {
      mapControllers.kristjan.updateLabels();
    }
    if (mapControllers.destinations) {
      mapControllers.destinations.updateLabels();
    }
    mineHover.textContent = t(MINE_HINT_KEY);
    kristjanHover.textContent = t(KRISTJAN_HINT_KEY);
    destinationsHover.textContent = t(DESTINATIONS_HINT_KEY);
    if (currentErrorKey) {
      errorText.textContent = t(currentErrorKey, currentErrorParams);
    }
    if (!statusMessage.hidden) {
      statusMessage.textContent = t("countries.loading");
    }
    updateMineSummary();
    updateDestinationSummary();
    renderMineList();
    renderKristjanList();
    renderDestinationList();
  });

  retryButton.addEventListener("click", function () {
    if (typeof window.d3 === "undefined" || typeof window.topojson === "undefined") {
      window.location.reload();
      return;
    }
    loadMapData();
  });

  loadMapData();
})();
