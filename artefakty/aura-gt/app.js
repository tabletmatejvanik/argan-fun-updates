/* =====================================================
   AURA GT — 100 interaktivních ovládacích prvků
   Symbolika/funkce dle:
   - PCauto: Dashboard & Button Symbols (ISO 2575)
   - SlashGear: 10 Common Car Buttons
   - Family Handyman: Car AC Buttons
   ===================================================== */
"use strict";

/* typy: toggle | switch | knob | slider | momentary | selector */
const C = (id,name,cat,type,icon,desc,extra={}) => ({id,name,cat,type,icon,desc,...extra});

const CONTROLS = [
/* ---------- SVĚTLA (12) ---------- */
C("lowbeam","Potkávací světla","Světla","toggle","💡","Standardní potkávací světla pro jízdu v noci ve městě."),
C("highbeam","Dálková světla","Světla","toggle","🔦","Bliká modře — plná světla do T."),
C("parking","Potkávací/Parkovací","Světla","toggle","🅿️","Parkovací světla po stranách vozu."),
C("fogf","Přední mlhovky","Světla","toggle","🌫️","Používej při viditelnosti < 200 m."),
C("fogr","Zadní mlhovky","Světla","toggle","🌁","Zapni jen při špatné viditelnosti, ať neoslepuješ."),
C("hlauto","Auto světlomety","Světla","switch","🤖","Světlomety se ovládají automaticky podle světla."),
C("drl","Denní svícení (DRL)","Světla","toggle","☀️","Denní svítící LED pásky pro zvýšení viditelnosti."),
C("hllevel","Výška světlomat","Světla","knob","📐","Statické výškové zakládání světlomat 0–3."),
C("corner","Pomocná světla do zatáčky","Světla","toggle","↩️","Rozsvítí směr jízdy při rozsvícení blinkru."),
C("plate","Světlo SPZ","Světla","toggle","🔢","Osvětlení registrační značky."),
C("dome","Interiérové světlo","Světla","switch","🏮","Stropní lampička: DOOR / ON / OFF."),
C("hlwash","Promítače světlomat","Světla","toggle","🚿","Stříkají kapalinu na špinavé světlomety."),

/* ---------- KLIMA (16) ---------- */
C("ac","Klimatizace A/C","Klima","toggle","❄️","Spouští kompresor chlazení (dle SlashGear/FamilyHandyman)."),
C("climauto","Auto klima","Klima","toggle","🌡️","Automaticky udržuje nastavenou teplotu."),
C("tempd","Teplota řidiče","Klima","knob","🌡️","Cílová teplota řidiče 16–30 °C.",{min:16,max:30,def:21,unit:"°C"}),
C("tempp","Teplota spolujezdce","Klima","knob","🌡️","Cílová teplota spolujezdce 16–30 °C.",{min:16,max:30,def:21,unit:"°C"}),
C("fan","Rychlost ventilátoru","Klima","slider","🌀","Otáčky bloweru 0–7.",{min:0,max:7,def:0,unit:""}),
C("airdir","Směr proudění","Klima","selector","🧭","Obličej / nohy / sklo.",{opts:["FACE","FEET","DEFROST","FACE+FEET"]}),
C("recirc","Cirkulace vzduchu","Klima","toggle","🔄","Zatímokabinová recirkulace vzduchu."),
C("defr","Vykurování zadního skla","Klima","toggle","♨️","Elektrické vodiče v zadním skle (SlashGear)."),
C("defm","Vykurování zpětných zrcátek","Klima","toggle","🪞","Odmlžením bočních zrcátek."),
C("sync","Sync klimatu","Klima","toggle","🔗","Sjednotí teploty obou zón."),
C("dual","Dual zone","Klima","toggle","2️⃣","Samostatná teplota pro řidiče a spolujezdce."),
C("fanr","Prudění zadního ventilátoru","Klima","slider","💨","Přídatný fuker vzadu 0–3.",{min:0,max:3,def:0,unit:""}),
C("purify","Čistička vzduchu","Klima","toggle","🍃","HEPA filtr proti prachu a alergenům."),
C("ioniz","Ionizátor","Klima","toggle","⚡","Negativní ionty pro čistější vzduch."),
C("deff","Odmlžení předního skla","Klima","toggle","🧊","Max. proudění na čelní sklo."),
C("acr","Klimatizace zadní zóny","Klima","toggle","🛋️","Samostatná Klimatizace pro zadní sedadla."),

/* ---------- AUDIO / INFO (12) ---------- */
C("au_power","Zapnutí rádia","Audio / Infotainment","toggle","🔊","Hlavní napájení audia."),
C("au_vol","Hlasitost","Audio / Infotainment","knob","🎚️","Hlasitost reproduktorů 0–11.",{min:0,max:11,def:5,unit:""}),
C("au_tune","Ladění","Audio / Infotainment","knob","📻"," ladění stanice/RDS.",{min:0,max:100,def:50,unit:""}),
C("au_seekb","Vyhledání zpět","Audio / Infotainment","momentary","⏮️","Předešlá stanice / stopa."),
C("au_seekf","Vyhledání vpřed","Audio / Infotainment","momentary","⏭️","Další stanice / stopa."),
C("au_mode","Režim","Audio / Infotainment","selector","🎛️","Přepínání zdroje zvuku.",{opts:["RADIO","MEDIA","NAV","PHONE"]}),
C("au_mute","Ztlumit","Audio / Infotainment","toggle","🔇","Okamžité ztlumení."),
C("au_src","Zdroj","Audio / Infotainment","selector","📱","Přenosový zdroj.",{opts:["BT","USB","AUX","CD"]}),
C("au_bt","Bluetooth","Audio / Infotainment","toggle","📶","Spropárování telefonu."),
C("au_nav","Navigace","Audio / Infotainment","toggle","🗺️","Mapa na středovém displeji."),
C("au_voice","Voice command","Audio / Infotainment","toggle","🎙️","Hlasové ovládání (SlashGear)."),
C("au_eq","Bass boost","Audio / Infotainment","toggle","🎸","Zesílení basů."),

/* ---------- VOLANT (10) ---------- */
C("sw_cruise","Cruise control","Volant","toggle","🛞","Tempomat — od roku 1948 (SlashGear)."),
C("sw_set","SET","Volant","momentary","➕","Uložit aktuální rychlost do tempomatu."),
C("sw_res","RES","Volant","momentary","▶️","Obnovit uloženou rychlost."),
C("sw_plus","Rychlost +","Volant","momentary","⏫","Zvýšit rychlost tempomatu po 5 km/h."),
C("sw_minus","Rychlost −","Volant","momentary","⏬","Snížit rychlost tempomatu po 5 km/h."),
C("sw_dist","Odstup tempomatu","Volant","knob","📏","Adaptivní odstup 1–4 vteřiny.",{min:1,max:4,def:2,unit:"s"}),
C("sw_ok","OK / Menu","Volant","momentary","🎯","Potvrzení menu na displeji."),
C("sw_back","Zpět (Menu)","Volant","momentary","↩️","Návrat v menu palubního PC."),
C("sw_vol","Kolečko hlasitosti","Volant","knob","🔉","Hlasitost přímo z volantu 0–11.",{min:0,max:11,def:4,unit:""}),
C("sw_horn","Klaaxon","Volant","momentary","📢","Klaaxon."),

/* ---------- ASISTENTI (10) ---------- */
C("da_esp","ESP OFF","Asistenti","switch","⚖️","Vypnutí stabilizace (PCauto/SlashGear)."),
C("da_trac","Traction control","Asistenti","toggle","🛡️","Protiprokluzový systém — standard od 2012."),
C("da_lane","Lane keep assist","Asistenti","toggle","🛣️","Lepší jízdy v jízdním pruhu."),
C("da_bsd","Blind spot detection","Asistenti","toggle","👁️","Slepé validate — varování LED ve zrcátku."),
C("da_psF","Parkovací senzory vpřed","Asistenti","toggle","📡","Přední ultrazvuk."),
C("da_psR","Parkovací senzory vzad","Asistenti","toggle","🔊","Zadní ultrazvuk + pípnutí."),
C("da_cam","Zpáteční kamera","Asistenti","toggle","🎥","Video z prostoru SPZ."),
C("da_hold","Auto Hold","Asistenti","toggle","🅾️","Držení brzd po zastavení (PCauto)."),
C("da_hdc","Hill descent control","Asistenti","toggle","⛰️","Drogová kontrola sjezdu z kopce."),
C("da_slimit","Speed limiter","Asistenti","toggle","🚦","Omezení maximální rychlosti."),

/* ---------- SEDADLA / OKNA / ZRCÁTKA (12) ---------- */
C("se_hd","Vykurování sedadla řidiče","Sedadla / Okna / Zrcátka","slider","🪑","Výkřev sedadla 0–3.",{min:0,max:3,def:0,unit:""}),
C("se_hp","Vykurování sedadla spolujezdce","Sedadla / Okna / Zrcátka","slider","💺","Výkřev sedadla 0–3.",{min:0,max:3,def:0,unit:""}),
C("se_lum","Lumbar support","Sedadla / Okna / Zrcátka","knob","🦴","Podpora beder 0–10.",{min:0,max:10,def:3,unit:""}),
C("se_mirh","Vykurování zrcátek","Sedadla / Okna / Zrcátka","toggle","🔥","Odmlžení/mražení bočních zrcátek."),
C("se_mL","Zrcátko L (výběr)","Sedadla / Okna / Zrcátka","switch","⬅️","Napájení motoru levého zrcátka."),
C("se_mR","Zrcátko R (výběr)","Sedadla / Okna / Zrcátka","switch","➡️","Napájení motoru pravého zrcátka."),
C("se_fold","Sklápění zrcátek","Sedadla / Okna / Zrcátka","toggle","🤝","Elektrické sklápění na stisknutí."),
C("se_wlock","Zámek oken","Sedadla / Okna / Zrcátka","toggle","🔒","Blokování oken vzadu."),
C("se_wauto","Auto okna (1-touch)","Sedadla / Okna / Zrcátka","toggle","🪟","Okna na jeden stisk do krajní polohy."),
C("se_roof","Sunroof","Sedadla / Okna / Zrcátka","toggle","☁️","Panoramatická střecha."),
C("se_shade","Zadníclonka","Sedadla / Okna / Zrcátka","toggle","🎬","Elektrickáclona vzadu."),
C("se_swh","Vykurování volantu","Sedadla / Okna / Zrcátka","toggle","🥶","Vyhřívání obvodu volantu."),

/* ---------- POWERTRAIN (10) ---------- */
C("pt_start","Start / Stop motor","Powertrain","momentary","🔑","Klávesa zapalování push-button."),
C("pt_sport","Sport mode","Powertrain","toggle","🏁","Sport: ostřejší řazení a pedál (SlashGear)."),
C("pt_eco","Eco mode","Powertrain","toggle","🌱","Úsporný režim motoru a klimatu."),
C("pt_dmode","Mód jízdy","Powertrain","selector","🎚️","Výběr jízdního módu.",{opts:["ECO","COMFORT","SPORT"]}),
C("pt_gear","Řadicí páka","Powertrain","selector","⚙️","Převodový stupeň.",{opts:["P","R","N","D","S"]}),
C("pt_pup","Paddle + (řazení)","Powertrain","momentary","⬆️","Poslední+ stupeň (paddle)."),
C("pt_pdn","Paddle − (řazení)","Powertrain","momentary","⬇️","Nižší stupeň (paddle)."),
C("pt_susp","Podvozek","Powertrain","selector","🛠️","Tuhost tlumičů.",{opts:["COMFORT","NORMAL","SPORT+"]}),
C("pt_exh","Výfuková klapka","Powertrain","toggle","💥","Sportovní výfuk — otevřené klapky."),
C("pt_diff","Mezi náhon / diff lock","Powertrain","toggle","🔗","Zamykání diferenciálu pro terén."),

/* ---------- KONZOLA / RŮZNÉ (18) ---------- */
C("mi_hazard","Výstražovací blinkry","Konzola / Různé","toggle","⚠️","Hazardní světla — vždy zapnuty."),
C("mi_lock","Centrální zámky","Konzola / Různé","switch","🔐","Zamknutí/odemknutí всех dveří."),
C("mi_boot","Opening kufru","Konzola / Různé","momentary","🧳","Elektromechanické otevření víka kufru."),
C("mi_fuel","Klapka nádrže","Konzola / Různé","momentary","⛽","Otevření víka palivové nádrže."),
C("mi_child","Digitální zámky","Konzola / Různé","switch","🧒","Kid-lock na zadních dveřích."),
C("mi_glove","Světlo přihrádky","Konzola / Různé","toggle","🗃️","Osvětlení středového boxu."),
C("mi_12v","Zásuvka 12 V","Konzola / Různé","toggle","🔌","Napájení příslušenství."),
C("mi_wipep","Rychlost stěrače","Konzola / Různé","slider","🌧️","Rychlost předního stěrače 0–4.",{min:0,max:4,def:0,unit:""}),
C("mi_wipei","Interval stěrače","Konzola / Různé","slider","⏱️","Interval přestávek stírače 1–10 s.",{min:1,max:10,def:4,unit:"s"}),
C("mi_wipef","Přední stěrač","Konzola / Různé","toggle","🧹","Hlavní stěr čelního skla."),
C("mi_wiper","Zadní stěrač","Konzola / Různé","toggle","🚿","Stěr zadního skla."),
C("mi_washf","Ostřikovač přední","Konzola / Různé","toggle","💦","Ostřik čelního skla."),
C("mi_washr","Ostřikovač zadní","Konzola / Různé","toggle","💧","Ostřik zadního skla."),
C("mi_trip","Reset trip","Konzola / Různé","momentary","🔄","Vynulování denního počitadla."),
C("mi_odo","Počítadlo ODO/TRIP","Konzola / Různé","switch","🔂","Přepínač zobrazení na palubním PC."),
C("mi_unit","Jednotky km/mi","Konzola / Různé","switch","🇬🇧","Přepínání km ↔ miles."),
C("mi_dim","Podsvícení přístrojů","Konzola / Různé","knob","🌗","Jas podsvícení dashboardu 0–10.",{min:0,max:10,def:6,unit:"%"}),
C("mi_amb","Ambient osvětlení","Konzola / Různé","knob","🌈","Intenzita ambient LED 0–10.",{min:0,max:10,def:0,unit:""}),
];

