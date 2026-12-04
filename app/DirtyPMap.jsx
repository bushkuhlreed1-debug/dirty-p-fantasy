"use client";

import { useEffect, useRef, useState } from "react";

const currentLocations = [
  {city:"Pearland",state:"TX",lat:29.5636,lng:-95.2860},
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
  {city:"Lafayette",state:"LA",lat:30.2241,lng:-92.0198},
  {city:"San Marcos",state:"TX",lat:29.8833,lng:-97.9414},
  {city:"Kyle",state:"TX",lat:29.9891,lng:-97.8772},
  {city:"Montgomery",state:"TX",lat:30.3926,lng:-95.6974},
  {city:"Rosharon",state:"TX",lat:29.3505,lng:-95.4602},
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
  "Lafayette, LA": ["David"],
  "Houston, TX": ["Austin"],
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
  "Pearland, TX":["Austin"],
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
  return {...l,currentResidents:currentResidents[key]||[],formerResidents:key==="Pearland, TX"?ownerOptions.filter(n=>n!=="Val"&&n!=="Matt"&&n!=="Austin"):formerResidents[key]||[]};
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
  const markers = useRef(new Map());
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
    markers.current.clear();
    for (const location of shown) {
      const icon = L.divIcon({
        className:"dirty-p-marker-wrapper",
        html:(owner?location.currentResidents.includes(owner):location.current) && mode!=="past"
          ? '<div class="dp-map-pin dp-map-pin-current"></div>'
          : '<div class="dp-map-pin dp-map-pin-past"></div>',
        iconSize:[22,22],iconAnchor:[11,11],popupAnchor:[0,-12],
      });
      const marker = L.marker([location.lat,location.lng],{icon,title:location.city+", "+location.state}).addTo(layer);
      markers.current.set(location.city+", "+location.state,marker);
      const popup = document.createElement("div");
      popup.className="dp-map-popup";
      const name = document.createElement("strong");
      name.className="dp-map-popup-title";
      name.textContent = location.city+", "+location.state;
      const status = document.createElement("div");
      status.className="dp-map-popup-status";
      status.textContent = location.current?(mode==="past"?"Historical residence · also a current league location":"Current league location"):"Historical league location";
      popup.append(name,status);
      for(const [label,names,empty] of [
        ["Current residents",location.currentResidents,location.current?"Not assigned yet":"None recorded"],
        ["Former residents during league tenure",location.formerResidents,"None recorded"],
      ]){
        if (!names.length) continue;
        const section=document.createElement("div");
        section.className="dp-map-popup-group "+(label.startsWith("Current")?"dp-map-popup-current":"dp-map-popup-past");
        const heading=document.createElement("strong");
        heading.textContent=label;
        const values=document.createElement("div");
        values.textContent=names.map(n=>n==="Matt"?"Matthew":n).join(", ")||empty;
        if((location.city==="Pearland"&&label.startsWith("Current"))||(location.city==="Lafayette"&&label.startsWith("Former"))) values.textContent+=" (tentative)";
        section.append(heading,values);
        popup.append(section);
      }
      marker.bindPopup(popup,{maxWidth:270,minWidth:170});
    }
    if (shown.length) map.fitBounds(L.latLngBounds(shown.map(l=>[l.lat,l.lng])),{padding:[42,42],maxZoom:shown.length===1?9:5});
  }, [mode,owner,ready]);

  const stateCount = new Set(locations.map(l=>l.state)).size;
  const currentCount = locations.filter(l=>mode!=="past"&&(owner?l.currentResidents.includes(owner):l.current)).length;
  const orderedLocations=[...locations].sort((a,b)=>{
    const current=l=>mode!=="past"&&(owner?l.currentResidents.includes(owner):l.current);
    return Number(current(b))-Number(current(a))||a.state.localeCompare(b.state)||a.city.localeCompare(b.city);
  });
  function openCity(location){
    const marker=markers.current.get(location.city+", "+location.state);
    const map=mapInstance.current;
    if(!map||!marker)return;
    map.setView(marker.getLatLng(),Math.max(map.getZoom(),8),{animate:false});
    marker.openPopup();
    mapRef.current?.scrollIntoView({behavior:"smooth",block:"nearest"});
  }

  return (
    <section className="dirty-p-map dp-map-redesign">
      <div className="dp-map-toolbar">
        <div className="dp-map-filter-row">
          <div className="dp-map-view-switch" role="group" aria-label="Map view">
            {modes.map(item=><button type="button" key={item.value} aria-pressed={mode===item.value} onClick={()=>setMode(item.value)}>{item.value==="past"?"Past":item.label}</button>)}
          </div>
          <label className="dp-map-owner-filter">
            <span>OWNER</span>
            <select value={owner} onChange={e=>{setOwner(e.target.value);if(e.target.value)setMode("all");}}>
              <option value="">All owners</option>
              {ownerOptions.map(name=><option key={name} value={name}>{name==="Matt"?"Matthew":name}</option>)}
            </select>
          </label>
          {(owner||mode!=="current")&&<button type="button" className="dp-map-reset" onClick={()=>{setOwner("");setMode("current");}}>Reset</button>}
        </div>
        <div className="dp-map-view-info">
          <div><strong>{owner==="Matt"?"Matthew":owner||"League footprint"}</strong><small>{mode==="current"?"Current residences":mode==="past"?"Former residences":"Past and present residences"}</small></div>
          <div className="dp-map-view-counts"><span><b>{locations.length}</b> Cities</span><span><b>{stateCount}</b> States</span></div>
        </div>
      </div>
      <div className="dirty-p-real-map">
        <div ref={mapRef} className="dirty-p-leaflet-map" aria-label="Map of Dirty P owner locations" />
        {!locations.length&&<div className="dp-map-empty">No confirmed locations in this view.</div>}
      </div>
      <div className="dp-map-legend">
        {mode!=="past"&&<span><i className="dp-map-current-dot"/>Current {mode==="all"&&"("+currentCount+")"}</span>}
        {mode!=="current"&&<span><i className="dp-map-past-dot"/>Former {mode==="all"&&"("+ (locations.length-currentCount)+")"}</span>}
        <span className="dp-map-hint">Tap a pin for residents</span>
      </div>
      <details className="dp-map-directory" key={owner+"|"+mode} open={!!owner}>
        <summary><div><strong>{owner?(owner==="Matt"?"Matthew":owner)+"’s locations":"Location directory"}</strong><small>{locations.length} mapped {locations.length===1?"city":"cities"} · select a city to zoom</small></div><span aria-hidden="true">⌄</span></summary>
        <div className="dp-map-directory-list">
          {orderedLocations.map(l=>{
            const isCurrent=mode!=="past"&&(owner?l.currentResidents.includes(owner):l.current);
            const names=(mode==="all"?[...new Set([...l.currentResidents,...l.formerResidents])].sort():mode==="current"?l.currentResidents:l.formerResidents).map(n=>n==="Matt"?"Matthew":n);
            return <button type="button" key={l.city+", "+l.state} onClick={()=>openCity(l)} className="dp-map-city-row">
              <i className={isCurrent?"dp-map-current-dot":"dp-map-past-dot"}/>
              <span><strong>{l.city}, {l.state}</strong><small>{owner?(isCurrent?"Current residence":"Former residence"):names.join(", ")||"No residents recorded"}</small></span>
              <span className="dp-map-city-arrow" aria-hidden="true">↗</span>
            </button>;
          })}
          {!locations.length&&<p className="dp-map-empty-list">No confirmed locations in this view.</p>}
        </div>
      </details>
      <p className="dp-map-archive-note">City-level locations only. Historical residence years have not been recorded. {(!owner||owner==="David")&&mode!=="current"&&"David’s former Lafayette residence is tentative. "} {(!owner||owner==="Austin")&&mode!=="past"&&"Austin’s current Pearland residence is tentative. "} {(!owner||owner==="Austin")&&mode!=="current"&&"Austin also lived in Virginia; city not yet confirmed."}</p>
      <style>{`
        .dp-map-redesign{border-radius:16px;}
        .dp-map-toolbar{padding:16px 18px 12px;}
        .dp-map-filter-row{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;}
        .dp-map-view-switch{display:flex;flex:1;min-width:210px;gap:3px;background:var(--dp-raised);border:1px solid var(--dp-line);border-radius:10px;padding:4px;}
        .dp-map-view-switch button{flex:1;min-width:0;border:0;border-radius:7px;background:transparent;color:var(--dp-ink);padding:10px 8px;font:inherit;font-size:12px;font-weight:750;cursor:pointer;white-space:nowrap;}
        .dp-map-view-switch button[aria-pressed="true"]{background:#2d573b;color:#fff;}
        .dp-map-owner-filter{display:flex;flex:1;min-width:145px;flex-direction:column;gap:4px;color:var(--dp-muted);font-size:10px;font-weight:800;letter-spacing:.06em;}
        .dp-map-owner-filter select{width:100%;height:44px;padding:8px 10px;border:1px solid var(--dp-line);border-radius:9px;background:var(--dp-white);color:var(--dp-ink);font:inherit;font-size:16px;letter-spacing:0;}
        .dp-map-reset{height:44px;border:0;background:transparent;color:var(--dp-muted);font:inherit;font-size:12px;cursor:pointer;padding:0 5px;}
        .dp-map-view-info{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:16px;}
        .dp-map-view-info>div:first-child{min-width:0;}
        .dp-map-view-info strong{display:block;color:var(--dp-ink);font-size:16px;}
        .dp-map-view-info small{display:block;color:var(--dp-muted);font-size:11px;margin-top:3px;}
        .dp-map-view-counts{display:flex;gap:12px;flex-shrink:0;font-size:11px;color:var(--dp-muted);}
        .dp-map-view-counts b{color:var(--dp-ink);font-size:20px;display:block;text-align:center;line-height:1.15;}
        .dp-map-redesign .dirty-p-real-map{position:relative;padding:0 12px;}
        .dp-map-redesign .dirty-p-leaflet-map{height:clamp(390px,56vh,620px);border-radius:11px;isolation:isolate;}
        .dp-map-legend{display:flex;gap:12px;flex-wrap:wrap;align-items:center;padding:12px 18px;color:var(--dp-muted);font-size:11px;}
        .dp-map-legend span{display:flex;align-items:center;gap:6px;}
        .dp-map-hint{margin-left:auto;}
        .dp-map-legend i,.dp-map-city-row i{width:10px;height:10px;border-radius:50%;display:inline-block;flex-shrink:0;}
        .dp-map-current-dot,.dp-map-pin-current{background:#34774c;}
        .dp-map-past-dot,.dp-map-pin-past{background:#bc9450;}
        .dp-map-pin{width:15px;height:15px;margin:3px;border:2px solid #fff;border-radius:50%;box-shadow:0 1px 6px #0006;}
        .dp-map-popup{font:inherit;color:#26342c;min-width:150px;}
        .dp-map-popup-title{display:block;font-size:16px;line-height:1.2;}
        .dp-map-popup-status{font-size:10px;color:#66746b;margin:4px 0 10px;}
        .dp-map-popup-group{border-top:1px solid #e2e9e3;padding-top:8px;margin-top:8px;font-size:12px;line-height:1.5;}
        .dp-map-popup-group strong{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.03em;margin-bottom:3px;}
        .dp-map-popup-current strong{color:#34774c;}
        .dp-map-popup-past strong{color:#866324;}
        .dp-map-directory{border-top:1px solid var(--dp-line);margin:0;}
        .dp-map-directory summary{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:15px 18px;cursor:pointer;list-style:none;}
        .dp-map-directory summary::-webkit-details-marker{display:none;}
        .dp-map-directory summary strong{font-size:14px;display:block;color:var(--dp-ink);}
        .dp-map-directory summary small{font-size:11px;display:block;color:var(--dp-muted);margin-top:3px;}
        .dp-map-directory[open] summary>span{transform:rotate(180deg);}
        .dp-map-directory-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));padding:0 18px 12px;column-gap:16px;}
        .dp-map-city-row{display:flex;gap:10px;align-items:center;border:0;border-top:1px solid var(--dp-line);background:transparent;text-align:left;color:var(--dp-ink);font:inherit;padding:12px 2px;cursor:pointer;min-width:0;}
        .dp-map-city-row>span:nth-child(2){flex:1;min-width:0;}
        .dp-map-city-row strong{font-size:13px;display:block;}
        .dp-map-city-row small{font-size:11px;color:var(--dp-muted);display:block;margin-top:4px;overflow-wrap:anywhere;}
        .dp-map-city-arrow{color:var(--dp-muted);}
        .dp-map-archive-note{border-top:1px solid var(--dp-line);padding:12px 18px;margin:0;color:var(--dp-muted);font-size:11px;line-height:1.5;}
        .dp-map-empty{position:absolute;z-index:1;top:16px;left:50%;transform:translateX(-50%);background:var(--dp-white);color:var(--dp-ink);padding:10px;border:1px solid var(--dp-line);border-radius:8px;text-align:center;pointer-events:none;font-size:12px;max-width:80%;}
        .dp-map-empty-list{color:var(--dp-muted);font-size:12px;}
        @media(max-width:600px){.dp-map-toolbar{padding:12px;}.dp-map-view-switch{flex-basis:100%;}.dp-map-owner-filter{min-width:0;}.dp-map-redesign .dirty-p-leaflet-map{height:420px;}.dp-map-directory-list{grid-template-columns:1fr;padding:0 12px 12px;}.dp-map-legend,.dp-map-directory summary,.dp-map-archive-note{padding-left:12px;padding-right:12px;}.dp-map-hint{margin-left:0;}}
      `}</style>
    </section>
  );
}
