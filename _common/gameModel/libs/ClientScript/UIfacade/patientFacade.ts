import { LOCATION_ENUM } from '../game/common/simulationState/locationState';
import {
  getHospitalizedPatientsSize,
  getPatientsByLocation,
  PatientState,
} from '../game/common/simulationState/patientState';
import { HumanHealth } from '../game/pretri/patientProcessing';
import { getCurrentState } from '../game/mainSimulationLogic';
import {
  AfflictedBlockDetails,
  formatMetric,
  getAfflictedBlocksDetailsOfHuman,
  getAfflictedBlocksOfHuman,
  getHumanVisualInfosOfHuman,
} from '../game/patientZoom/currentPatientZoom';
import { getFlatCategoryCardSvg, getLocalizedBlocks } from '../game/patientZoom/graphics';
import {
  Categorization,
  getBackgroundColorByCategoryId,
  getCategoryById,
  PreTriageResult,
  STANDARD_CATEGORY_ARRAY,
  STANDARD_CATEGORY_COLORS,
} from '../game/pretri/triage';
import { BodyState, HumanBody } from '../HUMAn/human';
import { computeDiastolicPressure, computeSystolicPressure } from '../HUMAn/physiologicalModel';
import { getBlockTranslation, getTranslation } from '../tools/translation';
import { getCachedHospitalById, getCachedPatientUnitById } from '../game/loaders/hospitalLoader';
import { getTypedInterfaceState, setInterfaceState } from '../gameInterface/interfaceState';
import {
  getPretriageStatsForLocation,
  PatientCategoryColorLegendEntry,
} from '../UIfacade/patientSnapshotFacade';
import { LocationInfo } from '../game/common/location/locationLogic';
import { getAccessibleLocationsInfo } from '../UIfacade/locationFacade';
import { getPathology } from '../HUMAn/registries';

/**
 * @returns All currently present patients
 */
export function getAllPatients(): Readonly<PatientState[]> {
  return getCurrentState().getAllPatients();
}

export function getPatientsForLocation(location: LOCATION_ENUM): Readonly<PatientState[]> {
  if (!location) {
    return [];
  }
  return getPatientsByLocation(getCurrentState(), 'FixedMapEntity', location);
}

export function getPretriagedPatientsForLocation(
  location: LOCATION_ENUM
): Readonly<PatientState[]> {
  if (!location) {
    return [];
  }
  return getPatientsForLocation(location).filter(patient => patient.preTriageResult !== undefined);
}

export function getPatient(id: string): Readonly<PatientState | undefined> {
  return getAllPatients().find(patient => patient.patientId === id);
}

/** Open the Patient Flow modal (see page 43) */
export function openPatientFlowModal(): void {
  setInterfaceState({ showPatientFlowModal: true, patientFlowSeen: true });
}

/** used in page 43, to draw attention to the Patient Flow button until it has been opened once */
export function isPatientFlowButtonHighlighted(): boolean {
  return !getTypedInterfaceState().patientFlowSeen;
}

/** Close the Patient Flow modal (see page 43) */
export function closePatientFlowModal(): void {
  setInterfaceState({ showPatientFlowModal: false });
}

/**
 * @returns The locations to display in the Patient Flow modal (see page 13): every built and active
 * location that has a slot in the Patient Flow grid (including the ambulance and helicopter parks,
 * which are not accessible to patients), plus the "remote" location (hospitals). The latter is
 * always included, even though it is never a built/active map entity.
 */
export function getPatientFlowLocationsInfo(): LocationInfo[] {
  const locations = getAccessibleLocationsInfo('AnyKind').filter(
    location => PATIENT_FLOW_GRID_CLASS_NAMES[location.id] !== undefined
  );
  const hospitals: LocationInfo = {
    id: LOCATION_ENUM.remote,
    name: getTranslation('mainSim-locations', 'location-hospitals'),
    icon: 'hospital',
    actors: [],
    resources: [],
    ambulances: [],
    helicopters: [],
    comingTo: [],
  };
  return [...locations, hospitals];
}

/**
 * @returns The number of patients that have already arrived at a hospital, across all hospitals
 * and patient units combined (patients still being evacuated are not counted)
 */