/* ====== kontrola počtu ====== */
console.assert(CONTROLS.length === 100, "Očekáváno 100 ovládacích prvků, je jich " + CONTROLS.length);

const CAT_META = {
  "Světla": "💡", "Klima": "❄️", "Audio / Infotainment": "🎵",
  "Volant": "🎡", "Asistenti": "🛡️", "Sedadla / Okna / Zrcátka": "🪑",
  "Powertrain": "🔧", "Konzola / Různé": "🎛️",
};

const state = {};      // id -> hodnota/stav
let clicks = 0;
let engineOn = false;

const $ = sel => document.querySelector(sel);
const dash = $("#dashboard");
const log = $("#event-log");
const tooltip = $("#tooltip");

/* ====== LOG ====== */
function logEvent(msg){
  clicks++;
  $("#stat-clicks").textContent = clicks;
  const ph = log.querySelector(".placeholder");
  if (ph) ph.remove();
  const li = document.createElement("li");
  const t = new Date();
  const ts = String(t.getHours()).padStart(2,"0")+":"+String(t.getMinutes()).padStart(2,"0")+":"+String(t.getSeconds()).padStart(2,"0");
  li.innerHTML = `<span class="ev-time">${ts}</span>${msg}`;
  log.prepend(li);
  while (log.children.length > 30) log.lastChild.remove();
}

