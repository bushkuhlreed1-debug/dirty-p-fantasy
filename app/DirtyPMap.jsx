"use client";

import { useEffect, useRef, useState } from "react";

const currentLocations = [
  {
    city: "Houston",
    state: "TX",
    lat: 29.7604,
    lng: -95.3698,
  },
  {
    city: "Iowa Colony",
    state: "TX",
    lat: 29.4416,
    lng: -95.4155,
  },
  {
    city: "Rockdale",
    state: "TX",
    lat: 30.6552,
    lng: -97.0014,
  },
  {
    city: "New Braunfels",
    state: "TX",
    lat: 29.703,
    lng: -98.1245,
  },
  {
    city: "Fort Worth",
    state: "TX",
    lat: 32.7555,
    lng: -97.3308,
  },
  {
    city: "Keller",
    state: "TX",
    lat: 32.9343,
    lng: -97.2293,
  },
  {
    city: "Frisco",
    state: "TX",
    lat: 33.1507,
    lng: -96.8236,
  },
  {
    city: "Charlotte",
    state: "NC",
    lat: 35.2271,
    lng: -80.8431,
  },
  {
    city: "Milton",
    state: "DE",
    lat: 38.7776,
    lng: -75.3099,
  },
];

// Additional city centers from the earlier Dirty P Road Map.
const pastLocations = [
  {city:"San Marcos",state:"TX",lat:29.8833,lng:-97.9414},
  {city:"Kyle",state:"TX",lat:29.9891,lng:-97.8772},
  {city:"Montgomery",state:"TX",lat:30.3926,lng:-95.6974},
  {city:"Rosharon",state:"TX",lat:29.3505,lng:-95.4602},
  {city:"Pearland",state:"TX",lat:29.5636,lng:-95.2860},
  {city:"Friendswood",state:"TX",lat:29.5294,lng:-95.2010},
  {city:"West Columbia",state:"TX",lat:29.1439,lng:-95.6452},
  {city:"College Station",state:"TX",lat:30.6280,lng:-96.3344},
  {city:"Huntsville",state:"TX",lat:30.7235,lng:-95.5508},
  {city:"Greenville",state:"TX",lat:33.1384,lng:-96.1108},
  {city:"Richardson",state:"TX",lat:32.9483,lng:-96.7299},
  {city:"Fayetteville",state:"AR",lat:36.0626,lng:-94.1574},
  {city:"Fort Smith",state:"AR",lat:35.3859,lng:-94.3985},
  {city:"Louisville",state:"KY",lat:38.2527,lng:-85.7585},
  {city:"Tucson",state:"AZ",lat:32.2226,lng:-110.9747},
  {city:"Palmdale",state:"CA",lat:34.5794,lng:-118.1165},
];
// Confirmed former residents; dates and current residents are not inferred.
const formerResidents = {
  "Montgomery, TX": ["Jacob"],
  "San Marcos, TX": ["Devin", "Tres"],
  "Rosharon, TX": ["Reed", "Tyler"],
  "Friendswood, TX": ["Devin"],

  "Richardson, TX": [
    "David"
  ],
  "College Station, TX": [
    "Tyler",
    "Brent"
  ],
  "Kyle, TX": [
    "Reed"
  ],
  "West Columbia, TX": [
    "Tres"
  ],
  "Huntsville, TX": [
    "Tres",
    "Cody"
  ],
  "Greenville, TX": [
    "Jacob"
  ],
  "Fayetteville, AR": [
    "Reed",
    "Matt"
  ],
  "Fort Smith, AR": [
    "Austin"
  ],
  "Louisville, KY": [
    "David"
  ],
  "Palmdale, CA": [
    "Cody"
  ],
  "Tucson, AZ": [
    "Jacob"
  ],
  "Charlotte, NC": [
    "Jacob"
  ]
};
const currentResidents = {
  "Houston, TX":["Brent"],
  "Iowa Colony, TX":["Tyler"],
  "Rockdale, TX":["Tres"],
  "Fort Worth, TX":["Val"],
  "Keller, TX":["Cody"],
  "Frisco, TX":["Jacob"],
  "Charlotte, NC":["Ryan"],
  "Milton, DE":["Matt"],
  "New Braunfels, TX":["Reed"],
};
// Tres is Edward Wachtel; Matt is Matthew Aitkens. Keep one entry per owner.
const ownerOptions = ["Austin","Brent","Cody","David","Devin","Grant","Jacob","Matt","Reed","Ryan","Spencer","Thomas","Tres","Tyler","Val"].sort();
const allLocations = [...currentLocations.map(l=>({...l,current:true})),...pastLocations.map(l=>({...l,current:false}))].map(l=>{
  const key=l.city+", "+l.state;
  return {...l,currentResidents:currentResidents[key]||[],formerResidents:key==="Pearland, TX"?ownerOptions.filter(n=>n!=="Val"&&n!=="Matt"):formerResidents[key]||[]};
});
const modes = [{value:"current",label:"Current"},{value:"all",label:"All-Time"},{value:"past",label:"Past Locations"}];
const locationsFor = (mode,owner="") => allLocations.filter(l=>{
  const hasCurrent=owner?l.currentResidents.includes(owner):l.current;
  const hasPast=owner?l.formerResidents.includes(owner):(!l.current||l.formerResidents.length>0);
  return mode==="current"?hasCurrent:mode==="past"?hasPast:hasCurrent||hasPast;
});

