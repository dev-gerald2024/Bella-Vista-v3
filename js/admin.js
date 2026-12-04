/* ADMIN DASHBOARD. All data lives on the server; every request is re-checked there for an admin session (users.role = ADMIN). */
(async()=>{
const msg=t=>{document.body.innerHTML='<p style="font:16px/1.6 sans-serif;max-width:520px;margin:15vh auto;padding:0 20px">'+t+'</p>'};
const SESSION=await Auth.me();
if(SESSION.offline)return msg("<b>The account service is not available right now.</b><br>Please try again shortly.");
if(!SESSION.authenticated){location.replace("login.html?next=admin.html");return}
if(!SESSION.user.isAdmin){location.replace("account.html");return}
Auth.weakNotice(SESSION);   /* customers have their own page */
const ld0=await DB.loadAdmin();
if(!ld0.ok)return msg("<b>We could not load the dashboard.</b><br>Please refresh the page.");
/* first run: the server adds the starting Services / Wellness lists once per site (flag kept in the database, not in this browser) */
{const c=DB.content,done=k=>{const v=c("seeded."+k);return !!v&&!Array.isArray(v)};if(!["services","wellness","rooms","faqs","content","team"].every(done)){const rs=await DB.seedDefaults();if(rs.ok&&rs.data&&rs.data.seeded&&rs.data.seeded.length)await DB.loadAdmin()}}
const $=s=>document.querySelector(s),esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const cap=s=>s?s[0]+s.slice(1).toLowerCase():"";
const bookingRow=(b,txns)=>{
 const row={...b,service:b.serviceName,status:cap(b.status),paymentStatus:b.paymentStatus||"UNPAID",paidAmount:b.paidAmount||0,remainingBalance:b.remainingBalance!==undefined?b.remainingBalance:b.amount};
 const raw=String(row.rawId??row.numericId??""),ref=String(row.id||"").replace(/\D/g,"");
 const pending=txns.filter(t=>t.status==="PENDING"&&t.paymentMethod==="CASH_AT_SPA"&&
  ((raw&&String(t.rawBookingId)===raw)||(ref&&String(t.bookingId||"").replace(/\D/g,"")===ref)));
 const pendingAmount=pending.reduce((sum,t)=>sum+Number(t.amount||0),0);
 const projectedPaid=Number(row.paidAmount||0)+pendingAmount,total=Number(row.amount||0);
 const projectedStatus=total>0&&projectedPaid>=total?"PAID":projectedPaid>0?"PARTIALLY_PAID":"UNPAID";
 return {...row,pendingPaymentAmount:pendingAmount,paymentDisplayStatus:row.isOverdue?"OVERDUE":pendingAmount>0?`${projectedStatus.replace(/_/g," ")} (CASH AT SPA PENDING)`:row.paymentStatus};
};
const ld=k=>{
  if(k==="bookings"){const txns=DB.allTxns();return DB.allBookings().map(b=>bookingRow(b,txns))}
  if(k==="res-rooms")return DB.rooms().map(r=>({...r,code:r.room_code,name:r.room_name,category:r.category_name||r.category_code,minGuests:r.min_guests,stdCap:r.standard_capacity,maxCap:r.max_capacity,status:r.room_status,desc:r.notes||""}));
  if(k==="res-pkgs")return DB.packages().map(p=>({...p,code:p.package_code,name:p.name,category:p.category_code,duration:p.default_duration,basePrice:p.base_price,extraGuestPrice:p.additional_guest_price,status:p.package_status,desc:p.description||""}));
  if(k==="res-th")return DB.therapists().map(t=>({...t,code:t.employee_code,name:t.full_name,phone:t.contact_number,email:t.email,specializations:t.specialization,status:t.employment_status,avail:t.availability_status}));
  return DB.content(k).slice();
};
const sv=async(k,v)=>{const r=await DB.saveContent(k,v);if(!r.ok)Notice.error("Save Failed",r.data.error||"Could not save. Please try again.");return r};
const log=async()=>{};   /* every admin action is recorded by the server in admin_log */
const U=SESSION.user;$("#who").textContent=U.fullName;
const peso=n=>"\u20B1"+Number(n||0).toLocaleString();
const TXT=[["name","Name"],["category","Category"],["desc","Description","textarea"]];
const SC={
 bookings:{t:"Booking",f:[["name","Customer name"],["phone","Phone"],["email","Email"],["service","Service"],["date","Date","date"],["time","Time","time"],["duration","Duration (minutes)","number"],["guests","Guests (1-6)","number"],["amount","Amount (\u20B1, optional, entered manually)","number"],["paymentStatus","Payment Status","select",["UNPAID","PARTIALLY_PAID","PAID","FORFEITED"]],["status","Status","select",["Pending","Confirmed","In_progress","Completed","Cancelled","No-show","Rejected"]]]},
 "res-rooms":{t:"Spa Room",f:[["code","Room Code (e.g. SR-1)"],["name","Room Name"],["category","Category","select",["Single Room Massage","Couples Suite","Family Spa Lounge"]],["minGuests","Min Guests","number"],["stdCap","Standard Capacity","number"],["maxCap","Max Capacity","number"],["status","Physical Status","select",["AVAILABLE","MAINTENANCE","INACTIVE"]],["desc","Notes","textarea"]]},
 "res-pkgs":{t:"Package",f:[["code","Package Code (e.g. PKG-SR)"],["name","Package Name"],["category","Category","select",["Single Room Massage","Couples Suite","Family Spa Lounge"]],["duration","Duration (minutes)","number"],["basePrice","Base Price (\u20B1)","number"],["extraGuestPrice","Extra Guest Price (\u20B1)","number"],["status","Status","select",["ACTIVE","INACTIVE"]],["desc","Description","textarea"]]},
 "res-th":{t:"Therapist",f:[["code","Employee Code","autocode"],["name","Full Name"],["phone","Phone"],["email","Email"],["specializations","Specializations"],["status","Employment Status","select",["ACTIVE","INACTIVE"]],["avail","Availability Status","select",["AVAILABLE","ON_BREAK","OFF_DUTY","ON_LEAVE","INACTIVE"]]]},
 services:{t:"Service",f:[...TXT,["durations","Durations in minutes, e.g. 60, 90"],["prices","Prices in PHP, same order, e.g. 800, 1100"],["active","Available for booking","select",["Yes","No"]]]},rooms:{t:"Accommodation",f:TXT},wellness:{t:"Wellness item",f:TXT},
 faqs:{t:"FAQ",f:[["q","Question"],["a","Answer","textarea"]]},
 content:{t:"Content block",f:[["section","Section","select",["Brand statement","Address","Phone","Email","Opening hours","Accommodation information","Room amenities"]],["text","Text (Room amenities: one per line)","textarea"]]},
 team:{t:"Team member",f:[["name","Full name"],["role","Role / Position (e.g. Lead Developer)"],["bio","Short bio (500 characters at most)","textarea"],["photo","Photo (optional)","photo"],["email","Email (optional)"],["github","GitHub link, https://... (optional)"],["linkedin","LinkedIn link, https://... (optional)"]]}};
function therapistSpecializationField(r){
 const serviceNames=[...new Map(DB.content("services")
  .filter(x=>x&&typeof x.name==="string"&&x.name.trim()&&x.active!==false&&String(x.active??"Yes").toLowerCase()!=="no")
  .map(x=>[x.name.trim().toLowerCase(),x.name.trim()])).values()];
 const selected=String(r.specializations||"").split(",").map(x=>x.trim()).filter(Boolean);
 const selectedNames=new Set(selected.map(x=>x.toLowerCase()));
 const allSelected=selected.some(x=>x.toUpperCase()==="ALL");
 const activeNames=new Set(serviceNames.map(x=>x.toLowerCase()));
 const options=serviceNames.map(name=>({name,legacy:false})).concat(
  selected.filter(name=>name.toUpperCase()!=="ALL"&&!activeNames.has(name.toLowerCase())).map(name=>({name,legacy:true}))
 );
 return `<div class="f">
  <label id="f_specializations_label">Specializations</label>
  <div id="f_specializations" class="spec-list" role="group" aria-labelledby="f_specializations_label">
   <label class="spec-option spec-all"><input type="checkbox" name="specializations_all" data-specialization-all value="ALL"${allSelected?" checked":""}><span>All services</span></label>
   <div class="spec-divider"></div>
   ${options.map(({name,legacy})=>`<label class="spec-option"><input type="checkbox" name="specialization" data-service-specialization value="${esc(name)}"${!allSelected&&selectedNames.has(name.toLowerCase())?" checked":""}${allSelected?" disabled":""}><span>${esc(name)}${legacy?' <small>(not currently offered)</small>':""}</span></label>`).join("")}
   ${serviceNames.length?"":"<small>No active spa services are configured.</small>"}
  </div>
  <small>Select one or more active spa services, or choose All services.</small>
 </div>`;
}
const HINT={team:"Members you add appear in the Meet the Team section of the About page (about.html). The section stays hidden until you add the first member. Upload each photo in the form.",wellness:"Items you add appear on the Wellness page under \"Wellness experiences\".",
 faqs:"Questions you add appear on the FAQs page after the built-in ones. A question worded exactly like a built-in one replaces its answer.",
 content:"Each block replaces one text on the public site: the footer, contact page, FAQ answers and accommodations. Use Edit to change a section that already has a block."};
const ICONS = {
  wellness: `<svg viewBox="0 0 24 24"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>`,
  rooms: `<svg viewBox="0 0 24 24"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/><path d="M9 10h.01M15 10h.01"/></svg>`,
  dash: `<svg viewBox="0 0 24 24"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>`,
  "b-all": `<svg viewBox="0 0 24 24"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect width="8" height="4" x="8" y="2" rx="1"/><path d="M9 12h6"/><path d="M9 16h6"/></svg>`,
  "b-pend": `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  "b-res": `<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 21h5v-5"/></svg>`,
  "b-cal": `<svg viewBox="0 0 24 24"><rect width="18" height="18" x="3" y="4" rx="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg>`,
  "b-arch": `<svg viewBox="0 0 24 24"><rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/></svg>`,
  "res-rooms": `<svg viewBox="0 0 24 24"><path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/></svg>`,
  "res-pkgs": `<svg viewBox="0 0 24 24"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
  "res-th": `<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/></svg>`,
  services: `<svg viewBox="0 0 24 24"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>`,
  "res-clean": `<svg viewBox="0 0 24 24"><path d="m15 4-3 3"/><path d="m18 7-3 3"/><path d="M9 11 3 17l4 4 6-6"/><path d="m13 15 4 4"/></svg>`,
  "pay-dash": `<svg viewBox="0 0 24 24"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>`,
  "pay-txns": `<svg viewBox="0 0 24 24"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1Z"/><path d="M8 7h8"/><path d="M8 11h8"/><path d="M8 15h5"/></svg>`,
  "pay-sett": `<svg viewBox="0 0 24 24"><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/></svg>`,
  customers: `<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  reviews: `<svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  reports: `<svg viewBox="0 0 24 24"><line x1="18" x2="18" y1="20" y2="10"/><line x1="12" x2="12" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="14"/></svg>`,
  content: `<svg viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>`,
  team: `<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  faqs: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg>`,
  notif: `<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`,
  log: `<svg viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`,
  settings: `<svg viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`
};

const NAV = [
  ["dash", "Dashboard"],
  ["BOOKING MANAGEMENT", [
    ["b-all", "All Bookings"],
    ["b-pend", "Pending Bookings"],
    ["b-res", "Reschedule Requests"],
    ["b-cal", "Booking Calendar"],
    ["b-arch", "Archived Bookings"]
  ]],
  ["SPA OPERATIONS", [
    ["res-rooms", "Spa Rooms"],
    ["res-pkgs", "Packages"],
    ["res-th", "Therapists"],
    ["services", "Services"],
    ["res-clean", "Cleaning & Buffer"]
  ]],
  ["PAYMENTS", [
    ["pay-dash", "Payment Overview"],
    ["pay-txns", "Transactions"],
    ["pay-sett", "Payment Rules"]
  ]],
  ["CUSTOMER & INSIGHTS", [
    ["customers", "Customers"],
    ["reviews", "Reviews"],
    ["reports", "Reports & Revenue"]
  ]],
  ["WEBSITE", [
    ["wellness", "Wellness Experiences"],
    ["rooms", "Accommodations"],
    ["faqs", "FAQs"],
    ["team", "Team Profiles"]
  ]],
  ["SYSTEM", [
    ["notif", "Notifications"],
    ["log", "Activity Log"],
    ["settings", "Settings"]
  ]]
];

const TT = {
  dash: "Dashboard",
  "b-all": "All Bookings",
  "b-pend": "Pending Bookings",
  "b-res": "Reschedule Requests",
  "b-cal": "Booking Calendar",
  "b-arch": "Archived Bookings",
  "res-rooms": "Spa Rooms",
  "res-pkgs": "Packages",
  "res-th": "Therapists",
  services: "Services",
  "res-clean": "Cleaning & Buffer",
  "pay-dash": "Payment Overview",
  "pay-txns": "Transactions",
  "pay-sett": "Payment Rules",
  customers: "Customers",
  reviews: "Reviews",
  reports: "Reports & Revenue",
  revenue: "Reports & Revenue",
  team: "Team Profiles",
  faqs: "FAQs",
  notif: "Notifications",
  log: "Activity Log",
  settings: "Admin Settings",
  rooms: "Website Accommodations",
  wellness: "Wellness Experiences"
};

let navMarkup = `<a class="nav-dash" href="#dash">${ICONS.dash}<span>Dashboard</span></a>`;
NAV.slice(1).forEach(([grpName, items], idx) => {
  const grpId = "grp-" + idx;
  navMarkup += `
    <div class="nav-group" data-grp="${grpId}">
      <div class="nav-group-header" role="button" tabindex="0" aria-expanded="true">
        <span class="nav-group-title">${esc(grpName)}</span>
        <svg class="nav-chevron" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>
      </div>
      <div class="nav-items">
        ${items.map(([k, t]) => {
          TT[k] = t;
          return `<a class="nav-link" href="#${k}" data-k="${k}">${ICONS[k] || ""}<span>${esc(t)}</span></a>`;
        }).join("")}
      </div>
    </div>
  `;
});
$("#sn").innerHTML = navMarkup;

let navOff = { "grp-5": true };   /* System starts collapsed */
try { navOff = JSON.parse(localStorage.getItem("bv_nav2") || "null") || navOff; } catch (e) {}
document.querySelectorAll(".nav-group-header").forEach(hdr => {
  const g0 = hdr.closest(".nav-group");
  if (navOff[g0.dataset.grp]) { g0.classList.add("collapsed"); hdr.setAttribute("aria-expanded", "false"); }
  const toggle = () => {
    const grp = hdr.closest(".nav-group");
    if (!grp) return;
    const isCollapsed = grp.classList.toggle("collapsed");
    hdr.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
    navOff[grp.dataset.grp] = isCollapsed;
    try { localStorage.setItem("bv_nav2", JSON.stringify(navOff)); } catch (e) {}
  };
  hdr.addEventListener("click", toggle);
  hdr.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle();
    }
  });
});
const COLS={team:["name","role","bio"],bookings:["name","service","date","time","guests","amount","paymentStatus","status"]},vis=k=>{const s=SC[k],c=COLS[k];return c?c.map(n=>s.f.find(f=>f[0]===n)):s.f.slice(0,3)};
const bk=()=>ld("bookings"),bkAll=()=>{const txns=DB.allTxns();return bk().concat(DB.archivedBookings().map(b=>bookingRow(b,txns)))},when=d=>d?new Date(d+"T00:00").toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"}):"\u2014";
const cell=(r,[n,,t])=>t==="textarea"?esc((r[n]||"").slice(0,90)):n==="amount"?(r[n]?peso(r[n]):"\u2014"):n==="status"?`<span class="pill ${esc(r[n]).toLowerCase()}">${esc(r[n])}</span>`+(r.cancelReason&&/^(Cancelled|Rejected|No-show)$/i.test(r[n])?`<small class="rsn" title="${esc(r.cancelReason)}"><b>${/^Rejected$/i.test(r[n])?"Rejected":"Reason"}${r.cancelledBy?" ("+esc(String(r.cancelledBy).toLowerCase())+")":""}:</b> ${esc(r.cancelReason)}</small>`:""):n==="paymentStatus"?`<span class="pill ${r.isOverdue?"overdue":r.pendingPaymentAmount>0?"pending":(r[n]||"unpaid").toLowerCase()}">${esc(r.paymentDisplayStatus||(r[n]||"UNPAID").replace(/_/g," "))}</span>`:n==="date"?when(r[n]):n==="service"?esc(r[n]||"\u2014")+((r.roomName||r.therapistName)?`<br><small style="color:var(--forest)">${r.roomName?"🚪 "+esc(r.roomName):""}${r.roomName&&r.therapistName?" · ":""}${r.therapistName?"👤 "+esc(r.therapistName):""}</small>`:""):esc(r[n]||"\u2014");
const empty=m=>`<div class="empty">${m}</div>`,table=(h,rows,cap)=>`<div class="tw"><table><caption class="sr">${cap||$("#ttl").textContent}</caption><thead><tr>${h.map(x=>`<th scope="col"${x==="Actions"?' class="ac"':""}>${x}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
/* ---- search, filter and pagination for every long list. Search/filter/page/rows-per-page are remembered per list. ---- */
const GS={},GR={},SIZES=[10,25,50],gst=k=>GS[k]||(GS[k]={q:"",f:{},p:1,n:10}),gk=el=>el.closest("[data-g]").dataset.g;
const opt=(v,t,cur)=>`<option value="${esc(v)}"${String(cur)===String(v)?" selected":""}>${esc(t)}</option>`;
const flat=o=>Object.values(o).filter(v=>v!==null&&typeof v!=="object").join(" ").toLowerCase();
function grid(k,cfg){GR[k]=cfg;const st=gst(k);
 return `<div class="tools" data-g="${k}" role="search"><input type="search" class="gq" placeholder="${esc(cfg.ph||"Search")}" aria-label="${esc(cfg.ph||"Search")}" value="${esc(st.q)}">${(cfg.fl||[]).map(f=>`<select class="gf" data-f="${f.k}" aria-label="${esc(f.t)}">${f.o.map(([v,t])=>opt(v,t,st.f[f.k]||"")).join("")}</select>`).join("")}<button type="button" class="btn s" data-a="gclr">Clear</button></div><div id="gb">${gbody(k)}</div>`}
function gbody(k){const cfg=GR[k],st=gst(k),q=st.q.trim().toLowerCase();
 const rows=cfg.items.filter(x=>(!q||x.s.includes(q))&&Object.entries(st.f).every(([n,v])=>!v||x.f[n]===v));
 if(!rows.length)return empty(q||Object.values(st.f).some(Boolean)?"No records match your search or filter.":cfg.empty);
 const pages=Math.max(1,Math.ceil(rows.length/st.n));if(st.p>pages)st.p=pages;if(st.p<1)st.p=1;
 const a=(st.p-1)*st.n,part=rows.slice(a,a+st.n),h=part.map(x=>x.h).join("");
 return (cfg.cards?`<div class="gal-ad">${h}</div>`:cfg.list?`<ul class="l">${h}</ul>`:table(cfg.head,h))+pager(k,rows.length,a,part.length,pages)}
function pager(k,total,a,n,pages){const st=gst(k),nums=[];
 for(let i=1;i<=pages;i++)if(i===1||i===pages||Math.abs(i-st.p)<=1)nums.push(i);else if(nums[nums.length-1]!=="…")nums.push("…");
 return `<nav class="pg" aria-label="Pagination" data-g="${k}"><span>Showing ${a+1}–${a+n} of ${total}</span><span class="pr">`
  +(pages>1?`<button type="button" class="btn s" data-a="gp" data-v="${st.p-1}"${st.p===1?" disabled":""}>&larr; Prev</button>`+nums.map(i=>i==="…"?`<span class="el">…</span>`:`<button type="button" class="btn s${i===st.p?" on":""}" data-a="gp" data-v="${i}"${i===st.p?' aria-current="page"':""}>${i}</button>`).join("")+`<button type="button" class="btn s" data-a="gp" data-v="${st.p+1}"${st.p===pages?" disabled":""}>Next &rarr;</button>`:"")+`</span></nav>`}