/* ====== AKTIVNÍ POČÍTADLO ====== */
function isActive(c){
  const v = state[c.id];
  switch(c.type){
    case "toggle": case "switch": return !!v;
    case "momentary": return false;
    case "selector": return v !== 0;
    case "knob": case "slider": return v > (c.min||0);
  }
}
function refreshStats(){
  const n = CONTROLS.filter(isActive).length;
  $("#stat-active").textContent = n;
  updateCluster();
}

/* ====== CLUSTER ====== */
function updateCluster(){
  const rpm = engineOn ? (1 + Math.round(Math.random()*3)) : 0;
  const ang = -120 + (rpm/8)*240;
  $("#needle-speed").style.transform = `translateX(-50%) rotate(${ang}deg)`;
  $("#info-engine").textContent = engineOn ? "RUN" : "OFF";
  $("#info-engine").style.color = engineOn ? "var(--green)" : "var(--red)";
  const speed = engineOn ? Math.round(40 + Math.random()*120) : 0;
  $("#info-speed").textContent = speed + " km/h";
  const modeOpts = ["ECO","COMFORT","SPORT"];
  const mode = modeOpts[state["pt_dmode"] ?? 1] || "COMFORT";
  $("#info-mode").textContent = mode;
  const t = state["tempd"] ?? 21;
  $("#info-temp").textContent = Number(t).toFixed(1) + " °C";
}

