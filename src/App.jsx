import { useState, useMemo, useCallback } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, AreaChart, Area,
  BarChart, Bar, Legend, PieChart, Pie, Cell,
} from "recharts";
import * as XLSX from "xlsx";
import "./App.css";

// ─── Motor Library ────────────────────────────────────────────────────────────
const MOTOR_TABLE_E15M = [
  { throttle: 34,  thrust_g: 14297, current_A: 16.5,  power_W: 1135.7,  rpm: 1000, eff: 12.6 },
  { throttle: 35,  thrust_g: 14894, current_A: 17.3,  power_W: 1195.5,  rpm: 1019, eff: 12.5 },
  { throttle: 37,  thrust_g: 16286, current_A: 19.5,  power_W: 1344.1,  rpm: 1063, eff: 12.1 },
  { throttle: 39,  thrust_g: 17880, current_A: 22.2,  power_W: 1529.1,  rpm: 1111, eff: 11.7 },
  { throttle: 42,  thrust_g: 20520, current_A: 27.0,  power_W: 1866.1,  rpm: 1189, eff: 11.0 },
  { throttle: 45,  thrust_g: 23333, current_A: 32.8,  power_W: 2260.5,  rpm: 1268, eff: 10.3 },
  { throttle: 48,  thrust_g: 26230, current_A: 39.1,  power_W: 2698.2,  rpm: 1345, eff: 9.7  },
  { throttle: 51,  thrust_g: 29168, current_A: 45.9,  power_W: 3170.1,  rpm: 1419, eff: 9.2  },
  { throttle: 54,  thrust_g: 32142, current_A: 53.2,  power_W: 3673.4,  rpm: 1490, eff: 8.8  },
  { throttle: 57,  thrust_g: 35177, current_A: 61.0,  power_W: 4212.0,  rpm: 1559, eff: 8.4  },
  { throttle: 60,  thrust_g: 38315, current_A: 69.5,  power_W: 4795.5,  rpm: 1627, eff: 8.0  },
  { throttle: 63,  thrust_g: 41608, current_A: 78.8,  power_W: 5438.4,  rpm: 1695, eff: 7.7  },
  { throttle: 66,  thrust_g: 45106, current_A: 89.3,  power_W: 6159.1,  rpm: 1765, eff: 7.3  },
  { throttle: 69,  thrust_g: 48849, current_A: 101.1, power_W: 6978.5,  rpm: 1836, eff: 7.0  },
  { throttle: 72,  thrust_g: 52857, current_A: 114.7, power_W: 7917.7,  rpm: 1910, eff: 6.7  },
  { throttle: 75,  thrust_g: 57120, current_A: 130.3, power_W: 8994.3,  rpm: 1986, eff: 6.4  },
  { throttle: 78,  thrust_g: 61588, current_A: 148.0, power_W: 10214.9, rpm: 2063, eff: 6.0  },
  { throttle: 81,  thrust_g: 66162, current_A: 167.6, power_W: 11564.6, rpm: 2139, eff: 5.7  },
  { throttle: 84,  thrust_g: 70683, current_A: 188.3, power_W: 12993.2, rpm: 2211, eff: 5.4  },
  { throttle: 87,  thrust_g: 74925, current_A: 208.8, power_W: 14405.7, rpm: 2274, eff: 5.2  },
  { throttle: 90,  thrust_g: 78580, current_A: 227.0, power_W: 15662.8, rpm: 2324, eff: 5.0  },
  { throttle: 100, thrust_g: 82476, current_A: 246.6, power_W: 17018.9, rpm: 2371, eff: 4.8  },
];

const MOTORS = {
  "E15-M 45KV": {
    table: MOTOR_TABLE_E15M,
    maxThrust_kg: 82,
    recThrust_kg: 37.5,
    voltage: 69,
    cells: 18,
    propeller: "63×24",
    weight_g: 2785.5,
  },
};

// ─── Parametric motor model ────────────────────────────────────────────────────
function buildParametricTable(spec) {
  const { hoverThrust_kg, hoverPower_W, maxThrust_kg, maxPower_W, minThrust_kg = 5 } = spec;
  const T1 = hoverThrust_kg * 1000;
  const P1 = hoverPower_W;
  const T2 = maxThrust_kg * 1000;
  const P2 = maxPower_W;
  if (T1 <= 0 || T2 <= 0 || P1 <= 0 || P2 <= 0 || T2 === T1) {
    return [{ throttle: 50, thrust_g: T1 || 1000, current_A: 0, power_W: P1 || 100, rpm: 0, eff: (T1||1000)/(P1||100) },
            { throttle: 100, thrust_g: T2 || 2000, current_A: 0, power_W: P2 || 200, rpm: 0, eff: (T2||2000)/(P2||200) }];
  }
  const expN = Math.log(P2 / P1) / Math.log(T2 / T1);
  const k = P1 / Math.pow(T1, expN);
  const points = 20;
  const tMin = minThrust_kg * 1000;
  const table = [];
  for (let i = 0; i < points; i++) {
    const t = tMin + (T2 - tMin) * (i / (points - 1));
    const p = k * Math.pow(t, expN);
    const eff = t / p;
    const current = p / (spec.voltage || 69);
    table.push({
      throttle: Math.round(30 + 70 * (i / (points - 1))),
      thrust_g: Math.round(t),
      current_A: +current.toFixed(1),
      power_W: +p.toFixed(1),
      rpm: 0,
      eff: +eff.toFixed(2),
    });
  }
  return table;
}

// ─── Interpolation ─────────────────────────────────────────────────────────────
function interpolateMotor(table, thrustG) {
  if (!table || table.length === 0) return { current: 0, power: 0, eff: 0, inRange: false };
  if (thrustG <= table[0].thrust_g) {
    const r = table[0];
    return { current: r.current_A, power: r.power_W, eff: r.eff, inRange: false };
  }
  if (thrustG >= table[table.length - 1].thrust_g) {
    const r = table[table.length - 1];
    return { current: r.current_A, power: r.power_W, eff: r.eff, inRange: false };
  }
  for (let i = 0; i < table.length - 1; i++) {
    const lo = table[i], hi = table[i + 1];
    if (thrustG >= lo.thrust_g && thrustG <= hi.thrust_g) {
      const t = (thrustG - lo.thrust_g) / (hi.thrust_g - lo.thrust_g);
      return {
        current: lo.current_A + t * (hi.current_A - lo.current_A),
        power:   lo.power_W  + t * (hi.power_W  - lo.power_W),
        eff:     lo.eff      + t * (hi.eff      - lo.eff),
        inRange: true,
      };
    }
  }
  return { current: 0, power: 0, eff: 0, inRange: false };
}

// ─── Propeller scaling ────────────────────────────────────────────────────────
const REF_PROP_DIAMETER_IN = 63;
const REF_PROP_PITCH_IN    = 24;
const REF_BLADE_COUNT      = 2;

function calcPropScaleFactor(p) {
  const diamIn    = p.propDiameterIn || REF_PROP_DIAMETER_IN;
  const blades    = p.propBladeCount || REF_BLADE_COUNT;
  const condition = p.propCondition  || 1.0;
  const REF_HD    = REF_PROP_PITCH_IN / REF_PROP_DIAMETER_IN;
  const actualHD  = p.propPitchKnown
    ? (p.propPitchIn || REF_PROP_PITCH_IN) / diamIn
    : REF_HD;
  const diamFactor  = REF_PROP_DIAMETER_IN / diamIn;
  const pitchFactor = actualHD / REF_HD;
  const bladeFactor = 1 + (blades - REF_BLADE_COUNT) * 0.10;
  const condFactor  = 1 / condition;
  return diamFactor * pitchFactor * bladeFactor * condFactor;
}

function calcPropDiskArea(diamIn) {
  const r = (diamIn * 0.0254) / 2;
  return Math.PI * r * r;
}

function getPropHD(p) {
  const diamIn = p.propDiameterIn || REF_PROP_DIAMETER_IN;
  if (p.propPitchKnown && p.propPitchIn) return p.propPitchIn / diamIn;
  return REF_PROP_PITCH_IN / REF_PROP_DIAMETER_IN;
}

// ─── Air density & environmental correction ──────────────────────────────────
const SEA_LEVEL_DENSITY = 1.225; // kg/m³ at 15°C, 0m ASL

function calcAirDensity(altitudeM, tempC) {
  // ISA model: temperature lapse rate 6.5°C/km, pressure drops with altitude
  const T0 = 288.15; // K (15°C)
  const P0 = 101325; // Pa
  const L  = 0.0065; // K/m lapse rate
  const g  = 9.80665;
  const M  = 0.0289644;
  const R  = 8.31447;
  const T_isa = T0 - L * altitudeM;
  const T_actual = tempC + 273.15;
  const P = P0 * Math.pow(T_isa / T0, g * M / (R * L));
  return (P * M) / (R * T_actual);
}

function calcEnvPowerFactor(altitudeM, tempC, windSpeedMps) {
  const rho = calcAirDensity(altitudeM, tempC);
  // Power ∝ 1/√ρ for constant thrust (momentum theory)
  const densityFactor = Math.sqrt(SEA_LEVEL_DENSITY / rho);
  // Wind adds ~3% power per 1 m/s (empirical for multirotors hovering in wind)
  const windFactor = 1 + windSpeedMps * 0.03;
  return densityFactor * windFactor;
}

// ─── Main endurance calculation ───────────────────────────────────────────────
function calcEndurance(p) {
  const motorData = p._motorData || MOTORS[p.motorModel];
  const liquidMass   = p.tankVolume * p.liquidDensity;
  const batteryMass  = p.parallelPacks * p.packWeightKg;
  const mtow         = p.baseframeMass + liquidMass + batteryMass;
  const thrustPerMotor_kg = mtow / p.motorCount;
  const thrustPerMotor_g  = thrustPerMotor_kg * 1000;
  const interp = interpolateMotor(motorData.table, thrustPerMotor_g);
  const propScaleFactor      = calcPropScaleFactor(p);
  const envFactor            = calcEnvPowerFactor(p.altitudeM || 0, p.tempC ?? 15, p.windSpeedMps || 0);
  const propulsionPowerTotal = interp.power * p.motorCount * propScaleFactor * envFactor;
  const sprayPower           = p.pumpCount * p.pumpPowerW;
  const avionics             = p.avionicsW + p.radarW + p.jetsonW + p.miscW;
  const totalBeforeMargin    = propulsionPowerTotal + sprayPower + avionics;
  const totalWithMargin      = totalBeforeMargin * (1 + p.contingency);
  const packNominalV  = p.nominalVoltage ?? (p.cellsS * 3.7);
  const totalAh       = p.parallelPacks * p.packAh;
  const nominalWh     = packNominalV * totalAh;

  // Current draw
  const I_actual      = totalWithMargin / packNominalV;
  const totalCurrentA = I_actual;
  const cRate         = I_actual / totalAh;

  // Peukert correction: reference current = nominal rate × totalAh
  const nomRate       = p.nominalRate ?? 1.0;
  const I_rated       = nomRate * totalAh;
  const n             = p.peukertExp ?? 1.0;
  const peukertFactor = n > 1.0 ? Math.pow(I_rated / I_actual, n - 1) : 1.0;
  const effectiveAh   = totalAh * peukertFactor;

  // Usable energy
  const usableAh      = effectiveAh * p.usableFraction;
  const effectiveWh   = packNominalV * effectiveAh;
  const usableWh      = packNominalV * usableAh;
  const enduranceMin  = (usableWh / totalWithMargin) * 60;

  const recThrust_kg     = motorData.recThrust_kg || motorData.maxThrust_kg * 0.5;
  const thrustMargin     = motorData.maxThrust_kg / thrustPerMotor_kg;
  const thrustUsedPct    = thrustPerMotor_kg / motorData.maxThrust_kg;
  const recUsedPct       = thrustPerMotor_kg / recThrust_kg;
  const exceedsRec       = thrustPerMotor_kg > recThrust_kg;
  const exceedsMax       = thrustPerMotor_kg > motorData.maxThrust_kg;
  const recMaxMTOW       = recThrust_kg * p.motorCount;
  const absMaxMTOW       = motorData.maxThrust_kg * p.motorCount;
  const overloadKg       = exceedsRec ? mtow - recMaxMTOW : 0;
  return {
    liquidMass, batteryMass, mtow, thrustPerMotor_kg, thrustPerMotor_g,
    interpCurrent: interp.current, interpPower: interp.power, interpEff: interp.eff,
    inRange: interp.inRange,
    propulsionPowerTotal, sprayPower, avionics,
    totalBeforeMargin, totalWithMargin, totalCurrentA,
    packNominalV, totalAh, nominalWh,
    peukertFactor, effectiveAh, effectiveWh, cRate,
    usableAh, usableWh, propScaleFactor, envFactor,
    enduranceMin, thrustMargin, thrustUsedPct,
    recThrust_kg, recUsedPct, exceedsRec, exceedsMax,
    recMaxMTOW, absMaxMTOW, overloadKg,
  };
}