const STATUS_OPT=[["","All statuses"],["Pending","Pending"],["Confirmed","Confirmed"],["In_progress","In Progress"],["Completed","Completed"],["Cancelled","Cancelled"],["No-show","No-show"],["Rejected","Rejected"]];
function list(k,flt){const s=SC[k],all=ld(k),rows=all.filter(flt||(()=>1)),bkg=k==="bookings",td=day(new Date());
 const hint=bkg?"":(k==="services"||k==="rooms")?`<p class="demo">Items you add here appear on the public site${k==="services"?" and in the booking list":""}. An item with the same name as a built-in one replaces its text. Built-in items cannot be removed from here.</p>`:`<p class="demo">${esc(HINT[k]||"")}</p>`;
 const items=rows.map(r=>({h:`<tr>${vis(k).map(f=>`<td${bkg&&/^(date|time|guests|amount|paymentStatus|status)$/.test(f[0])?' class="nw"':""}>${cell(r,f)}</td>`).join("")}<td class="a">${bkg?bact(r):`<button class="btn s" data-a="edit" data-k="${k}" data-i="${r.id}">Edit</button><button class="btn s d" data-a="del" data-k="${k}" data-i="${r.id}">Delete</button>`}</td></tr>`,
  s:flat(r),f:{status:r.status,when:bkg?(r.date===td?"today":r.date>td?"upcoming":"past"):"",category:r.category||""}}));
 const cats=[...new Set(rows.map(r=>r.category).filter(Boolean))].sort(),fl=bkg?[{k:"status",t:"Status",o:k==="bookings"&&flt?[["","All"]]:STATUS_OPT},{k:"when",t:"Date",o:[["","All dates"],["today","Today"],["upcoming","Upcoming"],["past","Past"]]}]:cats.length?[{k:"category",t:"Category",o:[["","All categories"]].concat(cats.map(c=>[c,c]))}]:[];
 if(bkg){fl.length=0}   /* status and date now use the chips above the list */
 return hint+`<div class="bar"><span>${rows.length} ${rows.length===1?"record":"records"}</span><button class="btn" data-a="add" data-k="${k}">Add ${s.t.toLowerCase()}</button></div>`+(bkg?bchips(all,!!flt,td):"")+grid(bkg&&flt?"b-pend":k,{ph:bkg?"Search name, email, phone, service or booking ID":"Search "+s.t.toLowerCase()+"s",head:vis(k).map(f=>f[1].replace(/ \(.*/,"")).concat(["Actions"]),items,fl,empty:"Nothing here yet. Use the button above to add the first record."})}

const CLST={SCHEDULED:"Scheduled",IN_PROGRESS:"In progress",COMPLETED:"Completed",SKIPPED:"Skipped",CANCELLED:"Cancelled"};
const bufMin=()=>DB.bufferMinutes();   /* cleaning buffer comes from the server (php/config.php BUFFER_MINUTES) */
const cdt=at=>{const d=new Date(at||"");return Number.isNaN(d.getTime())?"\u2014":d.toLocaleString()};
const cln=c=>({...c,cleaning_status:c.cleaning_status||c.status||"SCHEDULED",treatment_end_time:c.treatment_end_time||c.start_time||"",cleaning_end_time:c.cleaning_end_time||c.end_time||"",cleaning_notes:c.cleaning_notes||c.notes||""});
const cleanTasks=()=>DB.cleanings().map(cln);
const BST=[["","All"],["Pending","Pending"],["Confirmed","Confirmed"],["In_progress","In progress"],["Completed","Completed"],["Cancelled","Cancelled"],["Rejected","Rejected"],["No-show","No-show"]];
const BWH=[["","Any date"],["today","Today"],["upcoming","Upcoming"],["past","Past"]];
function bchips(all,pendPage,td){
 const st=gst(pendPage?"b-pend":"bookings").f,cs=st.status||"",cw=st.when||"";
 const n=v=>v?all.filter(r=>r.status===v).length:all.length;
 const chip=(f,v,t,on,cnt)=>`<button type="button" class="chip${on?" on":""}" data-a="gchip" data-f="${f}" data-v="${v}" aria-pressed="${on}">${t}${cnt===undefined?"":` <span class="cn">${cnt}</span>`}</button>`;
 return `<div class="chips" aria-label="Filter bookings by status">${BST.map(([v,t])=>chip("status",v,t,pendPage?v==="Pending":cs===v,n(v))).join("")}</div>
 <div class="chips sm" aria-label="Filter bookings by date">${BWH.map(([v,t])=>chip("when",v,t,cw===v)).join("")}</div>`}
const stBtn=(r,v,t,cls)=>`<button class="btn s${cls?" "+cls:""}" data-a="st" data-k="bookings" data-i="${r.id}" data-v="${v}">${t}</button>`;
const completeBtn=r=>String(r.paymentStatus||"").toUpperCase()==="PAID"
 ?stBtn(r,"Completed","Complete")
 :`<button type="button" class="btn s payment-required" disabled title="Full payment is required before completing this booking" aria-label="Complete unavailable until fully paid">Complete</button>`;
const bact=r=>{
 const P=r.status==="Pending",C=r.status==="Confirmed",I=r.status==="In_progress";
 const main=P?stBtn(r,"Confirmed","Confirm")+stBtn(r,"Rejected","Reject","d")
  :C?stBtn(r,"In_progress","Start")+completeBtn(r)
  :I?completeBtn(r):"";
 const mi=(a,t,x,cls)=>`<button type="button" class="mi${cls?" "+cls:""}" data-a="${a}" ${x}>${t}</button>`;
 const items=((P||C)?mi("asgn","Assign room or therapist",`data-i="${r.id}"`):"")
  +(C?mi("st","Mark as no-show",`data-k="bookings" data-i="${r.id}" data-v="No-show"`,"d"):"")
  +((P||C||I)?mi("st","Cancel booking",`data-k="bookings" data-i="${r.id}" data-v="Cancelled"`,"d"):"")
  +mi("del","Archive",`data-k="bookings" data-i="${r.id}"`,"d");
 return `<div class="ra">${main}<details class="mnu"><summary class="btn s" aria-label="More actions" title="More actions">&#8943;</summary><div class="mnu-l">${items}</div></details></div>`};
const day=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");let cm=new Date();cm.setDate(1);
/* collapsible sections: a chevron next to the heading shows or hides the section; the choice is remembered in this browser */
let colS={};try{colS=JSON.parse(localStorage.getItem("bv_collapsed")||"{}")||{}}catch(e){}
const cSec=(key,title,body,first)=>`<section class="cs${colS[key]?" off":""}"><h2 class="sec"${first?' style="margin-top:0"':""}><button type="button" class="cs-h" data-a="cs" data-c="${key}" aria-expanded="${!colS[key]}">${title}<svg class="nav-chevron" viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg></button></h2><div class="cs-b">${body}</div></section>`;
let _gid=0;
/* nice whole-number axis ticks: step is 1, 2 or 5 x 10^k and never below minStep */
const niceTicks=(max,minStep)=>{const raw=max/4,mag=Math.pow(10,Math.floor(Math.log10(raw))),step=Math.max(minStep||1,[1,2,5,10].map(m=>m*mag).find(v=>v>=raw)),top=Math.ceil(max/step)*step;return{top,ticks:Array.from({length:Math.round(top/step)+1},(_,i)=>i*step)}};
/* smooth area/line chart. Colours come from CSS variables so it follows light/dark mode; it draws itself in when the page is first opened (see .ct.fresh in admin.css) */
const lineChart=(labels,vals,o={})=>{
 const W=o.W||560,H=o.H||240,L=o.W?64:58,R=28,T=18,B=34,n=vals.length,fmt=o.fmt||(v=>String(v)),max=Math.max(...vals,1),
 {top,ticks}=niceTicks(max,o.minStep),
 x=i=>L+(n<2?(W-L-R)/2:i*(W-L-R)/(n-1)),y=v=>T+(H-T-B)*(1-v/top),y0=y(0),
 col=o.c||"var(--chart-1)",id="lg"+(++_gid),
 grid=ticks.map(v=>`<line class="gl" x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/><text class="gt" x="${L-8}" y="${y(v)+4}" text-anchor="end">${esc(fmt(v))}</text>`).join(""),
 P=vals.map((v,i)=>[x(i),y(v)]),cl=q=>Math.min(y0,Math.max(T,q)),
 d=P.length<3?"M"+P.map(q=>q.join(",")).join("L"):P.reduce((a,q,i)=>{if(!i)return "M"+q.join(",");const pa=P[i-2]||P[i-1],pb=P[i-1],pe=P[i+1]||q,t=.18;return a+`C${pb[0]+(q[0]-pa[0])*t},${cl(pb[1]+(q[1]-pa[1])*t)} ${q[0]-(pe[0]-pb[0])*t},${cl(q[1]-(pe[1]-pb[1])*t)} ${q[0]},${q[1]}`},""),
 area=n>1?`<path class="lc-area" d="${d}L${x(n-1)},${y0}L${x(0)},${y0}Z" fill="url(#${id})"/>`:"";
 const pts=JSON.stringify(vals.map((v,i)=>[+x(i).toFixed(1),+y(v).toFixed(1),labels[i],fmt(v)]));
 return `<svg class="lc lc-l${o.W?" wide":""}" data-k="line" data-name="${esc(o.name||"")}" data-col="${esc(col)}" data-pts="${esc(pts)}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label||"Line graph")}: ${labels.map((l,i)=>l+" "+fmt(vals[i])).join(", ")}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" style="stop-color:${col}" stop-opacity=".32"/><stop offset="95%" style="stop-color:${col}" stop-opacity="0"/></linearGradient></defs>${grid}${area}<path class="lc-line" pathLength="1" d="${d}" style="stroke:${col}"/><g class="lc-hv" aria-hidden="true"><line class="lc-cross" x1="0" x2="0" y1="${T}" y2="${y0}"/></g><g class="lc-hd" aria-hidden="true"><circle class="lc-hot" r="5" style="stroke:${col}"/></g><rect class="lc-hit" x="${L-10}" y="0" width="${W-L-R+20}" height="${H-B+8}"/>${labels.map((l,i)=>`<text class="gt" x="${x(i)}" y="${H-10}" text-anchor="middle">${esc(l)}</text>`).join("")}</svg>`};
/* vertical bar chart, bars grow up from the baseline */
const barChart=(labels,vals,o={})=>{
 const W=o.W||520,H=o.H||240,L=34,R=10,T=26,B=44,n=vals.length,max=Math.max(...vals,1),{top,ticks}=niceTicks(max,1),
 y=v=>T+(H-T-B)*(1-v/top),y0=y(0),slot=(W-L-R)/Math.max(n,1),bw=Math.min(44,slot*.56),cx=i=>L+slot*i+slot/2,
 grid=ticks.map(v=>`<line class="gl" x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/><text class="gt" x="${L-8}" y="${y(v)+4}" text-anchor="end">${v}</text>`).join(""),
 bars=vals.map((v,i)=>{const h=Math.max(v?3:0,y0-y(v));return `<rect class="bar${i===o.hi?" hi":""}" style="--i:${i}" x="${cx(i)-bw/2}" y="${y0-h}" width="${bw}" height="${h}" rx="3"></rect><text class="gt bv" style="--i:${i}" x="${cx(i)}" y="${y0-h-7}" text-anchor="middle">${v}</text>`}).join(""),
 xl=labels.map((l,i)=>`<text class="gt" x="${cx(i)}" y="${H-16}" text-anchor="middle">${esc(l)}</text>`).join("");
 const bp=JSON.stringify(vals.map((v,i)=>[+cx(i).toFixed(1),+(y0-Math.max(v?3:0,y0-y(v))).toFixed(1),labels[i],String(v)]));
 return `<svg class="lc lc-b" data-k="bar" data-name="${esc(o.name||"")}" data-col="${esc(o.hi!=null?"var(--chart-1)":"var(--chart-1)")}" data-pts="${esc(bp)}" data-l="${L}" data-slot="${slot}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label||"Bar graph")}: ${labels.map((l,i)=>l+" "+vals[i]).join(", ")}">${grid}${bars}${xl}<g class="lc-hd" aria-hidden="true"><circle class="lc-hot" r="5" style="stroke:var(--chart-2)"/></g></svg>`};
/* animated horizontal progress bars: items = [label, value, optional colour] */
const hbars=(items,o={})=>{const mx=o.max||Math.max(1,...items.map(i=>i[1]));return `<div class="hb">${items.map(([l,v,c],i)=>`<div class="hbr" data-k="hb" data-t="${esc(l)}" data-v="${esc((o.fmt?o.fmt(v):v)+(o.suffix||""))}" data-name="${esc(o.name||"")}" data-col="${esc(c||"var(--chart-1)")}"><div class="hbh"><span>${esc(l)}</span><b>${o.fmt?o.fmt(v):v}${o.suffix||""}</b></div><div class="hbt"><i style="--w:${Math.min(100,Math.round(v/mx*100))}%;--d:${i*70}ms${c?";--c:"+c:""}"></i></div></div>`).join("")}</div>`};
/* hover detail for every graph: no dots at rest; when the cursor comes near, a guide line, a dot and a small detail card appear (see .gtip and .lc-* in admin.css) */
let _gtip,_gsv,_gi=-1,_gT,_hrow=null;const _ptsC=new WeakMap();
function gtipEl(){if(!_gtip){_gtip=document.createElement("div");_gtip.className="gtip";_gtip.setAttribute("role","tooltip");_gtip.innerHTML="<b></b><span><i></i><em></em></span>";document.body.appendChild(_gtip)}return _gtip}
function chartTipHide(){clearTimeout(_gT);_hrow=null;if(_gtip)_gtip.classList.remove("on");if(_gsv){_gsv.classList.remove("on","hov");_gsv.querySelectorAll(".bar.hov,.bv.hov").forEach(b=>b.classList.remove("hov"))}document.querySelectorAll(".hbr.hov").forEach(r=>r.classList.remove("hov"));_gsv=null;_gi=-1}
function chartTipShow(title,val,name,col,sx,sy,mode){
 const t=gtipEl(),vw=document.documentElement.clientWidth;
 if(t._k!==title+"|"+name+"|"+val+"|"+col)t.querySelector("b").textContent=title;const em=t.querySelector("em"),dot=t.querySelector("i");
 const key=title+"|"+name+"|"+val+"|"+col;
 if(t._k!==key){em.textContent=(name?name+" : ":"")+val;dot.style.background=col||"var(--chart-1)";t.style.setProperty("--gc",col||"var(--chart-1)");t._k=key;t._w=t.offsetWidth;t._h=t.offsetHeight}   /* measure only when the card content changed */
 const w=t._w,h=t._h;let lx,ly;
 if(mode==="above"){lx=sx-w/2;ly=sy-h-12}else{lx=sx+14;ly=sy+14;if(lx+w>vw-8)lx=sx-w-14}
 lx=Math.max(8,Math.min(lx,vw-w-8));if(ly<8)ly=sy+16;
 const was=t.classList.contains("on");if(!was)t.style.transition="none";
 t.style.transform="translate("+Math.round(lx)+"px,"+Math.round(ly)+"px)";
 if(!was){t.getBoundingClientRect();t.style.transition=""}t.classList.add("on")}
function chartMove(e){
 const tg=e.target.closest?e.target:null;if(!tg)return;
 const sv=tg.closest(".lc[data-pts]"),row=sv?null:tg.closest(".hbr[data-k=hb]");
 if(!sv&&!row){if(_gsv||_gtip&&_gtip.classList.contains("on"))chartTipHide();return}
 if(row){
  if(_gsv)chartTipHide();
  if(_hrow&&_hrow!==row)_hrow.classList.remove("hov");row.classList.add("hov");_hrow=row;
  chartTipShow(row.dataset.t,row.dataset.v,row.dataset.name,row.dataset.col,e.clientX,e.clientY,"cursor");return}
 const ctm=sv.getScreenCTM();if(!ctm)return;
 let P=_ptsC.get(sv);if(!P){try{P=JSON.parse(sv.dataset.pts)}catch(_){return}_ptsC.set(sv,P)}if(!P.length)return;
 const pt=sv.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;const lp=pt.matrixTransform(ctm.inverse());
 let i;if(sv.dataset.k==="bar"){const L=+sv.dataset.l,sl=+sv.dataset.slot;i=Math.floor((lp.x-L)/sl);if(i<0||i>=P.length){if(_gsv===sv)chartTipHide();return}}
 else{i=0;let b=1e9;P.forEach((q,j)=>{const d=Math.abs(q[0]-lp.x);if(d<b){b=d;i=j}})}
 if(_gsv&&_gsv!==sv)chartTipHide();
 const first=_gsv!==sv;_gsv=sv;
 if(i===_gi&&!first&&sv.classList.contains("on")){return}
 _gi=i;const q=P[i];
 const hv=sv.querySelector(".lc-hv"),hd=sv.querySelector(".lc-hd");
 if(first)sv.classList.add("snap");
 if(hv)hv.style.transform="translate("+q[0]+"px,0)";
 if(hd)hd.style.transform="translate("+q[0]+"px,"+q[1]+"px)";
 if(first){sv.getBoundingClientRect();sv.classList.remove("snap")}
 if(sv.dataset.k==="bar")sv.querySelectorAll(".bar").forEach((b,j)=>b.classList.toggle("hov",j===i));
 if(sv.dataset.k==="bar")sv.querySelectorAll(".bv").forEach((b,j)=>b.classList.toggle("hov",j===i));
 sv.classList.add("on");
 const a=sv.createSVGPoint();a.x=q[0];a.y=q[1];const sp=a.matrixTransform(ctm);
 chartTipShow(q[2],q[3],sv.dataset.name,sv.dataset.col,sp.x,sp.y,sv.dataset.k==="bar"?"above":"cursor")}
let _pmE,_pmR=0;document.addEventListener("pointermove",e=>{_pmE=e;if(!_pmR)_pmR=requestAnimationFrame(()=>{_pmR=0;chartMove(_pmE)})},{passive:true});   /* at most once per frame */
document.addEventListener("pointerdown",e=>{if(e.pointerType==="touch")chartMove(e)},{passive:true});
document.addEventListener("pointerup",e=>{if(e.pointerType==="touch"){clearTimeout(_gT);_gT=setTimeout(chartTipHide,2200)}},{passive:true});
document.addEventListener("pointerout",e=>{if(!e.relatedTarget)chartTipHide()},{passive:true});
window.addEventListener("scroll",chartTipHide,{passive:true});
window.addEventListener("hashchange",chartTipHide);
/* DropX-style gradient stat card */
const gx=(c,label,val,sub,ic)=>`<div class="gx ${c}"><div class="gxi">${ICONS[ic]||""}</div><small>${label}</small><b>${val}</b><p>${sub}</p></div>`;
const notificationDate=at=>{const d=new Date(at||"");return Number.isNaN(d.getTime())?"":d.toLocaleString()};
function systemNotifications(){
 const items=[];
 const add=(category,title,summary,at,href)=>items.push({category,title,summary,at,href});
 DB.allBookings().filter(x=>String(x.status).toUpperCase()==="PENDING").forEach(x=>add("Booking","New booking request",`${x.name} · ${x.serviceName||"No service"} · ${x.id}`,x.createdAt,"#b-pend"));
 DB.reschedules().filter(x=>x.status==="PENDING").forEach(x=>add("Reschedule","Reschedule request",`${x.customer} · ${x.service} · ${when(x.date)} at ${x.time}`,x.createdAt,"#b-res"));
 DB.allTxns().filter(x=>x.status==="PENDING").forEach(x=>add("Payment","Payment pending",`${x.customerId||"Customer"} · ${x.bookingId} · ${peso(x.amount)}`,x.createdAt,"#pay-txns"));
 DB.reviews().forEach(x=>add("Review","Guest review received",`${x.customer} · ${x.rating} stars · ${x.service}`,x.createdAt,"#reviews"));
 DB.adminNotifications().forEach(x=>add("Notification","System notification",`${x.customer} · ${x.text}${x.isRead?" · Read by customer":" · Unread by customer"}`,x.at,"#notif"));
 DB.adminLog().forEach(x=>add("System",x.action||"System activity",[x.admin,x.target,x.detail].filter(Boolean).join(" · "),x.at,"#log"));
 return items.sort((a,b)=>(Date.parse(b.at||"")||0)-(Date.parse(a.at||"")||0));
}
function renderAdminNotifications(){
 const feed=systemNotifications(),count=DB.allBookings().filter(x=>String(x.status).toUpperCase()==="PENDING").length+
  DB.reschedules().filter(x=>x.status==="PENDING").length+DB.allTxns().filter(x=>x.status==="PENDING").length;
 const button=$("#admin-notif-toggle"),badge=$("#admin-notif-count"),list=$("#admin-notif-list");
 if(!button||!badge||!list)return;
 badge.hidden=count===0;
 badge.textContent=count>99?"99+":String(count);
 button.setAttribute("aria-label",count?`System notifications, ${count} pending items`:"System notifications");
 list.innerHTML=feed.length?feed.slice(0,8).map(x=>`<a class="admin-notif-row" href="${x.href}"><small>${esc(x.category)}</small><b>${esc(x.title)}</b><span>${esc(x.summary||"")}</span><time>${esc(notificationDate(x.at))}</time></a>`).join(""):`<p class="admin-notif-empty">No system notifications yet.</p>`;
}
const V={
 dash(){const b=bk(),all=bkAll(),td=day(new Date()),rev=all.filter(x=>/Confirmed|Completed/.test(x.status)).reduce((q,x)=>q+Number(x.amount||0),0),
  today=b.filter(x=>x.date===td&&!/Cancelled|Rejected/.test(x.status)).sort((p,q)=>String(p.time||"").localeCompare(String(q.time||""))),
  pend=b.filter(x=>x.status==="Pending").length,
  resch=DB.reschedules().filter(x=>x.status==="PENDING").length,
  unasgn=b.filter(x=>/Pending|Confirmed/.test(x.status)&&!x.roomName).length,
  pcash=Number((DB.paymentAnalytics()||{}).pendingCashAmount||0),
  rooms=DB.rooms(),freeRooms=rooms.filter(r=>(r.liveStatus||r.room_status)==="AVAILABLE").length,
  ths=DB.therapists(),freeTh=ths.filter(t=>t.employment_status==="ACTIVE"&&t.availability_status==="AVAILABLE").length,
  now=b.filter(x=>x.status==="In_progress").length,
  tile=(href,label,n,warn)=>`<a class="card go${warn&&n?" warn":""}" href="${href}"><small>${label}</small><b>${n}</b></a>`,
  upc=b.filter(x=>x.date>td&&/Pending|Confirmed/.test(x.status)).sort((p,q)=>(p.date+String(p.time||"")).localeCompare(q.date+String(q.time||""))).slice(0,5),
  wk=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()+i);const k=day(d);return{k,l:i===0?"Today":d.toLocaleDateString("en-US",{weekday:"short"}),d:d.getDate(),n:b.filter(x=>x.date===k&&!/Cancelled|Rejected/.test(x.status)).length}}),
  wmax=Math.max(1,...wk.map(x=>x.n)),
  tr=Array.from({length:14},(_,i)=>{const d=new Date();d.setDate(d.getDate()-13+i);const k=day(d);return{l:i===0?d.toLocaleDateString("en-US",{month:"short",day:"numeric"}):String(d.getDate()),n:b.filter(x=>x.date===k&&!/Cancelled|Rejected/.test(x.status)).length}}),
  fmt=t=>{if(!t)return "";const[h,m]=String(t).split(":").map(Number);return (h%12||12)+":"+String(m||0).padStart(2,"0")+(h<12?" AM":" PM")};
  const cu=cust(),sc={},svc={};
  b.forEach(x=>{sc[x.status]=(sc[x.status]||0)+1;if(!/Cancelled|Rejected/.test(x.status)){const k=x.service||"Unspecified";svc[k]=(svc[k]||0)+1}});
  const stCol={Pending:"var(--chart-2)",Confirmed:"var(--chart-1)",In_progress:"#2e8077",Completed:"#71806D",Cancelled:"#c0625a",Rejected:"#9b4a4a","No-show":"#8d8777"},
   stItems=Object.entries(sc).sort((p,q)=>q[1]-p[1]).map(([k,v])=>[k.replace("_"," "),v,stCol[k]]),
   svcItems=Object.entries(svc).sort((p,q)=>q[1]-p[1]).slice(0,5),
   live=b.filter(x=>!/Cancelled|Rejected/.test(x.status)).length,done=b.filter(x=>x.status==="Completed").length,cx=b.length-live,
   pct=(p,t)=>t?Math.round(p/t*100):0,revN=all.filter(x=>/Confirmed|Completed/.test(x.status)).length,
   ln=(href,ic,label,val,warn)=>`<a class="dxl${warn&&val?" warn":""}" href="${href}">${ICONS[ic]||""}<b>${val}</b><span>${label}</span></a>`;
  return `<div class="qa"><button class="btn" data-a="add" data-k="bookings">Add booking</button><a class="btn s" href="#b-pend">Review pending${pend?" ("+pend+")":""}</a><a class="btn s" href="#b-cal">Open calendar</a><button type="button" class="btn s" data-a="remind" title="Notifies customers with a booking in the next 24 hours who keep reminders on. Each booking is reminded once.">Send appointment reminders</button></div>
  <div class="dx-stats">${gx("f","All bookings",b.length,pend+" waiting for approval","b-all")}${gx("g","Revenue entered",peso(rev),revN+" confirmed or completed","pay-dash")}${gx("s","Customers",cu.length,cu.filter(c=>c.active).length+" active accounts","customers")}${gx("o","Appointments today",today.length,now+" in progress now","b-cal")}</div>
  <div class="dx-links">${ln("#b-pend","b-pend","Pending bookings",pend,1)}${ln("#b-res","b-res","Reschedule requests",resch,1)}${ln("#b-all","b-all","Without a room",unasgn,1)}${ln("#pay-dash","pay-dash","Cash to collect",peso(pcash),0)}${ln("#b-all","b-all","In progress now",now,0)}${ln("#res-rooms","res-rooms","Rooms available",freeRooms+" of "+rooms.length,0)}${ln("#res-th","res-th","Therapists available",freeTh+" of "+ths.length,0)}${ln("#b-all","b-all","Completed",done,0)}</div>
  <div class="dx-row r43"><section class="dxc"><div class="dxh"><h2>Bookings, last 14 days</h2><a href="#reports">View reports &rarr;</a></div>${lineChart(tr.map(x=>x.l),tr.map(x=>x.n),{label:"Bookings per day, last 14 days",name:"Bookings",H:250})}<p class="demo" style="margin:8px 0 0">Appointments by date, excluding cancelled and rejected.</p></section>
  <section class="dxc"><div class="dxh"><h2>Next 7 days</h2><a href="#b-cal">Calendar &rarr;</a></div>${barChart(wk.map(x=>x.l+" "+x.d),wk.map(x=>x.n),{label:"Bookings per day for the next 7 days",name:"Bookings",hi:0})}</section></div>
  <div class="dx-row r2"><section class="dxc"><div class="dxh"><h2>Bookings by status</h2><a href="#b-all">All bookings &rarr;</a></div>${stItems.length?hbars(stItems):empty("No bookings yet.")}</section>
  <section class="dxc"><div class="dxh"><h2>Popular treatments</h2><a href="#services">Services &rarr;</a></div>${svcItems.length?hbars(svcItems.map(([k,v])=>[k,v])):empty("No bookings yet.")}</section></div>
  <div class="dx-row r2"><section class="dxc"><div class="dxh"><h2>Today</h2><a href="#b-cal">Calendar &rarr;</a></div>${today.length?`<ul class="l">${today.map(x=>`<li><b>${fmt(x.time)}</b> ${esc(x.name)} — ${esc(x.service||"No service")}${x.roomName?" · "+esc(x.roomName):' · <span style="color:var(--gd)">no room yet</span>'}<small>${esc(String(x.status).replace("_"," "))}</small></li>`).join("")}</ul>`:empty("No appointments today.")}</section>
  <section class="dxc"><div class="dxh"><h2>Live activity</h2><span class="live">Live</span></div>${V.log(5)}</section></div>
  <div class="dx-row r2"><section class="dxc"><div class="dxh"><h2>Coming up</h2><a href="#b-all">View all &rarr;</a></div>${upc.length?`<ul class="l">${upc.map(x=>`<li><b>${when(x.date)} ${fmt(x.time)}</b> ${esc(x.name)} \u2014 ${esc(x.service||"No service")}<small>${esc(String(x.status).replace("_"," "))}</small></li>`).join("")}</ul>`:empty("Nothing booked ahead yet. Add a booking to fill the calendar.")}</section>
  <section class="dxc"><div class="dxh"><h2>Spa performance</h2></div>${hbars([["Rooms available",pct(freeRooms,rooms.length)],["Therapists available now",pct(freeTh,ths.length)],["Completion rate",pct(done,live)],["Cancellation rate",pct(cx,b.length),"#c0625a"]],{suffix:"%",max:100})}</section></div>`},
 "b-all":()=>list("bookings"),"b-arch"(){const a=DB.archivedBookings();return `<p class="demo">Archived bookings are kept with their payment records and still count in reports and revenue. Restore returns one to All Bookings.</p>`+grid("b-arch",{ph:"Search archived bookings",head:["Customer","Service","Date","Amount","Status","Actions"],empty:"No archived bookings.",fl:[{k:"status",t:"Status",o:STATUS_OPT}],
  items:a.map(r=>({h:`<tr><td>${esc(r.name)}</td><td>${esc(r.serviceName)}</td><td>${when(r.date)}</td><td>${r.amount?peso(r.amount):"—"}</td><td><span class="pill ${esc(r.status).toLowerCase()}">${esc(cap(r.status))}</span></td><td class="a"><button class="btn s" data-a="restore" data-i="${esc(r.id)}">Restore</button><button class="btn s d" data-a="del-perm" data-i="${esc(r.id)}" style="margin-left:4px">Delete Permanently</button></td></tr>`,s:flat(r),f:{status:cap(r.status)}}))})},"b-pend":()=>list("bookings",r=>r.status==="Pending"),
 "b-cal"(){const y=cm.getFullYear(),m=cm.getMonth(),n=new Date(y,m+1,0).getDate(),s=cm.getDay(),b=bk();let c=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d=>`<div class="h">${d}</div>`).join("")+Array.from({length:s},(_,i)=>`<div class="n"><b>${new Date(y,m,0).getDate()-s+i+1}</b></div>`).join("");
  for(let d=1;d<=n;d++){const k=`${y}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;c+=`<div><b>${d}</b>${b.filter(x=>x.date===k).map(x=>`<span class="i ${esc(x.status).toLowerCase()}" title="${esc(x.name)} \u2014 ${esc(x.service||"")} ${esc(x.status)}${x.roomName?" \u00B7 "+esc(x.roomName):" \u00B7 no room yet"}">${esc(String(x.time||"").slice(0,5))} ${esc(x.name)}${x.roomName?" ("+esc(x.roomName)+")":""}</span>`).join("")}</div>`}
  c+=Array.from({length:(7-(s+n)%7)%7},(_,i)=>`<div class="n"><b>${i+1}</b></div>`).join("");
  return `<div class="bar"><button class="btn s" data-a="cal" data-v="-1">&larr; Prev</button><h2>${cm.toLocaleDateString(undefined,{month:"long",year:"numeric"})}</h2><button class="btn s" data-a="cal" data-v="1">Next &rarr;</button></div><div class="cal">${c}</div>`},
 "res-rooms"(){
  const rooms=DB.rooms();
  return `<p class="demo">Physical room status reflects whether a room is available for use, under maintenance, or inactive. Live state also marks rooms with upcoming appointments as reserved; those rooms can still be booked for non-overlapping times.</p>
  <div class="bar"><span>${rooms.length} ${rooms.length===1?"room":"rooms"}</span><button class="btn" data-a="add" data-k="res-rooms">Add Room</button></div>`+
  grid("res-rooms",{
    ph:"Search room code, name, category",
    head:["Code","Name","Category","Capacity","Status","Live State","Actions"],
    empty:"No rooms configured yet.",
    fl:[{k:"category",t:"Category",o:[["","All categories"],["Single Room Massage","Single Room"],["Couples Suite","Couples Suite"],["Family Spa Lounge","Family Spa Lounge"]]},{k:"status",t:"Status",o:[["","All statuses"],["AVAILABLE","Available"],["MAINTENANCE","Maintenance"],["INACTIVE","Inactive"]]}],
    items:rooms.map(r=>({
      h:`<tr><td><b>${esc(r.room_code)}</b></td><td>${esc(r.room_name)}</td><td>${esc(r.category_name||r.category_code)}</td><td>${r.min_guests===r.max_capacity?r.max_capacity:r.min_guests+"–"+r.max_capacity} guests</td><td><span class="pill ${r.room_status.toLowerCase()}">${esc(r.room_status)}</span></td><td><span class="pill ${(r.liveStatus||r.room_status).toLowerCase()}">${esc(r.liveStatus||r.room_status)}</span></td><td class="a"><button class="btn s" data-a="edit" data-k="res-rooms" data-i="${r.id}">Edit</button><button class="btn s" data-a="maint" data-i="${r.id}">Maintenance</button><button class="btn s${r.room_status==="INACTIVE"?"":" d"}" data-a="deact-room" data-i="${r.id}" data-v="${r.room_status==="INACTIVE"?"AVAILABLE":"INACTIVE"}">${r.room_status==="INACTIVE"?"Reactivate":"Deactivate"}</button></td></tr>`,
      s:flat(r),
      f:{category:r.category_name||r.category_code,status:r.room_status}
    }))
  });
 },
 "res-pkgs"(){
  const pkgs=DB.packages();
  return `<p class="demo">Documented spa packages and room categories. Rates are configured independently (PACKAGE_PRICING_RELATIONSHIP = 'INDEPENDENT') and never double-counted with treatment prices.</p>
  <div class="bar"><span>${pkgs.length} ${pkgs.length===1?"package":"packages"}</span><button class="btn" data-a="add" data-k="res-pkgs">Add Package</button></div>`+
  grid("res-pkgs",{
    ph:"Search package code, name, category",
    head:["Code","Package Name","Category","Duration","Base Rate","Extra Guest Rate","Status","Actions"],
    empty:"No packages configured.",
    items:pkgs.map(p=>({
      h:`<tr><td><b>${esc(p.package_code)}</b></td><td>${esc(p.name)}</td><td>${esc(p.category_code)}</td><td>${p.default_duration} mins</td><td>${peso(p.base_price)}</td><td>${p.additional_guest_price>0?peso(p.additional_guest_price)+" / guest":"—"}</td><td><span class="pill ${p.package_status.toLowerCase()}">${esc(p.package_status)}</span></td><td class="a"><button class="btn s" data-a="edit" data-k="res-pkgs" data-i="${p.id}">Edit</button><button class="btn s${p.package_status==='ACTIVE'?' d':''}" data-a="deact-pkg" data-i="${p.id}" data-v="${p.package_status==='ACTIVE'?'INACTIVE':'ACTIVE'}">${p.package_status==='ACTIVE'?'Deactivate':'Reactivate'}</button></td></tr>`,
      s:flat(p),
      f:{status:p.package_status}
    }))
  });
 },
 "res-th"(){
  const ths=DB.therapists();
  return `<p class="demo">Registered spa therapists, assigned shifts, meal breaks, and leaves. Operating shift bounds are 1:00 PM – 9:00 PM (Asia/Manila).</p>
  <div class="bar"><span>${ths.length} ${ths.length===1?"therapist":"therapists"}</span><button class="btn" data-a="add" data-k="res-th">Add Therapist</button></div>`+
  grid("res-th",{
    ph:"Search therapist code, name, specialization",
    head:["Code","Name","Contact","Specialization","Employment","Availability","Actions"],
    empty:"No therapists found.",
    items:ths.map(t=>({
      h:`<tr><td><b>${esc(t.employee_code)}</b></td><td>${esc(t.full_name)}</td><td>${esc(t.contact_number||"—")}<br><small>${esc(t.email||"")}</small></td><td>${esc(t.specialization||"All Services")}</td><td><span class="pill ${t.employment_status.toLowerCase()}">${esc(t.employment_status)}</span></td><td><span class="pill ${t.availability_status.toLowerCase()}">${esc(t.availability_status)}</span></td><td class="a"><button class="btn s" data-a="edit" data-k="res-th" data-i="${t.id}">Edit</button><button class="btn s" data-a="sched" data-i="${t.id}">Schedule &amp; Breaks</button><button class="btn s${t.employment_status==='ACTIVE'?' d':''}" data-a="deact-th" data-i="${t.id}" data-v="${t.employment_status==='ACTIVE'?'INACTIVE':'ACTIVE'}">${t.employment_status==='ACTIVE'?'Deactivate':'Reactivate'}</button></td></tr>`,
      s:flat(t),
      f:{status:t.employment_status}
    }))
  });
 },
 "res-clean"(){
  const cleanings=cleanTasks();
  const rooms=DB.rooms();
  const roomCard=r=>{const st=String(r.liveStatus||r.room_status||"").toLowerCase();return `
    <div class="rm" data-s="${esc(st)}">
      <div class="rm-top"><small>${esc(r.room_code)} · ${esc(r.category_name||r.category_code)}</small><span class="pill ${esc(st)}"><i class="rm-dot"></i>${esc(r.liveStatus||r.room_status)}</span></div>
      <b>${esc(r.room_name)}</b>
      <div class="rm-cap"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>${r.min_guests}–${r.max_capacity} guests</div>
    </div>`};
  const roomCards=`<div class="rms">${rooms.map(roomCard).join("")}</div>`;

  return cSec("clean-rooms","Room Operational States",`<div class="rgs">${roomCards}</div>`,1)+
  cSec("clean-log",bufMin()+"-Minute Cleaning Buffer Log",`<p class="demo">Every treatment is followed by a mandatory ${bufMin()}-minute cleaning buffer. Marking a task completed early logs it but keeps the room blocked until the buffer ends. Open tasks are always listed; finished ones for the last 60 days.</p>`+
  grid("res-clean",{
    ph:"Search room, booking, cleaner",
    head:["ID","Date","Room","Booking","Customer / Service","Service starts","Cleaning","Status","Cleaned by","Completed","Actions"],
    empty:"No cleaning tasks yet. A task appears here automatically when a booking is assigned a room ("+bufMin()+" minutes after the treatment ends). Confirm a booking and assign it a room to see one.",
    items:cleanings.map(c=>({
      h:`<tr><td>#${c.id}</td><td class="nw">${c.cleaning_date?when(c.cleaning_date):"\u2014"}</td><td><b>${esc(c.room_code||"Room "+c.room_id)}</b></td><td>${esc(c.booking_ref||c.booking_id||"\u2014")}</td><td>${esc(c.customer_name||"\u2014")}${c.service?`<br><small>${esc(c.service)}</small>`:""}</td><td class="nw">${esc(c.service_start||"\u2014")}</td><td class="nw">${esc(c.treatment_end_time||"—")} \u2013 <b>${esc(c.cleaning_end_time||"—")}</b><br><small>${c.cleaning_minutes||bufMin()} min</small></td><td class="nw"><span class="pill ${c.cleaning_status.toLowerCase()}">${esc(CLST[c.cleaning_status]||c.cleaning_status)}</span></td><td>${esc(c.cleaned_by||"Not yet")}${c.cleaning_notes?`<br><small>${esc(c.cleaning_notes)}</small>`:""}</td><td class="nw">${c.completed_at?cdt(c.completed_at):"\u2014"}</td><td class="a"><button class="btn s" data-a="upd-clean" data-i="${c.id}">Update Status</button></td></tr>`,
      s:flat(c),
      f:{status:c.cleaning_status}
    }))
  }));
 },
 "pay-dash"(){
  const a=DB.paymentAnalytics()||{},m=a.methods||{};
  const methods=[["GCASH_DEMO","GCash","#2e8077"],["MAYA_DEMO","Maya","var(--chart-1)"],["CASH_AT_SPA","Cash at Spa","var(--chart-2)"],["BANK_TRANSFER_DEMO","Bank Transfer","#71806D"]]
   .map(([k,l,c])=>({l,c,n:(m[k]||{}).count||0,amt:(m[k]||{}).amount||0}));
  const paidN=methods.reduce((q,x)=>q+x.n,0),plural=(n,w)=>n+" "+w+(n===1?"":"s");
  return `
   <p class="demo">Money recorded on bookings: confirmed payments, cash still to collect, refunds and forfeited downpayments.</p>
   <div class="dx-stats">${gx("f","Total payments",peso(a.totalSimulatedPayments),plural(paidN,"confirmed payment"),"pay-dash")}${gx("g","Pending cash at spa",peso(a.pendingCashAmount),"waiting to be confirmed","pay-txns")}${gx("s","Total refunds",peso(a.totalSimulatedRefunds),"returned to customers","b-res")}${gx("o","Forfeited downpayments",peso(a.totalForfeitedAmount),"kept after late cancellation","pay-sett")}</div>
   <div class="dx-row r43">
    <section class="dxc"><div class="dxh"><h2>Payment methods</h2><a href="#pay-txns">Transactions &rarr;</a></div>${hbars(methods.map(x=>[x.l+" \u00B7 "+plural(x.n,"payment"),x.amt,x.c]),{fmt:peso})}</section>
    <section class="dxc"><div class="dxh"><h2>Booking payment status</h2><a href="#b-all">All bookings &rarr;</a></div>${hbars([["Fully paid",a.fullyPaidBookings||0],["Partially paid",a.partiallyPaidBookings||0,"var(--chart-2)"],["Unpaid",a.unpaidBookings||0,"#c0625a"]])}</section>
   </div>
   <h2 class="sec">Recent Transactions</h2>
   ${V["pay-txns"](true)}
  `;
 },
 "pay-txns"(isMini){
  const txns=DB.allTxns()||[];
  const head=["Ref","Booking","Customer","Method","Type","Amount","Status","Actions"];
  const STATUS_TXN_OPT=[["","All statuses"],["PAID","Paid"],["PENDING","Pending"],["REFUNDED","Refunded"],["PARTIALLY_REFUNDED","Partially Refunded"],["FORFEITED","Forfeited"],["FAILED","Failed"],["CANCELLED","Cancelled"]];
  const METHOD_OPT=[["","All methods"],["GCASH_DEMO","GCash"],["MAYA_DEMO","Maya"],["CASH_AT_SPA","Cash at Spa"],["BANK_TRANSFER_DEMO","Bank Transfer"]];
  const dst=t=>t.transactionType==='REFUND'&&t.status==='PAID'?'REFUNDED':t.status;
  const items=txns.map(t=>({
   h:`<tr>
    <td><b>${esc(t.transactionRef||t.id)}</b></td>
    <td>${esc(t.bookingId)}</td>
    <td>${esc(t.customerId||"—")}</td>
    <td>${esc(t.paymentMethodLabel||t.paymentMethod||"—")}</td>
    <td><small>${esc((t.transactionType||"DOWNPAYMENT").replace(/_/g," "))}</small></td>
    <td><b>${peso(t.amount)}</b></td>
    <td><span class="pill ${dst(t).toLowerCase()}">${esc(dst(t))}</span></td>
    <td class="a">
     ${t.status==='PENDING'&&t.paymentMethod==='CASH_AT_SPA'?`<button class="btn s" data-a="confirm-cash" data-i="${esc(t.id)}" style="background:var(--forest);color:var(--iv)">Confirm Cash</button>`:''}
     ${t.status==='PAID'?`<button class="btn s" data-a="admin-rec" data-i="${esc(t.id)}">Receipt</button>`:''}
     ${(t.status==='PAID'&&t.transactionType!=='REFUND')||t.status==='PARTIALLY_REFUNDED'?`<button class="btn s dg" data-a="open-refund-txn" data-i="${esc(t.id)}" data-b="${esc(t.rawBookingId||t.bookingId)}" data-amt="${t.amount}">Refund</button>`:''}
     ${t.status==='PAID'&&t.type==='DOWNPAYMENT'?`<button class="btn s dg" data-a="forfeit-txn" data-i="${esc(t.id)}" data-b="${esc(t.rawBookingId||t.bookingId)}" data-amt="${t.amount}">Forfeit</button>`:''}
    </td>
   </tr>`,
   s:flat(t),
   f:{status:dst(t),method:t.paymentMethod}
  }));
  const gridHtml=grid(isMini?"pay-txns-mini":"pay-txns",{
   ph:"Search transaction reference, booking ID, customer...",
   head,
   empty:"No transactions recorded yet.",
   fl:[{k:"status",t:"Status",o:STATUS_TXN_OPT},{k:"method",t:"Method",o:METHOD_OPT}],
   items
  });
  return (isMini?'':``)+gridHtml;
 },
 "pay-sett"(){
  const s=DB.paymentSettings()||{};
  const dp=s.DOWNPAYMENT_PERCENTAGE||"25";
  const minDp=s.MIN_DOWNPAYMENT_AMOUNT||"500.00";
  const allowFull=s.ALLOW_FULL_PAYMENT!=="0";
  const forfeitLate=s.FORFEIT_LATE_CANCELLATION!=="0";
  const sw=(id,on,t,d,lock)=>`<label class="sw"><input type="checkbox" id="${id}" ${on?"checked":""}${lock?" disabled":""}><span><b>${t}</b><small>${d}</small></span></label>`;
  return `
   <form id="pay-sett-form" class="prf" novalidate>
    <div class="pr-col">
    <section class="pr-card">
     <h2 class="sec">Downpayment</h2>
     <div class="pr-row">
      <div class="f"><label for="set-dp">Percentage of the total (%)</label><input type="number" id="set-dp" min="1" max="100" value="${esc(dp)}" required></div>
      <div class="f"><label for="set-mindp">Minimum amount (&#8369;)</label><input type="number" id="set-mindp" min="0" step="50" value="${esc(minDp)}" required></div>
     </div>
     <p class="pr-hint">The customer pays the percentage of the total, or the minimum amount if that is higher (never more than the total).</p>
     <div class="pr-ex" aria-live="polite"><span>Try an amount</span><input type="number" id="pr-try" min="0" step="100" value="800" aria-label="Sample booking total in pesos"><b id="pr-out"></b></div>
    </section>
    </div>
    <div class="pr-col">
    <section class="pr-card">
     <h2 class="sec">Rules</h2>
     ${sw("set-allowfull",allowFull,"Allow full payment in advance","Customers can pay the whole amount instead of only the downpayment.")}
     ${sw("set-forfeit",forfeitLate,"Keep the downpayment on late cancellation","Cancelling less than 24 hours before the appointment forfeits the downpayment.")}
    </section>
    <section class="pr-card pr-sum" aria-live="polite">
     <h2 class="sec">Current policy</h2>
     <ul class="pr-sl">
      <li><span>Downpayment</span><b id="pr-s1"></b></li>
      <li><span>Full payment in advance</span><b id="pr-s2"></b></li>
      <li><span>Late cancellation (under 24 hours)</span><b id="pr-s3"></b></li>
     </ul>
     <p class="pr-hint">Updates as you edit. Click Save to apply it to new bookings.</p>
    </section>
    </div>
    <div class="dr pr-save"><button class="btn" type="submit">Save payment rules</button></div>
   </form>`;
 },
 services(){
   return list("services");
  },
  rooms(){
   return `<p class="demo">Website accommodation cards shown on the public Accommodations page (accommodations.html).</p>`+list("rooms");
  },
  wellness(){
   return `<p class="demo">Specialized wellness experiences shown on the public Wellness page (wellness.html).</p>`+list("wellness");
  },
  faqs:()=>list("faqs"),team:()=>list("team"),
 "b-res"(){const R=DB.reschedules(),pc=x=>x.status==="APPROVED"?"confirmed":x.status==="DECLINED"?"cancelled":x.status==="PENDING"?"pending":"inactive",tm=t=>t?t:"";
  return `<p class="demo">Customers ask to move a booking here. Approving moves it to the new time after the same double-booking check as any booking. Declining keeps the original time and tells the customer.</p>`+grid("b-res",{ph:"Search customer, service or booking ID",head:["Customer","Booking","Now","Requested","Reason","Status","Actions"],empty:"No reschedule requests yet.",
  fl:[{k:"status",t:"Status",o:[["","All requests"],["PENDING","Pending"],["APPROVED","Approved"],["DECLINED","Declined"],["WITHDRAWN","Withdrawn"]]}],
  items:R.map(x=>({h:`<tr><td>${esc(x.customer)}</td><td>${esc(x.booking)}<br><small>${esc(x.service)}</small></td><td>${when(x.currentDate)} ${esc(tm(x.currentTime))}</td><td><b>${when(x.date)} ${esc(x.time)}</b></td><td title="${esc(x.reason)}">${esc((x.reason||"—").length>80?x.reason.slice(0,80)+"…":(x.reason||"—"))}${x.adminNote?`<br><small>Note: ${esc(x.adminNote)}</small>`:""}</td><td><span class="pill ${pc(x)}">${esc(cap(x.status.toLowerCase()))}</span></td><td class="a">${x.status==="PENDING"?`<button class="btn s" data-a="rs" data-i="${x.id}" data-v="APPROVED">Approve</button><button class="btn s d" data-a="rs" data-i="${x.id}" data-v="DECLINED">Decline</button>`:""}</td></tr>`,s:flat(x),f:{status:x.status}}))})},
 reviews(){const R=DB.reviews(),st=n=>"★".repeat(n)+"☆".repeat(5-n),avg=R.filter(x=>!x.hidden).length?(R.filter(x=>!x.hidden).reduce((a,x)=>a+x.rating,0)/R.filter(x=>!x.hidden).length).toFixed(1):"—";
  return `<p class="demo">Reviews come from customers after a completed visit. Visible reviews appear in "Guest reviews" on the home page (first name and last initial only). Hiding a review removes it from the website; it is never deleted. Average of visible reviews: <b>${avg}</b></p>`+`<div class="dx-stats">${gx("f","Average rating",avg+(avg==="\u2014"?"":" \u2605"),"visible reviews only","reviews")}${gx("g","Total reviews",R.length,"shown and hidden","reviews")}${gx("s","Shown on website",R.filter(x=>!x.hidden).length,"guest reviews on the home page","reviews")}${gx("o","Hidden",R.filter(x=>x.hidden).length,"kept, not deleted","reviews")}</div><section class="dxc" style="margin-bottom:22px"><div class="dxh"><h2>Rating breakdown</h2></div>${hbars([5,4,3,2,1].map(n=>[n+" \u2605",R.filter(x=>x.rating===n).length,"var(--chart-2)"]),{max:Math.max(1,R.length)})}</section>`+grid("reviews",{ph:"Search customer, service or comment",head:["Customer","Service","Rating","Comment","Date","Website","Actions"],empty:"No reviews yet. They appear after customers review a completed booking.",
  fl:[{k:"rating",t:"Rating",o:[["","All ratings"],["5","5 stars"],["4","4 stars"],["3","3 stars"],["2","2 stars"],["1","1 star"]]},{k:"shown",t:"Website",o:[["","Shown and hidden"],["yes","Shown"],["no","Hidden"]]}],
  items:R.map(x=>({h:`<tr><td>${esc(x.customer)}<br><small>${esc(x.booking)}</small></td><td>${esc(x.service)}</td><td title="${x.rating} of 5" style="white-space:nowrap;color:#8A6A28">${st(x.rating)}</td><td>${x.comment?`<button type="button" class="rvlink" data-a="rvview" data-i="${x.id}" title="Click to read the full review">${esc(x.comment.length>140?x.comment.slice(0,140)+"…":x.comment)}</button>`:"—"}</td><td>${when(x.createdAt.slice(0,10))}</td><td><span class="pill ${x.hidden?"inactive":"confirmed"}">${x.hidden?"Hidden":"Shown"}</span></td><td class="a"><button class="btn s${x.hidden?"":" d"}" data-a="rv" data-i="${x.id}" data-v="${x.hidden?"0":"1"}">${x.hidden?"Show":"Hide"}</button></td></tr>`,s:flat(x),f:{rating:String(x.rating),shown:x.hidden?"no":"yes"}}))})},
 customers(){const c=cust();return `<p class="demo">Customers are never deleted. Deactivating signs them out and stops them logging in; their bookings and payment history are kept.</p>`+grid("customers",{ph:"Search name, email or phone",head:["Name","Email","Phone","Bookings","Last visit","Status","Actions"],empty:"Customers appear here when they register or are booked.",
  fl:[{k:"status",t:"Status",o:[["","All customers"],["Active","Active"],["Inactive","Inactive"],["Walk-in","Walk-in"]]}],
  items:c.map(x=>({h:`<tr><td>${esc(x.name)}</td><td>${esc(x.email||"—")}</td><td>${esc(x.phone||"—")}</td><td>${x.n}</td><td>${when(x.last)}</td><td>${x.reg?`<span class="pill ${x.active?"confirmed":"inactive"}">${x.active?"Active":"Inactive"}</span>`:`<span class="pill">Walk-in</span>`}</td><td class="a"><button class="btn s" data-a="cv" data-i="${esc(x.key)}">View</button>${x.reg?`<button class="btn s${x.active?" d":""}" data-a="act" data-i="${esc(x.key)}" data-v="${x.active?"0":"1"}">${x.active?"Deactivate":"Reactivate"}</button>`:""}</td></tr>`,s:flat(x),f:{status:x.reg?(x.active?"Active":"Inactive"):"Walk-in"}}))})},
 reports(){
   const b=bkAll();
   const revBookings=b.filter(x=>/Confirmed|Completed/.test(x.status)&&x.amount);
   const totalRev=revBookings.reduce((a,x)=>a+Number(x.amount||0),0);
   const avgTicket=revBookings.length ? Math.round(totalRev / revBookings.length) : 0;
   const m={};
   revBookings.forEach(x=>{const k=(x.date||"").slice(0,7)||"No date";m[k]=(m[k]||0)+Number(x.amount)});

   const by=(f)=>{const map={};b.forEach(x=>{const k=x[f]||"Unspecified";map[k]=(map[k]||0)+1});return Object.entries(map)};

   const now=new Date(),ms=Array.from({length:6},(_,i)=>{const d=new Date(now.getFullYear(),now.getMonth()-5+i,1);return{k:d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"),l:d.toLocaleDateString(undefined,{month:"short",year:"2-digit"})}});
   const live=b.filter(x=>!/Cancelled|Rejected/.test(x.status));
   const cRev=ms.map(o=>m[o.k]||0),cBk=ms.map(o=>live.filter(x=>(x.date||"").slice(0,7)===o.k).length);
   return `
     <p class="demo">Comprehensive operational reports and revenue analytics compiled from all booking records.</p>
     <div class="dx-stats">${gx("f","Total bookings (all-time)",b.length,"every booking on record","b-all")}${gx("g","Confirmed &amp; completed",revBookings.length,"counted in revenue","b-cal")}${gx("s","Total revenue (entered)",peso(totalRev),"amounts typed on bookings","pay-dash")}${gx("o","Avg. revenue / booking",peso(avgTicket),"confirmed or completed only","reports")}</div>

     ${cSec("rep-charts","Trends, last 6 months",`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:20px">
       <div class="pr-card"><h2 class="ct">Revenue</h2>${lineChart(ms.map(o=>o.l),cRev,{fmt:peso,label:"Monthly revenue",name:"Revenue",minStep:100})}</div>
       <div class="pr-card"><h2 class="ct">Bookings</h2>${lineChart(ms.map(o=>o.l),cBk,{c:"var(--chart-2)",label:"Bookings per month",name:"Bookings"})}<p class="demo" style="margin:8px 0 0">Excludes cancelled and rejected bookings.</p></div>
     </div>`,1)}
     <div style="height:28px"></div>
     ${cSec("rep-monthly","Monthly Revenue Summary",`<p class="demo">Revenue sums amounts entered on confirmed or completed bookings.</p>
     ${revBookings.length?table(["Month","Revenue"],Object.entries(m).sort().map(([k,v])=>`<tr><td><b>${esc(k)}</b></td><td><b style="color:var(--forest)">${peso(v)}</b></td></tr>`).join("")):empty("No revenue recorded yet.")}`,1)}

     <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:20px;margin-top:28px">
       <div>${cSec("rep-status","Bookings by Status",`<div class="dxc">${hbars(by("status").sort((p,q)=>q[1]-p[1]).map(([k,v])=>[k.replace("_"," "),v,{Pending:"var(--chart-2)",Confirmed:"var(--chart-1)",In_progress:"#2e8077",Completed:"#71806D",Cancelled:"#c0625a",Rejected:"#9b4a4a","No-show":"#8d8777"}[k]]))}</div>`,1)}</div>
       <div>${cSec("rep-service","Bookings by Service",`<div class="dxc">${hbars(by("service").sort((p,q)=>q[1]-p[1]).map(([k,v])=>[k,v]))}</div>`,1)}</div>
     </div>
   `;
  },
  revenue(){ return V.reports(); },
 notif(){const items=systemNotifications(),types=[...new Set(items.map(x=>x.category))].sort();return `<p class="demo">System activity, booking requests, reschedules, pending payments, and guest reviews.</p>`+grid("notif",{list:1,ph:"Search system notifications",empty:"No system notifications yet.",fl:[{k:"type",t:"Type",o:[["","All types"],...types.map(x=>[x,x])]}],items:items.map(x=>({h:`<li class="sys-notif"><a href="${x.href}"><b>${esc(x.title)}</b><span>${esc(x.summary||"")}</span><small>${esc(x.category)} · ${esc(notificationDate(x.at))}</small></a></li>`,s:flat(x),f:{type:x.category}}))})},
 log(n){const all=DB.adminLog(),li=x=>`<li><b>${esc(x.admin||"Admin")}</b> — ${esc(x.action)}${x.target?" · "+esc(x.target):""}${x.detail?"<br>"+esc(x.detail):""}<small>${new Date(x.at).toLocaleString()}</small></li>`;
  if(n){const l=all.slice(0,n);return l.length?`<ul class="l">${l.map(li).join("")}</ul>`:empty("No activity yet.")}
  return grid("log",{list:1,ph:"Search activity",empty:"No activity yet.",items:all.map(x=>({h:li(x),s:flat(x),f:{action:x.action}})),fl:[{k:"action",t:"Action",o:[["","All actions"]].concat([...new Set(all.map(x=>x.action))].sort().map(a=>[a,a]))}]})},
 settings:()=>{
  const tabs=[["biz","Business info"],["rules","Booking rules"],["acct","Account"]];
  const body=stab==="rules"?setRules():stab==="acct"?setAcct():setBiz();
  return `<div class="stabs" role="tablist">${tabs.map(([k,t])=>`<button type="button" role="tab" class="${stab===k?"on":""}" aria-selected="${stab===k}" data-a="stab" data-v="${k}">${t}</button>`).join("")}</div><div class="spane">${body}</div>`}
};

function cust(){const m={};
 DB.customers().filter(c=>c.role!=="ADMIN").forEach(c=>{m[c.id]={key:c.id,reg:true,active:c.active!==false,name:c.fullName,email:c.email,phone:c.phone,n:0,last:""}});
 bkAll().forEach(x=>{const k=x.customerId||(x.email||x.name||"").toLowerCase();if(!k)return;const c=m[k]||(m[k]={key:k,reg:false,active:true,name:x.name,email:x.email,phone:x.phone,n:0,last:""});c.n++;if((x.date||"")>c.last)c.last=x.date});return Object.values(m)}
function custView(key){const cu=DB.customers().find(c=>c.id===key||c.email===key),bs=DB.allBookings().concat(DB.archivedBookings()).filter(b=>(b.customerId||(b.email||b.name||"").toLowerCase())===key).sort((a,b)=>(b.date||"").localeCompare(a.date||"")),ts=cu?DB.allTxns().filter(t=>t.customerId===cu.id):[],n=s=>bs.filter(b=>b.status===s).length,sp=ts.filter(t=>t.status==="PAID").reduce((a,t)=>a+t.amount,0),f=bs[0]||{};
 const nm=cu?cu.fullName:f.name||"Guest",ini=nm.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join("")||"?",acts=cu?DB.activity(cu.id):[];
 const bl=bs.length?`<ul class="l cv-l">${bs.map(b=>`<li><div class="cv-r"><b>${esc(b.serviceName)}</b><small>${when(b.date)} \u00B7 ${esc(b.id)}${b.cancelReason?" \u00B7 "+esc(b.cancelReason):""}</small></div><span class="pill ${b.status.toLowerCase()}">${b.status}</span></li>`).join("")}</ul>`:empty("No bookings.");
 const tl=ts.length?`<ul class="l cv-l">${ts.map(t=>`<li><div class="cv-r"><b>${esc(t.description)}</b><small>${esc(t.id)} \u00B7 ${esc(t.bookingId)}</small></div><div class="cv-amt"><span>${peso(t.amount)}</span><span class="pill ${t.status.toLowerCase()}">${t.status}</span></div></li>`).join("")}</ul>`:empty("No transactions.");
 const al=acts.length?`<ul class="l cv-l">${acts.slice(0,10).map(a=>`<li><div class="cv-r"><b>${esc(a.text)}</b><small>${new Date(a.at).toLocaleString()}</small></div></li>`).join("")}</ul>`:empty("No activity.");
 const tabs=[["b","Bookings",bs.length,bl],["t","Transactions",ts.length,tl],["a","Activity",Math.min(acts.length,10),al]];
 $("#cvb").innerHTML=`<div class="cv-head"><span class="cv-av" aria-hidden="true">${esc(ini)}</span><div class="cv-id"><b>${esc(nm)}</b><div class="cv-m"><span>${esc(cu?cu.email:f.email||"No email")}</span><small>${cu?"Member since "+when(cu.createdAt.slice(0,10)):"Walk-in / not a registered member"}</small></div></div></div>
 <div class="cards cv-stats"><div class="card"><small>Total bookings</small><b>${bs.length}</b></div><div class="card"><small>Completed</small><b>${n("COMPLETED")}</b></div><div class="card"><small>Cancelled</small><b>${n("CANCELLED")}</b></div><div class="card"><small>Transactions</small><b>${ts.length}</b></div><div class="card hl"><small>Total spending</small><b>${peso(sp)}</b></div></div>
 <div class="cv-tabs" role="tablist" aria-label="Customer history">${tabs.map(([k,t,c],i)=>`<button type="button" role="tab" id="cvt-${k}" class="${i?"":"on"}" aria-selected="${i===0}" aria-controls="cvp-${k}" data-a="cvtab" data-v="${k}">${t}<em>${c}</em></button>`).join("")}</div>
 ${tabs.map(([k,,,h],i)=>`<div class="cv-pane" id="cvp-${k}" role="tabpanel" aria-labelledby="cvt-${k}"${i?" hidden":""}>${h}</div>`).join("")}`;$("#cvd").showModal()}

/* ---- Settings page (tabs) ---- */
let stab="biz";
const BIZ=[["Address","Address","text","Shown in the footer and on the Contact page."],["Phone","Phone","text","Customers call or text this number."],["Email","Email","email","Where customers can reach the spa."],["Opening hours","Opening hours","text","For example: Daily, 1:00 PM - 9:00 PM."]];
const BIZ_DEF={"Address":"123 Bella Vista Drive, Tagaytay City, Cavite 4120, Philippines","Phone":"+63 917 123 4567","Email":"hello@bellavistaoasis.example","Opening hours":"Daily, 1:00 PM - 9:00 PM"};
const bizVal=sec=>{const b=ld("content").find(x=>x.section===sec);return b?b.text:(BIZ_DEF[sec]||"")};
const setBiz=()=>`<form id="biz-form" class="pr-card sform" novalidate>
 <h2 class="sec">Business info</h2>
 <p class="pr-hint">These details appear on your public website. Changes show on the site right after you save.</p>
 ${BIZ.map(([sec,t,type,h])=>`<div class="f"><label for="biz-${sec.replace(/\W/g,"")}">${t}</label><input id="biz-${sec.replace(/\W/g,"")}" data-sec="${esc(sec)}" type="${type}" value="${esc(bizVal(sec))}"><small class="fh">${h}</small></div>`).join("")}
 <div class="dr"><button class="btn" type="submit">Save business info</button></div></form>`;
const ruleRow=(t,v,h)=>`<li><div><b>${t}</b><small>${h}</small></div><span class="rv">${v}</span></li>`;
const setRules=()=>`<section class="pr-card sform"><h2 class="sec">Booking rules</h2>
 <p class="pr-hint">These rules are enforced on every booking. To change one, edit <code>php/config.php</code>. Payment rules have their own page.</p>
 <ul class="rl">
  ${ruleRow("Opening hours","1:00 PM to 9:00 PM","Treatment and cleaning must both finish before closing.")}
  ${ruleRow("Cleaning buffer",bufMin()+" minutes","Added after every treatment.")}
  ${ruleRow("Cancel or reschedule notice","24 hours","Customers must ask at least this far ahead.")}
  ${ruleRow("Reschedule requests","3 per booking","")}
  ${ruleRow("Booking window","90 days ahead","")}
  ${ruleRow("Minimum notice for same-day","60 minutes","")}
  ${ruleRow("Open bookings per customer","5","Stops one account from holding the calendar.")}
  ${ruleRow("Guests per booking","1 to 6","Depends on the suite.")}
 </ul><div class="dr"><a class="btn s" href="#pay-sett">Open payment rules</a></div></section>`;
const setAcct=()=>`<section class="pr-card sform"><h2 class="sec">Account</h2>
 <p class="pr-hint">Signed in as <b>${esc(U.fullName)}</b> (${esc(U.email)}). Role: Administrator.</p>
 <h3 class="sub">Change password</h3>
 <form id="apw" novalidate><div class="f"><label for="pc">Current password</label><input id="pc" type="password" autocomplete="current-password"></div><div class="f"><label for="pn">New password</label><input id="pn" type="password" autocomplete="new-password"></div><div class="f"><label for="pf">Confirm new password</label><input id="pf" type="password" autocomplete="new-password"></div><button class="btn" type="submit">Update password</button><p id="apwm" role="status" style="font-size:.85rem;margin-top:10px"></p></form></section>`;
/* ---- light / dark mode (saved per browser) ---- */
(function(){const root=document.documentElement,btn=$("#thm"),lab=$("#thmt");if(!btn)return;
 const apply=(m,save)=>{root.setAttribute("data-theme",m);const d=m==="dark";btn.setAttribute("aria-pressed",String(d));btn.setAttribute("aria-label",d?"Switch to light mode":"Switch to dark mode");btn.title=d?"Switch to light mode":"Switch to dark mode";if(lab)lab.textContent=d?"Light":"Dark";if(save){root.classList.add("theming");clearTimeout(apply._t);apply._t=setTimeout(()=>root.classList.remove("theming"),350);try{localStorage.setItem("bv_theme",m)}catch(e){}}};
 apply(root.getAttribute("data-theme")==="dark"?"dark":"light");
 btn.addEventListener("click",()=>apply(root.getAttribute("data-theme")==="dark"?"light":"dark",true))})();
let lastView=null,freshT;
function show(){
 const v=(location.hash||"#dash").slice(1);
 const k=V[v]?v:"dash";
 let navKey=k;
 if(k==="revenue") navKey="reports";

 $("#ttl").textContent=TT[k]||TT[navKey]||"Dashboard";
 /* same page redrawn (filter chip, tab, search): keep the scroll place and the focused control instead of jumping to the top */
 const sameView=k===lastView,moved=!sameView&&lastView!==null,keepY=window.scrollY,sbEl=$("#sn"),keepSb=sbEl?sbEl.scrollTop:0,fe=document.activeElement,
  fk=sameView&&fe&&fe.closest&&fe.closest("#ct")&&fe.dataset?{a:fe.dataset.a,f:fe.dataset.f,v:fe.dataset.v,c:fe.className,cls:fe.id}:null;
 chartTipHide();$("#ct").innerHTML=V[k]();renderAdminNotifications();
 if(sameView){
  window.scrollTo(0,keepY);
  if(fk&&(fk.a||fk.cls)){const sel=fk.cls?"#"+CSS.escape(fk.cls):'[data-a="'+fk.a+'"]'+(fk.f?'[data-f="'+fk.f+'"]':"")+(fk.v?'[data-v="'+fk.v+'"]':"");try{const n=$("#ct").querySelector(sel);if(n)n.focus({preventScroll:true})}catch(e){}}
 }
 $("#ct").classList.toggle("fresh",k!==lastView);$("#ct").classList.toggle("dx",!!$("#ct .dx-stats"));lastView=k;   /* card stagger + count-up only when the page changes, not on every filter click */
 if($("#ct").classList.contains("fresh")){clearTimeout(freshT);freshT=setTimeout(()=>$("#ct").classList.remove("fresh"),1500)}
 if(!sameView){$("#ct").style.animation="none";
 $("#ct").offsetWidth;
 $("#ct").style.animation=""}

 document.querySelectorAll(".nav-link, .nav-dash").forEach(a=>{
  const isTarget=a.getAttribute("href")==="#"+navKey;
  a.classList.toggle("on",isTarget);
  if(isTarget){
   const grp=a.closest(".nav-group");
   if(grp){
    grp.classList.remove("collapsed");
    const hdr=grp.querySelector(".nav-group-header");
    if(hdr) hdr.setAttribute("aria-expanded","true");
   }
  }
 });

 /* sidebar: keep its scroll place; only nudge the selected link into view if it is off screen */
 if(sbEl){sbEl.scrollTop=keepSb;const on=sbEl.querySelector(".nav-link.on, .nav-dash.on");if(on){const r=on.getBoundingClientRect(),b=sbEl.getBoundingClientRect();if(r.top<b.top||r.bottom>b.bottom)on.scrollIntoView({block:"nearest"})}}
 $("#sb").classList.remove("open");
 const bd=document.getElementById("sb-backdrop");
 if(bd) bd.classList.remove("open");
 $("#bg").setAttribute("aria-expanded","false");
 /* a new page was opened: move focus into it, so keyboard and screen-reader users are not left on the sidebar (not on first load or redraws) */
 if(moved&&!document.querySelector("dialog[open]"))$("#ct").focus({preventScroll:true});
}
addEventListener("hashchange",show);show();
const notifToggle=$("#admin-notif-toggle"),notifMenu=$("#admin-notif-menu");
notifToggle.addEventListener("click",()=>{
 notifMenu.hidden=!notifMenu.hidden;
 notifToggle.setAttribute("aria-expanded",String(!notifMenu.hidden));
 if(!notifMenu.hidden)renderAdminNotifications();
});
notifMenu.addEventListener("click",e=>{if(e.target.closest("a")){notifMenu.hidden=true;notifToggle.setAttribute("aria-expanded","false")}});
document.addEventListener("click",e=>{
 if(!e.target.closest(".admin-notif-wrap")&&!notifMenu.hidden){notifMenu.hidden=true;notifToggle.setAttribute("aria-expanded","false")}
});
document.addEventListener("keydown",e=>{
 if(e.key==="Escape"&&!notifMenu.hidden){notifMenu.hidden=true;notifToggle.setAttribute("aria-expanded","false");notifToggle.focus()}
});

/* ---------- Phone card layout: every table row becomes a card (CSS in admin.css, max-width:700px). Each cell is labelled from its column heading ---------- */
{const label=root=>{root.querySelectorAll(".tw table").forEach(t=>{const hs=[...t.querySelectorAll("thead th")].map(h=>h.textContent.trim());
  if(!hs.length)return;t.setAttribute("role","table");t.querySelectorAll("tbody tr").forEach(r=>{r.setAttribute("role","row");[...r.children].forEach((c,i)=>{if(c.tagName!=="TD")return;c.setAttribute("role","cell");if(hs[i]&&!c.classList.contains("a")&&c.getAttribute("data-label")!==hs[i])c.setAttribute("data-label",hs[i])})})})};
 const ct=$("#ct");let q=0;new MutationObserver(()=>{cancelAnimationFrame(q);q=requestAnimationFrame(()=>label(ct))}).observe(ct,{childList:true,subtree:true});label(ct)}

/* ---------- Unsaved changes value-snapshot tracking & discard modal ---------- */
let activeForm = null, activeSnapshot = "";

function serializeForm(form){
 if(!form) return "";
 const els = Array.from(form.querySelectorAll("input, select, textarea"));
 return els.map(el => {
  if(el.type === "checkbox" || el.type === "radio") return (el.name||el.id)+":"+el.checked;
  return (el.name||el.id)+":"+el.value;
 }).join("||");
}

function trackForm(form){
 if(!form) return;
 activeForm = form;
 activeSnapshot = serializeForm(form);
}

function clearDirty(){
 activeForm = null;
 activeSnapshot = "";
}

function hasUnsavedChanges(){
 if(!activeForm || !activeForm.isConnected) return false;
 return serializeForm(activeForm) !== activeSnapshot;
}

async function confirmDiscard(){
 if(!hasUnsavedChanges()){
  clearDirty();
  return true;
 }
 const discard = await Notice.confirm({
  title: "Unsaved Changes",
  message: "You have unsaved changes. Do you want to leave without saving?",
  confirmLabel: "Discard Changes",
  cancelLabel: "Keep Editing",
  danger: true
 });
 if(discard){
  clearDirty();
  return true;
 }
 return false;
}

document.addEventListener("input", e=>{
 const f = e.target.closest("#df, #asgn-form, #maint-form, #clean-form, #refund-form, #pay-sett-form, #apw, #biz-form");
 if(f && f !== activeForm){
  trackForm(f);
 }
});
document.addEventListener("change", e=>{
 const f = e.target.closest("#df, #asgn-form, #maint-form, #clean-form, #refund-form, #pay-sett-form, #apw, #biz-form");
 if(f && f !== activeForm){
  trackForm(f);
 }
});

window.addEventListener("beforeunload", e=>{
 if(hasUnsavedChanges()){
  e.preventDefault();
  e.returnValue = "";
 }
});

document.addEventListener("click", async e=>{
 const link = e.target.closest("#sb a");
 if(link && hasUnsavedChanges()){
  e.preventDefault();
  const href = link.getAttribute("href");
  const discard = await confirmDiscard();
  if(discard){
   location.hash = href;
  }
 }
}, true);

["#dlg", "#asgn-dlg", "#maint-dlg", "#clean-dlg", "#refund-dlg"].forEach(sel=>{
 const d = document.querySelector(sel);
 if(d){
  d.addEventListener("cancel", async e=>{
   if(hasUnsavedChanges()){
    e.preventDefault();
    if(await confirmDiscard()) d.close();
   }
  });
 }
});

/* add / edit form */
let cur=null;
function form(k,id){clearDirty();const s=SC[k],r=id?ld(k).find(x=>String(x.id)===String(id)):{status:"Pending",date:day(new Date())};cur={k,id};$("#dt").textContent=(id?"Edit ":"Add ")+s.t.toLowerCase();
 $("#fl").innerHTML=s.f.map(([n,l,t,o])=>k==="res-th"&&n==="specializations"?therapistSpecializationField(r):`<div class="f"><label for="f_${n}">${l}</label>${t==="textarea"?`<textarea id="f_${n}" rows="3">${esc(r[n]||"")}</textarea>`:t==="photo"?`<input id="f_${n}" type="hidden" value="${esc(r[n]||"")}"><div class="ph-up"><div class="ph-pv" id="pv_${n}">${r[n]?`<img src="${esc(r[n])}" alt="">`:"<span>No photo</span>"}</div><div><input id="up_${n}" type="file" accept="image/jpeg,image/png,image/webp"><small id="ps_${n}">JPG, PNG or WebP. It is resized automatically.</small><button type="button" class="btn s d" id="pr_${n}"${r[n]?"":" hidden"}>Remove photo</button></div></div>`:t==="select"?`<select id="f_${n}">${o.map(x=>`<option${r[n]===x?" selected":""}>${x}</option>`).join("")}</select>`:t==="autocode"?`<input id="f_${n}" type="text" value="${esc(r[n]||"")}" placeholder="${id?"":"Generated automatically on save"}" readonly><small>Employee codes are assigned automatically and cannot be changed.</small>`:`<input id="f_${n}" type="${t||"text"}" value="${esc(r[n]||"")}"${t==="number"?' min="0"':""}>`}</div>`).join("");
 const specializationGroup=$("#f_specializations");
 if(specializationGroup)specializationGroup.addEventListener("change",e=>{
  const all=specializationGroup.querySelector("[data-specialization-all]");
  const serviceBoxes=specializationGroup.querySelectorAll("[data-service-specialization]");
  if(e.target.matches("[data-specialization-all]")){
   serviceBoxes.forEach(box=>{box.disabled=all.checked;if(all.checked)box.checked=false});
  }else if(e.target.matches("[data-service-specialization]")&&e.target.checked){
   all.checked=false;serviceBoxes.forEach(box=>box.disabled=false);
  }
 });
 const ph=$("#f_phone");if(ph)formatPhoneInput(ph);
 trackForm($("#df"));
 s.f.filter(f=>f[2]==="photo").forEach(([n])=>{const inp=$("#up_"+n),hid=$("#f_"+n),pv=$("#pv_"+n),st=$("#ps_"+n),rm=$("#pr_"+n);
  rm.onclick=()=>{hid.value="";pv.innerHTML="<span>No photo</span>";inp.value="";rm.hidden=true};
  inp.onchange=async()=>{const f=inp.files[0];if(!f)return;st.textContent="Uploading...";
   try{const bmp=await createImageBitmap(f),sc=Math.min(1,480/Math.max(bmp.width,bmp.height)),c=document.createElement("canvas");c.width=Math.round(bmp.width*sc);c.height=Math.round(bmp.height*sc);c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);
    const r=await DB.uploadTeamPhoto(c.toDataURL("image/jpeg",.85));
    if(!r.ok){st.textContent=r.data.error||"Upload failed.";inp.value="";return}
    hid.value=r.data.path;pv.innerHTML=`<img src="${esc(r.data.path)}?t=${Date.now()}" alt="">`;st.textContent="Uploaded. Press Save to keep it.";rm.hidden=false}
   catch{st.textContent="That file could not be read as an image.";inp.value=""}}});
 $("#dlg").showModal();(k==="res-th"?$("#f_name"):$("#fl input,#fl select,#fl textarea"))?.focus()}
$("#df").addEventListener("submit",async e=>{e.preventDefault();const {k,id}=cur,s=SC[k],d={};s.f.forEach(([n])=>{if(k==="res-th"&&n==="specializations"){const group=$("#f_specializations"),all=group.querySelector("[data-specialization-all]");d[n]=all.checked?"ALL":[...group.querySelectorAll("[data-service-specialization]:checked")].map(box=>box.value).join(", ")}else d[n]=$("#f_"+n).value.trim()});
 const requiredField=k==="res-th"?"name":s.f[0][0];
 if(!d[requiredField]){$("#f_"+requiredField).focus();return}
 if(k==="res-th"&&!d.specializations){Notice.warning("Specialization Required","Select at least one spa service or choose All services.");return}
 if(d.phone){
  if(!isValidPhone(d.phone)){
   Notice.warning("Invalid Phone Number", "Phone number must contain 11 digits (09…) or 12 digits (639…).");
   const el=$("#f_phone");if(el)el.focus();
   return;
  }
  d.phone=formatPhone(d.phone);
 }
 if(k==="bookings"){const r=await DB.saveBooking({...d,status:d.status.toUpperCase()},id);if(!r.ok){Notice.error("Save Booking Failed", r.data.error||"Could not save the booking.");return}await log((id?"Edited":"Added")+" booking: "+d.name);$("#dlg").close();show();return}
 if(k==="res-rooms"){const r=await DB.saveRoom(d,id);if(!r.ok){Notice.error("Save Room Failed", r.data.error||"Could not save room.");return}await DB.loadAdmin();$("#dlg").close();show();return}
 if(k==="res-pkgs"){const r=await DB.savePackage(d,id);if(!r.ok){Notice.error("Save Package Failed", r.data.error||"Could not save package.");return}await DB.loadAdmin();$("#dlg").close();show();return}
 if(k==="res-th"){const r=await DB.saveTherapist(d,id);if(!r.ok){Notice.error("Save Therapist Failed", r.data.error||"Could not save therapist.");return}await DB.loadAdmin();$("#dlg").close();show();return}
 const a=ld(k);if(k==="content"&&!id&&a.some(x=>x.section===d.section)){Notice.warning("Section Exists", "That section already has a block. Use Edit on it instead.");return}
 if(id){Object.assign(a.find(x=>String(x.id)===String(id)),d)}else{a.unshift({id:Date.now().toString(36),...d})}
 const r=await sv(k,a);if(!r.ok)return;clearDirty();await log(`${id?"Edited":"Added"} ${s.t.toLowerCase()}: ${d[s.f[0][0]]}`);$("#dlg").close();show()});
$("#dc").onclick=async()=>{if(await confirmDiscard())$("#dlg").close();};

/* Resource Dialog Handlers */
function refreshTherapistSelection(){
  const wrap=$("#asgn-therapists");
  if(!wrap)return;
  const boxes=[...wrap.querySelectorAll("input[type=checkbox]")];
  const count=boxes.filter(box=>box.checked).length;
  const required=Math.max(1,Number(wrap.dataset.required)||1);
  boxes.forEach(box=>{box.disabled=!box.checked&&count>=required});
  const target=$("#asgn-th-count");
  target.textContent=count>required
    ? `${count} selected; remove ${count-required} to match the ${required} guests.`
    : `${count} of ${required} therapists selected${count===required?"; maximum reached.":"; choose a different therapist for each guest."}`;
}
$("#asgn-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const bkId=$("#asgn_bkid").value;
  const roomSelect=$("#asgn_r");
  const roomId=roomSelect.value;
  const therapistWrap=$("#asgn-therapists");
  const therapistIds=[...therapistWrap.querySelectorAll("input[type=checkbox]:checked")].map(x=>Number(x.value));
  const currentTherapistIds=(therapistWrap.dataset.cur||"").split(",").filter(Boolean).map(Number);
  const requiredTherapists=Number(therapistWrap.dataset.required)||1;
  const curRoom=roomSelect.dataset.cur||"";
  const roomChanged=!roomSelect.disabled&&roomId&&String(roomId)!==String(curRoom);
  const therapistChanged=therapistIds.length!==currentTherapistIds.length||therapistIds.some(id=>!currentTherapistIds.includes(id));
  if(!roomChanged&&!therapistChanged){Notice.warning("Assignment Required", "Please edit the room or select a therapist to assign.");return}
  if(therapistIds.length>requiredTherapists){Notice.warning("Therapist Limit Reached",`A booking for ${requiredTherapists} guests can have no more than ${requiredTherapists} therapist assignments.`);return}
  if(therapistChanged&&therapistIds.length!==requiredTherapists){Notice.warning("Therapist Count Required",`Select one therapist for each guest (${requiredTherapists} required).`);return}
  const reason=($("#asgn_reason")?$("#asgn_reason").value:"").trim();
  if(roomChanged&&roomSelect.dataset.hasCurrent==="true"&&reason.length<5){Notice.warning("Reason Required","Enter a reason (at least 5 characters) to change the customer's room.");return}
  const rObj = DB.rooms().find(r=>String(r.id)===String(roomId));
  const therapistNames=therapistIds.map(id=>DB.therapists().find(t=>Number(t.id)===id)?.full_name).filter(Boolean);
  const ok = await Notice.confirm({
   title: "Confirm Room and Therapist Assignments?",
   message: "Save resource assignment for Booking #"+bkId+"?" + (roomChanged&&rObj?"\n• Suite: "+esc(rObj.room_code)+" ("+esc(rObj.room_name)+")":"") + (therapistNames.length?"\n• Therapists: "+therapistNames.map(esc).join(", "):""),
   confirmLabel: "Assign Resources",
   cancelLabel: "Cancel"
  });
  if(!ok) return;
  if(roomChanged){
    const r=await DB.assignRoom(bkId,roomId,reason);
    if(!r.ok){Notice.error("Room Assignment Failed", r.data.error||"Could not assign room.");return}
  }
  if(therapistChanged){
    const r=await DB.assignTherapist(bkId,therapistIds);
    if(!r.ok){Notice.error("Therapist Assignment Failed", r.data.error||"Could not assign therapist.");return}
  }
  Notice.toast("success", "Room and therapist assignments saved successfully.");
  clearDirty();await DB.loadAdmin();
  $("#asgn-dlg").close();
  show();
});
$("#asgn-form").addEventListener("change",e=>{
  if(!e.target.matches("#asgn-therapists input[type=checkbox]"))return;
  refreshTherapistSelection();
});