/* ====== TOOLTIP ====== */
document.addEventListener("mouseover", e=>{
  const card = e.target.closest(".ctrl");
  if(!card) { tooltip.classList.remove("show"); return; }
  const c = CONTROLS.find(x=>x.id===card.dataset.id);
  tooltip.innerHTML = `<b>${c.icon} ${c.name}</b>${c.desc}`;
  tooltip.classList.add("show");
});
document.addEventListener("mousemove", e=>{
  if(!tooltip.classList.contains("show")) return;
  let x = e.clientX + 14, y = e.clientY + 14;
  if (x + 250 > innerWidth) x = e.clientX - 250;
  if (y + 90 > innerHeight) y = e.clientY - 90;
  tooltip.style.left = x+"px"; tooltip.style.top = y+"px";
});
document.addEventListener("mouseout", e=>{
  if(!e.relatedTarget || !e.relatedTarget.closest?.(".ctrl")) tooltip.classList.remove("show");
});

/* ====== RENDER ====== */
function renderControl(c){
  const card = document.createElement("div");
  card.className = "ctrl";
  card.dataset.id = c.id;
  card.dataset.type = c.type;

  const icon = document.createElement("div");
  icon.className = "c-icon"; icon.textContent = c.icon;
  const name = document.createElement("div");
  name.className = "c-name"; name.textContent = c.name;
  card.append(icon, name);

  let widget;
  if (c.type === "toggle"){
    widget = document.createElement("button");
    widget.className = "tgl"; widget.setAttribute("aria-label", c.name);
    state[c.id] = false;
    widget.addEventListener("click", ()=>{
      state[c.id] = !state[c.id];
      widget.classList.toggle("on", state[c.id]);
      card.classList.toggle("on", state[c.id]);
      setCardState(card, state[c.id] ? "ON" : "OFF");
      logEvent(`${c.name}: <b>${state[c.id]?"ZAPNUTO":"VYPNUTO"}</b>`);
      refreshStats();
    });
  }
  else if (c.type === "switch"){
    widget = document.createElement("button");
    widget.className = "sw"; widget.setAttribute("aria-label", c.name);
    widget.innerHTML = `<div class="sw-lever"></div>`;
    state[c.id] = false;
    widget.addEventListener("click", ()=>{
      state[c.id] = !state[c.id];
      widget.classList.toggle("on", state[c.id]);
      card.classList.toggle("on", state[c.id]);
      setCardState(card, state[c.id] ? "ON" : "OFF");
      logEvent(`${c.name}: <b>${state[c.id]?"ZAPNUTO":"VYPNUTO"}</b>`);
      refreshStats();
    });
  }
  else if (c.type === "knob"){
    const wrap = document.createElement("div"); wrap.className = "knob-wrap";
    widget = document.createElement("div");
    widget.className = "knob"; widget.setAttribute("aria-label", c.name);
    widget.innerHTML = `<div class="knob-dot"></div>`;
    const val = document.createElement("div"); val.className = "c-value";
    const min = c.min ?? 0, max = c.max ?? 100;
    state[c.id] = c.def ?? min;
    const apply = v=>{
      v = Math.max(min, Math.min(max, v));
      state[c.id] = v;
      const frac = (v - min)/(max - min);
      widget.querySelector(".knob-dot").style.transform = `rotate(${-135 + frac*270}deg)`;
      val.textContent = v + (c.unit||"");
      card.classList.toggle("on", v > min);
      setCardState(card, v > min ? "AKTIVNÍ" : "—");
    };
    apply(state[c.id]);
    let dragging = false, startY = 0, startV = 0;
    widget.addEventListener("pointerdown", e=>{
      dragging = true; startY = e.clientY; startV = state[c.id];
      widget.setPointerCapture(e.pointerId);
    });
    widget.addEventListener("pointermove", e=>{
      if(!dragging) return;
      const range = max - min;
      const step = Math.round(((startY - e.clientY)/120) * range);
      const nv = startV + step;
      if (nv !== state[c.id]){ apply(nv); refreshStats(); }
    });
    widget.addEventListener("pointerup", ()=>{
      if(dragging){ dragging=false; logEvent(`${c.name}: <b>${state[c.id]}${c.unit||""}</b>`); }
    });
    widget.addEventListener("dblclick", ()=>{ apply(c.def ?? min); refreshStats(); });
    wrap.append(widget, val);
    widget = wrap;
  }
  else if (c.type === "slider"){
    widget = document.createElement("input");
    widget.type = "range";
    widget.className = (c.max <= 4 ? "slider-v" : "slider-h");
    widget.min = c.min; widget.max = c.max; widget.value = c.def ?? c.min;
    widget.setAttribute("aria-label", c.name);
    state[c.id] = Number(widget.value);
    const val = document.createElement("div"); val.className = "c-value";
    const showVal = ()=> val.textContent = widget.value + (c.unit||"");
    showVal();
    widget.addEventListener("input", ()=>{
      state[c.id] = Number(widget.value);
      showVal();
      card.classList.toggle("on", state[c.id] > (c.min||0));
      setCardState(card, state[c.id] > (c.min||0) ? "AKTIVNÍ" : "—");
      refreshStats();
    });
    widget.addEventListener("change", ()=> logEvent(`${c.name}: <b>${widget.value}${c.unit||""}</b>`));
    const wrap = document.createElement("div");
    wrap.style.cssText = "display:flex;flex-direction:column;align-items:center;gap:4px";
    wrap.append(widget, val);
    widget = wrap;
  }
  else if (c.type === "momentary"){
    widget = document.createElement("button");
    widget.className = "mom";
    widget.textContent = c.icon;
    widget.setAttribute("aria-label", c.name);
    state[c.id] = false;
    widget.addEventListener("click", ()=>{
      widget.classList.add("flash");
      setTimeout(()=>widget.classList.remove("flash"), 220);
      logEvent(`${c.name}: <b>stisknuto</b>`);
      refreshStats();
    });
  }
  else if (c.type === "selector"){
    widget = document.createElement("button");
    widget.className = "sel";
    const opts = c.opts;
    state[c.id] = 0;
    widget.textContent = opts[0];
    widget.addEventListener("click", ()=>{
      state[c.id] = (state[c.id] + 1) % opts.length;
      widget.textContent = opts[state[c.id]];
      widget.classList.toggle("hot", state[c.id] !== 0);
      card.classList.toggle("on", state[c.id] !== 0);
      setCardState(card, opts[state[c.id]]);
      logEvent(`${c.name}: <b>${opts[state[c.id]]}</b>`);
      refreshStats();
    });
  }

  card.append(widget);
  const st = document.createElement("div");
  st.className = "c-state"; st.textContent = "—";
  card.append(st);
  return card;
}