export function getHospitalizedPatientsCount(): number {
  return getHospitalizedPatientsSize(getCurrentState());
}

/**
 * @returns The color legend for all standard pretriage categories for the given location, in the
 * Patient Flow modal (see page 13), including categories with no patient at all (unlike
 * patientSnapshotFacade's getPatientCategoryColorLegend, used by the other flow modals, which omits them)
 */
export function getPatientFlowCategoryColorLegend(
  location: LOCATION_ENUM
): PatientCategoryColorLegendEntry[] {
  const stats = getPretriageStatsForLocation(location);

  return STANDARD_CATEGORY_ARRAY.map(categoryId => ({
    categoryId,
    color: STANDARD_CATEGORY_COLORS[categoryId],
    label: getTranslation('mainSim-actions-tasks', 'pretriage-category-' + categoryId),
    count: stats?.[categoryId] ?? 0,
  }));
}

const PATIENT_FLOW_GRID_CLASS_NAMES: Partial<Record<LOCATION_ENUM, string>> = {
  chantier: 'patient-flow__chantier',
  nidDeBlesses: 'patient-flow__nid-blesses',
  PMA: 'patient-flow__pma',
  helicopterPark: 'patient-flow__parc-helico',
  ambulancePark: 'patient-flow__parc-ambulance',
  remote: 'patient-flow__hospitals',
};

/**
 * @returns The CSS class placing the given location in the Patient flow overlay grid,
 * or an empty string for a location that has no dedicated slot in that grid
 */
export function getPatientFlowGridClassName(location: LOCATION_ENUM): string {
  return PATIENT_FLOW_GRID_CLASS_NAMES[location] ?? '';
}

// -------------------------------------------------------------------------------------------------
// human body
// -------------------------------------------------------------------------------------------------

export function getTranslatedBlockName(blockName: string): string {
  return getBlockTranslation(blockName);
}

/**
 * @returns the short descriptions of the patient's pathologies
 * The patient generation modal provides them as pathologyNames, the in-game patient modal does not,
 * so they are then read from the patient's revived pathologies
 */
export function getPathologyNames(patient: PatientState & { pathologyNames?: string[] }): string {
  const names =
    patient.pathologyNames ??
    (patient.humanBody?.revivedPathologies ?? []).map(
      pathology => getPathology(pathology.pathologyId)?.shortDescription ?? ''
    );
  return names.filter(name => name).join(', ');
}

export function getAfflictedBlocksDetails(patient: PatientState): AfflictedBlockDetails[] {
  const human = patient.humanBody;
  const health: HumanHealth = {
    pathologies: human.revivedPathologies!,
    effects: human.effects!,
  };
  const currentTime = patient.humanBody.state.time;

  return getAfflictedBlocksDetailsOfHuman(human, health, currentTime, false);
}

function getAfflictedBlocks(patient: PatientState): string[] {
  const human = patient.humanBody;
  const health: HumanHealth = {
    pathologies: human.revivedPathologies!,
    effects: human.effects!,
  };
  const currentTime = patient.humanBody.state.time;

  return getAfflictedBlocksOfHuman(human, health, currentTime);
}

export function getLocalizedAffictedBlocks(patient: PatientState) {
  const afflictedBlocks = getAfflictedBlocks(patient);

  return getLocalizedBlocks([...afflictedBlocks]).localized;
}

export function getHumanVisualInfos(patient: PatientState | undefined) {
  const human = getHumanAndCategory(patient);
  return getHumanVisualInfosOfHuman(human);
}

export function getDivForCategory(patientId: string): string {
  const patient = getPatient(patientId)!;
  const categoryId = patient.preTriageResult?.categoryId;
  const category = categoryId != undefined ? getCategoryById(categoryId) : undefined;

  return `<div class='patient-list__tag' style='color: ${
    category ? category.color : 'black'
  }; background-color: ${category ? category.bgColor : '#f6f7f9ff'}'/>`;
}

export function getCategoryCardSvg(patient: PatientState) {
  const categoryId = patient?.preTriageResult?.categoryId;
  const bgColor = categoryId ? getBackgroundColorByCategoryId(categoryId) : '#f6f7f9ff';
  return getFlatCategoryCardSvg(bgColor, 0, 0, 64);
}