$("#maint-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const rid=$("#m_rid").value;
  const r=DB.rooms().find(x=>String(x.id)===String(rid));
  const sDate=$("#m_sdate").value, sTime=$("#m_stime").value, eDate=$("#m_edate").value, eTime=$("#m_etime").value, reason=$("#m_reason").value;
  const ok = await Notice.confirm({
   title: "Schedule Room Maintenance?",
   message: "Place "+esc(r?r.room_name:"Room")+" ("+esc(r?r.room_code:"")+") into MAINTENANCE from "+sDate+" "+sTime+" to "+eDate+" "+eTime+"? The room will be unavailable for customer appointments.",
   confirmLabel: "Confirm Maintenance",
   cancelLabel: "Cancel",
   danger: true
  });
  if(!ok) return;
  const res=await DB.saveRoomMaintenance(rid,{
    startDate:sDate,
    startTime:sTime,
    endDate:eDate,
    endTime:eTime,
    reason:reason
  });
  if(!res.ok){Notice.error("Maintenance Schedule Failed", res.data.error||"Could not schedule maintenance.");return}
  Notice.toast("success", "Room maintenance scheduled.");
  clearDirty();await DB.loadAdmin();
  $("#maint-dlg").close();
  show();
});

$("#clean-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const cid=$("#cl_id").value;
  const clSt=$("#cl_st").value, clBy=$("#cl_by").value, clNote=$("#cl_note").value;
  const ok = await Notice.confirm({
   title: "Update Cleaning Status?",
   message: "Update cleaning task #"+cid+" to status \""+(CLST[clSt]||clSt)+"\""+(clBy?" (Staff: "+esc(clBy)+")":"")+"?",
   confirmLabel: "Update Status",
   cancelLabel: "Cancel"
  });
  if(!ok) return;
  const res=await DB.setCleaningStatus(cid,clSt,clBy,clNote);
  if(!res.ok){Notice.error("Cleaning Update Failed", res.data.error||"Could not update cleaning status.");return}
  Notice.toast("success", "Cleaning status updated.");
  clearDirty();await DB.loadAdmin();
  $("#clean-dlg").close();
  show();
});