// ─── Spray simulation ─────────────────────────────────────────────────────────
function runSpraySim(p, res) {
  const motorData = p._motorData || MOTORS[p.motorModel];
  const propScaleFactor    = calcPropScaleFactor(p);
  const dryMass            = p.baseframeMass + p.parallelPacks * p.packWeightKg;
  const sprayMassFlowKgMin = p.sprayRateLMin * p.liquidDensity;
  const dtMin              = p.simStepSec / 60;
  const envFactor          = calcEnvPowerFactor(p.altitudeM || 0, p.tempC ?? 15, p.windSpeedMps || 0);
  const auxLoad            = p.pumpCount * p.pumpPowerW + p.avionicsW + p.radarW + p.jetsonW + p.miscW;
  const steps = [];
  let liquidKg     = p.tankVolume * p.liquidDensity;
  let battRemain   = res.usableWh;
  let emptied      = false;
  const maxSteps   = Math.ceil(p.sprayMaxMin / dtMin) + 1;
  for (let i = 0; i < maxSteps; i++) {
    const timMin = i * dtMin;
    if (emptied) {
      steps.push({ time: +timMin.toFixed(2), liquid: liquidKg, battery: battRemain, propW: 0, totalW: 0, active: false });
      if (steps.length > 250) break;
      continue;
    }
    const mtow  = dryMass + liquidKg;
    const thr_g = (mtow / p.motorCount) * 1000;
    const interp = interpolateMotor(motorData.table, thr_g);
    const propW  = interp.power * p.motorCount * propScaleFactor * envFactor;
    const totalW = (propW + auxLoad) * (1 + p.contingency);
    const energyWh = totalW * dtMin / 60;
    battRemain -= energyWh;
    liquidKg = Math.max(0, liquidKg - sprayMassFlowKgMin * dtMin);
    if (battRemain <= 0 || liquidKg === 0) emptied = true;
    steps.push({ time: +timMin.toFixed(2), liquid: +liquidKg.toFixed(2), battery: +Math.max(0, battRemain).toFixed(1), propW: +propW.toFixed(0), totalW: +totalW.toFixed(0), active: true });
  }
  const lastActive = steps.filter(s => s.active);
  const sprayTimeMin = lastActive.length > 0 ? lastActive[lastActive.length - 1].time + dtMin : 0;
  return { steps, sprayTimeMin };
}

// ─── Mission endurance ────────────────────────────────────────────────────────
function calcMissionEndurance(p, res) {
  const motorData = p._motorData || MOTORS[p.motorModel];
  const propScaleFactor    = calcPropScaleFactor(p);
  const dryMass            = p.baseframeMass + p.parallelPacks * p.packWeightKg;
  const avionicsOnly       = p.avionicsW + p.radarW + p.jetsonW + p.miscW;
  const sprayAux           = avionicsOnly + p.pumpCount * p.pumpPowerW;
  const sprayMassFlowKgMin = p.missionSprayRateLMin * p.liquidDensity;
  const tankEmptyMin       = (p.tankVolume * p.liquidDensity) / sprayMassFlowKgMin;
  const dtMin  = p.simStepSec / 60;
  const margin = 1 + p.contingency;

  const envFactor          = calcEnvPowerFactor(p.altitudeM || 0, p.tempC ?? 15, p.windSpeedMps || 0);

  function motorPropW(liquidKg, phaseFactor) {
    const mtow  = dryMass + liquidKg;
    const thr_g = (mtow / p.motorCount) * 1000;
    const interp = interpolateMotor(motorData.table, thr_g);
    return interp.power * p.motorCount * propScaleFactor * envFactor * phaseFactor;
  }

  const phaseResults = [];
  let liquidKg      = p.tankVolume * p.liquidDensity;
  let battRemaining = res.usableWh;

  if (p.missionTakeoffMin > 0) {
    const propW  = motorPropW(liquidKg, p.missionTakeoffFactor);
    const totalW = (propW + avionicsOnly) * margin;
    const energy = Math.min(totalW * p.missionTakeoffMin / 60, battRemaining);
    battRemaining -= energy;
    phaseResults.push({ name: "Takeoff", min: p.missionTakeoffMin, factor: p.missionTakeoffFactor, pumps: false, energyWh: energy, battAfter: battRemaining });
  }

  let sprayTimeMin = 0, sprayEnergyWh = 0;
  const maxSpraySteps = Math.ceil((tankEmptyMin + 1) / dtMin);
  for (let i = 0; i < maxSpraySteps; i++) {
    if (liquidKg <= 0 || battRemaining <= 0) break;
    const propW      = motorPropW(liquidKg, p.cruisePowerFactor);
    const totalW     = (propW + sprayAux) * margin;
    const stepEnergy = Math.min(totalW * dtMin / 60, battRemaining);
    battRemaining -= stepEnergy;
    sprayEnergyWh += stepEnergy;
    liquidKg       = Math.max(0, liquidKg - sprayMassFlowKgMin * dtMin);
    sprayTimeMin  += dtMin;
  }
  phaseResults.push({ name: "Spray passes", min: sprayTimeMin, factor: p.cruisePowerFactor, pumps: true, energyWh: sprayEnergyWh, battAfter: Math.max(0, battRemaining), isSpray: true });

  let postSprayTimeMin = 0, postSprayEnergyWh = 0;
  const maxPostSteps = Math.ceil(120 / dtMin);
  for (let i = 0; i < maxPostSteps; i++) {
    if (battRemaining <= 0) break;
    const propW      = motorPropW(0, p.cruisePowerFactor);
    const totalW     = (propW + avionicsOnly) * margin;
    const stepEnergy = Math.min(totalW * dtMin / 60, battRemaining);
    battRemaining     -= stepEnergy;
    postSprayEnergyWh += stepEnergy;
    postSprayTimeMin  += dtMin;
  }
  phaseResults.push({ name: "Continue flying (dry)", min: postSprayTimeMin, factor: p.cruisePowerFactor, pumps: false, energyWh: postSprayEnergyWh, battAfter: 0, isPostSpray: true });

  const totalFlightMin = phaseResults.reduce((a, ph) => a + ph.min, 0);
  const totalEnergyWh  = phaseResults.reduce((a, ph) => a + ph.energyWh, 0);
  const dryInterp      = interpolateMotor(motorData.table, (dryMass / p.motorCount) * 1000);
  const dryPropW       = dryInterp.power * p.motorCount * propScaleFactor * envFactor * p.cruisePowerFactor;
  const dryTotalW      = (dryPropW + avionicsOnly) * margin;

  return {
    phases: phaseResults, sprayTimeMin, sprayEnergyWh,
    postSprayTimeMin, postSprayEnergyWh,
    totalFlightMin, totalEnergyWh, battRemaining: 0,
    tankEmptyMin, reserveWh: res.nominalWh * 0.20, dryTotalW,
    fullTankCruiseW: (motorPropW(p.tankVolume * p.liquidDensity, p.cruisePowerFactor) + sprayAux) * margin,
    emptyTankCruiseW: dryTotalW,
  };
}