function setCardState(card, txt){
  const el = card.querySelector(".c-state");
  if (el) el.textContent = txt;
}

/* ====== SEKCE ====== */
function build(){
  const cats = [...new Set(CONTROLS.map(c=>c.cat))];
  for (const cat of cats){
    const sec = document.createElement("section");
    sec.className = "section";
    sec.innerHTML = `
      <div class="section-head">
        <span class="sec-icon">${CAT_META[cat]||"⚙️"}</span>
        <h2>${cat}</h2>
        <span class="sec-count">${CONTROLS.filter(c=>c.cat===cat).length} prvků</span>
      </div>`;
    const grid = document.createElement("div");
    grid.className = "ctrl-grid";
    CONTROLS.filter(c=>c.cat===cat).forEach(c=> grid.append(renderControl(c)));
    sec.append(grid);
    dash.append(sec);
  }
  $("#stat-total").textContent = CONTROLS.length;
  refreshStats();
}

/* ====== GLOBALNÍ TLAČÍTKA ====== */
$("#btn-all-on").addEventListener("click", ()=>{
  document.querySelectorAll(".ctrl").forEach(card=>{
    const c = CONTROLS.find(x=>x.id===card.dataset.id);
    if (c.type === "toggle"){
      state[c.id] = true;
      card.querySelector(".tgl").classList.add("on");
    } else if (c.type === "switch"){
      state[c.id] = true;
      card.querySelector(".sw").classList.add("on");
    } else if (c.type === "knob"){
      const w = card.querySelector(".knob");
      state[c.id] = c.max;
      const frac = 1;
      w.querySelector(".knob-dot").style.transform = `rotate(${135}deg)`;
      card.querySelector(".c-value").textContent = c.max + (c.unit||"");
    } else if (c.type === "slider"){
      const s = card.querySelector("input[type=range]");
      s.value = c.max; s.dispatchEvent(new Event("input"));
    } else if (c.type === "selector"){
      const b = card.querySelector(".sel");
      b.click();
    }
    card.classList.toggle("on", isActive(c));
    setCardState(card, isActive(c) ? "AKTIVNÍ" : "—");
  });
  logEvent("🔛 <b>VŠE ZAPNUTO</b> (mimovolba)");
  refreshStats();
});