function renderTherapistSched(t,schedData){
  const shifts=schedData?.shifts||[];
  const breaks=schedData?.breaks||[];
  const leaves=schedData?.leaves||[];
  const dayNames=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  let shRows="";
  for(let i=1;i<=6;i++){
    const s=shifts.find(x=>Number(x.day_of_week)===i);
    shRows+=`<tr><td>${dayNames[i]}</td><td>${s?esc(s.shift_start):"13:00"}</td><td>${s?esc(s.shift_end):"21:00"}</td><td>${s&&!Number(s.is_working_day)?"<span class='pill inactive'>Off</span>":"<span class='pill confirmed'>Working</span>"}</td></tr>`;
  }
  const s0=shifts.find(x=>Number(x.day_of_week)===0);
  shRows+=`<tr><td>Sun</td><td>${s0?esc(s0.shift_start):"13:00"}</td><td>${s0?esc(s0.shift_end):"21:00"}</td><td>${s0&&!Number(s0.is_working_day)?"<span class='pill inactive'>Off</span>":"<span class='pill confirmed'>Working</span>"}</td></tr>`;

  $("#sched-body").innerHTML=`
    <p><b>${esc(t.employee_code)}: ${esc(t.full_name)}</b> · ${esc(t.specialization||"All Services")}<br>
    Status: <span class="pill ${t.employment_status.toLowerCase()}">${esc(t.employment_status)}</span> <span class="pill ${t.availability_status.toLowerCase()}">${esc(t.availability_status)}</span></p>
    <h3 style="margin:16px 0 8px;font-size:1rem">Weekly Shift Schedule (1:00 PM – 9:00 PM)</h3>
    <div class="tw"><table><caption class="sr">Weekly shift schedule</caption><thead><tr><th scope="col">Day</th><th scope="col">Start</th><th scope="col">End</th><th scope="col">Status</th></tr></thead><tbody>${shRows}</tbody></table></div>

    <h3 style="margin:20px 0 8px;font-size:1rem">Breaks</h3>
    ${breaks.length?`<ul class="l">${breaks.map(b=>`<li><b>${esc(b.break_type)}</b>: ${esc(b.start_time)} – ${esc(b.end_time)}${b.break_date?" on "+when(b.break_date):" (Daily)"}${b.notes?" · <small>"+esc(b.notes)+"</small>":""}</li>`).join("")}</ul>`:empty("No active breaks.")}
    <div style="background:#fcfaf5;padding:12px;border:1px solid #e0d6be;margin-top:10px">
      <small style="font-weight:600;text-transform:uppercase;color:var(--forest)">Add Break</small>
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
        <input type="date" id="brk_date" style="padding:6px;font:inherit">
        <input type="time" id="brk_start" value="17:00" style="padding:6px;font:inherit">
        <input type="time" id="brk_end" value="17:30" style="padding:6px;font:inherit">
        <input type="text" id="brk_type" placeholder="Break type (e.g. Meal Break)" value="Meal Break" style="padding:6px;font:inherit;flex:1">
        <button class="btn s" type="button" data-a="addbreak" data-i="${t.id}">Add Break</button>
      </div>
    </div>

    <h3 style="margin:20px 0 8px;font-size:1rem">Leaves</h3>
    ${leaves.length?`<ul class="l">${leaves.map(l=>`<li><b>${esc(l.leave_type)}</b>: ${when(l.start_date)} – ${when(l.end_date)} <span class="pill ${l.status.toLowerCase()}">${esc(l.status)}</span>${l.reason?"<br><small>"+esc(l.reason)+"</small>":""}</li>`).join("")}</ul>`:empty("No leaves recorded.")}
    <div style="background:#fcfaf5;padding:12px;border:1px solid #e0d6be;margin-top:10px">
      <small style="font-weight:600;text-transform:uppercase;color:var(--forest)">Record Leave</small>
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
        <input type="date" id="lv_start" style="padding:6px;font:inherit">
        <input type="date" id="lv_end" style="padding:6px;font:inherit">
        <input type="text" id="lv_type" placeholder="Leave type (e.g. Annual Leave)" value="Annual Leave" style="padding:6px;font:inherit">
        <input type="text" id="lv_reason" placeholder="Reason" style="padding:6px;font:inherit;flex:1">
        <button class="btn s" type="button" data-a="addleave" data-i="${t.id}">Record Leave</button>
      </div>
    </div>
  `;
}