// ─── Battery comparison scenarios ─────────────────────────────────────────────
const DEFAULT_BATTERY_SCENARIOS = [
  { name: "Baseline",              cellsS: 18, packAh: 30, parallelPacks: 1, packWeightKg: 9.0,  usableFraction: 0.80 },
  { name: "Higher Ah",             cellsS: 18, packAh: 35, parallelPacks: 1, packWeightKg: 10.5, usableFraction: 0.80 },
  { name: "Two packs parallel",    cellsS: 18, packAh: 25, parallelPacks: 2, packWeightKg: 8.0,  usableFraction: 0.80 },
  { name: "High-cap parallel",     cellsS: 18, packAh: 32, parallelPacks: 2, packWeightKg: 9.2,  usableFraction: 0.80 },
  { name: "Lightweight battery",   cellsS: 18, packAh: 22, parallelPacks: 1, packWeightKg: 7.2,  usableFraction: 0.80 },
  { name: "Max endurance concept", cellsS: 18, packAh: 40, parallelPacks: 2, packWeightKg: 11.0, usableFraction: 0.75 },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmt1   = v => (typeof v === "number" ? v.toFixed(1) : "—");
const fmt2   = v => (typeof v === "number" ? v.toFixed(2) : "—");
const fmtPct = v => (typeof v === "number" ? (v * 100).toFixed(1) + "%" : "—");

// ─── UI primitives ────────────────────────────────────────────────────────────
function InputRow({ label, value, onChange, min, max, step = 1, unit, hint }) {
  return (
    <div className="input-row">
      <label className="input-label">
        {label}
        {hint && <span className="hint" title={hint}>ⓘ</span>}
      </label>
      <div className="input-field-wrap">
        <input type="number" min={min} max={max} step={step} value={value}
          onChange={e => onChange(parseFloat(e.target.value) || 0)} className="input-field" />
        {unit && <span className="unit">{unit}</span>}
      </div>
    </div>
  );
}

function StatCard({ label, value, unit, accent, warn }) {
  return (
    <div className={`stat-card${accent ? " stat-accent" : ""}${warn ? " stat-warn" : ""}`}>
      <div className="stat-val">{value}<span className="stat-unit"> {unit}</span></div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function SectionHeader({ title, sub }) {
  return (
    <div className="section-header">
      <h2 className="section-title">{title}</h2>
      {sub && <p className="section-sub">{sub}</p>}
    </div>
  );
}

// ─── Saved motors (localStorage) ─────────────────────────────────────────────
const STORAGE_KEY = "dronecalc_saved_motors";

function loadSavedMotors() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

function persistMotors(motors) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(motors));
}

// ─── Custom Motor Editor ──────────────────────────────────────────────────────
function CustomMotorEditor({
  name, setName, hoverThrust, setHoverThrust, hoverPower, setHoverPower,
  recThrust, setRecThrust,
  maxThrust, setMaxThrust, maxPower, setMaxPower, voltage, setVoltage,
  weight, setWeight, tableMode, setTableMode, tableRows, setTableRows,
  savedMotors, onSave, onLoad, onDelete,
}) {
  const [csvError, setCsvError] = useState("");
  const [csvText,  setCsvText]  = useState("");

  const updateRow = useCallback((i, field, val) => {
    setTableRows(rows => rows.map((r, idx) => idx === i ? { ...r, [field]: val } : r));
  }, [setTableRows]);

  const addRow    = () => setTableRows(r => [...r, { throttle: "", thrust_g: "", power_W: "", current_A: "" }]);
  const removeRow = i  => setTableRows(r => r.filter((_, idx) => idx !== i));

  const parseCSV = () => {
    setCsvError("");
    const lines = csvText.trim().split(/\r?\n/).filter(l => l.trim());
    const parsed = [];
    for (const line of lines) {
      const cols = line.split(/[\t,;]+/).map(c => c.trim());
      const nums = cols.map(Number);
      if (nums.some(isNaN)) continue;
      if (cols.length < 3) continue;
      let throttle = "", thrust_g = "", current_A = "", power_W = "";
      if (cols.length >= 4) [throttle, thrust_g, current_A, power_W] = nums;
      else if (cols.length === 3) [thrust_g, current_A, power_W] = nums;
      if (thrust_g > 0 && power_W > 0)
        parsed.push({ throttle: String(throttle || ""), thrust_g: String(thrust_g), current_A: String(current_A || ""), power_W: String(power_W) });
    }
    if (parsed.length < 2) { setCsvError("Need at least 2 valid data rows. Expected: Throttle%, Thrust(g), Current(A), Power(W)"); return; }
    setTableRows(parsed);
    setCsvText("");
  };

  const handleExcelUpload = useCallback((e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvError("");
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
        // Find header row by looking for keywords
        let headerIdx = -1;
        let colMap = {};
        const keywords = {
          throttle: ["throttle", "throt", "%"],
          thrust_g: ["thrust", "pull", "force"],
          current_A: ["current", "amp", "amps"],
          power_W: ["power", "watt", "watts"],
        };
        for (let i = 0; i < Math.min(rows.length, 10); i++) {
          const cells = rows[i].map(c => String(c).toLowerCase().trim());
          let matches = 0;
          const map = {};
          for (const [field, kws] of Object.entries(keywords)) {
            const idx = cells.findIndex(c => kws.some(k => c.includes(k)));
            if (idx >= 0) { map[field] = idx; matches++; }
          }
          if (matches >= 2) { headerIdx = i; colMap = map; break; }
        }
        // If no header found, assume columns in order
        if (headerIdx < 0) {
          headerIdx = -1;
          const firstDataRow = rows.find(r => r.some(c => !isNaN(Number(c)) && Number(c) > 0));
          if (firstDataRow) {
            const numCols = firstDataRow.length;
            if (numCols >= 4) colMap = { throttle: 0, thrust_g: 1, current_A: 2, power_W: 3 };
            else if (numCols >= 3) colMap = { thrust_g: 0, current_A: 1, power_W: 2 };
            else { setCsvError("Excel sheet needs at least 3 numeric columns (Thrust, Current, Power)"); return; }
          }
        }
        const dataRows = rows.slice(headerIdx + 1);
        const parsed = [];
        for (const row of dataRows) {
          const get = (field) => { const i = colMap[field]; return i != null ? Number(row[i]) : NaN; };
          const thrust = get("thrust_g");
          const power = get("power_W");
          if (isNaN(thrust) || isNaN(power) || thrust <= 0 || power <= 0) continue;
          parsed.push({
            throttle: String(get("throttle") || ""),
            thrust_g: String(thrust),
            current_A: String(get("current_A") || ""),
            power_W: String(power),
          });
        }
        if (parsed.length < 2) { setCsvError(`Found ${parsed.length} valid rows — need at least 2. Check column headers (Throttle, Thrust, Current, Power).`); return; }
        setTableRows(parsed);
        setTableMode("table");
      } catch (err) {
        setCsvError("Failed to parse Excel file: " + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = "";
  }, [setTableRows, setTableMode]);

  const validCount = tableRows.filter(r => r.thrust_g > 0 && r.power_W > 0).length;

  return (
    <div className="custom-motor-box">
      <div className="cmb-header-row">
        <div>
          <span className="cmb-title">Custom Motor</span>
          <span className="cmb-note">{tableMode === "quick" ? "Power-law fit · ~5% accuracy" : `Full table · ${validCount} pts · exact interpolation`}</span>
        </div>
        <div className="cmb-mode-toggle">
          <button className={`cmb-mode-btn${tableMode === "quick" ? " active" : ""}`} onClick={() => setTableMode("quick")}>Quick Specs</button>
          <button className={`cmb-mode-btn${tableMode === "table" ? " active" : ""}`} onClick={() => setTableMode("table")}>Full Table</button>
        </div>
      </div>

      {/* Saved motors bar */}
      <div style={{ display:"flex", alignItems:"center", gap:6, padding:"6px 0", flexWrap:"wrap" }}>
        {Object.keys(savedMotors).length > 0 && (
          <select className="select-field" value="" onChange={e => { if (e.target.value) onLoad(e.target.value); }}
            style={{ fontSize:11, padding:"3px 6px" }}>
            <option value="">Load saved motor...</option>
            {Object.keys(savedMotors).map(k => <option key={k} value={k}>{k}</option>)}
          </select>
        )}
        <button className="csv-btn-parse" style={{ fontSize:11, padding:"3px 10px" }} onClick={onSave}>Save "{name}"</button>
        {savedMotors[name] && (
          <button className="csv-btn-clear" style={{ fontSize:11, padding:"3px 10px" }} onClick={() => onDelete(name)}>Delete "{name}"</button>
        )}
        {Object.keys(savedMotors).length > 0 && (
          <span style={{ fontSize:10, color:"#3a6a8a" }}>{Object.keys(savedMotors).length} saved</span>
        )}
      </div>

      <div className="cmb-name-row">
        <label className="input-label">Motor name</label>
        <input type="text" value={name} onChange={e => setName(e.target.value)}
          className="input-field" style={{ width: 140, textAlign: "left" }} placeholder="e.g. XYZ 60KV" />
      </div>
      <div className="cmb-details-row">
        <InputRow label="Test voltage" value={voltage} onChange={setVoltage} min={10} max={120} step={1} unit="V" hint="Battery voltage used in thrust test" />
        <InputRow label="Motor weight"  value={weight}  onChange={setWeight}  min={100} step={50} unit="g" />
        <InputRow label="Recommended thrust / motor" value={recThrust} onChange={setRecThrust} min={1} step={0.5} unit="kg" hint="Manufacturer recommended max thrust per motor for continuous operation" />
        <InputRow label="Max thrust / motor" value={maxThrust} onChange={setMaxThrust} min={1} step={0.5} unit="kg" hint="Absolute maximum thrust per motor from datasheet" />
      </div>

      {tableMode === "quick" && (<>
        <div className="cmb-section">Hover / Operating Point</div>
        <InputRow label="Hover thrust / motor" value={hoverThrust} onChange={setHoverThrust} min={1} step={0.5} unit="kg" hint="Typical hover thrust from datasheet" />
        <InputRow label="Input power at hover"  value={hoverPower}  onChange={setHoverPower}  min={100} step={50} unit="W" />
        <div className="cmb-section">Maximum Point</div>
        <InputRow label="Input power at max thrust"  value={maxPower}  onChange={setMaxPower}  min={100} step={100} unit="W" hint="Power draw at the max thrust value above" />
        {hoverThrust > 0 && maxThrust > hoverThrust && hoverPower > 0 && maxPower > hoverPower && (
          <div className="cmb-preview">
            <div className="cmb-preview-title">Fitted curve</div>
            <div className="cmb-preview-row"><span>Power law exponent (n)</span><span>{(Math.log(maxPower/hoverPower)/Math.log(maxThrust/hoverThrust)).toFixed(3)}</span></div>
            <div className="cmb-preview-row"><span>Hover efficiency</span><span>{((hoverThrust*1000)/hoverPower).toFixed(2)} g/W</span></div>
            <div className="cmb-preview-row"><span>Max efficiency</span><span>{((maxThrust*1000)/maxPower).toFixed(2)} g/W</span></div>
            <div className="cmb-preview-note">Switch to Full Table for exact interpolation from your datasheet.</div>
          </div>
        )}
      </>)}

      {tableMode === "table" && (<>
        <div className="cmb-section">Import from Excel or CSV</div>
        <div className="csv-area-wrap">
          <div className="csv-actions" style={{ marginBottom: 8 }}>
            <label className="csv-btn-parse" style={{ cursor: "pointer" }}>
              Upload Excel (.xlsx / .xls)
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelUpload}
                style={{ display: "none" }} />
            </label>
          </div>
          <div className="csv-hint" style={{ marginBottom: 8 }}>
            Reads the first sheet. Auto-detects columns by header keywords (Throttle, Thrust, Current, Power).
            Falls back to column order if no headers found.
          </div>
          <div className="cmb-section" style={{ marginTop: 4 }}>Or paste from datasheet (CSV / Tab-separated)</div>
          <textarea className="csv-textarea" value={csvText} onChange={e => setCsvText(e.target.value)}
            placeholder={"Throttle%\tThrust(g)\tCurrent(A)\tPower(W)\n34\t14297\t16.5\t1135.7\n..."} rows={5} />
          <div className="csv-actions">
            <button className="csv-btn-parse" onClick={parseCSV}>Import text →</button>
            <button className="csv-btn-clear" onClick={() => { setCsvText(""); setCsvError(""); }}>Clear</button>
          </div>
          {csvError && <div className="csv-error">{csvError}</div>}
          <div className="csv-hint">Tab or comma separated. Columns: Throttle%, Thrust(g), Current(A), Power(W). Headers ignored.</div>
        </div>

        <div className="cmb-section">Data Table <span style={{ color: "#5a8aaa", textTransform: "none", letterSpacing: 0 }}>— {validCount} valid rows</span></div>
        <div className="thrust-table-wrap">
          <table className="thrust-editor-table">
            <thead><tr><th>Throttle %</th><th>Thrust (g)</th><th>Current (A)</th><th>Power (W)</th><th>Eff (g/W)</th><th></th></tr></thead>
            <tbody>
              {tableRows.map((row, i) => {
                const eff = row.thrust_g > 0 && row.power_W > 0 ? (Number(row.thrust_g)/Number(row.power_W)).toFixed(2) : "";
                return (
                  <tr key={i} className={row.thrust_g > 0 && row.power_W > 0 ? "trow-valid" : "trow-empty"}>
                    <td><input className="tcell" type="number" value={row.throttle}  onChange={e => updateRow(i,"throttle", e.target.value)} placeholder="%" /></td>
                    <td><input className="tcell" type="number" value={row.thrust_g}  onChange={e => updateRow(i,"thrust_g", e.target.value)} placeholder="g" /></td>
                    <td><input className="tcell" type="number" value={row.current_A} onChange={e => updateRow(i,"current_A",e.target.value)} placeholder="A" /></td>
                    <td><input className="tcell" type="number" value={row.power_W}   onChange={e => updateRow(i,"power_W",  e.target.value)} placeholder="W" /></td>
                    <td className="tcell-eff">{eff}</td>
                    <td><button className="trow-del" onClick={() => removeRow(i)}>×</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <button className="trow-add" onClick={addRow}>+ Add row</button>
        </div>

        {validCount >= 2 ? (
          <div className="cmb-preview">
            <div className="cmb-preview-title">Table summary · exact interpolation active</div>
            <div className="cmb-preview-row"><span>Thrust range</span>
              <span>{(Math.min(...tableRows.filter(r=>r.thrust_g>0).map(r=>Number(r.thrust_g)))/1000).toFixed(1)} – {(Math.max(...tableRows.filter(r=>r.thrust_g>0).map(r=>Number(r.thrust_g)))/1000).toFixed(1)} kg</span></div>
            <div className="cmb-preview-row"><span>Power range</span>
              <span>{Math.min(...tableRows.filter(r=>r.power_W>0).map(r=>Number(r.power_W))).toFixed(0)} – {Math.max(...tableRows.filter(r=>r.power_W>0).map(r=>Number(r.power_W))).toFixed(0)} W</span></div>
            <div className="cmb-preview-row"><span>Data points</span><span>{validCount} rows · linear interpolation</span></div>
          </div>
        ) : (
          <div className="csv-error" style={{ marginTop: 8 }}>⚠ Add at least 2 rows with Thrust and Power to activate full table mode.</div>
        )}
      </>)}
    </div>
  );
}

// ─── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  const [tab, setTab] = useState("dashboard");

  const [baseframeMass, setBaseframeMass] = useState(65);
  const [tankVolume,    setTankVolume]    = useState(80);
  const [liquidDensity, setLiquidDensity] = useState(1);
  const [motorCount,    setMotorCount]    = useState(4);
  const [pumpCount,     setPumpCount]     = useState(2);
  const [pumpPowerW,    setPumpPowerW]    = useState(80);
  const [avionicsW,     setAvionicsW]     = useState(40);
  const [radarW,        setRadarW]        = useState(15);
  const [jetsonW,       setJetsonW]       = useState(10);
  const [miscW,         setMiscW]         = useState(0);
  const [contingency,   setContingency]   = useState(0.10);
  const [motorModel,    setMotorModel]    = useState("E15-M 45KV");

  const [customMotorName,      setCustomMotorName]      = useState("My Motor");
  const [customHoverThrust_kg, setCustomHoverThrust_kg] = useState(30);
  const [customHoverPower_W,   setCustomHoverPower_W]   = useState(2500);
  const [customRecThrust_kg,   setCustomRecThrust_kg]   = useState(30);
  const [customMaxThrust_kg,   setCustomMaxThrust_kg]   = useState(60);
  const [customMaxPower_W,     setCustomMaxPower_W]     = useState(12000);
  const [customMotorWeight_g,  setCustomMotorWeight_g]  = useState(2000);
  const [customVoltage,        setCustomVoltage]        = useState(69);
  const [customTableMode,      setCustomTableMode]      = useState("quick");
  const [customTableRows,      setCustomTableRows]      = useState([
    { throttle: "", thrust_g: "", power_W: "", current_A: "" },
    { throttle: "", thrust_g: "", power_W: "", current_A: "" },
    { throttle: "", thrust_g: "", power_W: "", current_A: "" },
  ]);

  const [savedMotors, setSavedMotors] = useState(loadSavedMotors);

  const saveCurrentMotor = useCallback(() => {
    const data = {
      name: customMotorName, hoverThrust_kg: customHoverThrust_kg, hoverPower_W: customHoverPower_W,
      recThrust_kg: customRecThrust_kg, maxThrust_kg: customMaxThrust_kg, maxPower_W: customMaxPower_W,
      weight_g: customMotorWeight_g, voltage: customVoltage,
      tableMode: customTableMode, tableRows: customTableRows,
    };
    setSavedMotors(prev => {
      const next = { ...prev, [customMotorName]: data };
      persistMotors(next);
      return next;
    });
  }, [customMotorName, customHoverThrust_kg, customHoverPower_W, customRecThrust_kg, customMaxThrust_kg, customMaxPower_W, customMotorWeight_g, customVoltage, customTableMode, customTableRows]);

  const loadMotor = useCallback((motorName) => {
    // Read directly from localStorage to avoid stale closure
    const all = loadSavedMotors();
    const m = all[motorName];
    if (!m) return;
    setCustomMotorName(m.name);
    setCustomHoverThrust_kg(m.hoverThrust_kg);
    setCustomHoverPower_W(m.hoverPower_W);
    setCustomRecThrust_kg(m.recThrust_kg ?? m.hoverThrust_kg);
    setCustomMaxThrust_kg(m.maxThrust_kg);
    setCustomMaxPower_W(m.maxPower_W);
    setCustomMotorWeight_g(m.weight_g);
    setCustomVoltage(m.voltage);
    setCustomTableMode(m.tableMode);
    setCustomTableRows(m.tableRows);
    setMotorModel("Custom Motor");
  }, []);

  const deleteMotor = useCallback((motorName) => {
    setSavedMotors(prev => {
      const next = { ...prev };
      delete next[motorName];
      persistMotors(next);
      return next;
    });
  }, []);

  const [cellsS,        setCellsS]         = useState(18);
  const [packAh,        setPackAh]         = useState(30);
  const [parallelPacks, setParallelPacks]  = useState(1);
  const [packWeightKg,  setPackWeightKg]   = useState(9);
  const [usableFraction,setUsableFraction] = useState(0.80);
  const [nominalVoltage,setNominalVoltage] = useState(66.6);
  const [nominalRate,   setNominalRate]    = useState(1.0);

  const [sprayRateLMin, setSprayRateLMin] = useState(32);
  const [simStepSec,    setSimStepSec]    = useState(5);
  const [sprayMaxMin,   setSprayMaxMin]   = useState(20);

  const [missionTakeoffMin,    setMissionTakeoffMin]    = useState(1.0);
  const [missionTakeoffFactor, setMissionTakeoffFactor] = useState(1.15);
  const [cruisePowerFactor,    setCruisePowerFactor]    = useState(0.92);
  const [peukertExp,           setPeukertExp]           = useState(1.08);

  const [propDiameterIn, setPropDiameterIn] = useState(63);
  const [propPitchKnown, setPropPitchKnown] = useState(false);
  const [propPitchIn,    setPropPitchIn]    = useState(24);
  const [propBladeCount, setPropBladeCount] = useState(2);
  const [propCondition,  setPropCondition]  = useState(1.0);

  // Environment
  const [altitudeM,     setAltitudeM]     = useState(0);
  const [tempC,         setTempC]         = useState(15);
  const [windSpeedMps,  setWindSpeedMps]  = useState(0);

  // Field operations
  const [swathWidthM,   setSwathWidthM]   = useState(6);
  const [flightSpeedMps,setFlightSpeedMps]= useState(5);
  const [turnTimeSec,   setTurnTimeSec]   = useState(8);
  const [fieldLengthM,  setFieldLengthM]  = useState(200);
  const [battSwapMin,   setBattSwapMin]   = useState(3);
  const [sortiesPerDay, setSortiesPerDay] = useState(10);

  // Battery lifespan predictor
  const [lifespanWorkHoursPerDay,     setLifespanWorkHoursPerDay]     = useState(5);
  const [lifespanNumBatteries,        setLifespanNumBatteries]        = useState(4);
  const [lifespanBatteryPrice,        setLifespanBatteryPrice]        = useState(500);
  const [lifespanDoD,                 setLifespanDoD]                 = useState(0.80);
  const [lifespanChargeRate,          setLifespanChargeRate]          = useState(1.0);
  const [lifespanRatedCycleLife,      setLifespanRatedCycleLife]      = useState(500);
  const [lifespanCurrentCycleCount,   setLifespanCurrentCycleCount]   = useState(0);
  const [lifespanReplacementThreshold,setLifespanReplacementThreshold]= useState(0.80);

  const activeMotorData = useMemo(() => {
    if (motorModel === "Custom Motor") {
      let table;
      if (customTableMode === "table") {
        const validRows = customTableRows
          .filter(r => r.thrust_g > 0 && r.power_W > 0)
          .sort((a, b) => a.thrust_g - b.thrust_g)
          .map(r => ({
            throttle: Number(r.throttle)||0, thrust_g: Number(r.thrust_g),
            power_W: Number(r.power_W),
            current_A: Number(r.current_A)||+(Number(r.power_W)/customVoltage).toFixed(1),
            rpm: 0, eff: +(Number(r.thrust_g)/Number(r.power_W)).toFixed(2),
          }));
        table = validRows.length >= 2 ? validRows : buildParametricTable({ hoverThrust_kg: customHoverThrust_kg, hoverPower_W: customHoverPower_W, maxThrust_kg: customMaxThrust_kg, maxPower_W: customMaxPower_W, voltage: customVoltage });
      } else {
        table = buildParametricTable({ hoverThrust_kg: customHoverThrust_kg, hoverPower_W: customHoverPower_W, maxThrust_kg: customMaxThrust_kg, maxPower_W: customMaxPower_W, minThrust_kg: Math.max(1, customMaxThrust_kg*0.1), voltage: customVoltage });
      }
      return { table, maxThrust_kg: customMaxThrust_kg, recThrust_kg: customRecThrust_kg, voltage: customVoltage, weight_g: customMotorWeight_g, isCustom: true, name: customMotorName };
    }
    return { ...MOTORS[motorModel], isCustom: false, name: motorModel };
  }, [motorModel, customMotorName, customHoverThrust_kg, customHoverPower_W, customRecThrust_kg, customMaxThrust_kg, customMaxPower_W, customMotorWeight_g, customVoltage, customTableMode, customTableRows]);

  const params = useMemo(() => ({
    baseframeMass, tankVolume, liquidDensity, motorCount,
    pumpCount, pumpPowerW, avionicsW, radarW, jetsonW, miscW,
    contingency, motorModel, cellsS, packAh, parallelPacks,
    packWeightKg, usableFraction, nominalVoltage, nominalRate,
    sprayRateLMin, simStepSec, sprayMaxMin,
    missionSprayRateLMin: sprayRateLMin,
    missionTakeoffMin, missionTakeoffFactor, cruisePowerFactor, peukertExp,
    propDiameterIn, propPitchIn, propPitchKnown, propBladeCount, propCondition,
    altitudeM, tempC, windSpeedMps,
    _motorData: activeMotorData,
  }), [baseframeMass, tankVolume, liquidDensity, motorCount,
       pumpCount, pumpPowerW, avionicsW, radarW, jetsonW, miscW,
       contingency, motorModel, cellsS, packAh, parallelPacks,
       packWeightKg, usableFraction, nominalVoltage, nominalRate,
       sprayRateLMin, simStepSec, sprayMaxMin,
       missionTakeoffMin, missionTakeoffFactor, cruisePowerFactor, peukertExp,
       propDiameterIn, propPitchIn, propPitchKnown, propBladeCount, propCondition,
       altitudeM, tempC, windSpeedMps,
       activeMotorData]);

  const res     = useMemo(() => calcEndurance(params), [params]);
  const spray   = useMemo(() => runSpraySim(params, res), [params, res]);
  const mission = useMemo(() => calcMissionEndurance(params, res), [params, res]);

  const batteryComparison = useMemo(() => DEFAULT_BATTERY_SCENARIOS.map(sc => {
    const p = { ...params, ...sc };
    const r = calcEndurance(p);
    return { ...sc, enduranceMin: r.enduranceMin, mtow: r.mtow, usableWh: r.usableWh };
  }), [params]);

  // ─── Field ops calculations ──────────────────────────────────────────────────
  const fieldOps = useMemo(() => {
    const sprayTimeMin = mission.sprayTimeMin;
    const speedMps     = flightSpeedMps;
    const swathM       = swathWidthM;
    const passLengthM  = fieldLengthM;
    const passTimeS    = passLengthM / speedMps;
    const passArea_m2  = passLengthM * swathM;
    const passArea_ha  = passArea_m2 / 10000;
    const cycleTimeS   = passTimeS + turnTimeSec;
    const passesPerSortie = Math.floor((sprayTimeMin * 60) / cycleTimeS);
    const areaPerSortie_ha = passesPerSortie * passArea_ha;
    const areaPerSortie_ac = areaPerSortie_ha * 2.47105;
    const totalFlightMin   = mission.totalFlightMin;
    const sortieWithSwap   = totalFlightMin + battSwapMin;
    const areaPerDay_ha    = areaPerSortie_ha * sortiesPerDay;
    const areaPerDay_ac    = areaPerDay_ha * 2.47105;
    const liquidPerSortie  = sprayRateLMin * sprayTimeMin;
    const liquidPerDay     = liquidPerSortie * sortiesPerDay;
    const appRate_Lha      = liquidPerSortie / Math.max(areaPerSortie_ha, 0.01);
    const hoursPerDay      = (sortieWithSwap * sortiesPerDay) / 60;
    return {
      speedMps, swathM, passLengthM, passTimeS, passArea_ha, cycleTimeS,
      passesPerSortie, areaPerSortie_ha, areaPerSortie_ac,
      sortieWithSwap, areaPerDay_ha, areaPerDay_ac,
      liquidPerSortie, liquidPerDay, appRate_Lha, hoursPerDay,
    };
  }, [mission, flightSpeedMps, swathWidthM, fieldLengthM, turnTimeSec, battSwapMin, sortiesPerDay, sprayRateLMin]);

  // ─── Battery lifespan predictor ──────────────────────────────────────────────
  const lifespanCalc = useMemo(() => {
    const sortieFlightMin = mission.totalFlightMin;
    const sortiesPerDayCalc = (lifespanWorkHoursPerDay * 60) / Math.max(sortieFlightMin + battSwapMin, 0.1);
    const cyclesPerBatteryPerDay = sortiesPerDayCalc / Math.max(lifespanNumBatteries, 1);

    // DoD factor: (0.80→1.0), (0.90→0.7), (1.0→0.5)
    let dodFactor;
    if (lifespanDoD <= 0.80) dodFactor = 1.0;
    else if (lifespanDoD <= 0.90) dodFactor = 1.0 + (0.7 - 1.0) * ((lifespanDoD - 0.80) / 0.10);
    else dodFactor = 0.7 + (0.5 - 0.7) * ((lifespanDoD - 0.90) / 0.10);

    // Charge rate factor: (1C→1.0), (2C→0.85), (3C→0.7)
    let chargeRateFactor;
    if (lifespanChargeRate <= 1.0) chargeRateFactor = 1.0;
    else if (lifespanChargeRate <= 2.0) chargeRateFactor = 1.0 + (0.85 - 1.0) * ((lifespanChargeRate - 1.0) / 1.0);
    else chargeRateFactor = 0.85 + (0.7 - 0.85) * ((lifespanChargeRate - 2.0) / 1.0);

    const adjustedCycleLife = lifespanRatedCycleLife * dodFactor * chargeRateFactor;
    const remainingCycles = Math.max(0, adjustedCycleLife - lifespanCurrentCycleCount);
    const daysUntilReplacement = cyclesPerBatteryPerDay > 0 ? remainingCycles / cyclesPerBatteryPerDay : Infinity;
    const monthsUntilReplacement = daysUntilReplacement / 30;

    const threshold = lifespanReplacementThreshold;
    const currentCapacityPct = Math.max(threshold,
      1 - (1 - threshold) * (lifespanCurrentCycleCount / Math.max(adjustedCycleLife, 1)));
    const currentEnduranceMin = res.enduranceMin * currentCapacityPct;

    // Degradation chart data (~50 points)
    const chartData = [];
    const stepSize = Math.max(1, Math.round(adjustedCycleLife / 50));
    for (let cycle = 0; cycle <= adjustedCycleLife; cycle += stepSize) {
      const capPct = 1 - (1 - threshold) * (cycle / adjustedCycleLife);
      const endurance = res.enduranceMin * capPct;
      const dayAtCycle = cyclesPerBatteryPerDay > 0 ? cycle / cyclesPerBatteryPerDay : 0;
      chartData.push({
        month: +(dayAtCycle / 30).toFixed(1),
        cycle: Math.round(cycle),
        capacityPct: +(capPct * 100).toFixed(1),
        enduranceMin: +endurance.toFixed(1),
      });
    }
    if (chartData.length > 0 && chartData[chartData.length - 1].cycle < Math.round(adjustedCycleLife)) {
      const dayAtEnd = cyclesPerBatteryPerDay > 0 ? adjustedCycleLife / cyclesPerBatteryPerDay : 0;
      chartData.push({
        month: +(dayAtEnd / 30).toFixed(1),
        cycle: Math.round(adjustedCycleLife),
        capacityPct: +(threshold * 100).toFixed(1),
        enduranceMin: +(res.enduranceMin * threshold).toFixed(1),
      });
    }

    // Economics
    const costPerCycle = lifespanBatteryPrice / Math.max(adjustedCycleLife, 1);
    const costPerFlightHour = costPerCycle / Math.max(sortieFlightMin / 60, 0.01);
    const areaPerSortie = fieldOps.areaPerSortie_ha;
    const costPerHectare = areaPerSortie > 0.01 ? costPerCycle / areaPerSortie : null;
    const totalBatteryInvestment = lifespanBatteryPrice * lifespanNumBatteries;
    const annualReplacementCost = daysUntilReplacement > 0 && isFinite(daysUntilReplacement)
      ? totalBatteryInvestment * (365 / daysUntilReplacement) : 0;

    return {
      sortieFlightMin, sortiesPerDayCalc, cyclesPerBatteryPerDay,
      dodFactor, chargeRateFactor, adjustedCycleLife,
      remainingCycles, daysUntilReplacement, monthsUntilReplacement,
      currentCapacityPct, currentEnduranceMin, chartData,
      minSortieTimeMin: sortieFlightMin,
      costPerCycle, costPerFlightHour, costPerHectare,
      totalBatteryInvestment, annualReplacementCost,
    };
  }, [mission, res, fieldOps, battSwapMin,
      lifespanWorkHoursPerDay, lifespanNumBatteries, lifespanBatteryPrice,
      lifespanDoD, lifespanChargeRate, lifespanRatedCycleLife,
      lifespanCurrentCycleCount, lifespanReplacementThreshold]);

  // ─── Weight breakdown ───────────────────────────────────────────────────────
  const weightBreakdown = useMemo(() => {
    const frame   = baseframeMass;
    const battery = res.batteryMass;
    const liquid  = res.liquidMass;
    const total   = res.mtow;
    return [
      { name: "Airframe", value: +Math.max(0, frame).toFixed(1), color: "#4db8ff" },
      { name: "Battery",  value: +battery.toFixed(1),            color: "#ffd700" },
      { name: "Liquid",   value: +liquid.toFixed(1),             color: "#00e5a0" },
    ].filter(d => d.value > 0);
  }, [baseframeMass, res]);

  const motorCurve = activeMotorData.table.map(r => ({
    thrust: +(r.thrust_g/1000).toFixed(2),
    power:  +(r.power_W/1000).toFixed(2),
    eff:    r.eff,
    current: r.current_A,
  }));

  return (
    <div className="app">
      <header className="header">
        <div className="header-inner">
          <div className="logo-block">
            <div className="logo-icon">
              <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
                <circle cx="16" cy="16" r="4" fill="#00e5a0"/>
                <line x1="16" y1="0"  x2="16" y2="8"  stroke="#00e5a0" strokeWidth="2" strokeLinecap="round"/>
                <line x1="16" y1="24" x2="16" y2="32" stroke="#00e5a0" strokeWidth="2" strokeLinecap="round"/>
                <line x1="0"  y1="16" x2="8"  y2="16" stroke="#00e5a0" strokeWidth="2" strokeLinecap="round"/>
                <line x1="24" y1="16" x2="32" y2="16" stroke="#00e5a0" strokeWidth="2" strokeLinecap="round"/>
                <circle cx="16" cy="4"  r="3" fill="#1a2f4a" stroke="#00e5a0" strokeWidth="1.5"/>
                <circle cx="16" cy="28" r="3" fill="#1a2f4a" stroke="#00e5a0" strokeWidth="1.5"/>
                <circle cx="4"  cy="16" r="3" fill="#1a2f4a" stroke="#00e5a0" strokeWidth="1.5"/>
                <circle cx="28" cy="16" r="3" fill="#1a2f4a" stroke="#00e5a0" strokeWidth="1.5"/>
              </svg>
            </div>
            <div>
              <div className="logo-title">DroneDash Endurance Calculator</div>
              <div className="logo-sub">Ag-UAV hover &amp; spray endurance estimator · v4</div>
            </div>
          </div>
          <div className="header-badges">
            <div className="header-badge">
              <span className="badge-endurance">{fmt1(mission.totalFlightMin)} min</span>
              <span className="badge-label">Total flight</span>
            </div>
            <div className="badge-sep">|</div>
            <div className="header-badge">
              <span className="badge-endurance badge-mission">{fmt1(mission.sprayTimeMin)} min</span>
              <span className="badge-label">Spray</span>
            </div>
            <div className="badge-sep">|</div>
            <div className="header-badge">
              <span className="badge-endurance" style={{ color:"#00e5a0" }}>{fmt1(mission.postSprayTimeMin)} min</span>
              <span className="badge-label">Dry cruise</span>
            </div>
          </div>
        </div>
        <nav className="tabs">
          {[["dashboard","Dashboard"],["fieldops","Field Ops"],["battery","Battery Compare"],["spray","Spray Sim"],["motor","Motor Curve"]].map(([id,label]) => (
            <button key={id} className={`tab-btn${tab===id?" tab-active":""}`} onClick={()=>setTab(id)}>{label}</button>
          ))}
        </nav>
      </header>

      <main className="main">

        {/* ── DASHBOARD ── */}
        {tab === "dashboard" && (
          <div className="two-col">
            <div className="panel">
              <SectionHeader title="Drone & Mission" sub="Base airframe, tank, and auxiliary loads" />

              <div className="input-row">
                <label className="input-label">Selected Motor</label>
                <select value={motorModel} onChange={e => {
                  const val = e.target.value;
                  if (savedMotors[val]) {
                    loadMotor(val);
                  } else {
                    setMotorModel(val);
                  }
                }} className="select-field">
                  {Object.keys(MOTORS).map(m=><option key={m}>{m}</option>)}
                  {Object.keys(savedMotors).length > 0 && <option disabled>── Saved Motors ──</option>}
                  {Object.keys(savedMotors).map(k=><option key={`saved-${k}`} value={k}>{k}</option>)}
                  <option value="Custom Motor">+ Custom Motor</option>
                </select>
              </div>

              {motorModel === "Custom Motor" && (
                <CustomMotorEditor
                  name={customMotorName}             setName={setCustomMotorName}
                  hoverThrust={customHoverThrust_kg} setHoverThrust={setCustomHoverThrust_kg}
                  hoverPower={customHoverPower_W}    setHoverPower={setCustomHoverPower_W}
                  recThrust={customRecThrust_kg}     setRecThrust={setCustomRecThrust_kg}
                  maxThrust={customMaxThrust_kg}     setMaxThrust={setCustomMaxThrust_kg}
                  maxPower={customMaxPower_W}         setMaxPower={setCustomMaxPower_W}
                  voltage={customVoltage}             setVoltage={setCustomVoltage}
                  weight={customMotorWeight_g}        setWeight={setCustomMotorWeight_g}
                  tableMode={customTableMode}         setTableMode={setCustomTableMode}
                  tableRows={customTableRows}         setTableRows={setCustomTableRows}
                  savedMotors={savedMotors}
                  onSave={saveCurrentMotor}
                  onLoad={loadMotor}
                  onDelete={deleteMotor}
                />
              )}

              <InputRow label="Base airframe mass"     value={baseframeMass} onChange={setBaseframeMass} min={0}   step={0.5} unit="kg"  hint="Excl. battery and liquid payload"/>
              <InputRow label="Full tank volume"        value={tankVolume}    onChange={setTankVolume}    min={0}   step={1}   unit="L" />
              <InputRow label="Liquid density"          value={liquidDensity} onChange={setLiquidDensity} min={0.5} max={2}   step={0.01} unit="kg/L" />
              <InputRow label="Motor count"             value={motorCount}    onChange={setMotorCount}    min={1}   max={12}  step={1} />
              <InputRow label="Spray pump count"        value={pumpCount}     onChange={setPumpCount}     min={0}   max={8}   step={1} />
              <InputRow label="Pump power each"         value={pumpPowerW}    onChange={setPumpPowerW}    min={0}   step={5}  unit="W" />
              <InputRow label="Core avionics"           value={avionicsW}     onChange={setAvionicsW}     min={0}   step={1}  unit="W" />
              <InputRow label="Radar load"              value={radarW}        onChange={setRadarW}        min={0}   step={1}  unit="W" />
              <InputRow label="Edge compute (Jetson)"   value={jetsonW}       onChange={setJetsonW}       min={0}   step={1}  unit="W" />
              <InputRow label="Misc electronics"        value={miscW}         onChange={setMiscW}         min={0}   step={1}  unit="W" />
              <InputRow label="Contingency margin"      value={contingency}   onChange={setContingency}   min={0}   max={0.5} step={0.01} unit="×" hint="0.10 = 10% safety margin"/>

              <SectionHeader title="Propeller" sub="Reference: 63×24″ 2-blade. Diameter only → pitch assumed at 0.38× diameter." />

              <InputRow label="Diameter" value={propDiameterIn} onChange={setPropDiameterIn} min={10} max={120} step={1} unit="in" hint="Larger = less power for same thrust (P ∝ 1/D)" />

              <div className="input-row">
                <label className="input-label">Pitch <span className="hint" title="P ∝ H/D. If unknown, assumed at 0.38× diameter.">ⓘ</span></label>
                <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                  {propPitchKnown
                    ? (<>
                        <input type="number" min={5} max={60} step={1} value={propPitchIn}
                          onChange={e=>setPropPitchIn(parseFloat(e.target.value)||24)} className="input-field" />
                        <span className="unit">in</span>
                        <button className="pitch-toggle-btn" onClick={()=>setPropPitchKnown(false)}>Assume</button>
                      </>)
                    : (<>
                        <span className="pitch-assumed">Assumed: {(propDiameterIn*0.381).toFixed(1)}"</span>
                        <button className="pitch-toggle-btn pitch-toggle-active" onClick={()=>setPropPitchKnown(true)}>Enter pitch</button>
                      </>)
                  }
                </div>
              </div>

              <div className="input-row">
                <label className="input-label">Blade count <span className="hint" title="+10% power per blade above 2-blade.">ⓘ</span></label>
                <div className="blade-toggle">
                  {[2,3,4].map(b=>(
                    <button key={b} className={`blade-btn${propBladeCount===b?" blade-active":""}`} onClick={()=>setPropBladeCount(b)}>{b}</button>
                  ))}
                </div>
              </div>

              <div className="input-row">
                <label className="input-label">Condition <span className="hint" title="Worn/dirty props reduce efficiency.">ⓘ</span></label>
                <div className="cond-toggle">
                  {[["New",1.0],["Worn",0.97],["Dirty",0.90]].map(([lbl,val])=>(
                    <button key={lbl} className={`blade-btn${propCondition===val?" blade-active":""}`} onClick={()=>setPropCondition(val)}>{lbl}</button>
                  ))}
                </div>
              </div>

              {/* Prop impact panel */}
              {(() => {
                const psf = res.propScaleFactor;
                const hd  = getPropHD(params);
                const bd  = [
                  { label: "Diameter factor",    val: (REF_PROP_DIAMETER_IN/propDiameterIn).toFixed(3) },
                  { label: `Pitch/diam (H/D=${hd.toFixed(3)})`, val: (hd/(REF_PROP_PITCH_IN/REF_PROP_DIAMETER_IN)).toFixed(3) },
                  { label: "Blade count factor", val: (1+(propBladeCount-REF_BLADE_COUNT)*0.10).toFixed(3) },
                  { label: "Condition factor",   val: (1/propCondition).toFixed(3) },
                ];
                return (
                  <div className={`prop-impact${psf<0.98?" prop-better":psf>1.02?" prop-worse":" prop-neutral"}`}>
                    <div className="pi-row-top">
                      <span className="pi-label-main">Combined prop scale factor</span>
                      <span className="pi-value">{psf.toFixed(3)}×</span>
                    </div>
                    <div className="pi-breakdown">
                      {bd.map(b=>(
                        <div key={b.label} className="pi-breakdown-row">
                          <span>{b.label}</span>
                          <span style={{ color: Number(b.val)<1?"#00e5a0":Number(b.val)>1?"#ff6b35":"#5a8aaa", fontFamily:"monospace", fontSize:11 }}>{b.val}×</span>
                        </div>
                      ))}
                    </div>
                    <div className="pi-row-bottom">
                      <span className="pi-disk">Disk: {calcPropDiskArea(propDiameterIn).toFixed(3)} m²{!propPitchKnown?" · pitch assumed":""}</span>
                      <span className={`pi-delta${psf<1?" pi-green":psf>1?" pi-red":""}`}>
                        {psf<1?`−${((1-psf)*100).toFixed(1)}% power`:psf>1?`+${((psf-1)*100).toFixed(1)}% power`:"Reference prop"}
                      </span>
                    </div>
                  </div>
                );
              })()}

              <SectionHeader title="Battery Pack" sub="Active scenario" />
              <InputRow label="Cells in series (S)"    value={cellsS}         onChange={setCellsS}         min={1}   max={24} step={1} />
              <InputRow label="Capacity per pack"       value={packAh}         onChange={setPackAh}         min={1}   step={0.5} unit="Ah" />
              <InputRow label="Parallel packs"          value={parallelPacks}  onChange={setParallelPacks}  min={1}   max={8}  step={1} />
              <InputRow label="Pack weight each"        value={packWeightKg}   onChange={setPackWeightKg}   min={0}   step={0.1} unit="kg" />
              <InputRow label="Usable battery fraction" value={usableFraction}  onChange={setUsableFraction}  min={0.5} max={1}    step={0.01} unit="×"  hint="Typically 0.80 for LiPo"/>
              <InputRow label="Nominal Voltage"         value={nominalVoltage} onChange={setNominalVoltage} min={10}  max={120}  step={0.1}  unit="V"  hint="Pack-level nominal voltage (e.g. 18S LiPo ≈ 66.6V)" />
              <InputRow label="Nominal Rate"            value={nominalRate}    onChange={setNominalRate}    min={0.1} max={5}    step={0.1}  unit="C"  hint="Discharge C-rate at which Ah capacity was rated (usually 0.5–1C)" />

              <SectionHeader title="Mission Model" sub="Point-to-point spray flight parameters" />
              <InputRow label="Spray rate"           value={sprayRateLMin}        onChange={setSprayRateLMin}        min={1}   max={60}  step={0.5}  unit="L/min" />
              <InputRow label="Takeoff duration"     value={missionTakeoffMin}    onChange={setMissionTakeoffMin}    min={0}   step={0.1} unit="min" />
              <InputRow label="Takeoff power factor" value={missionTakeoffFactor} onChange={setMissionTakeoffFactor} min={1}   max={2}   step={0.01} unit="×" hint="Hover/climb power multiplier" />
              <InputRow label="Cruise power factor"  value={cruisePowerFactor}    onChange={setCruisePowerFactor}    min={0.5} max={1.5} step={0.01} unit="×" hint="Forward flight vs hover (0.88–0.95 typical)" />
              <InputRow label="Peukert exponent"     value={peukertExp}           onChange={setPeukertExp}           min={1}   max={1.3} step={0.01} hint="1.0 = no correction; 1.05–1.15 for LiPo" />

              <SectionHeader title="Environment" sub="Altitude & weather affect air density and power demand" />
              <InputRow label="Altitude ASL"   value={altitudeM}    onChange={setAltitudeM}    min={0}   max={5000} step={50}  unit="m"   hint="Higher = thinner air = more power for same thrust" />
              <InputRow label="Temperature"     value={tempC}        onChange={setTempC}        min={-20} max={50}   step={1}   unit="°C"  hint="ISA standard is 15°C at sea level" />
              <InputRow label="Wind speed"      value={windSpeedMps} onChange={setWindSpeedMps} min={0}   max={15}   step={0.5} unit="m/s" hint="~3% extra power per 1 m/s for hover station-keeping" />

              {/* Environment impact */}
              {(() => {
                const ef = res.envFactor;
                const rho = calcAirDensity(altitudeM, tempC);
                return (
                  <div className={`prop-impact${ef<0.98?" prop-better":ef>1.02?" prop-worse":" prop-neutral"}`}>
                    <div className="pi-row-top">
                      <span className="pi-label-main">Environmental power factor</span>
                      <span className="pi-value">{ef.toFixed(3)}×</span>
                    </div>
                    <div className="pi-breakdown">
                      <div className="pi-breakdown-row">
                        <span>Air density</span>
                        <span style={{ color:"#7fb3cc", fontFamily:"monospace", fontSize:11 }}>{rho.toFixed(3)} kg/m³ (sea level: 1.225)</span>
                      </div>
                      <div className="pi-breakdown-row">
                        <span>Density power factor</span>
                        <span style={{ color: Math.sqrt(SEA_LEVEL_DENSITY/rho)<1?"#00e5a0":"#ff6b35", fontFamily:"monospace", fontSize:11 }}>{Math.sqrt(SEA_LEVEL_DENSITY/rho).toFixed(3)}×</span>
                      </div>
                      <div className="pi-breakdown-row">
                        <span>Wind power factor</span>
                        <span style={{ color: windSpeedMps>0?"#ff6b35":"#5a8aaa", fontFamily:"monospace", fontSize:11 }}>{(1+windSpeedMps*0.03).toFixed(3)}×</span>
                      </div>
                    </div>
                    <div className="pi-row-bottom">
                      <span className="pi-disk">ISA density at {altitudeM}m: {rho.toFixed(3)} kg/m³</span>
                      <span className={`pi-delta${ef<1?" pi-green":ef>1?" pi-red":""}`}>
                        {ef<1?`−${((1-ef)*100).toFixed(1)}% power`:ef>1?`+${((ef-1)*100).toFixed(1)}% power`:"Standard conditions"}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Results panel */}
            <div className="panel">
              <SectionHeader title="Hover-Load Results" />
              <div className="stat-grid">
                <StatCard label="MTOW (full tank)"      value={fmt1(res.mtow)}                 unit="kg" />
                <StatCard label="Thrust / motor"         value={fmt1(res.thrustPerMotor_kg)}    unit="kg" />
                <StatCard label="Motor input power"      value={fmt1(res.interpPower)}          unit="W" />
                <StatCard label="Efficiency"             value={fmt1(res.interpEff)}            unit="g/W" />
                <StatCard label="Interpolated current"   value={fmt1(res.interpCurrent)}        unit="A/motor" />
                <StatCard label="Propulsion total"       value={fmt1(res.propulsionPowerTotal)} unit="W" />
                <StatCard label="Spray system"           value={fmt1(res.sprayPower)}           unit="W" />
                <StatCard label="Avionics total"         value={fmt1(res.avionics)}             unit="W" />
                <StatCard label="Load before margin"     value={fmt1(res.totalBeforeMargin)}    unit="W" />
                <StatCard label="Load with margin"       value={fmt1(res.totalWithMargin)}      unit="W" accent />
                <StatCard label="Total hover current"    value={fmt1(res.totalCurrentA)}        unit="A" />
                <StatCard label="Env power factor"        value={fmt2(res.envFactor)}                     unit="×" warn={res.envFactor>1.1} />
                <StatCard label="Motor data range"       value={res.inRange?"✓ In range":"⚠ Extrapolated"} unit="" warn={!res.inRange} />
              </div>

              <SectionHeader title="Weight Breakdown" sub={`Total: ${fmt1(res.mtow)} kg`} />
              <div style={{ display:"flex", alignItems:"center", gap:16 }}>
                <ResponsiveContainer width={160} height={160}>
                  <PieChart>
                    <Pie data={weightBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%"
                      innerRadius={40} outerRadius={70} paddingAngle={3} strokeWidth={0}>
                      {weightBreakdown.map((d, i) => <Cell key={i} fill={d.color} />)}
                    </Pie>
                    <Tooltip contentStyle={{ background:"#0d1f2d", border:"1px solid #1e3a52", color:"#e0f0ff", fontSize:12 }}
                      formatter={(v) => [`${v} kg`, ""]} />
                  </PieChart>
                </ResponsiveContainer>
                <div style={{ flex:1 }}>
                  {weightBreakdown.map(d => (
                    <div key={d.name} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"4px 0", fontSize:12 }}>
                      <span style={{ display:"flex", alignItems:"center", gap:6, color:"#7fb3cc" }}>
                        <span style={{ width:10, height:10, borderRadius:2, background:d.color, display:"inline-block" }} />
                        {d.name}
                      </span>
                      <span style={{ color:"#e0f0ff", fontFamily:"monospace" }}>{d.value} kg ({((d.value/res.mtow)*100).toFixed(0)}%)</span>
                    </div>
                  ))}
                </div>
              </div>

              <SectionHeader title="Battery" />
              <div className="stat-grid">
                <StatCard label="Nominal voltage"      value={fmt1(res.packNominalV)}  unit="V" />
                <StatCard label="Total capacity"       value={fmt1(res.totalAh)}       unit="Ah" />
                <StatCard label="Nominal energy"       value={fmt1(res.nominalWh)}     unit="Wh" />
                <StatCard label="C-rate at hover"      value={fmt2(res.cRate)}         unit="C" />
                <StatCard label="Peukert factor"       value={fmt2(res.peukertFactor)} unit="×" />
                <StatCard label="Effective capacity"   value={fmt1(res.effectiveAh)}   unit="Ah" />
                <StatCard label="Usable capacity"      value={fmt1(res.usableAh)}      unit="Ah" />
                <StatCard label="Usable energy"        value={fmt1(res.usableWh)}      unit="Wh" accent />
              </div>

              <SectionHeader title="Thrust Envelope" sub="Operating point vs. manufacturer recommended and max thrust" />
              <div className="stat-grid">
                <StatCard label="Thrust / motor"    value={fmt1(res.thrustPerMotor_kg)}  unit="kg" warn={res.exceedsRec} />
                <StatCard label="Recommended thrust" value={fmt1(res.recThrust_kg)}      unit="kg/motor" />
                <StatCard label="Max thrust"         value={fmt1(activeMotorData.maxThrust_kg)} unit="kg/motor" />
                <StatCard label="% of recommended"   value={fmtPct(res.recUsedPct)}      unit="" warn={res.exceedsRec} />
                <StatCard label="% of max"           value={fmtPct(res.thrustUsedPct)}   unit="" warn={res.thrustUsedPct>0.85} />
                <StatCard label="Thrust headroom"    value={fmt1(res.thrustMargin)}       unit="× max" />
                <StatCard label="Rec. max MTOW"      value={fmt1(res.recMaxMTOW)}        unit="kg" />
                <StatCard label="Absolute max MTOW"  value={fmt1(res.absMaxMTOW)}        unit="kg" />
              </div>

              {res.exceedsRec && (
                <div className={`prop-impact${res.exceedsMax ? " prop-worse" : " prop-worse"}`}>
                  <div className="pi-row-top">
                    <span className="pi-label-main">
                      {res.exceedsMax ? "⚠ EXCEEDS MAX THRUST" : "⚠ EXCEEDS RECOMMENDED THRUST"}
                    </span>
                    <span className="pi-value" style={{ color: res.exceedsMax ? "#ff4040" : "#ff6b35" }}>
                      {fmtPct(res.recUsedPct)} of recommended
                    </span>
                  </div>
                  <div className="pi-breakdown">
                    <div className="pi-breakdown-row">
                      <span>Current MTOW</span>
                      <span style={{ color:"#ff6b35", fontFamily:"monospace", fontSize:11 }}>{fmt1(res.mtow)} kg</span>
                    </div>
                    <div className="pi-breakdown-row">
                      <span>Recommended max MTOW ({motorCount} motors × {fmt1(res.recThrust_kg)} kg)</span>
                      <span style={{ color:"#00e5a0", fontFamily:"monospace", fontSize:11 }}>{fmt1(res.recMaxMTOW)} kg</span>
                    </div>
                    <div className="pi-breakdown-row">
                      <span>Overload</span>
                      <span style={{ color:"#ff6b35", fontFamily:"monospace", fontSize:11 }}>+{fmt1(res.overloadKg)} kg</span>
                    </div>
                  </div>
                  <div className="pi-row-bottom">
                    <span className="pi-disk">
                      {res.exceedsMax
                        ? "Drone cannot fly — reduce weight or add motors"
                        : "Reduce tank volume, airframe mass, or battery weight to stay within recommended limit"}
                    </span>
                    <span className="pi-delta pi-red">
                      {res.exceedsMax
                        ? `${fmt1(res.mtow - res.absMaxMTOW)} kg over absolute max`
                        : `${fmt1(res.overloadKg)} kg over recommended`}
                    </span>
                  </div>
                </div>
              )}

              <SectionHeader title="Hover Endurance" sub="Static hover at MTOW — conservative baseline" />
              <div className="stat-grid">
                <StatCard label="Static hover"  value={fmt1(res.enduranceMin)}    unit="min" accent />
              </div>

              <SectionHeader title="Mission Flight" sub="Takeoff → spray passes → dry cruise" />
              <div className="stat-grid">
                <StatCard label="Total flight time" value={fmt1(mission.totalFlightMin)}   unit="min" accent />
                <StatCard label="Spray time"        value={fmt1(mission.sprayTimeMin)}     unit="min" />
                <StatCard label="Dry cruise time"   value={fmt1(mission.postSprayTimeMin)} unit="min" />
                <StatCard label="Tank empty at"     value={fmt1(mission.tankEmptyMin)}     unit="min" />
                <StatCard label="Total energy used" value={fmt1(mission.totalEnergyWh)}    unit="Wh" />
                <StatCard label="Full-tank cruise"  value={fmt1(mission.fullTankCruiseW)}  unit="W" />
                <StatCard label="Dry-frame cruise"  value={fmt1(mission.emptyTankCruiseW)} unit="W" />
              </div>

              <div className="phase-table-wrap">
                <table className="phase-table">
                  <thead><tr><th>Phase</th><th>Duration</th><th>Energy</th><th>Pumps</th><th>Factor</th></tr></thead>
                  <tbody>
                    {mission.phases.map((ph,i)=>(
                      <tr key={i} className={ph.isSpray?"ph-spray":ph.isPostSpray?"ph-post":""}>
                        <td>{ph.name}</td>
                        <td>{ph.min.toFixed(1)} min</td>
                        <td>{ph.energyWh.toFixed(1)} Wh</td>
                        <td>{ph.pumps?"ON":"off"}</td>
                        <td>{ph.factor.toFixed(2)}×</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── BATTERY COMPARE ── */}
        {tab === "battery" && (
          <div className="panel wide-panel">
            <SectionHeader title="Battery Comparison" sub="All scenarios use current drone config. Battery mass affects MTOW and power draw." />
            <div className="batt-chart-wrap">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={batteryComparison} margin={{ top:10, right:20, bottom:10, left:0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e3a52" />
                  <XAxis dataKey="name" tick={{ fill:"#7fb3cc", fontSize:11 }} />
                  <YAxis tick={{ fill:"#7fb3cc", fontSize:11 }} unit=" min" />
                  <Tooltip contentStyle={{ background:"#0d1f2d", border:"1px solid #1e3a52", color:"#e0f0ff" }} />
                  <Bar dataKey="enduranceMin" name="Hover endurance" fill="#00e5a0" radius={[3,3,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="batt-table-wrap">
              <table className="batt-table">
                <thead><tr>
                  <th>Scenario</th><th>S / Ah</th><th>Packs</th>
                  <th>Pack wt (kg)</th><th>Total Ah</th><th>Usable Wh</th>
                  <th>MTOW (kg)</th><th>Endurance (min)</th>
                </tr></thead>
                <tbody>
                  {batteryComparison.map((sc,i)=>(
                    <tr key={i} className={i===0?"brow-baseline":""}>
                      <td>{sc.name}</td>
                      <td>{sc.cellsS}S / {sc.packAh}Ah</td>
                      <td>{sc.parallelPacks}</td>
                      <td>{sc.packWeightKg}</td>
                      <td>{(sc.parallelPacks*sc.packAh).toFixed(0)}</td>
                      <td>{sc.usableWh.toFixed(0)}</td>
                      <td>{sc.mtow.toFixed(1)}</td>
                      <td className="brow-endurance">{sc.enduranceMin.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <SectionHeader title="Battery Lifespan Predictor" sub="Estimate battery replacement schedule based on usage patterns and degradation" />
            <InputRow label="Working hours per day"  value={lifespanWorkHoursPerDay}      onChange={setLifespanWorkHoursPerDay}      min={1}    max={16}   step={0.5}  unit="hrs"    hint="Target daily flying hours" />
            <InputRow label="Batteries in rotation"  value={lifespanNumBatteries}         onChange={setLifespanNumBatteries}         min={1}    max={20}   step={1}    unit="packs"  hint="Total packs owned for rotation — more packs = fewer cycles each = longer life" />
            <InputRow label="Battery purchase price"  value={lifespanBatteryPrice}         onChange={setLifespanBatteryPrice}         min={0}    max={5000} step={10}   unit="$"      hint="Cost per battery pack" />
            <InputRow label="Depth of discharge"      value={lifespanDoD}                  onChange={setLifespanDoD}                  min={0.50} max={1.0}  step={0.05} unit="×"      hint="0.80 = 80% DoD. Deeper discharge shortens cycle life." />
            <InputRow label="Charge rate"             value={lifespanChargeRate}            onChange={setLifespanChargeRate}           min={0.5}  max={3.0}  step={0.1}  unit="C"      hint="Higher charge rates reduce cycle life" />
            <InputRow label="Rated cycle life"        value={lifespanRatedCycleLife}        onChange={setLifespanRatedCycleLife}        min={50}   max={5000} step={10}   unit="cycles" hint="Manufacturer spec at rated DoD — default 500 for LiPo" />
            <InputRow label="Current cycle count"     value={lifespanCurrentCycleCount}     onChange={setLifespanCurrentCycleCount}     min={0}    max={5000} step={1}    unit="cycles" hint="How many cycles already used on these packs" />
            <InputRow label="Replacement threshold"   value={lifespanReplacementThreshold}  onChange={setLifespanReplacementThreshold}  min={0.50} max={0.95} step={0.05} unit="×"      hint="Capacity % that triggers replacement (0.80 = replace at 80% original capacity)" />

            <div className="stat-grid">
              <StatCard label="Sorties per day"          value={fmt1(lifespanCalc.sortiesPerDayCalc)}       unit="flights" />
              <StatCard label="Cycles / batt / day"      value={fmt2(lifespanCalc.cyclesPerBatteryPerDay)}  unit="cyc" />
              <StatCard label="Adjusted cycle life"      value={Math.round(lifespanCalc.adjustedCycleLife)} unit="cycles" />
              <StatCard label="Remaining cycles"         value={Math.round(lifespanCalc.remainingCycles)}   unit="cycles" accent />
              <StatCard label="Days until replacement"   value={isFinite(lifespanCalc.daysUntilReplacement) ? Math.round(lifespanCalc.daysUntilReplacement) : "∞"} unit="days" accent />
              <StatCard label="Months until replacement" value={isFinite(lifespanCalc.monthsUntilReplacement) ? fmt1(lifespanCalc.monthsUntilReplacement) : "∞"} unit="mo" accent />
              <StatCard label="Current capacity"         value={fmtPct(lifespanCalc.currentCapacityPct)}    unit="" warn={lifespanCalc.currentCapacityPct < lifespanReplacementThreshold + 0.05} />
              <StatCard label="Current endurance"        value={fmt1(lifespanCalc.currentEnduranceMin)}     unit="min" />
            </div>

            <SectionHeader title="Capacity Degradation" sub="Endurance decline over months of operation at current usage rate" />
            <div className="batt-chart-wrap">
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={lifespanCalc.chartData} margin={{ top:10, right:20, bottom:20, left:0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e3a52" />
                  <XAxis dataKey="month" tick={{ fill:"#7fb3cc", fontSize:11 }}
                    label={{ value:"Months", position:"insideBottom", fill:"#5a8aaa", offset:-10 }} />
                  <YAxis tick={{ fill:"#7fb3cc", fontSize:11 }} unit=" min" />
                  <Tooltip contentStyle={{ background:"#0d1f2d", border:"1px solid #1e3a52", color:"#e0f0ff" }}
                    formatter={(v, n) => [n==="enduranceMin" ? v.toFixed(1)+" min" : v, n==="enduranceMin" ? "Endurance" : n]}
                    labelFormatter={(l) => `Month ${l}`} />
                  <Line type="monotone" dataKey="enduranceMin" name="enduranceMin" stroke="#00e5a0" strokeWidth={2} dot={false} />
                  <ReferenceLine y={lifespanCalc.minSortieTimeMin} stroke="#ff6b35" strokeDasharray="4 2"
                    label={{ value:"Min sortie", fill:"#ff6b35", fontSize:11 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <SectionHeader title="Battery Economics" sub="Cost analysis based on degradation model and usage pattern" />
            <div className="stat-grid">
              <StatCard label="Cost per cycle"       value={"$" + fmt2(lifespanCalc.costPerCycle)}      unit="" />
              <StatCard label="Cost per flight hour" value={"$" + fmt2(lifespanCalc.costPerFlightHour)} unit="" />
              {lifespanCalc.costPerHectare !== null && (
                <StatCard label="Cost per hectare"   value={"$" + fmt2(lifespanCalc.costPerHectare)}    unit="" />
              )}
              <StatCard label="Total investment"     value={"$" + lifespanCalc.totalBatteryInvestment}  unit={`(${lifespanNumBatteries} packs)`} />
              <StatCard label="Annual replacement"   value={"$" + Math.round(lifespanCalc.annualReplacementCost)} unit="/yr" accent
                warn={lifespanCalc.annualReplacementCost > lifespanCalc.totalBatteryInvestment} />
            </div>
          </div>
        )}

        {/* ── SPRAY SIM ── */}
        {tab === "spray" && (
          <div className="panel wide-panel">
            <SectionHeader title="Spray Simulation" sub="Real-time battery and liquid depletion as the drone sprays at constant rate" />
            <div className="spray-controls">
              <InputRow label="Spray rate"     value={sprayRateLMin} onChange={setSprayRateLMin} min={1} max={60} step={0.5} unit="L/min" />
              <InputRow label="Sim step"       value={simStepSec}    onChange={setSimStepSec}    min={1} max={30} step={1}   unit="sec" />
              <InputRow label="Max sim window" value={sprayMaxMin}   onChange={setSprayMaxMin}   min={1} max={60} step={1}   unit="min" />
            </div>
            <div className="spray-stat-row">
              <StatCard label="Spray time" value={fmt1(spray.sprayTimeMin)} unit="min" accent />
              <StatCard label="Spray rate" value={fmt1(sprayRateLMin)}      unit="L/min" />
              <StatCard label="Tank volume" value={fmt1(params.tankVolume)} unit="L" />
            </div>
            <div className="spray-chart-wrap">
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart data={spray.steps} margin={{ top:10, right:20, bottom:20, left:0 }}>
                  <defs>
                    <linearGradient id="battGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#00e5a0" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#00e5a0" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="liqGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#4db8ff" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#4db8ff" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e3a52" />
                  <XAxis dataKey="time" tick={{ fill:"#7fb3cc", fontSize:11 }} label={{ value:"Time (min)", position:"insideBottom", fill:"#5a8aaa", offset:-10 }} />
                  <YAxis tick={{ fill:"#7fb3cc", fontSize:11 }} />
                  <Tooltip contentStyle={{ background:"#0d1f2d", border:"1px solid #1e3a52", color:"#e0f0ff" }}
                    formatter={(v,n)=>[v.toFixed(1), n==="battery"?"Battery (Wh)":"Liquid (kg)"]} />
                  <Legend wrapperStyle={{ color:"#7fb3cc" }} />
                  <Area type="monotone" dataKey="battery" name="Battery (Wh)" stroke="#00e5a0" fill="url(#battGrad)" strokeWidth={2} dot={false} />
                  <Area type="monotone" dataKey="liquid"  name="Liquid (kg)"  stroke="#4db8ff" fill="url(#liqGrad)"  strokeWidth={2} dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="spray-chart-wrap">
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={spray.steps} margin={{ top:10, right:20, bottom:20, left:0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e3a52" />
                  <XAxis dataKey="time" tick={{ fill:"#7fb3cc", fontSize:11 }} label={{ value:"Time (min)", position:"insideBottom", fill:"#5a8aaa", offset:-10 }} />
                  <YAxis tick={{ fill:"#7fb3cc", fontSize:11 }} unit=" W" />
                  <Tooltip contentStyle={{ background:"#0d1f2d", border:"1px solid #1e3a52", color:"#e0f0ff" }}
                    formatter={(v,n)=>[v.toFixed(0)+" W", n]} />
                  <Line type="monotone" dataKey="totalW" name="Total draw" stroke="#ff6b35" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="propW"  name="Propulsion" stroke="#ffd700" strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* ── FIELD OPS ── */}
        {tab === "fieldops" && (
          <div className="two-col">
            <div className="panel">
              <SectionHeader title="Field Parameters" sub="Spray pass geometry and operational timing" />
              <InputRow label="Swath width"      value={swathWidthM}    onChange={setSwathWidthM}    min={1}   max={20} step={0.5} unit="m" hint="Effective spray width per pass" />
              <InputRow label="Flight speed"      value={flightSpeedMps} onChange={setFlightSpeedMps} min={1}   max={15} step={0.5} unit="m/s" hint="Ground speed during spray pass" />
              <InputRow label="Pass length"       value={fieldLengthM}   onChange={setFieldLengthM}   min={20}  max={2000} step={10} unit="m" hint="Length of one spray pass" />
              <InputRow label="Turn time"         value={turnTimeSec}    onChange={setTurnTimeSec}    min={2}   max={30} step={1} unit="sec" hint="Time to turn between passes" />
              <InputRow label="Battery swap time"  value={battSwapMin}    onChange={setBattSwapMin}    min={1}   max={15} step={0.5} unit="min" />
              <InputRow label="Sorties per day"    value={sortiesPerDay}  onChange={setSortiesPerDay}  min={1}   max={50} step={1} hint="Total flights before end of day" />

              <SectionHeader title="Per-Pass Geometry" />
              <div className="stat-grid">
                <StatCard label="Pass time"      value={fmt1(fieldOps.passTimeS)}   unit="sec" />
                <StatCard label="Pass area"      value={(fieldOps.passArea_ha*10000).toFixed(0)} unit="m²" />
                <StatCard label="Cycle time"     value={fmt1(fieldOps.cycleTimeS)}  unit="sec" hint="pass + turn" />
                <StatCard label="Passes / sortie" value={fieldOps.passesPerSortie}  unit="" accent />
              </div>
            </div>

            <div className="panel">
              <SectionHeader title="Coverage per Sortie" />
              <div className="stat-grid">
                <StatCard label="Area per sortie"   value={fmt1(fieldOps.areaPerSortie_ha)} unit="ha" accent />
                <StatCard label="Area per sortie"   value={fmt1(fieldOps.areaPerSortie_ac)} unit="ac" />
                <StatCard label="Spray time"        value={fmt1(mission.sprayTimeMin)}      unit="min" />
                <StatCard label="Total flight"      value={fmt1(mission.totalFlightMin)}     unit="min" />
                <StatCard label="Liquid per sortie"  value={fmt1(fieldOps.liquidPerSortie)}   unit="L" />
                <StatCard label="Application rate"   value={fmt1(fieldOps.appRate_Lha)}       unit="L/ha" />
              </div>

              <SectionHeader title="Daily Productivity" sub={`${sortiesPerDay} sorties × ${fmt1(fieldOps.sortieWithSwap)} min each`} />
              <div className="stat-grid">
                <StatCard label="Area per day"    value={fmt1(fieldOps.areaPerDay_ha)} unit="ha" accent />
                <StatCard label="Area per day"    value={fmt1(fieldOps.areaPerDay_ac)} unit="ac" />
                <StatCard label="Liquid per day"  value={fmt1(fieldOps.liquidPerDay)}  unit="L" />
                <StatCard label="Operating hours" value={fmt1(fieldOps.hoursPerDay)}   unit="hrs" warn={fieldOps.hoursPerDay>8} />
              </div>

              <SectionHeader title="Productivity Chart" sub="Area covered vs. number of sorties" />
              <div className="batt-chart-wrap">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={Array.from({length: Math.min(sortiesPerDay, 20)}, (_, i) => ({
                    sortie: i + 1,
                    area_ha: +((i + 1) * fieldOps.areaPerSortie_ha).toFixed(1),
                    liquid_L: +((i + 1) * fieldOps.liquidPerSortie).toFixed(0),
                  }))} margin={{ top:10, right:20, bottom:10, left:0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e3a52" />
                    <XAxis dataKey="sortie" tick={{ fill:"#7fb3cc", fontSize:11 }} label={{ value:"Sortie #", position:"insideBottom", fill:"#5a8aaa", offset:-5 }} />
                    <YAxis yAxisId="area" tick={{ fill:"#7fb3cc", fontSize:11 }} unit=" ha" />
                    <YAxis yAxisId="liq" orientation="right" tick={{ fill:"#7fb3cc", fontSize:11 }} unit=" L" />
                    <Tooltip contentStyle={{ background:"#0d1f2d", border:"1px solid #1e3a52", color:"#e0f0ff" }} />
                    <Bar yAxisId="area" dataKey="area_ha" name="Cumulative area (ha)" fill="#00e5a0" radius={[3,3,0,0]} />
                    <Bar yAxisId="liq"  dataKey="liquid_L" name="Cumulative liquid (L)" fill="#4db8ff" radius={[3,3,0,0]} />
                    <Legend wrapperStyle={{ color:"#7fb3cc" }} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* ── MOTOR CURVE ── */}
        {tab === "motor" && (
          <div className="panel wide-panel">
            <SectionHeader title={`Motor Curve — ${activeMotorData.name}`} sub="Thrust vs power and efficiency from the motor thrust table" />
            <div className="motor-chart-wrap">
              <ResponsiveContainer width="100%" height={320}>
                <LineChart data={motorCurve} margin={{ top:10, right:40, bottom:30, left:0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e3a52" />
                  <XAxis dataKey="thrust" tick={{ fill:"#7fb3cc", fontSize:11 }} label={{ value:"Thrust (kg)", position:"insideBottom", fill:"#5a8aaa", offset:-15 }} />
                  <YAxis yAxisId="power" tick={{ fill:"#7fb3cc", fontSize:11 }} unit=" kW" />
                  <YAxis yAxisId="eff"   orientation="right" tick={{ fill:"#7fb3cc", fontSize:11 }} unit=" g/W" />
                  <Tooltip contentStyle={{ background:"#0d1f2d", border:"1px solid #1e3a52", color:"#e0f0ff" }}
                    formatter={(v,n)=>[n==="power"?v.toFixed(2)+" kW":v.toFixed(2)+" g/W", n==="power"?"Power":"Efficiency"]} />
                  <Legend wrapperStyle={{ color:"#7fb3cc" }} />
                  <Line yAxisId="power" type="monotone" dataKey="power" name="power" stroke="#ff6b35" strokeWidth={2} dot={false} />
                  <Line yAxisId="eff"   type="monotone" dataKey="eff"   name="eff"   stroke="#00e5a0" strokeWidth={2} dot={false} />
                  <ReferenceLine yAxisId="power" x={res.thrustPerMotor_kg} stroke="#ffd700" strokeDasharray="4 2"
                    label={{ value:"Operating pt", fill:"#ffd700", fontSize:11 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="motor-chart-wrap">
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={motorCurve} margin={{ top:10, right:20, bottom:30, left:0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e3a52" />
                  <XAxis dataKey="thrust" tick={{ fill:"#7fb3cc", fontSize:11 }} label={{ value:"Thrust (kg)", position:"insideBottom", fill:"#5a8aaa", offset:-15 }} />
                  <YAxis tick={{ fill:"#7fb3cc", fontSize:11 }} unit=" A" />
                  <Tooltip contentStyle={{ background:"#0d1f2d", border:"1px solid #1e3a52", color:"#e0f0ff" }}
                    formatter={(v)=>[v.toFixed(1)+" A","Current"]} />
                  <Line type="monotone" dataKey="current" name="current" stroke="#4db8ff" strokeWidth={2} dot={false} />
                  <ReferenceLine x={res.thrustPerMotor_kg} stroke="#ffd700" strokeDasharray="4 2" />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="stat-grid" style={{ marginTop:16 }}>
              <StatCard label="Motor"        value={activeMotorData.name}              unit="" />
              <StatCard label="Rec. thrust"  value={fmt1(res.recThrust_kg)}            unit="kg/motor" />
              <StatCard label="Max thrust"   value={fmt1(activeMotorData.maxThrust_kg)} unit="kg/motor" />
              <StatCard label="Operating pt" value={fmt1(res.thrustPerMotor_kg)}        unit="kg" warn={res.exceedsRec} accent />
              <StatCard label="% of recommended" value={fmtPct(res.recUsedPct)}        unit="" warn={res.exceedsRec} />
              <StatCard label="Efficiency"   value={fmt2(res.interpEff)}                unit="g/W" />
              <StatCard label="Data points"  value={activeMotorData.table.length}       unit="pts" />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