$("#btn-all-off").addEventListener("click", ()=>{
  document.querySelectorAll(".ctrl").forEach(card=>{
    const c = CONTROLS.find(x=>x.id===card.dataset.id);
    if (c.type === "toggle"){ state[c.id]=false; card.querySelector(".tgl").classList.remove("on"); }
    else if (c.type === "switch"){ state[c.id]=false; card.querySelector(".sw").classList.remove("on"); }
    else if (c.type === "knob"){
      state[c.id] = c.def ?? c.min;
      const frac = (state[c.id]-c.min)/(c.max-c.min);
      card.querySelector(".knob .knob-dot").style.transform = `rotate(${-135+frac*270}deg)`;
      card.querySelector(".c-value").textContent = state[c.id] + (c.unit||"");
    }
    else if (c.type === "slider"){
      const s = card.querySelector("input[type=range]");
      s.value = c.def ?? c.min; s.dispatchEvent(new Event("input"));
    }
    else if (c.type === "selector"){
      const b = card.querySelector(".sel");
      let guard = 0;
      while (state[c.id] !== 0 && guard++ < 10) b.click();
    }
    card.classList.toggle("on", isActive(c));
    setCardState(card, isActive(c) ? "AKTIVNÍ" : "—");
  });
  logEvent("🔌 <b>VŠE VYPNUTO</b>");
  refreshStats();
});

$("#btn-engine").addEventListener("click", ()=>{
  engineOn = !engineOn;
  $("#btn-engine").classList.toggle("running", engineOn);
  logEvent(engineOn ? "🔑 <b>MOTOR NASTARTOVÁN</b>" : "🛑 <b>MOTOR ZASTAVEN</b>");
  refreshStats();
});

build();
window.__AURA = { CONTROLS, state, refreshStats, logEvent, get engine(){ return engineOn; } };