document.addEventListener("click",async e=>{const b=e.target.closest("[data-a]");if(!b)return;const {a,k,i,v}=b.dataset;
 if(a==="cs"){const c=b.dataset.c,sec=b.closest(".cs");colS[c]=!colS[c];sec.classList.toggle("off",!!colS[c]);b.setAttribute("aria-expanded",String(!colS[c]));try{localStorage.setItem("bv_collapsed",JSON.stringify(colS))}catch(e){}return}
 if(a==="add")form(k);else if(a==="edit")form(k,i);
 else if(a==="del"){
  const bkg=k==="bookings";
  if(bkg){
   const item = bkAll().find(x=>String(x.id)===String(i)) || {};
   const ok=await Notice.confirm({
    title: "Archive Booking?",
    message: "This booking will be removed from the active booking list. Its booking and payment history will be preserved, and it can be restored from Archived Bookings.",
    details: [
      ["Booking Reference", "#" + (item.id || i)],
      ["Customer", item.name || "—"],
      ["Treatment", item.serviceName || item.service || "—"],
      ["Date & Time", when(item.date) + " at " + (item.time || "—")]
    ],
    confirmLabel: "Archive Booking",
    cancelLabel: "Keep Booking",
    danger: true
   });
   if(!ok) return;
   const r = await DB.deleteBooking(i);
   if(!r.ok){ Notice.error("Archive Failed", r.data.error || "Could not archive booking."); return; }
   Notice.toast("success", "Booking archived successfully.");
   await DB.loadAdmin();
   show();
  } else {
   const items = ld(k);
   const item = items.find(x=>String(x.id)===String(i)) || {};
   const recName = item.name || item.title || item.q || item.section || ("#" + i);
   const catName = SC[k] ? SC[k].t : "Record";
   const ok=await Notice.confirm({
    title: "Delete this record?",
    message: "You are about to delete the selected record. Are you sure you want to continue?",
    details: [
      ["Record Name", recName],
      ["Record ID", String(i)],
      ["Category", catName]
    ],
    confirmLabel: "Delete",
    cancelLabel: "Cancel",
    danger: true
   });
   if(!ok) return;
   const r = await sv(k, items.filter(x=>x.id!==i));
   if(!r.ok){ Notice.error("Delete Failed", r.data.error || "Could not delete record."); return; }
   Notice.toast("success", catName + " deleted successfully.");
   show();
  }
 }
 else if(a==="st"){
  const item = bkAll().find(x=>String(x.id)===String(i)) || { name: "Guest", service: "Spa Service", date: "", time: "" };
  let reason="";
  if(v==="Cancelled"){
   const paidAmt = Number(item.paidAmount || 0);
   reason=await Notice.prompt({
    title:"Cancel Appointment?",
    message:"Canceling this booking automatically records a refund for all confirmed payments, including a downpayment or full payment, using the original payment method.",
    details: [
      ["Booking Reference", "#" + item.id],
      ["Customer Name", item.name || "—"],
      ["Treatment", item.serviceName || item.service || "—"],
      ["Appointment Date", when(item.date)],
      ["Appointment Time", item.time || "—"],
      ["Assigned Suite", item.roomName || "Unassigned"],
      ["Package", item.packageName || "None"],
      ["Guest Count", (item.guests || 1) + " guest(s)"],
      ["Booking Status", item.status || "—"],
      ["Payment Status", item.paymentDisplayStatus || item.paymentStatus || "UNPAID"],
      ["Amount Paid", peso(paidAmt)]
    ],
    inputLabel:"Please provide cancellation reason (required):",
    defaultValue:"Admin cancelled",
    confirmLabel:"Cancel Booking",
    cancelLabel:"Go Back",
    required:true,
    requiredMessage:"Cancellation reason is required for the audit log.",
    danger:true
   });
   if(reason===null)return;
  }else if(v==="Rejected"){
   reason=await Notice.prompt({
    title:"Reject Booking?",
    message:"Are you sure you want to reject this appointment request?",
    details: [
      ["Booking Reference", "#" + item.id],
      ["Customer", item.name || "—"],
      ["Treatment", item.serviceName || item.service || "—"],
      ["Date & Time", when(item.date) + " at " + (item.time || "—")],
      ["Guests", (item.guests || 1) + " guest(s)"]
    ],
    inputLabel:"Reason for rejection (optional):",
    defaultValue:"Schedule conflict",
    confirmLabel:"Reject Booking",
    cancelLabel:"Cancel",
    danger:true
   });
   if(reason===null)return;
  }else if(v==="No-show"){
   const ok=await Notice.confirm({
    title:"Mark as No-Show?",
    message:"Mark this booking as No-show? The customer will be recorded as absent.",
    details: [
      ["Booking Reference", "#" + item.id],
      ["Customer", item.name || "—"],
      ["Appointment Schedule", when(item.date) + " at " + (item.time || "—")]
    ],
    confirmLabel:"Confirm No-Show",
    cancelLabel:"Cancel",
    danger:true
   });
   if(!ok)return;
  }else if(v==="Confirmed"){
   const ok=await Notice.confirm({
    title:"Confirm Booking?",
    message:"Approve and confirm this appointment reservation?",
    details: [
      ["Booking Reference", "#" + item.id],
      ["Customer", item.name || "—"],
      ["Treatment", item.serviceName || item.service || "—"],
      ["Appointment Schedule", when(item.date) + " at " + (item.time || "—")],
      ["Duration", (item.duration || 60) + " mins"],
      ["Guests", (item.guests || 1) + " guest(s)"]
    ],
    confirmLabel:"Approve Booking",
    cancelLabel:"Cancel"
   });
   if(!ok)return;
  }else if(v==="In_progress"){const requiredTherapists=Math.max(1,Number(item.guests)||1),assignedTherapists=Array.isArray(item.therapistIds)?item.therapistIds.length:(item.therapistId?1:0);if(assignedTherapists<requiredTherapists){Notice.warning("Therapists Required",`Assign one therapist to each guest before starting treatment (${assignedTherapists} of ${requiredTherapists} assigned).`);return}if(!["PAID","PARTIALLY_PAID"].includes(String(item.paymentStatus||"UNPAID").toUpperCase())){Notice.warning("Payment Required","This booking is UNPAID. Treatment can only start once it is partially paid or paid.");return}
   const ok=await Notice.confirm({
    title:"Start Treatment?",
    message:"Mark this appointment as In Progress? The customer has arrived and treatment has begun.",
    details: [
      ["Booking Reference", "#" + item.id],
      ["Customer", item.name || "—"],
      ["Treatment", item.serviceName || item.service || "—"],
      ["Assigned Suite", item.roomName || "Unassigned"],
      ["Assigned Therapist", item.therapistName || "Unassigned"]
    ],
    confirmLabel:"Start Treatment",
    cancelLabel:"Cancel"
   });
   if(!ok)return;
  }else if(v==="Completed"){if(String(item.paymentStatus||"").toUpperCase()!=="PAID"){Notice.warning("Full Payment Required","This booking can only be completed after the remaining balance has been paid.");return}{const t=String(item.time||"").slice(0,5),at=new Date(item.date+"T"+(t||"23:59")+":00");if(!isNaN(at)&&at>new Date()){Notice.warning("Too Early to Complete","This appointment is scheduled for "+when(item.date)+" at "+(item.time||"")+". It can only be marked as Completed once that time has arrived.");return}}
   const ok=await Notice.confirm({
    title:"Complete Appointment?",
    message:"Mark this appointment as Completed? This finishes the session and logs the mandatory "+bufMin()+"-minute cleaning buffer.",
    details: [
      ["Booking Reference", "#" + item.id],
      ["Customer", item.name || "—"],
      ["Treatment", item.serviceName || item.service || "—"],
      ["Payment Status", item.paymentDisplayStatus || item.paymentStatus || "UNPAID"]
    ],
    confirmLabel:"Complete Appointment",
    cancelLabel:"Cancel"
   });
   if(!ok)return;
  }
  const r=await DB.setStatus(i,v.toUpperCase(),reason);
  if(!r.ok){Notice.error("Status Update Failed",r.data.error||"Could not update the booking.");return}
  Notice.toast("success",v==="Cancelled"&&r.data.refund?`Booking cancelled and ${peso(r.data.refund.amount)} refunded.`:`Booking marked as ${v}.`);
  show();
 }
 else if(a==="asgn"){
  const bkList=bkAll();
  const item=bkList.find(x=>String(x.id)===String(i));
  if(!item)return;
  const allRooms=DB.rooms();
  const rooms=allRooms.filter(r=>r.room_status!=="INACTIVE");
  const cur=allRooms.find(r=>item.roomName===r.room_name||item.roomName===r.room_code||String(item.roomId||"")===r.room_code)||null;
  const hasCurrent=!!(item.roomName||item.roomId);
  if(cur&&!rooms.some(r=>String(r.id)===String(cur.id)))rooms.unshift(cur);
  const serviceName=String(item.serviceName||item.service||"").trim();
  const allTherapists=DB.therapists();
  const ths=allTherapists.filter(t=>t.employment_status==="ACTIVE"&&(t.specialization==="ALL"||String(t.specialization||"").split(",").some(s=>s.trim().toLowerCase()===serviceName.toLowerCase())));
  const requiredTherapists=Math.max(1,Number(item.guests)||1);
  const currentTherapistIds=Array.isArray(item.therapistIds)?item.therapistIds.map(Number):(item.therapistId?[Number(item.therapistId)]:[]);
  const selectedTherapistIds=currentTherapistIds.filter(id=>ths.some(t=>Number(t.id)===id));
  const roomLabel=cur?`${esc(cur.room_code)} — ${esc(cur.room_name)} (${esc(cur.category_name||cur.category_code)}, max ${cur.max_capacity} guests)`:esc(item.roomName||item.roomId||"None");
  $("#asgn-body").innerHTML=`
    <p><b>Booking #${esc(item.id)}: ${esc(item.name)}</b><br>
    Service: <b>${esc(item.serviceName||item.service)}</b> (${item.duration} mins) · Guests: <b>${item.guests||1}</b><br>
    Date: <b>${when(item.date)}</b> at <b>${esc(item.time)}</b> (Cleaning buffer ends: <b>${esc(item.cleaningEnd||"—")}</b>)</p>
    <div class="f">
      <label for="asgn_r">Assign Room</label>
      <select id="asgn_r" data-cur="${cur?esc(cur.id):""}" data-has-current="${hasCurrent}" disabled>
        ${hasCurrent&&!cur?`<option value="" selected disabled>${esc(item.roomName||item.roomId)}</option>`:`<option value="">-- Select Room --</option>`}
        ${rooms.map(r=>`<option value="${esc(r.id)}"${cur&&String(cur.id)===String(r.id)?" selected":""}>${esc(r.room_code)} — ${esc(r.room_name)} (${esc(r.category_name||r.category_code)}, max ${r.max_capacity} guests)</option>`).join("")}
      </select>
      <button type="button" class="btn s" data-a="room-edit" style="margin-top:8px">Edit Room</button>
      <small>${hasCurrent?`Current room: <b>${roomLabel}</b>. Changing rooms requires a reason; the customer is notified and the old assignment stays in the history.`:"No room is assigned yet. Select Edit Room to choose one."}</small>
      <div id="asgn-reason-wrap" hidden>
        <label for="asgn_reason" style="margin-top:.6rem">Reason for changing the room${hasCurrent?" (required if you choose a different room)":""}</label>
        <input type="text" id="asgn_reason" maxlength="300" placeholder="e.g. Room needs repair, guest requested a quieter room">
      </div>
    </div>
    <div class="f">
      <label>Assign Therapists (${requiredTherapists} required)</label>
      <div id="asgn-therapists" data-cur="${esc(currentTherapistIds.join(","))}" data-required="${requiredTherapists}" style="max-height:180px;overflow:auto;border:1px solid var(--bd,#ccc);padding:8px;display:grid;gap:6px">
        ${ths.map(t=>`<label style="display:flex;align-items:center;gap:8px;font-weight:400"><input type="checkbox" name="asgn_therapist" value="${esc(t.id)}"${selectedTherapistIds.includes(Number(t.id))?" checked":""}${selectedTherapistIds.length>=requiredTherapists&&!selectedTherapistIds.includes(Number(t.id))?" disabled":""} style="width:auto;margin:0"><span>${esc(t.employee_code)} — ${esc(t.full_name)} (${esc(t.specialization)})</span></label>`).join("")}
        ${ths.length?"":"<small>No active therapist is configured for this service.</small>"}
      </div>
      <small id="asgn-th-count" data-required="${requiredTherapists}">${selectedTherapistIds.length} of ${requiredTherapists} therapists selected. Choose a different therapist for each guest.</small>
      ${ths.length<requiredTherapists?`<small style="color:#b42318">Only ${ths.length} active therapists qualify for this service. Add or activate more therapists to assign all ${requiredTherapists} guests.</small>`:""}
      ${currentTherapistIds.length?`<small>Currently assigned: <b>${esc(item.therapistName||currentTherapistIds.map(id=>allTherapists.find(t=>Number(t.id)===id)?.full_name||"Unknown therapist").join(", "))}</b></small>`:""}
    </div>
    <input type="hidden" id="asgn_bkid" value="${esc(item.id)}">
  `;
  refreshTherapistSelection();trackForm($("#asgn-form"));$("#asgn-dlg").showModal();
 }
 else if(a==="maint"){
  const r=DB.rooms().find(x=>String(x.id)===String(i));
  if(!r)return;
  const td=day(new Date());
  $("#maint-body").innerHTML=`
    <p>Schedule maintenance downtime for <b>${esc(r.room_code)} — ${esc(r.room_name)}</b>.</p>
    <div class="f"><label for="m_sdate">Start Date</label><input type="date" id="m_sdate" value="${td}" required></div>
    <div class="f"><label for="m_stime">Start Time</label><input type="time" id="m_stime" value="13:00" required></div>
    <div class="f"><label for="m_edate">End Date</label><input type="date" id="m_edate" value="${td}" required></div>
    <div class="f"><label for="m_etime">End Time</label><input type="time" id="m_etime" value="21:00" required></div>
    <div class="f"><label for="m_reason">Reason</label><textarea id="m_reason" rows="2">Scheduled maintenance & sanitation</textarea></div>
    <input type="hidden" id="m_rid" value="${r.id}">
  `;
  trackForm($("#maint-form"));$("#maint-dlg").showModal();
 }
 else if(a==="deact-room"){
  const r=DB.rooms().find(x=>String(x.id)===String(i));
  if(!r)return;
  const act=v==="AVAILABLE";
  const ok=await Notice.confirm({
   title:act?"Reactivate Room":"Deactivate Room",
   message:act?`Reactivate room ${r.room_code}? It will become available for new bookings.`:`Deactivate room ${r.room_code}? Historical bookings will be preserved.`,
   confirmLabel:act?"Reactivate":"Deactivate",
   cancelLabel:"Cancel",
   danger:!act
  });
  if(!ok)return;
  const res=act?await DB.saveRoom({...r,status:"AVAILABLE"},r.id):await DB.deactivateRoom(r.id);
  if(!res.ok){Notice.error("Update Room Failed",res.data.error||"Could not update room.");return}
  Notice.toast("success",act?`Room ${r.room_code} reactivated.`:`Room ${r.room_code} deactivated.`);
  await DB.loadAdmin();
  show();
 }
 else if(a==="upd-clean"){
  const c=cleanTasks().find(x=>String(x.id)===String(i));
  if(!c)return;
  $("#clean-body").innerHTML=`
    <p>Update cleaning log for <b>${esc(c.room_code||"Room "+c.room_id)}</b> (Booking ${esc(c.booking_ref||"#"+c.booking_id)}${c.customer_name?" \u00B7 "+esc(c.customer_name):""})<br>
    Scheduled buffer: <b>${esc(c.treatment_end_time)} – ${esc(c.cleaning_end_time)}</b></p>
    <div class="f">
      <label for="cl_st">Cleaning Status</label>
      <select id="cl_st">
        ${DB.cleaningStatuses().map(s=>`<option value="${esc(s)}"${c.cleaning_status===s?" selected":""}>${esc(CLST[s]||s)}</option>`).join("")}
      </select>
    </div>
    <div class="f"><label for="cl_by">Cleaned By</label><input type="text" id="cl_by" value="${esc(c.cleaned_by||U.fullName)}"></div>
    <div class="f"><label for="cl_note">Notes</label><input type="text" id="cl_note" value="${esc(c.cleaning_notes||"")}" placeholder="Optional notes"></div>
    <input type="hidden" id="cl_id" value="${c.id}">
  `;
  trackForm($("#clean-form"));$("#clean-dlg").showModal();
 }
 else if(a==="sched"){
  const t=DB.therapists().find(x=>String(x.id)===String(i));
  if(!t)return;
  const resp=await Auth.api("/api/admin/therapists/"+encodeURIComponent(t.id)+"/schedule",null,"GET");
  if(!resp.ok){Notice.error("Schedule Failed",(resp.data&&resp.data.error)||"Could not load the therapist schedule.");return}
  renderTherapistSched(t,resp.data.schedule||[]);
  $("#sched-dlg").showModal();
 }
 else if(a==="addbreak"){
  const tid=i;
  const t=DB.therapists().find(x=>String(x.id)===String(tid));
  const bStart=$("#brk_start").value, bEnd=$("#brk_end").value, bType=$("#brk_type").value||"Break";
  const ok = await Notice.confirm({
   title: "Add Therapist Break?",
   message: "Add "+bType+" ("+bStart+" – "+bEnd+") for "+esc(t?t.full_name:"therapist")+"?",
   confirmLabel: "Add Break",
   cancelLabel: "Cancel"
  });
  if(!ok) return;
  const res=await DB.addTherapistBreak(tid,{
    date:$("#brk_date").value||null,
    start:bStart,
    end:bEnd,
    type:bType
  });
  if(!res.ok){Notice.error("Add Break Failed",res.data.error||"Could not add break.");return}
  Notice.toast("success", "Therapist break added.");
  renderTherapistSched(t,res.data.schedule);
 }
 else if(a==="addleave"){
  const tid=i;
  const t=DB.therapists().find(x=>String(x.id)===String(tid));
  const lStart=$("#lv_start").value, lEnd=$("#lv_end").value, lType=$("#lv_type").value||"Leave";
  const ok = await Notice.confirm({
   title: "Record Therapist Leave?",
   message: "Record "+lType+" for "+esc(t?t.full_name:"therapist")+" from "+when(lStart)+" to "+when(lEnd)+"? The therapist will be unavailable for appointments during these dates.",
   confirmLabel: "Record Leave",
   cancelLabel: "Cancel",
   danger: true
  });
  if(!ok) return;
  const res=await DB.addTherapistLeave(tid,{
    startDate:lStart,
    endDate:lEnd,
    type:lType,
    notes:$("#lv_reason").value
  });
  if(!res.ok){Notice.error("Record Leave Failed",res.data.error||"Could not record leave.");return}
  Notice.toast("success", "Therapist leave recorded.");
  renderTherapistSched(t,res.data.schedule);
 }
 else if(a==="act"){
  const on=v==="1";
  const ok=await Notice.confirm({
   title:on?"Reactivate Customer":"Deactivate Customer",
   message:on?"Reactivate this customer? They will be able to log in again.":"Deactivate this customer? They will be signed out and cannot log in. Their bookings and history are kept.",
   confirmLabel:on?"Reactivate":"Deactivate",
   cancelLabel:"Cancel",
   danger:!on
  });
  if(!ok)return;
  const r=await DB.setCustomerActive(i,on);
  if(!r.ok){Notice.error("Update Customer Failed",r.data.error||"Could not update the customer.");return}
  Notice.toast("success",on?"Customer reactivated.":"Customer deactivated.");
  show();
 }
 else if(a==="restore"){
  const ab = DB.archivedBookings().find(x=>String(x.id)===String(i)) || {};
  const ok=await Notice.confirm({
   title:"Restore Archived Booking?",
   message:"Restore this archived booking back to active records?",
   details: [
     ["Booking Reference", "#" + (ab.id || i)],
     ["Customer", ab.name || "—"],
     ["Treatment", ab.serviceName || "—"],
     ["Date", when(ab.date) || "—"]
   ],
   confirmLabel:"Restore Booking",
   cancelLabel:"Cancel"
  });
  if(!ok)return;
  const r=await DB.restoreBooking(i);
  if(!r.ok){Notice.error("Restore Failed",r.data.error||"Could not restore.");return}
  Notice.toast("success","Booking restored successfully.");
  await DB.loadAdmin();
  show();
 }
 else if(a==="cv")custView(i);
 else if(a==="rs"){
  const rr = DB.reschedules().find(x=>String(x.id)===String(i));
  let note="";
  if(v==="ACCEPTED"){
   const ok = await Notice.confirm({
    title: "Approve Reschedule?",
    message: "Approve appointment reschedule request?",
    details: [
      ["Customer", rr ? rr.name : "Customer"],
      ["Original Schedule", rr ? (when(rr.currentDate) + " at " + rr.currentTime) : "Current"],
      ["Proposed Schedule", rr ? (when(rr.requestedDate) + " at " + rr.requestedTime) : "New Schedule"],
      ["Customer Reason", rr ? (rr.reason || "Customer request") : "—"]
    ],
    confirmLabel: "Approve Request",
    cancelLabel: "Cancel"
   });
   if(!ok) return;
  } else if(v==="DECLINED"){
   note=await Notice.prompt({
    title:"Reject Reschedule?",
    message:"Decline this appointment reschedule request?",
    details: [
      ["Customer", rr ? rr.name : "Customer"],
      ["Original Schedule", rr ? (when(rr.currentDate) + " at " + rr.currentTime) : "Current"],
      ["Proposed Schedule", rr ? (when(rr.requestedDate) + " at " + rr.requestedTime) : "New Schedule"]
    ],
    inputLabel:"Explanation note to the customer (why it cannot be moved):",
    defaultValue:"Requested time slot unavailable",
    confirmLabel:"Reject Request",
    cancelLabel:"Cancel",
    danger:true
   });
   if(note===null)return;
  }
  const r=await DB.decideReschedule(i,v,note||"");
  if(!r.ok){Notice.error("Reschedule Decision Failed",r.data.error||"Could not save the decision.");return}
  Notice.toast("success",v==="ACCEPTED"?"Reschedule request approved.":"Reschedule request declined.");
  show();
 }
 else if(a==="rv"){
  const hide = v === "1";
  const ok = await Notice.confirm({
   title: hide ? "Hide Review from Website?" : "Show Review on Website?",
   message: hide ? "Hide this guest review from the public website? It will no longer be visible on the homepage." : "Publish this guest review publicly in the Guest Reviews section on the homepage?",
   confirmLabel: hide ? "Hide Review" : "Publish Review",
   cancelLabel: "Cancel",
   danger: hide
  });
  if(!ok) return;
  const r=await DB.setReviewHidden(i,hide);
  if(!r.ok){Notice.error("Update Review Failed",r.data.error||"Could not update the review.");return}
  Notice.toast("success",hide?"Review hidden from public view.":"Review restored to public view.");
  show();
 }
 else if(a==="gp"){const g=gk(b);gst(g).p=Number(v);$("#gb").innerHTML=gbody(g)}
 else if(a==="gclr"){const g=gk(b),n=gst(g).n;GS[g]={q:"",f:{},p:1,n};show()}
 else if(a==="cal"){cm.setMonth(cm.getMonth()+Number(v));show()}
 else if(a==="cvtab"){document.querySelectorAll("#cvb .cv-tabs button").forEach(x=>{const on=x.dataset.v===v;x.classList.toggle("on",on);x.setAttribute("aria-selected",on)});document.querySelectorAll("#cvb .cv-pane").forEach(x=>{x.hidden=x.id!=="cvp-"+v})}
 else if(a==="closecv")$("#cvd").close()
 else if(a==="closerv")$("#rvd").close()
 else if(a==="rvview"){
  const x=DB.reviews().find(r=>String(r.id)===String(i));if(!x)return;
  $("#rvb").innerHTML=`<p style="margin:0 0 10px"><b>${esc(x.customer)}</b> <small>${esc(x.booking)}</small><br><small>${esc(x.service)} \u00B7 ${new Date(x.createdAt).toLocaleString()}</small></p><p style="margin:0 0 12px;white-space:nowrap;color:#8A6A28" title="${x.rating} of 5">${"\u2605".repeat(x.rating)+"\u2606".repeat(5-x.rating)} <span class="pill ${x.hidden?"inactive":"confirmed"}" style="margin-left:8px">${x.hidden?"Hidden":"Shown"}</span></p><div class="rvfull">${esc(x.comment||"No comment.")}</div>`;
  $("#rvd").showModal()
 }
 else if(a==="room-edit"){
  const select=$("#asgn_r"),reasonWrap=$("#asgn-reason-wrap"),reason=$("#asgn_reason");
  if(select.disabled){
   select.disabled=false;
   reasonWrap.hidden=false;
   b.textContent="Cancel Edit";
   select.focus();
  }else{
   select.value=select.dataset.cur||"";
   select.disabled=true;
   reason.value="";
   reasonWrap.hidden=true;
   b.textContent="Edit Room";
  }
 }
 else if(a==="closeasgn"){if(await confirmDiscard())$("#asgn-dlg").close();}
 else if(a==="closemaint"){if(await confirmDiscard())$("#maint-dlg").close();}
 else if(a==="closeclean"){if(await confirmDiscard())$("#clean-dlg").close();}
 else if(a==="closesched")$("#sched-dlg").close()
 else if(a==="closecash")$("#cash-dlg").close()
 else if(a==="closerefund"){if(await confirmDiscard())$("#refund-dlg").close();}
 else if(a==="closerec")$("#rec-dlg").close()
 else if(a==="del-perm"){
  const ab = DB.archivedBookings().find(x=>String(x.id)===String(i)) || {};
  const ok = await Notice.confirm({
   title: "Permanently Delete Archived Record?",
   message: "This action will permanently remove the selected archived record. Related business and transaction history may be affected. This action cannot be undone.",
   details: [
     ["Booking Reference", "#" + (ab.id || i)],
     ["Customer", ab.name || "—"],
     ["Treatment", ab.serviceName || "—"],
     ["Date", when(ab.date) || "—"],
     ["Amount", ab.amount ? peso(ab.amount) : "—"]
   ],
   confirmLabel: "Delete Permanently",
   cancelLabel: "Keep Record",
   danger: true
  });
  if(ok){
   const r = await DB.deleteBookingPermanent(i);
   if(!r.ok){ Notice.error("Deletion Failed", r.data.error || "Could not permanently delete booking."); return; }
   Notice.toast("success", "Archived record permanently deleted.");
   await DB.loadAdmin();
   show();
  }
 }
 else if(a==="deact-pkg"){
  const pkg = DB.packages().find(p=>String(p.id)===String(i));
  if(!pkg) return;
  const act = v === "ACTIVE";
  const ok = await Notice.confirm({
   title: act ? "Reactivate Package?" : "Deactivate Package?",
   message: act ? "Reactivate package \""+esc(pkg.name)+"\" ("+esc(pkg.package_code)+")?" : "Deactivate package \""+esc(pkg.name)+"\" ("+esc(pkg.package_code)+")? It will no longer be available for new bookings.",
   confirmLabel: act ? "Reactivate Package" : "Deactivate Package",
   cancelLabel: "Cancel",
   danger: !act
  });
  if(ok){
   const r = await DB.savePackage({...pkg, package_status: v}, pkg.id);
   if(!r.ok){ Notice.error("Update Package Failed", r.data.error || "Could not update package."); return; }
   Notice.toast("success", act ? "Package \""+pkg.name+"\" reactivated." : "Package \""+pkg.name+"\" deactivated.");
   await DB.loadAdmin();
   show();
  }
 }
 else if(a==="deact-th"){
  const th = DB.therapists().find(t=>String(t.id)===String(i));
  if(!th) return;
  const act = v === "ACTIVE";
  const ok = await Notice.confirm({
   title: act ? "Reactivate Therapist?" : "Deactivate Therapist?",
   message: act ? "Reactivate therapist \""+esc(th.full_name)+"\" ("+esc(th.employee_code)+")?" : "Deactivate therapist \""+esc(th.full_name)+"\" ("+esc(th.employee_code)+")? They will not be assigned to new appointments.",
   confirmLabel: act ? "Reactivate Therapist" : "Deactivate Therapist",
   cancelLabel: "Cancel",
   danger: !act
  });
  if(ok){
   const r = await DB.saveTherapist({...th, employment_status: v}, th.id);
   if(!r.ok){ Notice.error("Update Therapist Failed", r.data.error || "Could not update therapist."); return; }
   Notice.toast("success", act ? "Therapist \""+th.full_name+"\" reactivated." : "Therapist \""+th.full_name+"\" deactivated.");
   await DB.loadAdmin();
   show();
  }
 }
 else if(a==="forfeit-txn"){
  const bkId = b.dataset.b || i;
  const amt = Number(b.dataset.amt || 0);
  const bk = bkAll().find(x=>String(x.id)===String(bkId)) || {};
  const ok = await Notice.confirm({
   title: "Apply Downpayment Forfeiture?",
   message: "Are you sure you want to forfeit this downpayment? The payment status will be marked as FORFEITED in accordance with the 24-hour cancellation policy.",
   details: [
     ["Booking Reference", "#" + bkId],
     ["Customer", bk.name || "—"],
     ["Amount Affected", peso(amt)],
     ["Policy Reason", "Late cancellation (< 24h notice)"],
     ["Existing Payment Status", "PAID"],
     ["Resulting Payment Status", "FORFEITED"]
   ],
   confirmLabel: "Confirm Forfeiture",
   cancelLabel: "Cancel",
   danger: true
  });
  if(!ok) return;
  const r = await DB.forfeitDownpayment(bkId, "Late cancellation forfeiture applied by admin");
  if(!r.ok){ Notice.error("Forfeiture Failed", r.data.error || "Could not forfeit downpayment."); return; }
  Notice.toast("success", "Downpayment forfeited successfully.");
  await DB.loadAdmin();
  show();
 }
 else if(a==="confirm-cash"){
  const tid=i;
  const tx=DB.allTxns().find(x=>String(x.id)===String(tid));
  if(!tx)return;
  const bk = bkAll().find(x=>String(x.id)===String(tx.rawBookingId||tx.bookingId)) || {};
  $("#cash-body").innerHTML=`
    <table style="width:100%;font-size:.9rem;margin:12px 0;border-collapse:collapse"><caption class="sr">Cash payment details</caption>
     <tr><th scope="row" style="color:var(--mut);padding:5px 0;text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Customer:</th><td><b>${esc(tx.customerName||bk.name||"—")}</b></td></tr>
     <tr><th scope="row" style="color:var(--mut);padding:5px 0;text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Booking Reference:</th><td><b>${esc(tx.bookingId)}</b></td></tr>
     <tr><th scope="row" style="color:var(--mut);padding:5px 0;text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Transaction Type:</th><td><b>${esc((tx.type||"CASH_AT_SPA").replace(/_/g," "))}</b></td></tr>
     <tr><th scope="row" style="color:var(--mut);padding:5px 0;text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Amount:</th><td><b style="color:var(--forest);font-size:1.15rem">${peso(tx.amount)}</b></td></tr>
     <tr><th scope="row" style="color:var(--mut);padding:5px 0;text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Current Payment Status:</th><td><span class="pill ${tx.status.toLowerCase()}">${esc(tx.status)}</span></td></tr>
     <tr><th scope="row" style="color:var(--mut);padding:5px 0;text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Resulting Payment Status:</th><td><span class="pill confirmed">PAID</span></td></tr>
    </table>
    <p class="note">Physical cash collected at front desk. Recording will credit the booking balance and issue a digital receipt.</p>
    <input type="hidden" id="cash_tid" value="${tx.id}">
  `;
  $("#cash-dlg").showModal();
 }
 else if(a==="open-refund-txn"||a==="open-refund-bk"){
  const rawB=b.dataset.b||i;
  const maxAmt=Number(b.dataset.amt||0);
  $("#refund-body").innerHTML=`
    <p>Process refund for <strong>${esc(rawB)}</strong>.</p>
    <div class="f">
     <label for="ref_amt">Refund Amount (₱)</label>
     <input type="number" id="ref_amt" step="50" min="1" max="${maxAmt}" value="${maxAmt}" required>
     <small style="color:var(--mut)">Maximum refundable confirmed payment: ${peso(maxAmt)}</small>
    </div>
    <div class="f">
     <label for="ref_reason">Refund Reason</label>
     <input type="text" id="ref_reason" value="Customer request / service adjustment" required>
    </div>
    <input type="hidden" id="ref_bid" value="${esc(rawB)}">
  `;
  trackForm($("#refund-form"));$("#refund-dlg").showModal();
 }
 else if(a==="admin-rec"){
  const res=await DB.getAdminReceipt(i);
  if(res.ok&&res.data&&res.data.receipt){
   const rec=res.data.receipt;
   $("#rec-body").innerHTML=`
    <div style="background:#fff;border:1px solid #ddd;padding:16px;border-radius:4px">
     <div style="display:flex;justify-content:space-between;border-bottom:1px solid #eee;padding-bottom:8px;margin-bottom:8px">
      <b>${esc(rec.receiptNumber)}</b>
      <span class="pill confirmed">PAID</span>
     </div>
     <table style="width:100%;font-size:.88rem"><caption class="sr">Receipt details</caption>
      <tr><th scope="row" style="text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Ref:</th><td><b>${esc(rec.transactionReference)}</b></td></tr>
      <tr><th scope="row" style="text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Customer:</th><td>${esc(rec.customerName)} (${esc(rec.customerEmail)})</td></tr>
      <tr><th scope="row" style="text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Booking:</th><td>${esc(rec.bookingReference)}</td></tr>
      <tr><th scope="row" style="text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Service:</th><td>${esc(rec.serviceName)}</td></tr>
      <tr><th scope="row" style="text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Appointment:</th><td>${when(rec.appointmentDate)} at ${esc(rec.appointmentTime)}</td></tr>
      <tr><th scope="row" style="text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Method:</th><td><b>${esc(rec.paymentMethod)}</b></td></tr>
      <tr><th scope="row" style="text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Type:</th><td>${esc((rec.transactionType||'').replace(/_/g,' '))}</td></tr>
      <tr><th scope="row" style="text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Amount:</th><td><b style="color:var(--forest)">${peso(rec.amountPaid)}</b></td></tr>
      <tr><th scope="row" style="text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Remaining Balance:</th><td><b>${peso(rec.remainingBalance)}</b></td></tr>
      ${rec.lockerNumber?`<tr><th scope="row" style="text-align:left;font-weight:400;padding-left:0;background:none;text-transform:none;letter-spacing:normal;font-size:inherit;border:0">Locker & Passcode:</th><td><b>${esc(rec.lockerNumber)}</b> (Passcode: <code style="font-weight:700">${esc(rec.lockerPasscode)}</code>) — <small>T&amp;C 14</small></td></tr>`:''}
     </table>
    </div>
   `;
   $("#rec-prn-btn").onclick=()=>window.print();
   $("#rec-dlg").showModal();
  }else{
   Notice.warning("Digital Receipt", (res.data&&res.data.error)||"Digital receipt unavailable.");
  }
 }});