export default function DirtyPMap() {
  const [mode,setMode] = useState("current");
  const [ready,setReady] = useState(false);
  const [owner,setOwner] = useState("");
  const locations = locationsFor(mode,owner);
  const markerLayer = useRef(null);
  const mapRef = useRef(null);
  const mapInstance = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let resizeTimeout;

    async function loadMap() {
      if (!document.getElementById("leaflet-css")) {
        const link = document.createElement("link");

        link.id = "leaflet-css";
        link.rel = "stylesheet";
        link.href =
          "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";

        document.head.appendChild(link);
      }

      if (!window.L) {
        await new Promise((resolve, reject) => {
          const existing = document.querySelector(
            'script[data-leaflet="true"]'
          );

          if (existing) {
            if (window.L) {
              resolve();
              return;
            }

            existing.addEventListener("load", resolve, {
              once: true,
            });

            existing.addEventListener("error", reject, {
              once: true,
            });

            return;
          }

          const script = document.createElement("script");

          script.src =
            "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";

          script.async = true;
          script.dataset.leaflet = "true";

          script.onload = resolve;
          script.onerror = reject;

          document.body.appendChild(script);
        });
      }

      if (
        cancelled ||
        !mapRef.current ||
        !window.L
      ) {
        return;
      }

      if (mapInstance.current) {
        return;
      }

      const L = window.L;

      const map = L.map(mapRef.current, {
        zoomControl: true,
        scrollWheelZoom: false,
        attributionControl: true,
      });

      mapInstance.current = map;

      L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }
      ).addTo(map);

      markerLayer.current = L.layerGroup().addTo(map);
      map.setView([32.5,-95],4);
      setReady(true);

      resizeTimeout = setTimeout(() => {
        if (mapInstance.current) {
          mapInstance.current.invalidateSize();
        }
      }, 250);
    }

    loadMap().catch((error) => {
      console.error(
        "Unable to load Dirty P map:",
        error
      );
    });

    return () => {
      cancelled = true;

      if (resizeTimeout) {
        clearTimeout(resizeTimeout);
      }

      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
      }
      markerLayer.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready || !mapInstance.current || !markerLayer.current || !window.L) return;
    const L = window.L, map = mapInstance.current, layer = markerLayer.current;
    const shown = locationsFor(mode,owner);
    layer.clearLayers();
    for (const location of shown) {
      const icon = L.divIcon({
        className:"dirty-p-marker-wrapper",
        html:(owner?location.currentResidents.includes(owner):location.current) && mode!=="past"
          ? '<div class="dirty-p-marker"><div class="dirty-p-marker-pulse"></div><div class="dirty-p-marker-dot"></div></div>'
          : '<div style="height:15px;width:15px;background:#bc9450;border:2px solid #fff;border-radius:50%;box-shadow:0 1px 5px #0005;margin:3px;"></div>',
        iconSize:[22,22],iconAnchor:[11,11],popupAnchor:[0,-12],
      });
      const marker = L.marker([location.lat,location.lng],{icon,title:location.city+", "+location.state}).addTo(layer);
      const popup = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = location.city+", "+location.state;
      const status = document.createElement("div");
      status.textContent = location.current?(mode==="past"?"Historical residence · also a current league location":"Current league location"):"Historical league location";
      popup.append(name,status);
      for(const [label,names,empty] of [
        ["Current residents",location.currentResidents,location.current?"Not assigned yet":"None recorded"],
        ["Former residents during league tenure",location.formerResidents,"None recorded"],
      ]){
        const section=document.createElement("div");
        section.style.marginTop="8px";
        const heading=document.createElement("strong");
        heading.textContent=label;
        const values=document.createElement("div");
        values.textContent=location.city==="Pearland"&&label.startsWith("Former")?"Everyone who has played except Val and Matt":names.join(", ")||empty;
        section.append(heading,values);
        popup.append(section);
      }
      marker.bindPopup(popup);
    }
    if (shown.length) map.fitBounds(L.latLngBounds(shown.map(l=>[l.lat,l.lng])),{padding:[42,42],maxZoom:shown.length===1?9:5});
  }, [mode,owner,ready]);

  const stateCount = new Set(
    locations.map((location) => location.state)
  ).size;

  return (
    <section className="dirty-p-map">

      <div className="dirty-p-map-header">

        <div>

          <p className="eyebrow">
            LEAGUE FOOTPRINT
          </p>

          <h2>
            {mode==="current"?"Where the League Lives":mode==="all"?"The Dirty P Road Map":"Where We’ve Lived"}
          </h2>

          <p className="dirty-p-map-subtitle">
            {mode==="current"?"Dirty P currently spans Texas, North Carolina and Delaware.":"Explore the league’s city-level footprint over the years."}
          </p>

        </div>

        <div className="dirty-p-map-count">

          <div>
            <strong>
              {stateCount}
            </strong>

            <span>
              STATES
            </span>
          </div>

          <div>
            <strong>
              {locations.length}
            </strong>

            <span>
              LOCATIONS
            </span>
          </div>

        </div>

      </div>

      <label className="dp-map-owner-filter">
        <span>Filter by owner</span>
        <select value={owner} onChange={e=>{setOwner(e.target.value);if(e.target.value)setMode("all");}}>
          <option value="">All owners</option>
          {ownerOptions.map(name=><option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <div className="dp-map-view-switch" role="group" aria-label="Map view">
        {modes.map(item=><button type="button" key={item.value} aria-pressed={mode===item.value} onClick={()=>setMode(item.value)}>{item.label}</button>)}
      </div>
      <div className="dp-map-legend">
        {mode!=="past"&&<span><i className="dp-map-current-dot"/>Current</span>}
        {mode!=="current"&&<span><i className="dp-map-past-dot"/>Past location</span>}
      </div>
      <div className="dirty-p-real-map">

        <div
          ref={mapRef}
          className="dirty-p-leaflet-map"
        />

      </div>

      <div className="dirty-p-map-footer">

        <span>
          {mode==="current"?"Current league footprint":"Historical cities · city centers only"}
        </span>

        <strong>
          · Est. 2014
        </strong>

      </div>

      {owner&&<div className="dp-map-owner-history">
        <strong>{owner} · {locations.length} known {locations.length===1?"city":"cities"}</strong>
        {locations.length?locations.map(l=><div key={l.city+", "+l.state}><span>{l.city}, {l.state}</span><small>{l.currentResidents.includes(owner)?"Current":"Former"}</small></div>):<p>No confirmed locations in this view yet.</p>}
      </div>}
      <p className="dp-map-archive-note">Tap any pin to see current and former residents. Current residents are confirmed; historical residence years are not yet recorded. Virginia’s city is not confirmed.</p>
      <style>{`
        .dp-map-owner-filter{display:flex;flex-direction:column;gap:6px;font-size:12px;font-weight:750;color:var(--dp-ink);margin:12px 0;}
        .dp-map-owner-filter select{width:100%;padding:10px;border:1px solid var(--dp-line);border-radius:8px;background:var(--dp-raised);color:var(--dp-ink);font:inherit;font-size:16px;}
        .dp-map-owner-history{margin:12px 0;border:1px solid var(--dp-line);border-radius:10px;padding:12px;font-size:13px;}
        .dp-map-owner-history>div{display:flex;justify-content:space-between;gap:8px;border-top:1px solid var(--dp-line);padding:8px 0;}
        .dp-map-owner-history>strong{display:block;margin-bottom:8px;}
        .dp-map-owner-history small{color:var(--dp-muted);}
        .dp-map-view-switch{display:flex;gap:6px;margin:12px 0;flex-wrap:wrap;}
        .dp-map-view-switch button{flex:1;min-width:0;border:1px solid var(--dp-line);border-radius:8px;background:var(--dp-white);color:var(--dp-ink);padding:10px 6px;font:inherit;font-size:12px;font-weight:750;cursor:pointer;}
        .dp-map-view-switch button[aria-pressed="true"]{background:#2d573b;color:#fff;border-color:#2d573b;}
        .dp-map-legend{display:flex;gap:15px;flex-wrap:wrap;font-size:12px;color:var(--dp-muted);margin:0 0 10px;}
        .dp-map-legend span{display:flex;align-items:center;gap:6px;}
        .dp-map-legend i{width:10px;height:10px;border-radius:50%;display:inline-block;}
        .dp-map-current-dot{background:#487653;}
        .dp-map-past-dot{background:#bc9450;}
        .dp-map-archive-note{font-size:12px;color:var(--dp-muted);line-height:1.5;margin:10px 0 0;}
      `}</style>
    </section>
  );
}
