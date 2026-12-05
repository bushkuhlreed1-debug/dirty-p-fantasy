export default function FounderMark({compact=false}){
 return <span className={"dp-founder-mark"+(compact?" dp-founder-mark-compact":"")} title="Original Dirty P founding member · 2014"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" width="15" height="15"><path d="M12 2.5 20 6v6.2c0 4.3-3.5 7.2-8 9.3-4.5-2.1-8-5-8-9.3V6l8-3.5Z" fill="#b68432" stroke="#805718" strokeWidth="1.1"/><path d="m12 6.4 1.35 3.1 3.35.26-2.55 2.22.78 3.27-2.93-1.74-2.93 1.74.78-3.27-2.55-2.22 3.35-.26L12 6.4Z" fill="#fff4d7"/></svg><span>Founding Member{!compact&&" · EST. 2014"}</span></span>;
}