const cashBtn=$("#cash-confirm-btn");
if(cashBtn){
 cashBtn.onclick=async()=>{
  if(cashBtn.disabled) return;
  const tid=$("#cash_tid").value;
  const tx=DB.allTxns().find(x=>String(x.id)===String(tid));
  if(!tx) return;
  const bk = bkAll().find(x=>String(x.id)===String(tx.rawBookingId||tx.bookingId)) || {};
  const ok = await Notice.confirm({
   title: "Record Payment?",
   message: "Confirm recording the payment for this appointment?",
   details: [
     ["Booking Reference", "#" + tx.bookingId],
     ["Customer", tx.customerName || bk.name || "—"],
     ["Payment Method", "Cash at Spa"],
     ["Payment Type", (tx.type||"CASH_AT_SPA").replace(/_/g," ")],
     ["Amount", peso(tx.amount)],
     ["Existing Amount Paid", peso(bk.paidAmount || 0)],
     ["Remaining Balance", peso(Math.max(0, (bk.amount||tx.amount) - (bk.paidAmount||0) - tx.amount))],
     ["New Payment Status", "PAID"]
   ],
   confirmLabel: "Confirm Payment",
   cancelLabel: "Cancel"
  });
  if(!ok) return;
  cashBtn.disabled = true;
  cashBtn.textContent = "Recording...";
  try{
   const r=await DB.confirmCashPayment(tid);
   if(!r.ok){ Notice.error("Payment Confirmation Failed", r.data.error||"Could not confirm cash payment."); return; }
   Notice.toast("success", "Payment recorded successfully.");
   await DB.loadAdmin();
   $("#cash-dlg").close();
   show();
  }finally{
   cashBtn.disabled = false;
   cashBtn.textContent = "Confirm Cash Receipt";
  }
 };
}

