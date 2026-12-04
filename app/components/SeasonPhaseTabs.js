"use client";
import { useEffect, useState } from "react";

const phases = [
  ["regular","Regular Season"],
  ["playoffs","Playoffs"],
  ["offseason","Offseason"]
];
export default function SeasonPhaseTabs({ phase, regular, playoffs, offseason }) {
  const [selected,setSelected] = useState(phase);
  useEffect(()=>setSelected(phase),[phase]);
  const activeIndex=phases.findIndex(([id])=>id===phase);
  const panels={regular,playoffs,offseason};
  return (
    <div className="dp-season-phase">
      <div className="dp-season-tabs" role="tablist" aria-label="Season phase">
        {phases.map(([id,label],index)=>{
          const upcoming=index>activeIndex;
          return <button key={id} type="button" id={"phase-tab-"+id} role="tab"
            aria-selected={selected===id} aria-controls={"phase-panel-"+id}
            disabled={upcoming} onClick={()=>setSelected(id)}>
            <strong>{label}</strong><small>{upcoming?"Coming soon":id===phase?"Current":"Complete"}</small>
          </button>;
        })}
      </div>
      {phases.map(([id],index)=>index<=activeIndex && <div key={id} id={"phase-panel-"+id}
        role="tabpanel" aria-labelledby={"phase-tab-"+id} hidden={selected!==id} className="dp-season-panel">
        {panels[id]}
      </div>)}
    </div>
  );
}