/**
 * Get a structure compatible with currentPatientZoom.ts.
 * <p>
 * For the moment, we do not have a use for the category, so we can leave it undefined.
 * <p>
 * The patient is taken as is (not looked up in the simulation state), so that it also works
 * for patients that are not part of the simulation (e.g. samples in the patient generation page).
 */
function getHumanAndCategory(
  patient: PatientState | undefined
): (HumanBody & { category: Categorization | undefined }) | undefined {
  if (patient?.humanBody == undefined) {
    return undefined;
  }
  return { ...patient.humanBody, category: undefined };
}

// -------------------------------------------------------------------------------------------------
// evacuation
// -------------------------------------------------------------------------------------------------

// used in page 52
export function getPatientsAvailableForEvacuation(): { label: string; value: string }[] {
  return getPatientsByLocation(getCurrentState(), 'FixedMapEntity', LOCATION_ENUM.PMA).map(
    patient => {
      return { label: patient.patientId, value: patient.patientId };
    }
  );
}

// -------------------------------------------------------------------------------------------------
// summary
// -------------------------------------------------------------------------------------------------

// used in page 57
export function getPatientsSummary() {
  let patientNumber = 1;

  const patients = Object.values(getCurrentState().getInternalStateObject().patients);
  const response: {
    n: number;
    data: {
      id: string;
      categorization: PreTriageResult<string> | undefined;
      location: string;
      effects: string[];
      patientUnit: string;
    };
    id: string;
  }[] = [];

  patients.forEach(patient => {
    const patientId = patient.humanBody.id;
    if (patientId) {
      let effectsStringArray = [''];
      if (patient.humanBody.effects && patient.humanBody.effects.length > 0) {
        effectsStringArray = patient.humanBody.effects.map(effect => effect.source.id || '');
      }
      response.push({
        n: patientNumber,
        data: {
          id: patientId,
          categorization: patient.preTriageResult,
          location:
            patient.location.kind === 'Hospital'
              ? getCachedHospitalById(patient.location.locationId).shortName
              : patient.location.locationId,
          effects: effectsStringArray,
          patientUnit:
            patient.location.kind === 'Hospital'
              ? I18n.translate(getCachedPatientUnitById(patient.location.patientUnit).name)
              : '',
        },
        id: patientId,
      });
      patientNumber++;
    }
  });
  return response;
}

// -------------------------------------------------------------------------------------------------
// Body State Values
// -------------------------------------------------------------------------------------------------

export function getHeartRate(state: BodyState): string {
  return state.vitals.cardio.hr.toFixed() + ' /min';
}

export function getRespirationRate(state: BodyState): string {
  return state.vitals.respiration.rr.toFixed() + ' /min';
}

export function getDiastolicPressure(state: BodyState): string {
  return computeDiastolicPressure(state).toFixed();
}

export function getSystolicPressure(state: BodyState): string {
  return computeSystolicPressure(state).toFixed();
}

export function getBloodPressure(state: BodyState): string {
  const dp = getDiastolicPressure(state);
  const sp = getSystolicPressure(state);
  return sp + ' / ' + dp + ' mmHg';
}

export function getEtCO2(state: BodyState): string {
  if (isIntubated(state)) return state.vitals.respiration.PaCO2.toFixed();
  else return getTranslation('human-general', 'no-intubation-set');
}

export function getSpO2Percent(state: BodyState): string {
  return (state.vitals.respiration.SpO2 * 100).toFixed() + '%';
}

export function isIntubated(state: BodyState): boolean {
  if (!state) return false;
  return state.blocks.get('NECK')?.params.intubated ? true : false;
}

/**
 * format : x/10 with x from 0 to 10
 */
export function getPainValue(state: BodyState): string {
  if (!state) return '';
  const [_, value] = formatMetric('vitals.visiblePain', state.vitals.pain);
  return value;
}

export function getBloodSugarLevel(state: BodyState): string {
  return state.vitals.cardio.bloodSugarLevel.toFixed(1) + ' mmol/l';
}

export function getTemperature(state: BodyState): string {
  return state.vitals.temperature.toFixed(1) + '°';
}