const refForm=$("#refund-form");
if(refForm){
 refForm.onsubmit=async e=>{
  e.preventDefault();
  const subBtn = refForm.querySelector('button[type="submit"]');
  if(subBtn && subBtn.disabled) return;
  const bid=$("#ref_bid").value;
  const amt=$("#ref_amt").value;
  const reason=$("#ref_reason").value;
  const bk = bkAll().find(x=>String(x.id)===String(bid)) || {};
  const ok = await Notice.confirm({
   title: "Process Refund?",
   message: "Are you sure you want to process a refund of "+peso(amt)+" for booking #"+esc(bid)+"?",
   details: [
    ["Customer", bk.name || "—"],
    ["Booking", bid],
    ["Type", "REFUND"],
    ["Refund Amount", peso(amt)],
    ["Reason", reason || "Customer refund request"]
   ],
   confirmLabel: "Issue Refund",
   cancelLabel: "Cancel",
   danger: true
  });
  if(!ok) return;
  if(subBtn){ subBtn.disabled = true; subBtn.textContent = "Processing..."; }
  try{
   const r=await DB.processRefund(bid,amt,reason);
   if(!r.ok){ Notice.error("Refund Failed", r.data.error||"Could not process refund."); return; }
   Notice.toast("success", "Refund of " + peso(amt) + " processed and credited immediately.");
   clearDirty();
   await DB.loadAdmin();
   $("#refund-dlg").close();
   show();
  }finally{
   if(subBtn){ subBtn.disabled = false; subBtn.textContent = "Issue Refund"; }
  }
 };
}

document.addEventListener("submit",async e=>{
 if(e.target.id==="pay-sett-form"){
  e.preventDefault();
  const ok = await Notice.confirm({
   title: "Save System Changes?",
   message: "Save updated payment and downpayment rules? These rules will take effect immediately for all upcoming appointments and transactions.",
   confirmLabel: "Save Changes",
   cancelLabel: "Cancel"
  });
  if(!ok) return;
  await DB.savePaymentSetting("DOWNPAYMENT_PERCENTAGE",$("#set-dp").value);
  await DB.savePaymentSetting("MIN_DOWNPAYMENT_AMOUNT",$("#set-mindp").value);
  await DB.savePaymentSetting("ALLOW_FULL_PAYMENT",$("#set-allowfull").checked?"1":"0");
  await DB.savePaymentSetting("FORFEIT_LATE_CANCELLATION",$("#set-forfeit").checked?"1":"0");
  clearDirty();
  await DB.loadAdmin();
  Notice.toast("success", "Payment settings saved successfully.");
  show();
  return;
 }
 if(e.target.id==="apw"){
  e.preventDefault();
  const m=$("#apwm");
  if($("#pn").value!==$("#pf").value){m.style.color="#a33";m.textContent="Passwords do not match.";return}
  const ok = await Notice.confirm({
   title: "Change Admin Password?",
   message: "Are you sure you want to change your admin password? You will need to use this new password on your next login.",
   confirmLabel: "Change Password",
   cancelLabel: "Cancel",
   danger: true
  });
  if(!ok) return;
  const r=await DB.changePassword($("#pc").value,$("#pn").value,$("#pf").value);
  m.style.color=r.ok?"#2f6b3a":"#a33";
  m.textContent=r.ok?"Password updated.":(r.data.error||"Could not update the password.");
  if(r.ok){
   Notice.toast("success","Admin password updated successfully.");
   e.target.reset();
  }
  return;
 }
});
let gT;document.addEventListener("input",e=>{const t=e.target;if(!t.classList||!t.classList.contains("gq"))return;clearTimeout(gT);gT=setTimeout(()=>{const g=gk(t),st=gst(g);st.q=t.value;st.p=1;$("#gb").innerHTML=gbody(g)},150)});
document.addEventListener("change",e=>{const t=e.target;if(!t.closest||!t.closest("[data-g]"))return;const g=gk(t),st=gst(g);
 if(t.classList.contains("gf")){st.f[t.dataset.f]=t.value;st.p=1}else return;$("#gb").innerHTML=gbody(g)});
$("#bg").onclick=()=>{
  const o=$("#sb").classList.toggle("open");
  $("#bg").setAttribute("aria-expanded",o);
  const bd=document.getElementById("sb-backdrop");
  if(bd) bd.classList.toggle("open",o);
};
const bd=document.getElementById("sb-backdrop");
if(bd){
  bd.onclick=()=>{
    $("#sb").classList.remove("open");
    $("#bg").setAttribute("aria-expanded","false");
    bd.classList.remove("open");
  };
}
const outBtn = $("#out");
if(outBtn){
 outBtn.onclick = async e => {
  e.preventDefault();
  if(typeof hasUnsavedChanges === "function" && hasUnsavedChanges()){
   const discard = await confirmDiscard();
   if(!discard) return;
  }
  const notifier = (typeof Notice !== "undefined" && Notice) || (typeof window !== "undefined" && window.Notice);
  if(notifier && typeof notifier.confirm === "function"){
   const ok = await notifier.confirm({
    title: "Confirm Logout",
    message: "Are you sure you want to log out of your admin account?",
    confirmLabel: "Yes, Log Out",
    cancelLabel: "Stay Logged In",
    danger: true
   });
   if(!ok) return;
  }
  if(typeof clearDirty === "function") clearDirty();
  await Auth.logout(true);
 };
}

/* ---- Settings tabs, business info save, row menus, payment preview ---- */
document.addEventListener("click",e=>{
 const ch=e.target.closest('[data-a="gchip"]');
 if(ch){const f=ch.dataset.f,v=ch.dataset.v,st=gst("bookings"),onPend=(location.hash||"").slice(1)==="b-pend";
  if(f==="status"&&onPend){if(v==="Pending")return;st.f.status=v;st.p=1;location.hash="#b-all";return}
  const g=gst(onPend?"b-pend":"bookings");g.f[f]=v;g.p=1;show();return}
 const t=e.target.closest('[data-a="stab"]');
 if(t){stab=t.dataset.v;show();return}
 const mi=e.target.closest(".mnu .mi");
 if(mi){const d=mi.closest("details");if(d)d.open=false}
 if(!e.target.closest(".mnu"))document.querySelectorAll(".mnu[open]").forEach(d=>d.open=false);
});
document.addEventListener("toggle",e=>{
 const d=e.target;if(!d.classList||!d.classList.contains("mnu")||!d.open)return;
 document.querySelectorAll(".mnu[open]").forEach(o=>{if(o!==d)o.open=false});
 const r=d.querySelector("summary").getBoundingClientRect(),l=d.querySelector(".mnu-l");
 const z=parseFloat(getComputedStyle(document.documentElement).zoom)||1;
 l.style.top=Math.min(r.bottom+4,innerHeight-l.offsetHeight*z-8)/z+"px";
 l.style.left=Math.max(8,r.right-l.offsetWidth*z)/z+"px";
},true);
addEventListener("scroll",()=>{if(document.querySelector(".mnu[open]"))document.querySelectorAll(".mnu[open]").forEach(d=>d.open=false)},true);
document.addEventListener("submit",async e=>{
 if(e.target.id!=="biz-form")return;
 e.preventDefault();
 const a=ld("content");
 for(const inp of e.target.querySelectorAll("input[data-sec]")){
  const sec=inp.dataset.sec,text=inp.value.trim(),ex=a.find(x=>x.section===sec);
  if(ex)ex.text=text;else if(text)a.unshift({id:Date.now().toString(36)+sec.length,section:sec,text});
 }
 const r=await sv("content",a);if(!r.ok)return;
 clearDirty();await DB.loadAdmin();Notice.toast("success","Business info saved.");show();
});
function prPreview(){
 const dp=document.getElementById("set-dp"),mn=document.getElementById("set-mindp"),tr=document.getElementById("pr-try"),out=document.getElementById("pr-out");
 if(!dp||!out)return;
 const tot=Math.max(0,+tr.value||0),pct=Math.min(100,Math.max(0,+dp.value||0)),min=Math.max(0,+mn.value||0);
 const down=Math.min(tot,Math.max(tot*pct/100,min));
 const txt="Downpayment \u20B1"+down.toLocaleString(undefined,{maximumFractionDigits:2})+" \u00B7 Balance \u20B1"+(tot-down).toLocaleString(undefined,{maximumFractionDigits:2});
 if(out.textContent!==txt)out.textContent=txt;
 const set=(id,t)=>{const el=document.getElementById(id);if(el&&el.textContent!==t)el.textContent=t},fa=document.getElementById("set-allowfull"),ff=document.getElementById("set-forfeit");
 set("pr-s1",pct+"% of total, minimum \u20B1"+min.toLocaleString());
 if(fa)set("pr-s2",fa.checked?"Allowed":"Not allowed");
 if(ff)set("pr-s3",ff.checked?"Downpayment is kept":"Downpayment is not kept");
}
document.addEventListener("input",e=>{if(e.target.closest("#pay-sett-form"))prPreview()});
new MutationObserver(prPreview).observe(document.body,{childList:true,subtree:true});
prPreview();
})();

document.addEventListener("click",async e=>{const b=e.target.closest('[data-a="remind"]');if(!b)return;b.disabled=true;
 try{const r=await DB.runReminders();
  if(r.ok&&r.data&&r.data.reminders){const x=r.data.reminders;Notice.success("Reminders sent",x.sent+" reminder(s) sent, "+x.skipped+" skipped (already reminded or reminders turned off).")}
  else Notice.warning("Reminders not sent",(r.data&&r.data.error)||"Please try again.")}
 finally{b.disabled=false}});

